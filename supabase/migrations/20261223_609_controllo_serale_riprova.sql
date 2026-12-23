-- 20261223_609 — Controllo serale delle chiusure: se la chiamata fallisce, si riprova.
--
-- Nato il 22/12/2026 su New Zago: alle 20:20 la chiamata a closing-checks-run
-- (richiesta pg_net 318) ha avuto dal gateway di Supabase un 503 «upstream
-- connect error ... connection timeout» e non è mai arrivata alla funzione.
-- closing_check_runs è rimasta «queued», non è partita nessuna mail e anche il
-- giro di sicurezza della mattina dopo non è ripartito: closing_checks_dispatch
-- fa ON CONFLICT DO NOTHING sulla riga già scritta.
--
-- Cosa cambia (ok di Patrizio del 23/12/2026):
--   1. closing_checks_retry(): un giro «queued» la cui ultima chiamata è senza
--      risposta, in errore 502/503, in timeout o con errore di rete, passati 15
--      minuti dall'ultima chiamata, si richiama. Al massimo 2 volte (3 chiamate
--      in tutto). Dopo la terza va in «failed» con il motivo. Si guardano solo
--      i giri chiamati nelle ultime 2 ore: un giro rimasto «queued» da prima
--      (il 22/12 di New Zago) non riparte da solo e non manda una seconda mail.
--      Si riprova solo quando la funzione non è stata raggiunta: nessuna
--      risposta, errore di rete, timeout, oppure 502/503 dal gateway. Le altre
--      risposte (2xx, 4xx, 500, 504, 546) non si riprovano mai.
--   2. closing_checks_tick() chiama closing_checks_retry() prima del resto.
--   3. closing_checks_dispatch(): il giro di sicurezza della mattina (giorno
--      prima, dalle 8) riprende una volta sola un giro «failed», con
--      recupero = true nella chiamata: la mail di esito dice che la sera prima
--      il controllo non era partito e parte anche se non c'è niente da fare.
--      Il giro ripreso ha di nuovo le sue tre chiamate.
--   4. Lo stato «failed» si aggiunge al vincolo della tabella.
--
-- Solo colonne nuove con default e funzioni riscritte: nessun dato cambia.
-- Applicare su NZ e Zago (Made escluso, regola #0).

BEGIN;

ALTER TABLE public.closing_check_runs
  ADD COLUMN IF NOT EXISTS attempts smallint NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS last_attempt_at timestamptz,
  ADD COLUMN IF NOT EXISTS recovered boolean NOT NULL DEFAULT false;

ALTER TABLE public.closing_check_runs DROP CONSTRAINT IF EXISTS closing_check_runs_status_check;
ALTER TABLE public.closing_check_runs ADD CONSTRAINT closing_check_runs_status_check
  CHECK (status = ANY (ARRAY['queued', 'done', 'error', 'failed']));

COMMENT ON COLUMN public.closing_check_runs.attempts IS
  'Chiamate fatte alla edge function closing-checks-run per questo giro (1 = solo la prima). Migration 609.';
COMMENT ON COLUMN public.closing_check_runs.last_attempt_at IS
  'Quando è partita l''ultima chiamata (NULL = solo quella di started_at). Migration 609.';
COMMENT ON COLUMN public.closing_check_runs.recovered IS
  'Vero se il giro, andato in failed, è stato ripreso dal giro di sicurezza della mattina. Si riprende una volta sola. Migration 609.';

-- Chiamata alla edge function per un giro già scritto. Interna: la usano
-- dispatch e retry, non si espone all'API.
CREATE OR REPLACE FUNCTION public.closing_checks_post(p_run_id uuid, p_recupero boolean DEFAULT false)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'net', 'vault', 'pg_temp'
AS $function$
DECLARE
  v_secret  text;
  v_url     text;
  v_anon    text;
  r         record;
  v_request bigint;
BEGIN
  SELECT id, company_id, run_date INTO r FROM public.closing_check_runs WHERE id = p_run_id;
  IF NOT FOUND THEN RETURN NULL; END IF;

  SELECT decrypted_secret::text INTO v_secret
    FROM vault.decrypted_secrets WHERE name = 'autofix_cron_secret' LIMIT 1;
  IF v_secret IS NULL THEN
    RAISE EXCEPTION 'autofix_cron_secret assente nel vault: la edge function rifiuterebbe la chiamata';
  END IF;

  SELECT replace(function_url, 'daily-cash-report-send', 'closing-checks-run'), anon_key
    INTO v_url, v_anon FROM public.daily_report_endpoint();
  IF v_url IS NULL OR v_anon IS NULL THEN
    RAISE EXCEPTION 'job pg_cron daily-cash-report-tick non trovato: impossibile ricavare l''URL della edge function';
  END IF;

  SELECT net.http_post(
    url     := v_url,
    body    := jsonb_build_object('run_id', r.id, 'company_id', r.company_id, 'closing_date', r.run_date)
               || CASE WHEN p_recupero THEN jsonb_build_object('recupero', true) ELSE '{}'::jsonb END,
    params  := '{}'::jsonb,
    headers := jsonb_build_object(
                 'Content-Type',   'application/json',
                 'Authorization',  'Bearer ' || v_anon,
                 'apikey',         v_anon,
                 'x-autofix-cron', v_secret),
    timeout_milliseconds := 180000
  ) INTO v_request;
  RETURN v_request;
END;
$function$;

REVOKE ALL ON FUNCTION public.closing_checks_post(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.closing_checks_post(uuid, boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.closing_checks_dispatch(p_company_id uuid, p_date date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'net', 'vault', 'pg_temp'
AS $function$
DECLARE
  s         record;
  v_run_id  uuid;
  v_ripreso boolean;
  v_request bigint;
BEGIN
  PERFORM public.ruoli_operativi_non_qui(); -- migration 380
  PERFORM public.richiedi_profilo_gestionale(); -- migration 364
  SELECT * INTO s FROM public.daily_report_settings WHERE company_id = p_company_id AND enabled AND checks_enabled;
  IF NOT FOUND THEN RETURN NULL; END IF;

  -- Un giro nuovo si scrive; uno andato in «failed» si riprende una volta sola
  -- (migration 609). Ogni altro stato resta com'è e non si richiama.
  INSERT INTO public.closing_check_runs AS ccr (company_id, run_date, status, recipients)
  VALUES (p_company_id, p_date, 'queued', s.checks_recipients)
  ON CONFLICT (company_id, run_date) DO UPDATE
    SET status = 'queued', recovered = true, attempts = 1,
        last_attempt_at = now(), finished_at = NULL,
        error = concat_ws(' | ', NULLIF(ccr.error, ''), 'ripreso dal giro di sicurezza ' || to_char(now() AT TIME ZONE 'Europe/Rome', 'DD/MM/YYYY HH24:MI'))
    WHERE ccr.status = 'failed' AND NOT ccr.recovered
      -- solo il giro di sicurezza (giorno già passato), mai la chiamata della sera
      AND p_date < (now() AT TIME ZONE COALESCE(NULLIF(s.timezone, ''), 'Europe/Rome'))::date
  RETURNING ccr.id, (ccr.recovered) INTO v_run_id, v_ripreso;
  IF v_run_id IS NULL THEN RETURN NULL; END IF;

  v_request := public.closing_checks_post(v_run_id, COALESCE(v_ripreso, false));
  UPDATE public.closing_check_runs SET request_id = v_request WHERE id = v_run_id;
  RETURN v_run_id;
END;
$function$;

-- Riprova i giri la cui chiamata non è arrivata alla funzione.
CREATE OR REPLACE FUNCTION public.closing_checks_retry()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'net', 'pg_temp'
AS $function$
DECLARE
  g         record;
  v_request bigint;
  v_motivo  text;
  v_n       integer := 0;
BEGIN
  FOR g IN
    SELECT c.id, c.attempts, c.recovered, c.request_id,
           r.id AS resp_id, r.status_code, r.timed_out, r.error_msg
      FROM public.closing_check_runs c
      LEFT JOIN net._http_response r ON r.id = c.request_id
     WHERE c.status = 'queued'
       AND COALESCE(c.last_attempt_at, c.started_at) <  now() - interval '15 minutes'
       AND COALESCE(c.last_attempt_at, c.started_at) >= now() - interval '2 hours'
       AND (r.id IS NULL OR r.status_code IN (502, 503) OR r.timed_out IS TRUE OR r.error_msg IS NOT NULL)
     FOR UPDATE OF c SKIP LOCKED
  LOOP
    v_motivo := CASE
      WHEN g.resp_id IS NULL      THEN 'nessuna risposta alla richiesta ' || COALESCE(g.request_id::text, '?')
      WHEN g.timed_out IS TRUE    THEN 'richiesta ' || g.request_id || ' in timeout'
      WHEN g.error_msg IS NOT NULL THEN 'richiesta ' || g.request_id || ': ' || left(g.error_msg, 200)
      ELSE 'richiesta ' || g.request_id || ': HTTP ' || g.status_code
    END;

    IF g.attempts >= 3 THEN
      UPDATE public.closing_check_runs
         SET status = 'failed', finished_at = now(),
             error = left(concat_ws(' | ', NULLIF(error, ''), 'non partito dopo ' || g.attempts || ' chiamate, ultima: ' || v_motivo), 500)
       WHERE id = g.id;
    ELSE
      v_request := public.closing_checks_post(g.id, g.recovered);
      UPDATE public.closing_check_runs
         SET request_id = v_request, attempts = g.attempts + 1, last_attempt_at = now(),
             error = left(concat_ws(' | ', NULLIF(error, ''), 'chiamata ' || g.attempts || ' fallita: ' || v_motivo), 500)
       WHERE id = g.id;
    END IF;
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END;
$function$;

REVOKE ALL ON FUNCTION public.closing_checks_retry() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.closing_checks_retry() TO service_role;

CREATE OR REPLACE FUNCTION public.closing_checks_tick()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  s        record;
  v_local  timestamp;
  v_today  date;
  v_run    uuid;
  v_n      integer := 0;
  v_retry  integer := 0;
BEGIN
  PERFORM public.ruoli_operativi_non_qui(); -- migration 380
  PERFORM public.richiedi_profilo_gestionale(); -- migration 364

  -- Prima le chiamate che non sono arrivate alla funzione (migration 609).
  -- Un suo errore non deve fermare i giri normali.
  BEGIN
    v_retry := public.closing_checks_retry();
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'closing_checks_retry: %', SQLERRM;
    v_retry := -1;
  END;

  FOR s IN SELECT * FROM public.daily_report_settings WHERE enabled AND checks_enabled LOOP
    v_local := now() AT TIME ZONE COALESCE(NULLIF(s.timezone, ''), 'Europe/Rome');
    v_today := v_local::date;

    IF EXISTS (SELECT 1 FROM public.daily_report_log
                WHERE company_id = s.company_id AND report_date = v_today
                  AND kind = 'report' AND status = 'sent') THEN
      v_run := public.closing_checks_dispatch(s.company_id, v_today);
      IF v_run IS NOT NULL THEN v_n := v_n + 1; END IF;
    END IF;

    IF v_local::time >= time '08:00' THEN
      v_run := public.closing_checks_dispatch(s.company_id, v_today - 1);
      IF v_run IS NOT NULL THEN v_n := v_n + 1; END IF;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('runs', v_n, 'retries', v_retry, 'at', now());
END;
$function$;

COMMIT;

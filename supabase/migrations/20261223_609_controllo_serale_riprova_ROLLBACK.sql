-- ROLLBACK di 20261223_609: torna alle funzioni della 342 (con le guardie 364 e 380).
-- Le colonne nuove restano (additive, con default): toglierle perderebbe la
-- traccia dei tentativi. Anche il vincolo resta con «failed»: righe con quello
-- stato possono già esistere. Applicare su NZ e Zago.

BEGIN;

CREATE OR REPLACE FUNCTION public.closing_checks_dispatch(p_company_id uuid, p_date date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'net', 'vault', 'pg_temp'
AS $function$
DECLARE
  v_secret  text;
  v_url     text;
  v_anon    text;
  s         record;
  v_run_id  uuid;
  v_request bigint;
BEGIN
  PERFORM public.ruoli_operativi_non_qui(); -- migration 380
  PERFORM public.richiedi_profilo_gestionale(); -- migration 364
  SELECT * INTO s FROM public.daily_report_settings WHERE company_id = p_company_id AND enabled AND checks_enabled;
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

  INSERT INTO public.closing_check_runs (company_id, run_date, status, recipients)
  VALUES (p_company_id, p_date, 'queued', s.checks_recipients)
  ON CONFLICT (company_id, run_date) DO NOTHING
  RETURNING id INTO v_run_id;
  IF v_run_id IS NULL THEN RETURN NULL; END IF;

  SELECT net.http_post(
    url     := v_url,
    body    := jsonb_build_object('run_id', v_run_id, 'company_id', p_company_id, 'closing_date', p_date),
    params  := '{}'::jsonb,
    headers := jsonb_build_object(
                 'Content-Type',   'application/json',
                 'Authorization',  'Bearer ' || v_anon,
                 'apikey',         v_anon,
                 'x-autofix-cron', v_secret),
    timeout_milliseconds := 180000
  ) INTO v_request;
  UPDATE public.closing_check_runs SET request_id = v_request WHERE id = v_run_id;
  RETURN v_run_id;
END;
$function$;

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
BEGIN
  PERFORM public.ruoli_operativi_non_qui(); -- migration 380
  PERFORM public.richiedi_profilo_gestionale(); -- migration 364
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

  RETURN jsonb_build_object('runs', v_n, 'at', now());
END;
$function$;

DROP FUNCTION IF EXISTS public.closing_checks_retry();
DROP FUNCTION IF EXISTS public.closing_checks_post(uuid, boolean);

COMMIT;

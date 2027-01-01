-- 20270101_653: report incassi, niente messaggio a vuoto nei giorni di chiusura parziale.
--
-- Nata il 01/01/2027: 7 negozi su 8 chiusi, l'ottavo senza chiusura di cassa.
-- Alle 23:30 sono partiti mail e WhatsApp con totale 0,00. Patrizio ha approvato:
-- se almeno un negozio e' chiuso e nessuno di quelli aperti ha confermato, non
-- parte niente. Con almeno una conferma il report parte come prima, con «chiuso»
-- e «manca». Se nessun negozio e' chiuso non cambia niente.
--
--   1. daily_report_silence_reason(): il motivo per tacere, NULL se si manda.
--   2. daily_report_dispatch(): usa quel motivo (riga «skipped» nel log).
--   3. fn_cash_closing_report_dispatch(): se la giornata e' rimasta senza report
--      e un negozio conferma dopo un incasso (entro tre giorni), il report parte
--      in quel momento. Prima quell'incasso non lo avrebbe detto nessuno.
--
-- Solo funzioni: nessun dato esistente cambia. NZ e Zago (Made escluso).

BEGIN;

CREATE OR REPLACE FUNCTION public.daily_report_silence_reason(p_company_id uuid, p_date date)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE
    WHEN public.daily_report_all_closed(p_company_id, p_date)
      THEN 'tutti i negozi chiusi: nessun messaggio'
    WHEN EXISTS (SELECT 1 FROM public.daily_report_closed_outlets(p_company_id, p_date))
     AND NOT EXISTS (
       SELECT 1 FROM public.daily_report_outlets(p_company_id) o
         JOIN public.outlet_daily_closings c ON c.outlet_id = o.outlet_id AND c.closing_date = p_date
        WHERE c.status IN ('confermata', 'verificata')
          AND o.outlet_id NOT IN (SELECT x.outlet_id FROM public.daily_report_closed_outlets(p_company_id, p_date) x))
      THEN 'qualche negozio chiuso e nessuna chiusura confermata dagli aperti: nessun messaggio'
  END;
$function$;

REVOKE ALL ON FUNCTION public.daily_report_silence_reason(uuid, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.daily_report_silence_reason(uuid, date) TO service_role;

CREATE OR REPLACE FUNCTION public.daily_report_dispatch(p_company_id uuid, p_date date, p_kind text, p_closing_id uuid DEFAULT NULL::uuid, p_outlet_name text DEFAULT NULL::text)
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
  v_log_id  uuid;
  v_request bigint;
  v_silenzio text;
BEGIN
  PERFORM public.ruoli_operativi_non_qui(); -- migration 380
  PERFORM public.richiedi_profilo_gestionale(); -- migration 364
  SELECT * INTO s FROM public.daily_report_settings WHERE company_id = p_company_id AND enabled;
  IF NOT FOUND OR cardinality(s.recipients) = 0 THEN RETURN NULL; END IF;

  -- Tutti chiusi (613), oppure qualcuno chiuso e nessuna conferma dagli aperti (653): nessun messaggio.
  IF p_kind IN ('report', 'followup') THEN
    v_silenzio := public.daily_report_silence_reason(p_company_id, p_date);
    IF v_silenzio IS NOT NULL THEN
      INSERT INTO public.daily_report_log (company_id, report_date, kind, status, recipients, error)
      SELECT p_company_id, p_date, 'report', 'skipped', '{}', v_silenzio
       WHERE NOT EXISTS (SELECT 1 FROM public.daily_report_log
                          WHERE company_id = p_company_id AND report_date = p_date AND kind = 'report');
      RETURN NULL;
    END IF;
  END IF;

  SELECT decrypted_secret::text INTO v_secret
    FROM vault.decrypted_secrets WHERE name = 'autofix_cron_secret' LIMIT 1;
  IF v_secret IS NULL THEN
    RAISE EXCEPTION 'autofix_cron_secret assente nel vault: la edge function rifiuterebbe la chiamata';
  END IF;
  SELECT function_url, anon_key INTO v_url, v_anon FROM public.daily_report_endpoint();
  IF v_url IS NULL OR v_anon IS NULL THEN
    RAISE EXCEPTION 'job pg_cron daily-cash-report-tick non trovato: impossibile ricavare l''URL della edge function';
  END IF;

  INSERT INTO public.daily_report_log (company_id, report_date, kind, status, recipients, closing_id, outlet_name)
  VALUES (p_company_id, p_date, p_kind, 'queued', s.recipients, p_closing_id, p_outlet_name)
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_log_id;
  IF v_log_id IS NULL THEN RETURN NULL; END IF;

  SELECT net.http_post(
    url     := v_url,
    body    := jsonb_build_object('log_id', v_log_id, 'company_id', p_company_id,
                                  'report_date', p_date, 'kind', p_kind,
                                  'closing_id', p_closing_id, 'outlet_name', p_outlet_name),
    params  := '{}'::jsonb,
    headers := jsonb_build_object(
                 'Content-Type',   'application/json',
                 'Authorization',  'Bearer ' || v_anon,
                 'apikey',         v_anon,
                 'x-autofix-cron', v_secret),
    timeout_milliseconds := 120000
  ) INTO v_request;
  UPDATE public.daily_report_log SET request_id = v_request WHERE id = v_log_id;
  RETURN v_log_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_cash_closing_report_dispatch()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  s        record;
  v_today  date;
  v_name   text;
  v_sent   boolean;
BEGIN
  IF NEW.status NOT IN ('confermata', 'verificata') THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.status IN ('confermata', 'verificata') THEN RETURN NEW; END IF;

  BEGIN
    SELECT * INTO s FROM public.daily_report_settings WHERE company_id = NEW.company_id AND enabled;
    IF NOT FOUND THEN RETURN NEW; END IF;
    v_today := (now() AT TIME ZONE COALESCE(NULLIF(s.timezone, ''), 'Europe/Rome'))::date;
    SELECT name INTO v_name FROM public.outlets WHERE id = NEW.outlet_id;

    -- Report del giorno già inviato? Allora questa chiusura è arrivata dopo: integrazione.
    SELECT EXISTS (SELECT 1 FROM public.daily_report_log
                    WHERE company_id = NEW.company_id AND report_date = NEW.closing_date
                      AND kind = 'report' AND status = 'sent') INTO v_sent;
    IF v_sent THEN
      IF s.followup_enabled
         AND NOT EXISTS (SELECT 1 FROM public.daily_report_log
                          WHERE closing_id = NEW.id AND kind = 'followup'
                            AND status IN ('queued', 'sent') AND created_at > now() - interval '10 minutes') THEN
        PERFORM public.daily_report_dispatch(NEW.company_id, NEW.closing_date, 'followup', NEW.id, v_name);
      END IF;
      RETURN NEW;
    END IF;

    -- Giornata rimasta senza report (653): chi conferma dopo un incasso lo fa partire adesso.
    IF s.followup_enabled AND NOT COALESCE(NEW.is_closed_day, false)
       AND NEW.closing_date >= v_today - 3
       AND EXISTS (SELECT 1 FROM public.daily_report_log
                    WHERE company_id = NEW.company_id AND report_date = NEW.closing_date
                      AND kind = 'report' AND status = 'skipped' AND error LIKE '%: nessun messaggio') THEN
      PERFORM public.daily_report_dispatch(NEW.company_id, NEW.closing_date, 'report');
      RETURN NEW;
    END IF;

    -- Report non ancora partito: in modalità a completamento parte se oggi è completo.
    IF s.send_mode = 'on_complete' AND NEW.closing_date = v_today
       AND public.daily_report_is_complete(NEW.company_id, NEW.closing_date) THEN
      PERFORM public.daily_report_dispatch(NEW.company_id, NEW.closing_date, 'report');
    END IF;
  EXCEPTION WHEN OTHERS THEN
    -- Mai bloccare la conferma della cassiera per un problema del report.
    RAISE WARNING '[daily-report] dispatch alla conferma della chiusura % non riuscito: %', NEW.id, SQLERRM;
  END;
  RETURN NEW;
END;
$$;

COMMIT;

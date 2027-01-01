-- Rollback 653: funzioni come dopo la 613.
BEGIN;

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
BEGIN
  PERFORM public.ruoli_operativi_non_qui(); -- migration 380
  PERFORM public.richiedi_profilo_gestionale(); -- migration 364
  SELECT * INTO s FROM public.daily_report_settings WHERE company_id = p_company_id AND enabled;
  IF NOT FOUND OR cardinality(s.recipients) = 0 THEN RETURN NULL; END IF;

  -- Tutti chiusi (Natale): nessun messaggio, ne' report ne' integrazione (migration 613).
  IF p_kind IN ('report', 'followup') AND public.daily_report_all_closed(p_company_id, p_date) THEN
    INSERT INTO public.daily_report_log (company_id, report_date, kind, status, recipients, error)
    SELECT p_company_id, p_date, 'report', 'skipped', '{}', 'tutti i negozi chiusi: nessun messaggio'
     WHERE NOT EXISTS (SELECT 1 FROM public.daily_report_log
                        WHERE company_id = p_company_id AND report_date = p_date AND kind = 'report');
    RETURN NULL;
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

DROP FUNCTION IF EXISTS public.daily_report_silence_reason(uuid, date);

COMMIT;

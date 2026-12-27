-- 20261226_613: giorni in cui i negozi sono chiusi, niente report incassi.
--
-- Nata il 26/12/2026: a Natale tutti i negozi erano gia' «chiuso» in
-- «Orari e calendario» (outlet_special_days), ma il report serale guardava solo
-- le chiusure di cassa: alle 23:30 ha mandato mail e WhatsApp con tutti
-- «manca», e la mattina dopo un SECONDO MESSAGGIO a ogni negozio che
-- confermava «negozio chiuso». Patrizio: «quando tutti sono chiusi non mandi il
-- messaggio; se e' chiuso solo uno scrivi accanto che e' chiuso».
--
--   1. daily_report_closed_outlets(): i negozi chiusi in una data. Chiuso =
--      chiusura confermata come «negozio chiuso», oppure chiuso nel calendario
--      (giorno speciale, altrimenti settimana tipo). Un incasso scritto in cassa
--      vince sul calendario; una bozza vuota no.
--   2. daily_report_is_complete(): un negozio chiuso non si aspetta.
--   3. daily_report_dispatch(): se sono chiusi tutti non parte ne' il report ne'
--      l'integrazione. Resta una riga «skipped» in daily_report_log.
--   4. daily_cash_report_tick(): niente sollecito a un negozio chiuso.
--
-- Solo funzioni: nessun dato esistente cambia. NZ e Zago (Made escluso).

BEGIN;

CREATE OR REPLACE FUNCTION public.daily_report_closed_outlets(p_company_id uuid, p_date date)
 RETURNS TABLE(outlet_id uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT o.outlet_id
    FROM public.daily_report_outlets(p_company_id) o
    LEFT JOIN public.outlet_daily_closings c ON c.outlet_id = o.outlet_id AND c.closing_date = p_date
    LEFT JOIN public.outlet_special_days sd ON sd.outlet_id = o.outlet_id AND sd.data = p_date
    LEFT JOIN public.outlet_opening_hours oh ON oh.outlet_id = o.outlet_id AND oh.giorno = extract(isodow FROM p_date)::int
   WHERE (c.id IS NOT NULL AND c.is_closed_day AND c.status IN ('confermata', 'verificata'))
      OR (COALESCE(sd.chiuso, oh.chiuso, false)
          AND (c.id IS NULL OR c.is_closed_day
               OR (c.status = 'bozza' AND COALESCE(c.total_receipts, 0) = 0
                   AND COALESCE(c.channels_total, 0) = 0 AND COALESCE(c.invoices_total, 0) = 0)));
$function$;

CREATE OR REPLACE FUNCTION public.daily_report_all_closed(p_company_id uuid, p_date date)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.daily_report_outlets(p_company_id))
     AND NOT EXISTS (
       SELECT 1 FROM public.daily_report_outlets(p_company_id) o
        WHERE o.outlet_id NOT IN (SELECT x.outlet_id FROM public.daily_report_closed_outlets(p_company_id, p_date) x));
$function$;

REVOKE ALL ON FUNCTION public.daily_report_closed_outlets(uuid, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.daily_report_all_closed(uuid, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.daily_report_closed_outlets(uuid, date) TO service_role;
GRANT EXECUTE ON FUNCTION public.daily_report_all_closed(uuid, date) TO service_role;

CREATE OR REPLACE FUNCTION public.daily_report_is_complete(p_company_id uuid, p_date date)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.daily_report_outlets(p_company_id))
     AND NOT EXISTS (
       SELECT 1 FROM public.daily_report_outlets(p_company_id) o
        WHERE NOT EXISTS (SELECT 1 FROM public.outlet_daily_closings c
                           WHERE c.outlet_id = o.outlet_id AND c.closing_date = p_date
                             AND c.status IN ('confermata', 'verificata'))
          -- un negozio chiuso non si aspetta (migration 613)
          AND o.outlet_id NOT IN (SELECT x.outlet_id FROM public.daily_report_closed_outlets(p_company_id, p_date) x));
$function$;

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

CREATE OR REPLACE FUNCTION public.daily_cash_report_tick(p_function_url text, p_anon_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'net', 'vault', 'pg_temp'
AS $function$
DECLARE
  s            record;
  v_local      timestamp;
  v_today      date;
  v_send_at    timestamp;
  v_remind_at  timestamp;
  v_log_id     uuid;
  v_sent       integer := 0;
  v_reminded   integer := 0;
  v_missing    record;
  v_names      text[];
  v_pending    boolean;
  v_due        boolean;
BEGIN
  PERFORM public.ruoli_operativi_non_qui(); -- migration 380
  PERFORM public.richiedi_profilo_gestionale(); -- migration 364
  FOR s IN SELECT * FROM public.daily_report_settings WHERE enabled LOOP
    v_local := now() AT TIME ZONE COALESCE(NULLIF(s.timezone, ''), 'Europe/Rome');
    v_today := v_local::date;
    v_send_at := v_today + s.send_time;

    v_pending := NOT EXISTS (SELECT 1 FROM public.daily_report_log
                              WHERE company_id = s.company_id AND report_date = v_today
                                AND kind = 'report' AND status IN ('queued', 'sent'));
    IF cardinality(s.recipients) > 0 AND v_pending THEN
      v_due := v_local >= v_send_at AND v_local < v_send_at + interval '30 minutes';
      IF NOT v_due AND s.send_mode = 'on_complete' AND v_local >= v_today + time '12:00'
         AND public.daily_report_is_complete(s.company_id, v_today) THEN
        v_due := true;
      END IF;
      IF v_due THEN
        v_log_id := public.daily_report_dispatch(s.company_id, v_today, 'report');
        IF v_log_id IS NOT NULL THEN v_sent := v_sent + 1; END IF;
      END IF;
    END IF;

    IF s.reminder_time IS NOT NULL THEN
      v_remind_at := v_today + s.reminder_time;
      IF v_local >= v_remind_at AND v_local < v_remind_at + interval '30 minutes'
         AND NOT EXISTS (SELECT 1 FROM public.daily_report_log
                          WHERE company_id = s.company_id AND report_date = v_today
                            AND kind = 'reminder' AND status IN ('queued', 'sent')) THEN
        v_names := '{}';
        FOR v_missing IN
          SELECT o.outlet_id AS id, o.name
            FROM public.daily_report_outlets(s.company_id) o
           WHERE NOT EXISTS (SELECT 1 FROM public.outlet_daily_closings c
                              WHERE c.outlet_id = o.outlet_id AND c.closing_date = v_today
                                AND c.status IN ('confermata', 'verificata'))
             -- niente sollecito a un negozio chiuso (migration 613)
             AND o.outlet_id NOT IN (SELECT x.outlet_id FROM public.daily_report_closed_outlets(s.company_id, v_today) x)
           ORDER BY o.name
        LOOP
          v_names := v_names || v_missing.name;
          INSERT INTO public.notifications
            (company_id, user_id, title, message, category, severity, action_url, action_label, reference_type)
          SELECT s.company_id, uoa.user_id,
                 'Chiusura cassa di oggi non ancora confermata: ' || v_missing.name,
                 CASE WHEN s.send_mode = 'on_complete'
                      THEN 'Il report serale parte appena tutti i negozi hanno confermato, al più tardi alle ' || to_char(s.send_time, 'HH24:MI')
                      ELSE 'Il report serale parte alle ' || to_char(s.send_time, 'HH24:MI') END
                   || '. Compila e conferma la chiusura di ' || v_missing.name || ' prima di allora.',
                 'info', 'warning',
                 '/chiusura-cassa?outlet=' || v_missing.id::text || '&date=' || to_char(v_today, 'YYYY-MM-DD'),
                 'Apri la chiusura cassa', 'cash_closing_reminder'
            FROM public.user_outlet_access uoa
            JOIN public.user_profiles up ON up.id = uoa.user_id
           WHERE uoa.outlet_id = v_missing.id AND up.role::text = 'operatore_cassa'
             AND COALESCE(up.is_active, true);
        END LOOP;
        INSERT INTO public.daily_report_log (company_id, report_date, kind, status, recipients, sent_at, summary)
        VALUES (s.company_id, v_today, 'reminder', 'sent', v_names, now(),
                jsonb_build_object('missing_outlets', cardinality(v_names)));
        v_reminded := v_reminded + 1;
      END IF;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('reports', v_sent, 'reminders', v_reminded, 'at', now());
END;
$function$;

COMMIT;

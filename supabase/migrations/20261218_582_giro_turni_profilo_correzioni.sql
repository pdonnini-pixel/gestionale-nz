-- =====================================================================
-- Migrazione 582 — Giro del piano turni: correzioni dei revisori alla 581
-- =====================================================================
-- 1. turni_giro_mia_guida: anche viewer (sola lettura) e responsabile restano fuori dalla strada
--    senza PIN, come cassa e app del dipendente.
-- 1b. turni_giro_pin_guida: il riepilogo dell'azienda indica il profilo personale solo per gli stessi ruoli.
-- 2. turni_giro_negozio_controllo: nel ramo del computer del negozio torna il controllo della 533,
--    un giro di prova si muove solo dall'account di cassa scelto per la prova.
-- Solo funzioni, nessun dato toccato. NZ + Zago, mai Made.
-- Rollback: 20261218_581_giro_turni_profilo_personale_ROLLBACK.sql (torna a prima della 581).
-- =====================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.turni_giro_mia_guida(p_outlet uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT r.employee_id
    FROM public.responsabile_dipendente r
    JOIN public.outlets o ON o.id = p_outlet AND o.company_id = r.company_id
    JOIN public.user_profiles u ON u.id = r.user_id
   WHERE r.user_id = auth.uid()
     AND r.company_id = (SELECT public.get_my_company_id())
     AND u.is_active IS NOT FALSE
     AND COALESCE((SELECT public.get_my_role())::text, '') NOT IN ('operatore_cassa', 'dipendente', 'viewer', 'responsabile', '')
     AND r.employee_id IN (o.referente_employee_id, o.vice_referente_employee_id)
   LIMIT 1;
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_mia_guida(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.turni_giro_mia_guida(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.turni_giro_negozio_controllo(p_giro uuid, p_employee uuid, p_pin text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $fn$
DECLARE
  v_outlet uuid;
  v_prova boolean;
  v_prova_cassa uuid;
  v_esito text;
BEGIN
  SELECT outlet_id, prova, prova_cassa INTO v_outlet, v_prova, v_prova_cassa FROM public.shift_giri WHERE id = p_giro;
  IF v_outlet IS NOT NULL AND p_employee IS NOT NULL AND NOT COALESCE(v_prova, false)
     AND public.turni_giro_mia_guida(v_outlet) = p_employee THEN
    RETURN NULL;
  END IF;
  IF v_outlet IS NULL OR NOT public.turni_giro_mio_negozio(v_outlet)
     OR (v_prova AND v_prova_cassa IS DISTINCT FROM auth.uid()) THEN
    RAISE EXCEPTION 'Questo piano non è del tuo negozio.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.outlets o WHERE o.id = v_outlet
                   AND p_employee IN (o.referente_employee_id, o.vice_referente_employee_id)) THEN
    RAISE EXCEPTION 'Solo la referente o la vice referente del negozio possono cambiare il piano.' USING ERRCODE = '42501';
  END IF;
  v_esito := public.timbrature_pin_controlla(p_employee, p_pin);
  RETURN CASE v_esito
    WHEN 'ok' THEN NULL
    WHEN 'pin_non_attivo' THEN 'Non hai ancora il PIN: lo crea l''HR in Dipendenti, Presenze, App del dipendente.'
    WHEN 'pin_bloccato' THEN 'PIN bloccato dopo 5 tentativi sbagliati: chiedi all''HR un PIN nuovo.'
    ELSE 'PIN sbagliato.' END;
END;
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_negozio_controllo(uuid, uuid, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.turni_giro_negozio_controllo(uuid, uuid, text) TO service_role;

CREATE OR REPLACE FUNCTION public.turni_giro_pin_guida(p_outlet uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $fn$
DECLARE o public.outlets%ROWTYPE;
BEGIN
  IF NOT public.turni_giro_azienda() THEN
    RAISE EXCEPTION 'Non autorizzato' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO o FROM public.outlets WHERE id = p_outlet AND company_id = (SELECT public.get_my_company_id());
  IF NOT FOUND THEN RAISE EXCEPTION 'Negozio non trovato.'; END IF;
  RETURN jsonb_build_object(
    'referente', CASE WHEN o.referente_employee_id IS NULL THEN NULL ELSE jsonb_build_object(
      'id', o.referente_employee_id, 'nome', public.turni_giro_nome(o.referente_employee_id),
      'pin', EXISTS (SELECT 1 FROM public.employee_app_access a WHERE a.employee_id = o.referente_employee_id AND a.pin_hash IS NOT NULL AND a.pin_tentativi < 5),
      'profilo', (SELECT u.email FROM public.responsabile_dipendente r JOIN public.user_profiles u ON u.id = r.user_id
                   WHERE r.employee_id = o.referente_employee_id AND r.company_id = o.company_id AND u.is_active IS NOT FALSE
                     AND COALESCE(u.role::text, '') NOT IN ('operatore_cassa', 'dipendente', 'viewer', 'responsabile')
                   ORDER BY u.email LIMIT 1)) END,
    'vice', CASE WHEN o.vice_referente_employee_id IS NULL THEN NULL ELSE jsonb_build_object(
      'id', o.vice_referente_employee_id, 'nome', public.turni_giro_nome(o.vice_referente_employee_id),
      'pin', EXISTS (SELECT 1 FROM public.employee_app_access a WHERE a.employee_id = o.vice_referente_employee_id AND a.pin_hash IS NOT NULL AND a.pin_tentativi < 5),
      'profilo', (SELECT u.email FROM public.responsabile_dipendente r JOIN public.user_profiles u ON u.id = r.user_id
                   WHERE r.employee_id = o.vice_referente_employee_id AND r.company_id = o.company_id AND u.is_active IS NOT FALSE
                     AND COALESCE(u.role::text, '') NOT IN ('operatore_cassa', 'dipendente', 'viewer', 'responsabile')
                   ORDER BY u.email LIMIT 1)) END,
    'telefono', EXISTS (SELECT 1 FROM public.user_outlet_access a JOIN public.user_profiles u ON u.id = a.user_id
                         WHERE a.outlet_id = o.id AND u.role = 'operatore_cassa'),
    'telefoni', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', u.id, 'email', u.email) ORDER BY u.email), '[]'::jsonb)
                   FROM public.user_outlet_access a JOIN public.user_profiles u ON u.id = a.user_id
                  WHERE a.outlet_id = o.id AND u.role = 'operatore_cassa' AND u.company_id = o.company_id));
END;
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_pin_guida(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.turni_giro_pin_guida(uuid) TO authenticated, service_role;

COMMIT;

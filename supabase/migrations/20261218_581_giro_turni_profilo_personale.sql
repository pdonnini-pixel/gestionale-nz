-- =====================================================================
-- Migrazione 581 — Giro del piano turni: la referente e la vice entrano con il loro profilo
-- =====================================================================
-- Patrizio, 18/12/2026, dopo la prova di Sede / Magazzino: «quando uno di questi profili si
-- collega non deve aver necessità del computer del negozio o del PIN. Può accedere con il suo
-- accesso tradizionale.»
--
-- Finora il lato della referente del giro (migration 531, 533, 534) passava solo dall'account di
-- cassa del negozio piu' il PIN personale della referente o della vice. Da qui vale anche la
-- strada del profilo personale del gestionale:
--   * il profilo e' legato alla scheda della persona in responsabile_dipendente (la tabella della
--     378, «chi e' davvero la persona», gia' usata da ferie e presenze per «nessuno decide sui
--     propri casi»);
--   * se quella persona e' la referente o la vice del negozio, dal suo profilo vede il giro,
--     cambia la copia, rinvia e pubblica senza PIN: il login e' gia' suo;
--   * l'account di cassa con il PIN resta come prima, per i negozi.
--
-- Funzioni:
--   turni_giro_mia_guida(outlet)  nuova: la scheda del profilo se e' referente o vice del negozio
--   turni_giro_negozio_controllo  con il profilo personale non chiede PIN
--   turni_giro_negozio_dati       anche per il profilo personale; dice chi e' ('io')
--   turni_giro_pin_guida          per l'HR: con quale profilo entrano referente e vice
--   turni_giro_da_guardare()      nuova: i giri che aspettano chi entra (avviso all'accesso)
--
-- I collegamenti profilo-scheda e i nomi dei profili si sistemano a parte, con i dati del tenant
-- (sono dati, non schema): nessun indirizzo e nessun id di persona in questo file.
-- Solo funzioni, nessun dato toccato. NZ + Zago, mai Made.
-- Rollback: 20261218_581_giro_turni_profilo_personale_ROLLBACK.sql
-- =====================================================================

BEGIN;

-- La scheda della persona che e' entrata con il suo profilo, se e' la referente o la vice del negozio.
-- Mai per l'account di cassa o per l'app del dipendente: li' resta il PIN.
CREATE OR REPLACE FUNCTION public.turni_giro_mia_guida(p_outlet uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT r.employee_id
    FROM public.responsabile_dipendente r
    JOIN public.outlets o ON o.id = p_outlet AND o.company_id = r.company_id
    JOIN public.user_profiles u ON u.id = r.user_id
   WHERE r.user_id = auth.uid()
     AND r.company_id = (SELECT public.get_my_company_id())
     AND u.is_active IS NOT FALSE
     AND COALESCE((SELECT public.get_my_role())::text, '') NOT IN ('operatore_cassa', 'dipendente', '')
     AND r.employee_id IN (o.referente_employee_id, o.vice_referente_employee_id)
   LIMIT 1;
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_mia_guida(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.turni_giro_mia_guida(uuid) TO authenticated, service_role;

-- Referente o vice: con il suo profilo passa senza PIN; dal computer del negozio come prima.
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
  IF v_outlet IS NULL OR NOT public.turni_giro_mio_negozio(v_outlet) THEN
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

-- La pagina «Turni del negozio»: l'account di cassa vede i suoi negozi (come la 534); il profilo
-- personale vede i negozi dove e' referente o vice, e 'io' dice chi e'.
CREATE OR REPLACE FUNCTION public.turni_giro_negozio_dati()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $fn$
DECLARE
  v_out jsonb := '[]'::jsonb;
  v_cassa boolean := COALESCE((SELECT public.get_my_role())::text, '') = 'operatore_cassa';
  v_io uuid;
  o record;
  g public.shift_giri%ROWTYPE;
  v_ferie jsonb;
  v_tolti jsonb;
  v_copia jsonb;
BEGIN
  IF NOT v_cassa AND NOT EXISTS (SELECT 1 FROM public.outlets ou
                                  WHERE ou.company_id = (SELECT public.get_my_company_id())
                                    AND public.turni_giro_mia_guida(ou.id) IS NOT NULL) THEN
    RAISE EXCEPTION 'Questa pagina è per il computer del negozio (accesso di cassa) o per la referente e la vice con il loro profilo.' USING ERRCODE = '42501';
  END IF;
  FOR o IN SELECT ou.* FROM public.outlets ou
           WHERE ou.company_id = (SELECT public.get_my_company_id())
             AND ((v_cassa AND EXISTS (SELECT 1 FROM public.user_outlet_access a WHERE a.outlet_id = ou.id AND a.user_id = auth.uid()))
               OR (NOT v_cassa AND public.turni_giro_mia_guida(ou.id) IS NOT NULL))
           ORDER BY ou.name LOOP
    g := NULL;
    v_io := CASE WHEN v_cassa THEN NULL ELSE public.turni_giro_mia_guida(o.id) END;
    SELECT * INTO g FROM public.shift_giri x
     WHERE x.outlet_id = o.id AND x.stato <> 'ritirato'
       AND (NOT x.prova OR (v_cassa AND x.prova_cassa = auth.uid()))
     ORDER BY (x.stato IN ('alla_referente', 'all_azienda', 'da_pubblicare')) DESC, x.prova DESC, x.inviato_il DESC
     LIMIT 1;
    v_ferie := '[]'::jsonb;
    v_tolti := '[]'::jsonb;
    IF g.id IS NOT NULL THEN
      v_ferie := public.turni_giro_ferie(g.id);
      IF g.stato = 'alla_referente' THEN
        SELECT COALESCE(jsonb_agg(t), '[]'::jsonb) INTO v_tolti
          FROM jsonb_array_elements(g.copia) t
         WHERE EXISTS (SELECT 1 FROM jsonb_array_elements(v_ferie) f
                        WHERE f->>'employee_id' = t->>'employee_id' AND f->>'data' = t->>'data' AND f->>'tipo' = 'giornata');
        IF jsonb_array_length(v_tolti) > 0 THEN
          UPDATE public.shift_giri x SET updated_at = now(),
                 copia = (SELECT COALESCE(jsonb_agg(t), '[]'::jsonb) FROM jsonb_array_elements(x.copia) t
                           WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_ferie) f
                                              WHERE f->>'employee_id' = t->>'employee_id' AND f->>'data' = t->>'data' AND f->>'tipo' = 'giornata'))
           WHERE x.id = g.id AND x.stato = 'alla_referente' RETURNING x.copia INTO v_copia;
          IF FOUND THEN
            g.copia := v_copia;
            INSERT INTO public.shift_giro_registro (giro_id, company_id, azione, dettagli)
            VALUES (g.id, g.company_id, 'ferie_nella_copia', jsonb_build_object('turni_tolti', v_tolti));
          ELSE
            v_tolti := '[]'::jsonb;
          END IF;
        END IF;
      END IF;
    END IF;
    v_out := v_out || jsonb_build_object(
      'outlet', jsonb_build_object('id', o.id, 'nome', o.name),
      'referente', CASE WHEN o.referente_employee_id IS NULL THEN NULL ELSE jsonb_build_object('id', o.referente_employee_id, 'nome', public.turni_giro_nome(o.referente_employee_id)) END,
      'vice', CASE WHEN o.vice_referente_employee_id IS NULL THEN NULL ELSE jsonb_build_object('id', o.vice_referente_employee_id, 'nome', public.turni_giro_nome(o.vice_referente_employee_id)) END,
      'io', v_io,
      'giro', CASE WHEN g.id IS NULL THEN NULL ELSE (to_jsonb(g) - 'prova_cassa') || jsonb_build_object('contesto',
                 (g.contesto - 'riposi' - 'giornoLibero' - 'chiavi' - 'lunediPrima') || jsonb_build_object('ridotto', true, 'persone',
                   (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', p->'id', 'nome', p->'nome')), '[]'::jsonb)
                      FROM jsonb_array_elements(g.contesto->'persone') p))) END,
      'modifiche', CASE WHEN g.id IS NULL THEN '[]'::jsonb ELSE (SELECT COALESCE(jsonb_agg(to_jsonb(m) ORDER BY m.data, m.employee_id), '[]'::jsonb)
                      FROM public.shift_giro_modifiche m WHERE m.giro_id = g.id) END,
      'ferie', (SELECT COALESCE(jsonb_agg(f - 'ore'), '[]'::jsonb) FROM jsonb_array_elements(v_ferie) f WHERE f->>'tipo' = 'giornata'),
      'ferie_entrate', v_tolti,
      'bozze', CASE WHEN g.id IS NULL THEN '[]'::jsonb ELSE to_jsonb(public.turni_giro_bozze(g.id)) END,
      'turni_piano', CASE WHEN g.id IS NULL OR g.stato IN ('alla_referente', 'all_azienda') THEN NULL ELSE public.turni_giro_turni_del_piano(g.plan_id) END
    );
  END LOOP;
  RETURN v_out;
END;
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_negozio_dati() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.turni_giro_negozio_dati() TO authenticated, service_role;

-- Per l'HR, prima di mandare il piano: PIN di referente e vice (come la 531), account di cassa, e
-- ora anche il profilo personale con cui entrano ('profilo': la mail, NULL se non c'e').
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
                     AND COALESCE(u.role::text, '') NOT IN ('operatore_cassa', 'dipendente')
                   ORDER BY u.email LIMIT 1)) END,
    'vice', CASE WHEN o.vice_referente_employee_id IS NULL THEN NULL ELSE jsonb_build_object(
      'id', o.vice_referente_employee_id, 'nome', public.turni_giro_nome(o.vice_referente_employee_id),
      'pin', EXISTS (SELECT 1 FROM public.employee_app_access a WHERE a.employee_id = o.vice_referente_employee_id AND a.pin_hash IS NOT NULL AND a.pin_tentativi < 5),
      'profilo', (SELECT u.email FROM public.responsabile_dipendente r JOIN public.user_profiles u ON u.id = r.user_id
                   WHERE r.employee_id = o.vice_referente_employee_id AND r.company_id = o.company_id AND u.is_active IS NOT FALSE
                     AND COALESCE(u.role::text, '') NOT IN ('operatore_cassa', 'dipendente')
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

-- L'avviso all'accesso: i piani che aspettano chi e' entrato con il suo profilo (da guardare o da
-- pubblicare). Sola lettura, niente prove. Per chi non e' referente o vice: elenco vuoto.
CREATE OR REPLACE FUNCTION public.turni_giro_da_guardare()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $fn$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('outlet', o.name, 'mese', g.mese, 'stato', g.stato)
                            ORDER BY g.mese, o.name), '[]'::jsonb)
    FROM public.shift_giri g
    JOIN public.outlets o ON o.id = g.outlet_id
   WHERE g.company_id = (SELECT public.get_my_company_id())
     AND NOT g.prova
     AND g.stato IN ('alla_referente', 'da_pubblicare')
     AND public.turni_giro_mia_guida(g.outlet_id) IS NOT NULL;
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_da_guardare() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.turni_giro_da_guardare() TO authenticated, service_role;

COMMIT;

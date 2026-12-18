-- Rollback della 581 (e della 582): rimette le funzioni del giro come dopo la 534 (controllo della 533) e toglie le due nuove.
-- I collegamenti profilo-scheda (responsabile_dipendente) restano: sono dati, non schema.
-- NZ + Zago.
BEGIN;

DROP FUNCTION IF EXISTS public.turni_giro_da_guardare();

-- controllo come dopo la 533 (giro di prova solo dal suo account di cassa)
CREATE OR REPLACE FUNCTION public.turni_giro_negozio_controllo(p_giro uuid, p_employee uuid, p_pin text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $fn$
DECLARE
  v_outlet uuid;
  v_prova boolean;
  v_cassa uuid;
  v_esito text;
BEGIN
  SELECT outlet_id, prova, prova_cassa INTO v_outlet, v_prova, v_cassa FROM public.shift_giri WHERE id = p_giro;
  IF v_outlet IS NULL OR NOT public.turni_giro_mio_negozio(v_outlet)
     OR (v_prova AND v_cassa IS DISTINCT FROM auth.uid()) THEN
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
      'pin', EXISTS (SELECT 1 FROM public.employee_app_access a WHERE a.employee_id = o.referente_employee_id AND a.pin_hash IS NOT NULL AND a.pin_tentativi < 5)) END,
    'vice', CASE WHEN o.vice_referente_employee_id IS NULL THEN NULL ELSE jsonb_build_object(
      'id', o.vice_referente_employee_id, 'nome', public.turni_giro_nome(o.vice_referente_employee_id),
      'pin', EXISTS (SELECT 1 FROM public.employee_app_access a WHERE a.employee_id = o.vice_referente_employee_id AND a.pin_hash IS NOT NULL AND a.pin_tentativi < 5)) END,
    'telefono', EXISTS (SELECT 1 FROM public.user_outlet_access a JOIN public.user_profiles u ON u.id = a.user_id
                         WHERE a.outlet_id = o.id AND u.role = 'operatore_cassa'),
    'telefoni', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', u.id, 'email', u.email) ORDER BY u.email), '[]'::jsonb)
                   FROM public.user_outlet_access a JOIN public.user_profiles u ON u.id = a.user_id
                  WHERE a.outlet_id = o.id AND u.role = 'operatore_cassa' AND u.company_id = o.company_id));
END;
$fn$;
CREATE OR REPLACE FUNCTION public.turni_giro_negozio_dati()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $fn$
DECLARE
  v_out jsonb := '[]'::jsonb;
  o record;
  g public.shift_giri%ROWTYPE;
  v_ferie jsonb;
  v_tolti jsonb;
  v_copia jsonb;
BEGIN
  IF COALESCE((SELECT public.get_my_role())::text, '') <> 'operatore_cassa' THEN
    RAISE EXCEPTION 'Questa pagina è del computer del negozio (accesso di cassa).' USING ERRCODE = '42501';
  END IF;
  FOR o IN SELECT ou.* FROM public.outlets ou
            JOIN public.user_outlet_access a ON a.outlet_id = ou.id AND a.user_id = auth.uid()
           WHERE ou.company_id = (SELECT public.get_my_company_id())
           ORDER BY ou.name LOOP
    g := NULL;
    -- i giri veri, piu' quelli di prova fatti con questo account (la prova aperta prima di tutto)
    SELECT * INTO g FROM public.shift_giri x
     WHERE x.outlet_id = o.id AND x.stato <> 'ritirato'
       AND (NOT x.prova OR x.prova_cassa = auth.uid())
     ORDER BY (x.stato IN ('alla_referente', 'all_azienda', 'da_pubblicare')) DESC, x.prova DESC, x.inviato_il DESC
     LIMIT 1;
    v_ferie := '[]'::jsonb;
    v_tolti := '[]'::jsonb;
    IF g.id IS NOT NULL THEN
      v_ferie := public.turni_giro_ferie(g.id);
      IF g.stato = 'alla_referente' THEN
        -- i turni della copia che cadono in un giorno di ferie a giornata approvata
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
      -- senza PIN: del contesto solo giorni, regole e nomi
      'giro', CASE WHEN g.id IS NULL THEN NULL ELSE (to_jsonb(g) - 'prova_cassa') || jsonb_build_object('contesto',
                 (g.contesto - 'riposi' - 'giornoLibero' - 'chiavi' - 'lunediPrima') || jsonb_build_object('ridotto', true, 'persone',
                   (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', p->'id', 'nome', p->'nome')), '[]'::jsonb)
                      FROM jsonb_array_elements(g.contesto->'persone') p))) END,
      'modifiche', CASE WHEN g.id IS NULL THEN '[]'::jsonb ELSE (SELECT COALESCE(jsonb_agg(to_jsonb(m) ORDER BY m.data, m.employee_id), '[]'::jsonb)
                      FROM public.shift_giro_modifiche m WHERE m.giro_id = g.id) END,
      'ferie', (SELECT COALESCE(jsonb_agg(f - 'ore'), '[]'::jsonb) FROM jsonb_array_elements(v_ferie) f WHERE f->>'tipo' = 'giornata'),
      'ferie_entrate', v_tolti,
      -- i giorni ancora da pubblicare (in prova: tolti quelli gia' pubblicati per prova)
      'bozze', CASE WHEN g.id IS NULL THEN '[]'::jsonb ELSE to_jsonb(public.turni_giro_bozze(g.id)) END,
      'turni_piano', CASE WHEN g.id IS NULL OR g.stato IN ('alla_referente', 'all_azienda') THEN NULL ELSE public.turni_giro_turni_del_piano(g.plan_id) END
    );
  END LOOP;
  RETURN v_out;
END;
$fn$;

DROP FUNCTION IF EXISTS public.turni_giro_mia_guida(uuid);

COMMIT;

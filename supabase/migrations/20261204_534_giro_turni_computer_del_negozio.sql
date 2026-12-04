-- =====================================================================
-- Migrazione 534 — Giro del piano turni: «computer del negozio», non «telefono»
-- =====================================================================
-- Patrizio, 04/12/2026: in negozio le ragazze lavorano sul computer. Cambia solo il testo
-- dell'errore di turni_giro_negozio_dati (stessa funzione della 533, nient'altro).
-- Nessun dato toccato. NZ + Zago, mai Made.
-- =====================================================================

BEGIN;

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
REVOKE ALL ON FUNCTION public.turni_giro_negozio_dati() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.turni_giro_negozio_dati() TO authenticated, service_role;

COMMIT;

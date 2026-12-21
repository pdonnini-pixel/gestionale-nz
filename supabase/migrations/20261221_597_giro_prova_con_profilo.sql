-- =====================================================================
-- Migrazione 597 — Giro di prova del piano turni: la referente della prova con il suo profilo
-- =====================================================================
-- Patrizio, 18-21/12/2026: prova completa del giro su Barberino, lui fa l'HR e Lilian la
-- responsabile del negozio, e nessun altro deve ricevere mail o avvisi. Fino a oggi una prova
-- (migration 533) si faceva solo con un account di cassa del negozio piu' il PIN della referente
-- vera, e tutte le mail arrivavano a chi l'aveva mandata.
--
-- Da qui, nel giro di prova, chi lo manda puo' scegliere al posto dell'account di cassa il
-- profilo di una persona dell'elenco HR (organico_hr) diversa da lui: quella persona fa la
-- referente della prova con il suo profilo, senza PIN (come la strada della 581) e solo per
-- quel giro. Il giro resta una prova in tutto il resto: i turni veri non si toccano e
-- «Pubblica» non pubblica niente (533).
--
-- Funzioni nuove:
--   turni_giro_prova_profilo_ok(company, user)  il profilo si puo' scegliere per una prova
--   turni_giro_prova_mia(giro, employee)        sono io la referente di questa prova
--   turni_giro_prova_negozio(outlet)            la scheda con cui entro nella prova del negozio
--   turni_giro_nome_di(giro, employee)          il nome da scrivere nel giro (il mio, in prova)
-- Funzioni corrette sul testo vivo (con controllo che la sostituzione sia avvenuta):
--   turni_giro_invia, turni_giro_negozio_controllo, turni_giro_negozio_dati,
--   turni_giro_negozio_rinvia, turni_giro_negozio_pubblica, turni_giro_pin_guida
-- Riscritta: turni_giro_da_guardare (anche le prove di cui sono la referente, con 'prova').
--
-- Solo funzioni, nessun dato toccato. NZ + Zago, mai Made.
-- Rollback: 20261221_597_giro_prova_con_profilo_ROLLBACK.sql
-- =====================================================================

BEGIN;

-- Un profilo puo' fare la referente di una prova se e' nell'elenco HR dell'azienda, e' attivo,
-- non e' un accesso di cassa, dell'app, di sola lettura o di responsabile, e non e' chi manda.
CREATE OR REPLACE FUNCTION public.turni_giro_prova_profilo_ok(p_company uuid, p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT p_user IS NOT NULL AND p_user IS DISTINCT FROM auth.uid()
     AND EXISTS (SELECT 1 FROM public.organico_hr h JOIN public.user_profiles u ON u.id = h.user_id
                  WHERE h.user_id = p_user AND h.company_id = p_company AND u.company_id = p_company
                    AND u.is_active IS NOT FALSE
                    AND COALESCE(u.role::text, '') NOT IN ('operatore_cassa', 'dipendente', 'viewer', 'responsabile', ''));
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_prova_profilo_ok(uuid, uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.turni_giro_prova_profilo_ok(uuid, uuid) TO service_role;

-- Sono io (con il mio profilo, non con la cassa) la referente scelta per questa prova, e la scheda
-- con cui agisco e' la referente o la vice del negozio.
CREATE OR REPLACE FUNCTION public.turni_giro_prova_mia(p_giro uuid, p_employee uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT EXISTS (
    SELECT 1 FROM public.shift_giri g
      JOIN public.outlets o ON o.id = g.outlet_id
      JOIN public.user_profiles u ON u.id = auth.uid()
     WHERE g.id = p_giro AND g.prova AND g.prova_cassa = auth.uid()
       AND g.company_id = (SELECT public.get_my_company_id()) AND u.company_id = g.company_id
       AND u.is_active IS NOT FALSE
       AND COALESCE(u.role::text, '') NOT IN ('operatore_cassa', 'dipendente', 'viewer', 'responsabile', '')
       AND p_employee IS NOT NULL AND p_employee IN (o.referente_employee_id, o.vice_referente_employee_id));
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_prova_mia(uuid, uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.turni_giro_prova_mia(uuid, uuid) TO service_role;

-- La scheda con cui entro nella prova del negozio (la referente, se manca la vice), se nel negozio
-- c'e' una prova non ritirata di cui sono la referente con il mio profilo.
CREATE OR REPLACE FUNCTION public.turni_giro_prova_negozio(p_outlet uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT COALESCE(o.referente_employee_id, o.vice_referente_employee_id)
    FROM public.outlets o
    JOIN public.user_profiles u ON u.id = auth.uid()
   WHERE o.id = p_outlet AND o.company_id = (SELECT public.get_my_company_id()) AND u.company_id = o.company_id
     AND u.is_active IS NOT FALSE
     AND COALESCE(u.role::text, '') NOT IN ('operatore_cassa', 'dipendente', 'viewer', 'responsabile', '')
     AND EXISTS (SELECT 1 FROM public.shift_giri g WHERE g.outlet_id = o.id AND g.prova
                   AND g.prova_cassa = auth.uid() AND g.stato <> 'ritirato')
   LIMIT 1;
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_prova_negozio(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.turni_giro_prova_negozio(uuid) TO authenticated, service_role;

-- Il nome che resta nel giro: in una prova con il profilo, quello di chi fa la prova.
CREATE OR REPLACE FUNCTION public.turni_giro_nome_di(p_giro uuid, p_employee uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT CASE WHEN public.turni_giro_prova_mia(p_giro, p_employee)
              THEN (SELECT NULLIF(btrim(COALESCE(first_name, '') || ' ' || COALESCE(last_name, '')), '')
                      FROM public.user_profiles WHERE id = auth.uid())
              ELSE public.turni_giro_nome(p_employee) END;
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_nome_di(uuid, uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.turni_giro_nome_di(uuid, uuid) TO service_role;

-- Le correzioni sul testo vivo: ogni sostituzione deve trovare il suo pezzo, altrimenti si ferma tutto.
DO $do$
DECLARE
  d text; n text;
BEGIN
  -- 1. invia: per la prova anche un profilo dell'elenco HR
  d := pg_get_functiondef('public.turni_giro_invia(uuid, jsonb, text, boolean, uuid)'::regprocedure);
  n := replace(d, 'IF v_prova AND NOT EXISTS (SELECT 1 FROM public.user_outlet_access a',
                  'IF v_prova AND NOT public.turni_giro_prova_profilo_ok(p.company_id, p_prova_cassa) AND NOT EXISTS (SELECT 1 FROM public.user_outlet_access a');
  n := replace(n, '''Per la prova scegli l''''account di cassa del negozio con cui la fai.''',
                  '''Per la prova scegli l''''account di cassa del negozio o il profilo di chi fa la referente.''');
  IF n = d OR position('turni_giro_prova_profilo_ok' IN n) = 0 OR position('profilo di chi fa la referente' IN n) = 0 THEN
    RAISE EXCEPTION '597: turni_giro_invia non ha il testo atteso';
  END IF;
  EXECUTE n;

  -- 2. controllo: la referente della prova con il suo profilo non mette il PIN
  d := pg_get_functiondef('public.turni_giro_negozio_controllo(uuid, uuid, text)'::regprocedure);
  n := replace(d, '  IF v_outlet IS NOT NULL AND p_employee IS NOT NULL AND NOT COALESCE(v_prova, false)',
                  '  -- 597: la referente scelta per la prova, con il suo profilo, senza PIN' || chr(10)
                  || '  IF public.turni_giro_prova_mia(p_giro, p_employee) THEN RETURN NULL; END IF;' || chr(10)
                  || '  IF v_outlet IS NOT NULL AND p_employee IS NOT NULL AND NOT COALESCE(v_prova, false)');
  IF n = d THEN RAISE EXCEPTION '597: turni_giro_negozio_controllo non ha il testo atteso'; END IF;
  EXECUTE n;

  -- 3. dati della pagina «Turni del negozio»: anche per la referente della prova
  d := pg_get_functiondef('public.turni_giro_negozio_dati()'::regprocedure);
  n := replace(d, 'IF NOT v_cassa AND NOT EXISTS (SELECT 1 FROM public.outlets ou',
                  'IF NOT v_cassa AND NOT EXISTS (SELECT 1 FROM public.outlets ou WHERE ou.company_id = (SELECT public.get_my_company_id()) AND public.turni_giro_prova_negozio(ou.id) IS NOT NULL) AND NOT EXISTS (SELECT 1 FROM public.outlets ou');
  n := replace(n, 'OR (NOT v_cassa AND public.turni_giro_mia_guida(ou.id) IS NOT NULL))',
                  'OR (NOT v_cassa AND public.turni_giro_mia_guida(ou.id) IS NOT NULL) OR (NOT v_cassa AND public.turni_giro_prova_negozio(ou.id) IS NOT NULL))');
  n := replace(n, 'v_io := CASE WHEN v_cassa THEN NULL ELSE public.turni_giro_mia_guida(o.id) END;',
                  'v_io := CASE WHEN v_cassa THEN NULL ELSE COALESCE(public.turni_giro_mia_guida(o.id), public.turni_giro_prova_negozio(o.id)) END;');
  n := replace(n, 'AND (NOT x.prova OR (v_cassa AND x.prova_cassa = auth.uid()))',
                  'AND (x.prova_cassa = auth.uid() OR (NOT x.prova AND (v_cassa OR public.turni_giro_mia_guida(o.id) IS NOT NULL)))');
  IF (length(n) - length(d)) < 300 OR position('turni_giro_prova_negozio(o.id)' IN n) = 0
     OR position('x.prova_cassa = auth.uid() OR (NOT x.prova' IN n) = 0
     OR position('OR (NOT v_cassa AND public.turni_giro_prova_negozio(ou.id) IS NOT NULL))' IN n) = 0
     OR position('AND public.turni_giro_prova_negozio(ou.id) IS NOT NULL) AND NOT EXISTS' IN n) = 0 THEN
    RAISE EXCEPTION '597: turni_giro_negozio_dati non ha il testo atteso';
  END IF;
  EXECUTE n;

  -- 4. rinvio e pubblicazione: nel giro resta il nome di chi fa la prova
  d := pg_get_functiondef('public.turni_giro_negozio_rinvia(uuid, uuid, text, jsonb, jsonb, text)'::regprocedure);
  n := replace(d, 'rinviato_da_nome = public.turni_giro_nome(p_employee)', 'rinviato_da_nome = public.turni_giro_nome_di(p_giro, p_employee)');
  IF n = d THEN RAISE EXCEPTION '597: turni_giro_negozio_rinvia non ha il testo atteso'; END IF;
  EXECUTE n;

  d := pg_get_functiondef('public.turni_giro_negozio_pubblica(uuid, uuid, text, date, date)'::regprocedure);
  n := replace(d, 'v_nome := public.turni_giro_nome(p_employee);', 'v_nome := public.turni_giro_nome_di(p_giro, p_employee);');
  IF n = d THEN RAISE EXCEPTION '597: turni_giro_negozio_pubblica non ha il testo atteso'; END IF;
  EXECUTE n;

  -- 5. per l'HR, prima di mandare: i profili che possono fare la referente della prova
  d := pg_get_functiondef('public.turni_giro_pin_guida(uuid)'::regprocedure);
  n := replace(d, '''telefoni'', (SELECT COALESCE',
                  '''profili_prova'', (SELECT COALESCE(jsonb_agg(jsonb_build_object(''id'', u.id, ''email'', u.email, ''nome'', NULLIF(btrim(COALESCE(u.first_name, '''') || '' '' || COALESCE(u.last_name, '''')), '''')) ORDER BY u.first_name, u.last_name), ''[]''::jsonb)'
                  ' FROM public.organico_hr h JOIN public.user_profiles u ON u.id = h.user_id'
                  ' WHERE h.company_id = o.company_id AND public.turni_giro_prova_profilo_ok(o.company_id, u.id)),'
                  ' ''telefoni'', (SELECT COALESCE');
  IF n = d OR position('profili_prova' IN n) = 0 THEN RAISE EXCEPTION '597: turni_giro_pin_guida non ha il testo atteso'; END IF;
  EXECUTE n;
END;
$do$;

-- L'avviso all'accesso: anche le prove di cui sono la referente con il mio profilo (con 'prova').
CREATE OR REPLACE FUNCTION public.turni_giro_da_guardare()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $fn$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('outlet', o.name, 'mese', g.mese, 'stato', g.stato, 'prova', g.prova)
                            ORDER BY g.mese, o.name), '[]'::jsonb)
    FROM public.shift_giri g
    JOIN public.outlets o ON o.id = g.outlet_id
   WHERE g.company_id = (SELECT public.get_my_company_id())
     AND g.stato IN ('alla_referente', 'da_pubblicare')
     AND ((NOT g.prova AND public.turni_giro_mia_guida(g.outlet_id) IS NOT NULL)
       OR (g.prova AND public.turni_giro_prova_negozio(g.outlet_id) IS NOT NULL AND g.prova_cassa = auth.uid()));
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_da_guardare() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.turni_giro_da_guardare() TO authenticated, service_role;

COMMIT;

-- Verifica (NZ e Zago):
-- SELECT proname FROM pg_proc WHERE proname IN ('turni_giro_prova_profilo_ok','turni_giro_prova_mia','turni_giro_prova_negozio','turni_giro_nome_di'); -- 4 righe
-- SELECT position('turni_giro_prova_mia' IN pg_get_functiondef('public.turni_giro_negozio_controllo(uuid, uuid, text)'::regprocedure)) > 0; -- true

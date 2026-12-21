-- Rollback della migrazione 597: le funzioni tornano come dopo la 582. Solo funzioni, nessun dato.
-- Prima di eseguirlo, ritirare le prove aperte con un profilo al posto dell'account di cassa.
BEGIN;

DO $do$
DECLARE d text; n text;
BEGIN
  d := pg_get_functiondef('public.turni_giro_invia(uuid, jsonb, text, boolean, uuid)'::regprocedure);
  n := replace(d, 'IF v_prova AND NOT public.turni_giro_prova_profilo_ok(p.company_id, p_prova_cassa) AND NOT EXISTS (SELECT 1 FROM public.user_outlet_access a',
                  'IF v_prova AND NOT EXISTS (SELECT 1 FROM public.user_outlet_access a');
  n := replace(n, '''Per la prova scegli l''''account di cassa del negozio o il profilo di chi fa la referente.''',
                  '''Per la prova scegli l''''account di cassa del negozio con cui la fai.''');
  EXECUTE n;

  d := pg_get_functiondef('public.turni_giro_negozio_controllo(uuid, uuid, text)'::regprocedure);
  n := replace(d, '  -- 597: la referente scelta per la prova, con il suo profilo, senza PIN' || chr(10)
                  || '  IF public.turni_giro_prova_mia(p_giro, p_employee) THEN RETURN NULL; END IF;' || chr(10), '');
  EXECUTE n;

  d := pg_get_functiondef('public.turni_giro_negozio_dati()'::regprocedure);
  n := replace(d, 'IF NOT v_cassa AND NOT EXISTS (SELECT 1 FROM public.outlets ou WHERE ou.company_id = (SELECT public.get_my_company_id()) AND public.turni_giro_prova_negozio(ou.id) IS NOT NULL) AND NOT EXISTS (SELECT 1 FROM public.outlets ou',
                  'IF NOT v_cassa AND NOT EXISTS (SELECT 1 FROM public.outlets ou');
  n := replace(n, 'OR (NOT v_cassa AND public.turni_giro_mia_guida(ou.id) IS NOT NULL) OR (NOT v_cassa AND public.turni_giro_prova_negozio(ou.id) IS NOT NULL))',
                  'OR (NOT v_cassa AND public.turni_giro_mia_guida(ou.id) IS NOT NULL))');
  n := replace(n, 'v_io := CASE WHEN v_cassa THEN NULL ELSE COALESCE(public.turni_giro_mia_guida(o.id), public.turni_giro_prova_negozio(o.id)) END;',
                  'v_io := CASE WHEN v_cassa THEN NULL ELSE public.turni_giro_mia_guida(o.id) END;');
  n := replace(n, 'AND (x.prova_cassa = auth.uid() OR (NOT x.prova AND (v_cassa OR public.turni_giro_mia_guida(o.id) IS NOT NULL)))',
                  'AND (NOT x.prova OR (v_cassa AND x.prova_cassa = auth.uid()))');
  EXECUTE n;

  d := pg_get_functiondef('public.turni_giro_negozio_rinvia(uuid, uuid, text, jsonb, jsonb, text)'::regprocedure);
  EXECUTE replace(d, 'rinviato_da_nome = public.turni_giro_nome_di(p_giro, p_employee)', 'rinviato_da_nome = public.turni_giro_nome(p_employee)');

  d := pg_get_functiondef('public.turni_giro_negozio_pubblica(uuid, uuid, text, date, date)'::regprocedure);
  EXECUTE replace(d, 'v_nome := public.turni_giro_nome_di(p_giro, p_employee);', 'v_nome := public.turni_giro_nome(p_employee);');

  d := pg_get_functiondef('public.turni_giro_pin_guida(uuid)'::regprocedure);
  n := regexp_replace(d, '''profili_prova'', \(SELECT .*? WHERE h\.company_id = o\.company_id AND public\.turni_giro_prova_profilo_ok\(o\.company_id, u\.id\)\), ', '');
  EXECUTE n;
END;
$do$;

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

DROP FUNCTION IF EXISTS public.turni_giro_nome_di(uuid, uuid);
DROP FUNCTION IF EXISTS public.turni_giro_prova_negozio(uuid);
DROP FUNCTION IF EXISTS public.turni_giro_prova_mia(uuid, uuid);
DROP FUNCTION IF EXISTS public.turni_giro_prova_profilo_ok(uuid, uuid);

COMMIT;

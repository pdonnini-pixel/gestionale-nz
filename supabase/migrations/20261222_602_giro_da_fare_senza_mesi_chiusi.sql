-- 602 — Giro del piano turni: un mese chiuso non accende riga e pallino (Patrizio, 22/12/2026)
--
-- La prova di dicembre di Barberino restava «da decidere» nella riga gialla e nel pallino, ma
-- dicembre era chiuso dalle buste paga del 18/12 (turni_mese_chiuso) e nessuno poteva decidere.
-- turni_giro_da_fare() (601) ora salta i giri dei mesi chiusi, nei due elenchi. Il resto e' uguale.

CREATE OR REPLACE FUNCTION public.turni_giro_da_fare()
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT jsonb_build_object(
    'azienda', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('outlet', o.name, 'outlet_id', g.outlet_id, 'mese', g.mese, 'prova', g.prova,
                                          'rinviato_da', g.rinviato_da_nome, 'rinviato_il', g.rinviato_il)
                       ORDER BY g.rinviato_il, o.name)
        FROM public.shift_giri g
        JOIN public.outlets o ON o.id = g.outlet_id
       WHERE g.company_id = (SELECT public.get_my_company_id())
         AND g.stato = 'all_azienda'
         AND (SELECT public.turni_giro_azienda())
         AND (NOT g.prova OR g.inviato_da = (SELECT auth.uid()))
         AND NOT public.turni_mese_chiuso(g.company_id, g.mese)
    ), '[]'::jsonb),
    'referente', COALESCE((
      SELECT jsonb_agg(x) FROM jsonb_array_elements(COALESCE((SELECT public.turni_giro_da_guardare()), '[]'::jsonb)) x
       WHERE NOT public.turni_mese_chiuso((SELECT public.get_my_company_id()), (x->>'mese')::date)
    ), '[]'::jsonb) || COALESCE((
      SELECT jsonb_agg(jsonb_build_object('outlet', o.name, 'mese', g.mese, 'stato', g.stato, 'prova', g.prova)
                       ORDER BY g.mese, o.name)
        FROM public.shift_giri g
        JOIN public.outlets o ON o.id = g.outlet_id
       WHERE g.company_id = (SELECT public.get_my_company_id())
         AND g.stato IN ('alla_referente', 'da_pubblicare')
         AND COALESCE((SELECT public.get_my_role())::text, '') = 'operatore_cassa'
         AND EXISTS (SELECT 1 FROM public.user_outlet_access a WHERE a.outlet_id = g.outlet_id AND a.user_id = (SELECT auth.uid()))
         AND (NOT g.prova OR g.prova_cassa = (SELECT auth.uid()))
         AND NOT public.turni_mese_chiuso(g.company_id, g.mese)
    ), '[]'::jsonb)
  );
$function$;

REVOKE ALL ON FUNCTION public.turni_giro_da_fare() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.turni_giro_da_fare() TO authenticated, service_role;

-- ROLLBACK della 602: torna la funzione della 601.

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
    ), '[]'::jsonb),
    'referente', COALESCE((SELECT public.turni_giro_da_guardare()), '[]'::jsonb) || COALESCE((
      SELECT jsonb_agg(jsonb_build_object('outlet', o.name, 'mese', g.mese, 'stato', g.stato, 'prova', g.prova)
                       ORDER BY g.mese, o.name)
        FROM public.shift_giri g
        JOIN public.outlets o ON o.id = g.outlet_id
       WHERE g.company_id = (SELECT public.get_my_company_id())
         AND g.stato IN ('alla_referente', 'da_pubblicare')
         AND COALESCE((SELECT public.get_my_role())::text, '') = 'operatore_cassa'
         AND EXISTS (SELECT 1 FROM public.user_outlet_access a WHERE a.outlet_id = g.outlet_id AND a.user_id = (SELECT auth.uid()))
         AND (NOT g.prova OR g.prova_cassa = (SELECT auth.uid()))
    ), '[]'::jsonb)
  );
$function$;

REVOKE ALL ON FUNCTION public.turni_giro_da_fare() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.turni_giro_da_fare() TO authenticated, service_role;

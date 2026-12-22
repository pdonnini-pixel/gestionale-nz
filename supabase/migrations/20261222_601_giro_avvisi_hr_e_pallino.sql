-- 601 — Giro del piano turni: banner e pallino rosso anche per l'HR (Patrizio, 22/12/2026)
--
-- «Quando la referente lo rimanda all'HR deve succedere la stessa cosa: una mail, un banner
-- e una notifica sul pallino rosso della barra laterale.» Fino ad oggi l'HR riceveva solo la
-- mail; il banner c'era solo per la referente (turni_giro_da_guardare, 581) e il pallino per
-- nessuno.
--
-- turni_giro_da_fare() dice a chi e' entrato quali piani aspettano lui:
--   azienda   = giri rinviati (stato all_azienda) per chi e' nell'elenco HR (turni_giro_azienda);
--               una prova solo a chi l'ha mandata, come la mail (turni-giro-mail)
--   referente = quelli di turni_giro_da_guardare (profilo personale della referente o della
--               vice, prova con il profilo) piu' quelli dell'account di cassa del negozio
-- Solo lettura, nessuna tabella nuova. Sostituisce nulla: turni_giro_da_guardare resta.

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

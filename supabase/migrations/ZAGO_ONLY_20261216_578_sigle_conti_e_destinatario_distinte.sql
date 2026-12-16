-- 578 (solo Zago) — Sigle dei conti e destinatario delle distinte (Patrizio, 16/12/2026)
--
-- 1) Sigle: i conti attivi di Zago portano già il negozio (outlet_code ZAGO-FI /
--    ZAGO-FDM, dalla mail di Veronica del 17/11/2026). La sigla si ricava da lì:
--    FI per Firenze, FDM per Forte dei Marmi. Si scrive solo dove è vuota.
-- 2) «Le distinte di Zago vanno all'indirizzo gruppolavorogs@gmail.com e basta.»
--    Valore precedente di companies.settings.email_scadenzario:
--    'amministrazione@miamor-shop.it, newzago@vicolo.com' (vedi il ROLLBACK).

UPDATE public.bank_accounts
   SET sigla = CASE outlet_code WHEN 'ZAGO-FI' THEN 'FI' WHEN 'ZAGO-FDM' THEN 'FDM' END,
       updated_at = now()
 WHERE sigla IS NULL
   AND outlet_code IN ('ZAGO-FI', 'ZAGO-FDM');

UPDATE public.companies
   SET settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object('email_scadenzario', 'gruppolavorogs@gmail.com')
 WHERE name = 'Zago S.R.L.';

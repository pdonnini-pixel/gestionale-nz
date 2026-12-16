UPDATE public.bank_accounts SET sigla = NULL
 WHERE outlet_code IN ('ZAGO-FI', 'ZAGO-FDM') AND sigla IN ('FI', 'FDM');
UPDATE public.companies
   SET settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object('email_scadenzario', 'amministrazione@miamor-shop.it, newzago@vicolo.com')
 WHERE name = 'Zago S.R.L.';

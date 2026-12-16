-- Rollback 577: la colonna si toglie solo dopo un backup delle sigle scritte.
-- SELECT id, bank_name, sigla FROM public.bank_accounts WHERE sigla IS NOT NULL;
ALTER TABLE public.bank_accounts DROP COLUMN IF EXISTS sigla;

-- Rollback 566: toglie la colonna (la Prima Nota torna a caricare tutti i conti).
ALTER TABLE public.bank_accounts DROP COLUMN IF EXISTS escluso_prima_nota;

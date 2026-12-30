-- ROLLBACK della 651: un conto spento torna a mostrare l'ora dell'ultimo clic. NZ + Zago.
BEGIN;
DROP TRIGGER IF EXISTS trg_conto_fermo_tiene_la_data ON public.bank_accounts;
DROP FUNCTION IF EXISTS public.fn_conto_fermo_tiene_la_data();
COMMIT;

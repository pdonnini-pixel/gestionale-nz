-- ROLLBACK 581 — toglie il blocco dei conti esclusi e riporta fn_payroll_sync
-- a guardare anche i conti disattivati. La tabella bank_conti_esclusi resta
-- (contiene decisioni di Patrizio): si toglie a mano solo se richiesto.
BEGIN;
DROP TRIGGER IF EXISTS trg_bank_accounts_conto_escluso ON public.bank_accounts;
DROP TRIGGER IF EXISTS trg_acube_accounts_conto_escluso ON public.acube_accounts;
DROP FUNCTION IF EXISTS public.fn_conto_escluso_scarta();
DO $rb$
DECLARE
  d text := pg_get_functiondef('public.fn_payroll_sync(uuid)'::regprocedure);
  conto text := E'      AND NOT EXISTS (SELECT 1 FROM public.bank_accounts ba WHERE ba.id = b.bank_account_id AND ba.is_active = false) -- migration 581\n';
BEGIN
  IF position(conto IN d) > 0 THEN
    EXECUTE replace(d, conto, '');
  END IF;
END
$rb$;
COMMIT;

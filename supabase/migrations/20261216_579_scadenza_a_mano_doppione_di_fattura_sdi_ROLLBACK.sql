BEGIN;
DROP TRIGGER IF EXISTS trg_prevent_duplicate_payable_sdi ON public.payables;
DROP FUNCTION IF EXISTS public.fn_prevent_manual_dup_of_sdi_payable();
COMMIT;

-- Rollback della 610: toglie la protezione del piano scelto.
BEGIN;
DROP TRIGGER IF EXISTS trg_shift_plans_scelto_protetto ON public.shift_plans;
DROP FUNCTION IF EXISTS public.shift_plans_scelto_protetto();
COMMIT;

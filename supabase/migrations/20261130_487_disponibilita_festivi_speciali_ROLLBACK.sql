-- ROLLBACK 487: toglie le due colonne. Prima salvare chi le ha accese:
--   SELECT employee_id, festivi, giorni_speciali FROM public.employee_availability WHERE festivi OR giorni_speciali;
BEGIN;
ALTER TABLE public.employee_availability DROP COLUMN IF EXISTS giorni_speciali;
ALTER TABLE public.employee_availability DROP COLUMN IF EXISTS festivi;
COMMIT;

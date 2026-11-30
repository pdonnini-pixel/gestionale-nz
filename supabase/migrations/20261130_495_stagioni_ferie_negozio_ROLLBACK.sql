-- ROLLBACK 495. Prima salvare i periodi: SELECT * FROM public.outlet_ferie_stagioni;
BEGIN;
DROP TABLE IF EXISTS public.outlet_ferie_stagioni;
COMMIT;

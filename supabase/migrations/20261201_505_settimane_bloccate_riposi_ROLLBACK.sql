-- Rollback 505: toglie la colonna dei riposi dalla fotografia delle settimane bloccate.
-- Prima salvare: SELECT id, riposi FROM public.shift_settimane_bloccate;
BEGIN;
ALTER TABLE public.shift_settimane_bloccate DROP COLUMN IF EXISTS riposi;
COMMIT;

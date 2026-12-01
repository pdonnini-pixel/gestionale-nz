-- Rollback 501: toglie la tabella delle settimane bloccate. I blocchi tornano a vivere solo nel riepilogo del piano.
-- Prima del DROP salvare le righe: SELECT * FROM public.shift_settimane_bloccate;
BEGIN;
DROP TABLE IF EXISTS public.shift_settimane_bloccate;
COMMIT;

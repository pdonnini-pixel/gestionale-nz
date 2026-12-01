-- 505 · Settimane bloccate: anche i riposi (Patrizio, 01/12/2026).
--
-- Brugnato: settimana 30/11-6/12 bloccata con i riposi scelti a mano (shift_plan_weekend_off),
-- piano tolto e ricreato: i turni sono tornati, i riposi no, e Patrizio li ha dovuti rimettere.
-- La fotografia della 501 teneva turni e proposte di ferie, non i riposi. Qui la colonna per i
-- riposi: [{employee_id, data}]. Solo NZ e Zago. Additiva.
BEGIN;
ALTER TABLE public.shift_settimane_bloccate ADD COLUMN IF NOT EXISTS riposi jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.shift_settimane_bloccate DROP CONSTRAINT IF EXISTS shift_settimane_bloccate_riposi_array;
ALTER TABLE public.shift_settimane_bloccate ADD CONSTRAINT shift_settimane_bloccate_riposi_array CHECK (jsonb_typeof(riposi) = 'array');
COMMIT;

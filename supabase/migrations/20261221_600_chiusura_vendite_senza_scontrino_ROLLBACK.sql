-- ROLLBACK della 20261221_600. Prima del DROP salvare i valori:
--   SELECT id, outlet_id, closing_date, unreceipted_sales FROM public.outlet_daily_closings WHERE unreceipted_sales IS NOT NULL;
-- e chiedere conferma a Patrizio (regola NO DATA LOSS).
BEGIN;
ALTER TABLE public.outlet_daily_closings DROP CONSTRAINT IF EXISTS outlet_daily_closings_unreceipted_sales_pos;
ALTER TABLE public.outlet_daily_closings DROP COLUMN IF EXISTS unreceipted_sales;
COMMIT;

-- Rollback NZ_ONLY 574: rimette i 6.452,09 nella riga Fatture e 0 nei corrispettivi.
BEGIN;
UPDATE public.outlet_daily_closing_lines SET amount = 6452.09, updated_at = now()
 WHERE id = 'a65c7009-0276-4110-97bb-28e5a11b59bc';
UPDATE public.outlet_daily_closings SET total_receipts = 0, notes = NULL
 WHERE id = 'e294081e-a0a9-4f50-83af-b2580cd7da62';
COMMIT;

-- =====================================================================
-- ROLLBACK della ZAGO_ONLY 568 — chiusure di novembre 2026 di Zago Firenze
-- ATTENZIONE: DISTRUTTIVO su dati vivi. Solo su richiesta esplicita di
-- Patrizio e dopo un SELECT di backup (REGOLA NO DATA LOSS).
-- Tocca solo le chiusure con closed_by_name = 'ricostruzione da registro e banca'.
-- daily_revenue (registro corrispettivi) non viene toccato.
-- =====================================================================
-- BACKUP:
-- SELECT * FROM outlet_daily_closings WHERE closed_by_name = 'ricostruzione da registro e banca';
-- SELECT l.* FROM outlet_daily_closing_lines l JOIN outlet_daily_closings c ON c.id = l.closing_id
--  WHERE c.closed_by_name = 'ricostruzione da registro e banca';
-- SELECT m.* FROM closing_bank_matches m JOIN outlet_daily_closings c ON c.id = m.closing_id
--  WHERE c.closed_by_name = 'ricostruzione da registro e banca';

BEGIN;
WITH ric AS (SELECT id FROM public.outlet_daily_closings
              WHERE closed_by_name = 'ricostruzione da registro e banca'
                AND closing_date BETWEEN '2026-11-01' AND '2026-11-30')
UPDATE public.bank_transactions SET is_reconciled = false, reconciled_at = NULL
 WHERE id IN (SELECT bank_transaction_id FROM public.closing_bank_matches WHERE closing_id IN (SELECT id FROM ric));
DELETE FROM public.closing_bank_matches WHERE closing_id IN (SELECT id FROM public.outlet_daily_closings
  WHERE closed_by_name = 'ricostruzione da registro e banca' AND closing_date BETWEEN '2026-11-01' AND '2026-11-30');
DELETE FROM public.outlet_daily_closing_lines WHERE closing_id IN (SELECT id FROM public.outlet_daily_closings
  WHERE closed_by_name = 'ricostruzione da registro e banca' AND closing_date BETWEEN '2026-11-01' AND '2026-11-30');
DELETE FROM public.outlet_daily_closings
 WHERE closed_by_name = 'ricostruzione da registro e banca' AND closing_date BETWEEN '2026-11-01' AND '2026-11-30';
COMMIT;

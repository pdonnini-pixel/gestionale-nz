-- ROLLBACK della ZAGO_ONLY 570. Distruttivo: prima un backup (SELECT) delle
-- righe e la conferma di Patrizio (regola NO DATA LOSS).
BEGIN;
UPDATE public.bank_transactions SET is_reconciled = false, reconciled_at = NULL
 WHERE id IN (SELECT m.bank_transaction_id FROM public.closing_bank_matches m
                JOIN public.outlet_daily_closings c ON c.id = m.closing_id
                JOIN public.outlets o ON o.id = c.outlet_id AND o.name = 'Zago Forte dei Marmi'
               WHERE c.closed_by_name = 'ricostruzione da registro e banca' AND c.closing_date BETWEEN '2026-11-01' AND '2026-11-30');
DELETE FROM public.closing_bank_matches m USING public.outlet_daily_closings c, public.outlets o
 WHERE m.closing_id = c.id AND o.id = c.outlet_id AND o.name = 'Zago Forte dei Marmi'
   AND c.closed_by_name = 'ricostruzione da registro e banca' AND c.closing_date BETWEEN '2026-11-01' AND '2026-11-30';
DELETE FROM public.outlet_daily_closing_deposits d USING public.outlet_daily_closings c, public.outlets o
 WHERE d.closing_id = c.id AND o.id = c.outlet_id AND o.name = 'Zago Forte dei Marmi'
   AND c.closed_by_name = 'ricostruzione da registro e banca' AND c.closing_date BETWEEN '2026-11-01' AND '2026-11-30';
DELETE FROM public.outlet_daily_closing_lines l USING public.outlet_daily_closings c, public.outlets o
 WHERE l.closing_id = c.id AND o.id = c.outlet_id AND o.name = 'Zago Forte dei Marmi'
   AND c.closed_by_name = 'ricostruzione da registro e banca' AND c.closing_date BETWEEN '2026-11-01' AND '2026-11-30';
DELETE FROM public.outlet_daily_closings c USING public.outlets o
 WHERE o.id = c.outlet_id AND o.name = 'Zago Forte dei Marmi'
   AND c.closed_by_name = 'ricostruzione da registro e banca' AND c.closing_date BETWEEN '2026-11-01' AND '2026-11-30';
DELETE FROM public.daily_revenue d USING public.outlets o
 WHERE o.id = d.outlet_id AND o.name = 'Zago Forte dei Marmi' AND d.date BETWEEN '2026-11-01' AND '2026-11-30'
   AND d.notes = 'Registro corrispettivi novembre 2026 (studio, caricato 2026-12-11)';
COMMIT;

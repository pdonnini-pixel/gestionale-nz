-- =====================================================================
-- ROLLBACK NZ_ONLY 486 — rimette l'aggancio DST ITALIA / POS di Figline
-- =====================================================================
-- Attenzione: rimette un collegamento che il 30/11/2026 Patrizio ha deciso
-- essere sbagliato, e richiude come pagata una fattura che non è stata pagata.
-- Serve solo se la 486 si rivela un errore mio.
-- =====================================================================

BEGIN;

SELECT public.riammetti_coppia(
  '02ce1645-0db1-46e7-8ff8-2e07de6a30a5',
  'e1b50550-a88a-4388-8c06-2db1ca1814d7'
);

UPDATE public.payables
   SET amount_paid = 231.80,
       payment_date = DATE '2026-11-20',
       status = 'pagato',
       bank_transaction_id = '02ce1645-0db1-46e7-8ff8-2e07de6a30a5',
       updated_at = now(),
       notes = regexp_replace(COALESCE(notes, ''), ' \| 30/11/2026: il giro notturno del 26/11[^|]*', '')
 WHERE id = 'e1b50550-a88a-4388-8c06-2db1ca1814d7'
   AND bank_transaction_id IS NULL;

UPDATE public.bank_transactions
   SET is_reconciled = true,
       reconciled_at = now(),
       reconciled_invoice_id = 'e1b50550-a88a-4388-8c06-2db1ca1814d7'
 WHERE id = '02ce1645-0db1-46e7-8ff8-2e07de6a30a5'
   AND reconciled_invoice_id IS NULL;

UPDATE public.reconciliation_log
   SET status = 'applied',
       notes = regexp_replace(COALESCE(notes, ''), ' \| 30/11/2026: annullato al controllo settimanale[^|]*', '')
 WHERE payable_id = 'e1b50550-a88a-4388-8c06-2db1ca1814d7'
   AND bank_transaction_id = '02ce1645-0db1-46e7-8ff8-2e07de6a30a5'
   AND status = 'rejected'
   AND notes LIKE '%30/11/2026: annullato al controllo settimanale%';

COMMIT;

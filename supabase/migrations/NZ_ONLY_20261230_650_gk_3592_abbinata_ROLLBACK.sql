-- Rollback 650: la 3592 torna aperta e il movimento libero. La riga di log resta, annullata.
-- Va eseguito prima il rollback della 649, altrimenti il giro delle 05:45 la riabbina.
BEGIN;

UPDATE public.payables SET amount_paid = 0, payment_date = NULL, bank_transaction_id = NULL,
       status = 'scaduto'::public.payable_status, updated_at = now()
WHERE id = '287b35a0-8a64-4f3c-be5d-a33baa75cdaa'
  AND bank_transaction_id = '00a47b34-982a-4424-bf78-63a002124551';

UPDATE public.bank_transactions SET is_reconciled = false, reconciled_at = NULL, reconciled_invoice_id = NULL
WHERE id = '00a47b34-982a-4424-bf78-63a002124551'
  AND reconciled_invoice_id = '287b35a0-8a64-4f3c-be5d-a33baa75cdaa';

UPDATE public.reconciliation_log SET status = 'superseded', notes = concat_ws(' | ', notes, 'annullata dal rollback 650')
WHERE bank_transaction_id = '00a47b34-982a-4424-bf78-63a002124551'
  AND payable_id = '287b35a0-8a64-4f3c-be5d-a33baa75cdaa' AND status = 'applied';

COMMIT;

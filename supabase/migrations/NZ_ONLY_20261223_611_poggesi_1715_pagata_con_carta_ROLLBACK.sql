-- Rollback 611: rimette la fattura e la riga della carta com'erano nel backup.
-- Il registro (document_corrections, payable_actions) resta; il backup non si cancella.
BEGIN;
UPDATE public.payables p SET
  payment_date = (b.riga->>'payment_date')::date,
  payment_method = (b.riga->>'payment_method')::public.payment_method,
  bank_transaction_id = NULL,
  is_provisional_paid = (b.riga->>'is_provisional_paid')::boolean,
  notes = b.riga->>'notes'
FROM public._bkp_611_poggesi_1715 b
WHERE b.tabella = 'payables' AND b.id = p.id;
UPDATE public.card_transactions c SET payable_id = NULL
FROM public._bkp_611_poggesi_1715 b
WHERE b.tabella = 'card_transactions' AND b.id = c.id;
UPDATE public.reconciliation_log SET status = 'rejected', notes = COALESCE(notes, '') || ' | annullata dal rollback 611'
WHERE payable_id = 'aad919c9-2a11-4faa-9f65-1e27f7ff3561' AND status = 'applied' AND notes LIKE '%(migration 611)%';
COMMIT;

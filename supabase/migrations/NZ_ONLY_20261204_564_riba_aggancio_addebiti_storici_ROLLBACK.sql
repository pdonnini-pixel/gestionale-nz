-- ROLLBACK della NZ_ONLY 564: riporta le rate com'erano prima dell'aggancio del 04/12/2026.
BEGIN;
UPDATE public.payables p
   SET bank_transaction_id = b.bank_transaction_id,
       closed_manually     = b.closed_manually,
       manual_close_reason = b.manual_close_reason,
       is_provisional_paid = b.is_provisional_paid,
       notes               = b.notes
  FROM public._bkp_riba_aggancio_payables_20261204 b
 WHERE b.id = p.id;
UPDATE public.reconciliation_log
   SET status = 'rejected', notes = notes || ' | rollback 564'
 WHERE notes LIKE 'aggancio 04/12/2026 dalle distinte RiBa%' AND status = 'applied';
UPDATE public.bank_transactions bt
   SET reconciled_invoice_id = b.reconciled_invoice_id
  FROM public._bkp_riba_aggancio_bt_20261204 b
 WHERE b.id = bt.id;
COMMIT;

-- Rollback della NZ_ONLY 566: rimette le rate del terzo giro come erano.
BEGIN;
UPDATE public.payables p
   SET bank_transaction_id = b.bank_transaction_id,
       closed_manually = b.closed_manually,
       is_provisional_paid = b.is_provisional_paid,
       notes = b.notes
  FROM public._bkp_riba_aggancio_payables_20261204 b
 WHERE p.id = b.id
   AND p.id IN (SELECT unnest(payable_ids) FROM public._bkp_riba_aggancio_terzo_20261204
                 WHERE esito LIKE 'applicato%');
UPDATE public.reconciliation_log SET status = 'reverted'
 WHERE notes LIKE 'aggancio 04/12/2026 dalle distinte RiBa%'
   AND (notes LIKE '%terzo giro%' OR notes LIKE '%rata citata nella causale%');
COMMIT;

-- Rollback 648: la 322 torna aperta, la riga della carta libera, il registro resta.
BEGIN;
UPDATE public.suppliers SET insegne = NULL WHERE partita_iva = '08458290726' AND insegne = ARRAY['Arketicom'];
UPDATE public.card_transactions SET payable_id = NULL
WHERE id = 'e78f58d1-1de7-46ff-93fb-47d2cda4e5a1' AND payable_id = 'd1ac70cc-82f5-4710-8fb3-eff4b411e1bd';
UPDATE public.reconciliation_log SET status = 'superseded', notes = concat_ws(' | ', notes, 'annullata dal rollback 648')
WHERE payable_id = 'd1ac70cc-82f5-4710-8fb3-eff4b411e1bd' AND status = 'applied';
UPDATE public.payables p SET
  status = (b.riga->>'status')::public.payable_status,
  amount_paid = (b.riga->>'amount_paid')::numeric,
  payment_date = (b.riga->>'payment_date')::date,
  payment_method = (b.riga->>'payment_method')::public.payment_method,
  is_provisional_paid = (b.riga->>'is_provisional_paid')::boolean,
  bank_transaction_id = (b.riga->>'bank_transaction_id')::uuid,
  notes = b.riga->>'notes'
FROM public._bkp_646_bros b WHERE b.tabella = 'payables' AND b.id = p.id;
COMMIT;

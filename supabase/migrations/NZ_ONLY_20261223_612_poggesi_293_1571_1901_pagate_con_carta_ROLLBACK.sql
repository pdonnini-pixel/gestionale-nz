-- Rollback 612: fatture, righe della carta e movimenti tornano com'erano nel backup.
-- Il registro (document_corrections, payable_actions) resta; il backup non si cancella.
--
-- PRIMA DI QUESTO ROLLBACK: eseguire il rollback della NZ_ONLY_20261227_616 (toglie
-- l'insegna «Ferramenta Soldi» dal fornitore). Altrimenti la notte dopo
-- rerun_insegne_reconciliation() richiude da sola le fatture che questo rollback ha
-- riaperto, perche' le spese tornano libere e l'insegna le fa ritrovare (rilievo del
-- revisore del database, 28/12/2026).
BEGIN;
UPDATE public.payables p SET
  payment_date = (b.riga->>'payment_date')::date,
  payment_method = (b.riga->>'payment_method')::public.payment_method,
  bank_transaction_id = NULL,
  is_provisional_paid = (b.riga->>'is_provisional_paid')::boolean,
  notes = b.riga->>'notes'
FROM public._bkp_612_poggesi b WHERE b.tabella = 'payables' AND b.id = p.id;
UPDATE public.card_transactions c SET payable_id = NULL
FROM public._bkp_612_poggesi b WHERE b.tabella = 'card_transactions' AND b.id = c.id;
UPDATE public.bank_transactions t SET
  is_reconciled = (b.riga->>'is_reconciled')::boolean,
  reconciled_at = (b.riga->>'reconciled_at')::timestamptz,
  reconciled_invoice_id = NULL,
  note = b.riga->>'note'
FROM public._bkp_612_poggesi b WHERE b.tabella = 'bank_transactions' AND b.id = t.id;
UPDATE public.reconciliation_log SET status = 'rejected', notes = notes || ' | annullata dal rollback 612'
WHERE status = 'applied' AND notes = 'fattura pagata con la carta (migration 612)';
COMMIT;

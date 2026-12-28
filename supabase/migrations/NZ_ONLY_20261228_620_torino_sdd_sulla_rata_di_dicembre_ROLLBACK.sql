-- ROLLBACK di NZ_ONLY_20261228_620_torino_sdd_sulla_rata_di_dicembre.sql — solo NZ.
--
-- Rimette le tre rate, il movimento e le righe di log come stavano nel backup, cioe'
-- con l'SDD del 21/12/2026 di nuovo sulla rata del 20/01/2027 e quella del 20/12
-- «pagata provvisoria» senza movimento. Il backup non si cancella. La 620 non scrive in
-- payable_actions ne' in document_corrections, quindi qui non c'e' niente da disfare li'.
--
-- Si ferma senza toccare niente se il backup non c'e' o se le righe non sono nello
-- stato che la 620 ha lasciato: cosi' non sovrascrive una correzione fatta a mano dopo.
--
-- Il motore non rifa' da solo l'aggancio sbagliato: il movimento resta riconciliato in
-- tutti e due i casi, quindi non e' fra i candidati. Con 617, 618 e 619 attive, se un
-- giorno lo si liberasse il motore sceglierebbe comunque la rata del 20/12.

BEGIN;

DO $$
DECLARE
  v_n integer;
BEGIN
  IF to_regclass('public._bkp_torino_620_20261228') IS NULL
     OR to_regclass('public._bkp_torino_620_log_20261228') IS NULL
     OR to_regclass('public._bkp_torino_620_mov_20261228') IS NULL THEN
    RAISE EXCEPTION 'Manca il backup della 620: non si torna indietro alla cieca';
  END IF;

  SELECT count(*) INTO v_n FROM public._bkp_torino_620_20261228;
  IF v_n <> 3 THEN
    RAISE EXCEPTION 'Attese 3 rate nel backup, trovate %', v_n;
  END IF;

  SELECT count(*) INTO v_n FROM public.payables
   WHERE id = '98fe5b54-b317-4b4c-93ed-6224054dfdc4'
     AND bank_transaction_id = 'fcfbe906-948f-41da-b240-5ac90a5409c4'
     AND status = 'pagato'
     AND amount_paid = 451.82
     AND payment_date = DATE '2026-12-21'
     AND COALESCE(is_provisional_paid, false) = false
     AND COALESCE(closed_manually, false) = false;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'La rata del 20/12 non e'' come l''ha lasciata la 620: qualcuno l''ha toccata dopo';
  END IF;

  SELECT count(*) INTO v_n FROM public.payables
   WHERE id = 'de3af084-f04f-4f1f-a670-83a09329ad70'
     AND bank_transaction_id IS NULL
     AND status = 'da_pagare'
     AND COALESCE(amount_paid, 0) = 0
     AND payment_date IS NULL
     AND COALESCE(closed_manually, false) = false;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'La rata del 20/01/2027 non e'' come l''ha lasciata la 620: qualcuno l''ha toccata dopo. '
                    'Verso il 20/01 la richiude in via provvisoria fn_cash_card_provisional_close: da li'' in poi '
                    'questo rollback si ferma, ed e'' giusto cosi''.';
  END IF;

  SELECT count(*) INTO v_n FROM public.bank_transactions
   WHERE id = 'fcfbe906-948f-41da-b240-5ac90a5409c4'
     AND reconciled_invoice_id = '98fe5b54-b317-4b4c-93ed-6224054dfdc4';
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'Il movimento del 21/12 non punta piu'' alla rata del 20/12: qualcuno l''ha toccato dopo';
  END IF;

  SELECT count(*) INTO v_n FROM public.reconciliation_log
   WHERE id = 'da9a31f8-8f7e-4400-8cd6-de61db4667e0' AND status = 'rejected';
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'La riga di log dell''aggancio tolto non e'' piu'' rejected';
  END IF;

  SELECT count(*) INTO v_n FROM public.reconciliation_log
   WHERE id = '176fc201-86fa-48b7-b0e4-d6f968adbabd' AND status = 'applied';
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'La riga di log della coppia giusta non e'' piu'' applied';
  END IF;
END $$;

-- Le tre rate tornano come nel backup
UPDATE public.payables p SET
  status              = b.status,
  amount_paid         = b.amount_paid,
  payment_date        = b.payment_date,
  payment_method      = b.payment_method,
  is_provisional_paid = b.is_provisional_paid,
  closed_manually     = b.closed_manually,
  manual_close_reason = b.manual_close_reason,
  bank_transaction_id = b.bank_transaction_id,
  notes               = b.notes
FROM public._bkp_torino_620_20261228 b
WHERE p.id = b.id;

-- Le righe di log tornano come nel backup
-- Solo le due righe che la 620 ha cambiato. La terza del backup (af29aec5, una vecchia
-- proposta su un F24 del 16/12, gia' 'superseded' e mai toccata dalla 620) resta com'e'.
UPDATE public.reconciliation_log l SET
  status         = b.status,
  applied_amount = b.applied_amount,
  confirmed_at   = b.confirmed_at,
  notes          = b.notes
FROM public._bkp_torino_620_log_20261228 b
WHERE l.id = b.id
  AND b.id IN ('da9a31f8-8f7e-4400-8cd6-de61db4667e0',
               '176fc201-86fa-48b7-b0e4-d6f968adbabd');

-- Il movimento: si rimette solo quello che la 620 ha cambiato. `note` e `reconciled_at`
-- non si toccano, altrimenti una nota scritta a mano dopo il 28/12 andrebbe persa.
UPDATE public.bank_transactions t SET
  is_reconciled         = b.is_reconciled,
  reconciled_invoice_id = b.reconciled_invoice_id
FROM public._bkp_torino_620_mov_20261228 b
WHERE t.id = b.id;

COMMIT;

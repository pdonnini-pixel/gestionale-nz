-- ROLLBACK di NZ_ONLY_20261221_596_vaimo_aggancio_sulla_fattura_di_dicembre.sql — solo NZ.
--
-- Rimette l'aggancio del POS del 09/12/2026 sulla 71c43 del 27/03 e riporta la
-- 71c217 a scadenza aperta, leggendo ogni campo dai backup della 596. Si ferma
-- senza scrivere niente se i backup non ci sono o se nel frattempo qualcuno ha
-- toccato quelle righe: sovrascrivere un pagamento arrivato dopo sarebbe perdere
-- dati.
--
-- Da usare solo per tornare indietro davvero: lo stato che ripristina e' quello
-- sbagliato, con il POS di dicembre attribuito a una fattura di marzo.

BEGIN;

DO $$
DECLARE
  v_n integer;
BEGIN
  IF to_regclass('public._bkp_vaimo_596_20261221') IS NULL
     OR to_regclass('public._bkp_vaimo_596_log_20261221') IS NULL
     OR to_regclass('public._bkp_vaimo_596_mov_20261221') IS NULL THEN
    RAISE EXCEPTION 'Backup della 596 mancanti: rollback non eseguibile';
  END IF;

  SELECT count(*) INTO v_n FROM public._bkp_vaimo_596_20261221;
  IF v_n <> 2 THEN
    RAISE EXCEPTION 'Nel backup delle scadenze ci sono % righe invece di 2', v_n;
  END IF;
  SELECT count(*) INTO v_n FROM public._bkp_vaimo_596_log_20261221;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'Nel backup del log ci sono % righe invece di 1', v_n;
  END IF;
  SELECT count(*) INTO v_n FROM public._bkp_vaimo_596_mov_20261221;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'Nel backup del movimento ci sono % righe invece di 1', v_n;
  END IF;

  -- le righe devono essere ancora come le ha lasciate la 596
  SELECT count(*) INTO v_n FROM public.payables
   WHERE id = '9a2651d2-c146-4fb2-8a42-c313f94ef25c'
     AND bank_transaction_id = '1f447771-002f-45d5-9fba-3d1fd0b3110c'
     AND amount_paid = 12.20;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'La 71c217 non e'' piu'' come l''ha lasciata la 596: rollback fermato';
  END IF;

  SELECT count(*) INTO v_n FROM public.payables
   WHERE id = '24c7175b-d7b2-4171-bdb6-04a6d44baf22'
     AND bank_transaction_id IS NULL;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'La 71c43 non e'' piu'' senza aggancio: rollback fermato';
  END IF;

  SELECT count(*) INTO v_n FROM public.reconciliation_log
   WHERE id = '400c6a7b-910c-49fe-855a-0fb399a058c9' AND status = 'rejected';
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'La riga di log della 596 non e'' piu'' rejected: rollback fermato';
  END IF;
END $$;

-- 1. Via la riga di log scritta dalla 596 (solo quella)
DELETE FROM public.reconciliation_log l
 WHERE l.bank_transaction_id = '1f447771-002f-45d5-9fba-3d1fd0b3110c'
   AND l.payable_id = '9a2651d2-c146-4fb2-8a42-c313f94ef25c'
   AND l.match_type = 'manual'
   AND l.notes LIKE 'migration 596:%';

-- 2. La riga di log dell'aggancio vecchio torna come stava
UPDATE public.reconciliation_log l
   SET status = b.status,
       notes  = b.notes
  FROM public._bkp_vaimo_596_log_20261221 b
 WHERE l.id = b.id;

-- 3. Le due scadenze tornano come stavano
UPDATE public.payables p
   SET bank_transaction_id = b.bank_transaction_id,
       amount_paid         = b.amount_paid,
       payment_date        = b.payment_date,
       status              = b.status,
       previous_status     = b.previous_status,
       is_provisional_paid = b.is_provisional_paid,
       provisional_paid_at = b.provisional_paid_at,
       closed_manually     = b.closed_manually,
       manual_close_reason = b.manual_close_reason,
       notes               = b.notes
  FROM public._bkp_vaimo_596_20261221 b
 WHERE p.id = b.id;

-- 4. Il movimento torna allo stato di prima
UPDATE public.bank_transactions t
   SET is_reconciled = b.is_reconciled,
       reconciled_at = b.reconciled_at,
       reconciled_invoice_id = b.reconciled_invoice_id
  FROM public._bkp_vaimo_596_mov_20261221 b
 WHERE t.id = b.id;

COMMIT;

-- Nota: le tabelle di backup non si cancellano qui. Si tolgono a mano, con
-- conferma di Patrizio, quando la correzione e' considerata chiusa.

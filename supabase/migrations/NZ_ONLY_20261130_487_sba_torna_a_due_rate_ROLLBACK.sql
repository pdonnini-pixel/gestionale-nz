-- =============================================================================
-- ROLLBACK di NZ_ONLY_20261130_487_sba_torna_a_due_rate (solo NZ)
-- Riporta le scadenze S.B.A. e la scheda fornitore allo stato del 30/11/2026,
-- cioe' rata unica intera con le seconde meta' annullate.
-- =============================================================================
-- Attenzione a cosa si sta facendo: questo rimette la rata unica, che la distinta
-- MPS 139611727 del 27/11/2026 smentisce (la banca ha addebitato le meta').
-- Serve solo se la 487 si e' rivelata un errore mio, non per «tornare come prima».
--
-- Solo UPDATE dai backup, nessun DELETE. Le righe di payable_actions restano:
-- sono storia. La guardia ferma tutto se nel frattempo una scadenza e' stata
-- agganciata a un movimento della banca.
--
-- ORDINE (rilievo del revisore-codice): se serve disfare anche la 488, si esegue
-- PRIMA il rollback della 488 e POI questo. Questo file NON tocca la 1128FV2026
-- (la riga la esclude), proprio perche' il backup la contiene a rata unica da
-- 5.228,55: rimettercela mentre la seconda rata creata dalla 488 e' ancora attiva
-- raddoppierebbe il debito verso S.B.A.
-- =============================================================================

BEGIN;

DO $$
DECLARE v_mov int; v_bkp int;
BEGIN
  SELECT count(*) INTO v_bkp FROM public._bkp_sba_due_rate_20261130;
  IF v_bkp = 0 THEN
    RAISE EXCEPTION 'Rollback S.B.A. 487: backup _bkp_sba_due_rate_20261130 vuoto o assente';
  END IF;

  SELECT count(*) INTO v_mov
    FROM public.payables p
    JOIN public._bkp_sba_due_rate_20261130 b ON b.id = p.id
   WHERE p.bank_transaction_id IS NOT NULL;
  IF v_mov <> 0 THEN
    RAISE EXCEPTION 'Rollback S.B.A. 487: % scadenze hanno un movimento della banca, ripristino fermato', v_mov;
  END IF;
END $$;

UPDATE public.payables p
   SET gross_amount = b.gross_amount,
       net_amount = b.net_amount,
       vat_amount = b.vat_amount,
       due_date = b.due_date,
       original_due_date = b.original_due_date,
       installment_total = b.installment_total,
       status = b.status,
       previous_status = b.previous_status,
       amount_paid = b.amount_paid,
       payment_date = b.payment_date,
       is_provisional_paid = b.is_provisional_paid,
       provisional_paid_at = b.provisional_paid_at,
       notes = b.notes,
       updated_at = now()
  FROM public._bkp_sba_due_rate_20261130 b
 WHERE p.id = b.id
   AND b.invoice_number <> '1128FV2026';  -- la divide/riunisce il rollback della 488

INSERT INTO public.payable_actions (payable_id, action_type, amount, note, performed_at)
SELECT b.id, 'ricalcolo_piano', b.gross_amount,
       'S.B.A. ' || b.invoice_number || ': ripristino dello stato del 30/11/2026 (rollback 487)', now()
  FROM public._bkp_sba_due_rate_20261130 b
 WHERE b.invoice_number <> '1128FV2026';

UPDATE public.suppliers s
   SET numero_rate = b.numero_rate,
       prima_scadenza_gg = b.prima_scadenza_gg,
       payment_base = b.payment_base,
       payment_terms = b.payment_terms,
       default_payment_terms = b.default_payment_terms
  FROM public._bkp_sba_scheda_20261130 b
 WHERE s.id = b.id;

COMMIT;

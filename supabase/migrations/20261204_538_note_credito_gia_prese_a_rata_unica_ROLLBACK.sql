-- =============================================================================
-- ROLLBACK della 20261204_538 — le note tornano a rata unica
-- Rimette le righe come stavano (dal backup) e toglie SOLO le rate create da
-- questa migration (quelle con la sua nota), e solo se nessuna di loro e' stata
-- nel frattempo impegnata. Le note scritte nei dati dicono «migration 528», che
-- e' il numero con cui l'andata e' stata applicata sui tenant: vedi la nota in
-- testa al file dell'andata.
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_tolte int;  v_rimesse int;
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.payables p
     JOIN public._bkp_note_credito_rate_20261204 b ON b.electronic_invoice_id = p.electronic_invoice_id
     WHERE (p.bank_transaction_id IS NOT NULL
            OR coalesce(p.closed_manually, false)
            OR coalesce(p.amount_paid, 0) <> 0
            OR EXISTS (SELECT 1 FROM public.riba_distinta_lines rl WHERE p.id = ANY (rl.matched_payable_ids))
            OR EXISTS (SELECT 1 FROM public.payable_credit_note_links cl
                        WHERE cl.credit_note_payable_id = p.id AND cl.status = 'applied'))) THEN
    RAISE EXCEPTION 'ROLLBACK 538: una delle rate e'' gia'' impegnata, fermarsi e guardarla';
  END IF;

  -- Si cancellano SOLO le rate nate con questa migration, riconoscibili dalla nota
  -- che lascia: altrimenti si porterebbero via righe piu' vecchie (per esempio una
  -- rata annullata sulla stessa fattura, che il filtro dell'andata non contava) o
  -- rate arrivate dopo da un nuovo invio dello SDI.
  DELETE FROM public.payables p
   USING public._bkp_note_credito_rate_20261204 b
   WHERE p.electronic_invoice_id = b.electronic_invoice_id
     AND p.id <> b.id
     AND p.notes LIKE '%ripresa dal documento (migration 528)%';
  GET DIAGNOSTICS v_tolte = ROW_COUNT;

  -- Se e' rimasta qualche altra riga sulla stessa fattura, non e' roba nostra: lo
  -- si dice e non la si tocca.
  IF EXISTS (SELECT 1 FROM public.payables p
               JOIN public._bkp_note_credito_rate_20261204 b USING (electronic_invoice_id)
              WHERE p.id <> b.id) THEN
    RAISE NOTICE 'ROLLBACK 538: restano righe sulla stessa fattura che la migration non ha creato: '
                 'vanno guardate a mano, non le tocco';
  END IF;

  UPDATE public.payables p
     SET gross_amount = b.gross_amount, net_amount = b.net_amount, vat_amount = b.vat_amount,
         amount_remaining = b.amount_remaining, due_date = b.due_date,
         original_due_date = b.original_due_date,
         installment_number = b.installment_number, installment_total = b.installment_total,
         notes = b.notes, updated_at = now()
    FROM public._bkp_note_credito_rate_20261204 b
   WHERE b.id = p.id;
  GET DIAGNOSTICS v_rimesse = ROW_COUNT;

  RAISE NOTICE 'ROLLBACK 538: tolte % rate, rimesse % note a rata unica', v_tolte, v_rimesse;
END $$;

COMMIT;

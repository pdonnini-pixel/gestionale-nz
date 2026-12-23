-- 611 (solo NZ) · Fattura POGGESI FABIO & C. SAS 1715 del 31/10/2026, 12,90 €: pagata con la carta BCC *3145
--
-- Richiesta di Patrizio del 23/12/2026. La fattura dichiara MP01 (contanti) e il
-- gestionale l'aveva chiusa in via provvisoria «in contanti» al 31/10/2026. L'estratto
-- della carta *3145 di ottobre porta la spesa del 14/10/2026, 12,90 €, «FERRAMENTA
-- SOLDI SAS FIGLINE»: stesso giorno e importo del DDT 5527 citato in fattura. Il motore
-- (apply_card_statement) non la abbinava perche' il nome dell'insegna e' diverso.
-- Stesse scritture di apply_card_statement (472), su questa sola fattura.
-- Il codice MP01 resta: e' quello scritto nel documento.
-- Backup in _bkp_611_poggesi_1715. Rollback nel file _ROLLBACK.
BEGIN;

CREATE TABLE public._bkp_611_poggesi_1715 AS
SELECT 'payables'::text AS tabella, p.id, to_jsonb(p) AS riga FROM public.payables p WHERE p.id = 'aad919c9-2a11-4faa-9f65-1e27f7ff3561'
UNION ALL
SELECT 'card_transactions', c.id, to_jsonb(c) FROM public.card_transactions c WHERE c.id = '1075955b-ab05-4404-9a7e-3e79c9f936ac';
ALTER TABLE public._bkp_611_poggesi_1715 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_611_poggesi_1715 FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  v_pid    constant uuid := 'aad919c9-2a11-4faa-9f65-1e27f7ff3561';
  v_ct     constant uuid := '1075955b-ab05-4404-9a7e-3e79c9f936ac';
  v_debit  uuid;
  v_label  text;
  v_note   constant text := '23/12/2026: estratto carta BCC *3145 di ottobre, riga «FERRAMENTA SOLDI SAS FIGLINE» del 14/10/2026: pagata con carta, non in contanti (Patrizio, migration 611).';
  p record;
  c record;
  n int;
BEGIN
  SELECT * INTO p FROM public.payables WHERE id = v_pid FOR UPDATE;
  SELECT * INTO c FROM public.card_transactions WHERE id = v_ct FOR UPDATE;
  IF p.invoice_number IS DISTINCT FROM '1715' OR p.supplier_vat IS DISTINCT FROM '05805450482' OR p.gross_amount <> 12.90
     OR p.payment_method::text <> 'contanti' OR p.bank_transaction_id IS NOT NULL OR NOT p.is_provisional_paid THEN
    RAISE EXCEPTION '611: la fattura non e'' nello stato atteso';
  END IF;
  IF c.amount IS DISTINCT FROM -12.90 OR c.card_last4 IS DISTINCT FROM '3145' OR c.payable_id IS NOT NULL
     OR c.purchase_date <> DATE '2026-10-14' THEN
    RAISE EXCEPTION '611: la riga della carta non e'' nello stato atteso';
  END IF;
  SELECT settled_bank_transaction_id, filename INTO v_debit, v_label FROM public.bank_statements WHERE id = c.statement_id;
  IF v_debit IS NULL THEN RAISE EXCEPTION '611: manca l''addebito mensile della carta'; END IF;

  UPDATE public.card_transactions SET payable_id = v_pid WHERE id = v_ct;
  UPDATE public.payables SET
    payment_date = c.purchase_date,
    payment_method = 'carta_credito',
    is_provisional_paid = false,
    bank_transaction_id = v_debit,
    notes = concat_ws(E'\n', NULLIF(btrim(notes), ''), v_note)
  WHERE id = v_pid;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION '611: righe toccate %', n; END IF;

  INSERT INTO public.document_corrections (company_id, statement_id, document_label, target_table, target_id, field, old_value, new_value, reason)
  SELECT p.company_id, c.statement_id, v_label, 'payables', v_pid, x.f, x.o, x.w, '611: pagata con carta secondo l''estratto'
  FROM (VALUES ('payment_date', p.payment_date::text, c.purchase_date::text),
               ('payment_method', p.payment_method::text, 'carta_credito'),
               ('is_provisional_paid', 'true', 'false'),
               ('bank_transaction_id', NULL, v_debit::text)) x(f, o, w);

  INSERT INTO public.payable_actions (payable_id, action_type, old_status, new_status, amount, payment_method, note)
  SELECT v_pid, 'conferma_estratto_carta', p.status, y.status, y.gross_amount, 'carta_credito', v_note
  FROM public.payables y WHERE y.id = v_pid;

  INSERT INTO public.reconciliation_log (company_id, bank_transaction_id, payable_id, match_type, confidence, status, notes, confirmed_at, applied_amount)
  VALUES (p.company_id, v_debit, v_pid, 'auto_exact', 1, 'applied',
          'estratto carta ' || v_label || ': fattura pagata con la carta, addebito mensile (migration 611)', now(), 12.90);
END $$;

COMMIT;

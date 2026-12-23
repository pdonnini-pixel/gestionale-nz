-- 612 (solo NZ) · POGGESI FABIO & C. SAS (insegna «Ferramenta Soldi»): 293, 1571 e 1901 pagate con carta
--
-- Seguito della 611, richiesta di Patrizio del 23/12/2026. Ogni pagamento e' provato
-- dal DDT citato in fattura, stesso importo (righe del DDT + IVA 22%):
--   293  del 28/02/2026, 60,10: DDT 553 del 04/02 18,20 + DDT 687 del 11/02 32,90 +
--        DDT 709 del 12/02 9,00 = tre spese della carta BCC *3145 negli stessi giorni.
--        Era chiusa dal go-live come bonifico del 17/06/2026, senza movimento. Addebito
--        della carta del 30/03/2026: 3.499,05 = 1.801,01 (*3145) + 1.694,75 (*5388) + 3,29.
--   1571 del 30/09/2026, 18,40: DDT 4811 del 10/09 = spesa carta *3145 del 10/09.
--        Addebito della carta del 26/10/2026.
--   1901 del 30/11/2026, 82,25: DDT 5883 del 02/11 28,25 (POS 02/11) + DDT 6375 del
--        26/11 54,00 (POS 27/11), carta di debito *453, due movimenti del conto BCC.
-- Il codice MP01 resta: e' quello scritto nel documento.
-- Backup in _bkp_612_poggesi. Rollback nel file _ROLLBACK.
BEGIN;

CREATE TABLE public._bkp_612_poggesi AS
SELECT 'payables'::text AS tabella, p.id, to_jsonb(p) AS riga FROM public.payables p
 WHERE p.id IN ('3e5b652f-1a0e-4f2b-b4c6-9acd8956f4e3','565ccd3f-700b-416d-9665-5d310e90c8fc','e3004493-bbf3-4828-9987-b58b6ed59d8a')
UNION ALL
SELECT 'card_transactions', c.id, to_jsonb(c) FROM public.card_transactions c
 WHERE c.id IN ('8a9fb21b-45cb-4a8d-a6e0-224b49ca20bf','e0c49278-6fa3-48c3-b894-194dc7984191','3a8dce6b-b478-420f-a3b7-4c6ea4ae00b5','3badea8a-7ec6-4c5d-b557-2453e835c2e9')
UNION ALL
SELECT 'bank_transactions', b.id, to_jsonb(b) FROM public.bank_transactions b
 WHERE b.id IN ('4069305e-d939-4b9a-b35b-e7c01477b544','4aaa75d1-c0a7-41b2-937f-901ed034427a');
ALTER TABLE public._bkp_612_poggesi ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_612_poggesi FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  r record;
  p record;
  v_n int;
  v_tot numeric;
BEGIN
  FOR r IN
    SELECT * FROM (VALUES
      ('3e5b652f-1a0e-4f2b-b4c6-9acd8956f4e3'::uuid, '293', 60.10, 'bonifico_ordinario', DATE '2026-02-12', 'carta_credito',
       '88fedacd-69ec-4ba8-88ae-9a009a4f68bb'::uuid,
       ARRAY['8a9fb21b-45cb-4a8d-a6e0-224b49ca20bf','e0c49278-6fa3-48c3-b894-194dc7984191','3a8dce6b-b478-420f-a3b7-4c6ea4ae00b5']::uuid[], NULL::uuid[],
       '23/12/2026: pagata con la carta BCC *3145 («Ferramenta Soldi»): 18,20 il 04/02, 32,90 il 11/02, 9,00 il 12/02/2026, come i DDT 553, 687 e 709 (Patrizio, migration 612).'),
      ('565ccd3f-700b-416d-9665-5d310e90c8fc', '1571', 18.40, 'contanti', DATE '2026-09-10', 'carta_credito',
       '86a66c58-b044-489e-ab89-ebcc426f91d9',
       ARRAY['3badea8a-7ec6-4c5d-b557-2453e835c2e9']::uuid[], NULL,
       '23/12/2026: pagata con la carta BCC *3145 («Ferramenta Soldi») il 10/09/2026, come il DDT 4811 (Patrizio, migration 612).'),
      ('e3004493-bbf3-4828-9987-b58b6ed59d8a', '1901', 82.25, 'contanti', DATE '2026-11-27', 'carta_debito',
       '4aaa75d1-c0a7-41b2-937f-901ed034427a',
       NULL, ARRAY['4069305e-d939-4b9a-b35b-e7c01477b544','4aaa75d1-c0a7-41b2-937f-901ed034427a']::uuid[],
       '23/12/2026: pagata con la carta di debito BCC *453 («Ferramenta Soldi»): 28,25 il 02/11 e 54,00 il 27/11/2026, come i DDT 5883 e 6375 (Patrizio, migration 612).')
    ) v(pid, num, tot, metodo_prima, pagata_il, metodo, bt, righe_carta, movimenti, nota)
  LOOP
    SELECT * INTO p FROM public.payables WHERE id = r.pid FOR UPDATE;
    IF p.invoice_number IS DISTINCT FROM r.num OR p.supplier_vat IS DISTINCT FROM '05805450482'
       OR p.gross_amount IS DISTINCT FROM r.tot OR p.payment_method::text IS DISTINCT FROM r.metodo_prima
       OR p.bank_transaction_id IS NOT NULL OR p.status::text <> 'pagato' THEN
      RAISE EXCEPTION '612: la fattura % non e'' nello stato atteso', r.num;
    END IF;

    IF r.righe_carta IS NOT NULL THEN
      SELECT count(*), -sum(amount) INTO v_n, v_tot FROM public.card_transactions
      WHERE id = ANY (r.righe_carta) AND card_last4 = '3145' AND payable_id IS NULL AND description ILIKE '%FERRAMENTA SOLDI%';
      IF v_n <> cardinality(r.righe_carta) OR v_tot <> r.tot THEN
        RAISE EXCEPTION '612: righe della carta non attese per la %', r.num;
      END IF;
      UPDATE public.card_transactions SET payable_id = r.pid WHERE id = ANY (r.righe_carta);
    ELSE
      SELECT count(*), -sum(b.amount) INTO v_n, v_tot FROM public.bank_transactions b
      WHERE b.id = ANY (r.movimenti) AND b.description ILIKE '%*453 FERRAMENTA SOLDI%' AND b.reconciled_invoice_id IS NULL
        AND NOT EXISTS (SELECT 1 FROM public.payables q WHERE q.bank_transaction_id = b.id);
      IF v_n <> cardinality(r.movimenti) OR v_tot <> r.tot THEN
        RAISE EXCEPTION '612: movimenti non attesi per la %', r.num;
      END IF;
      UPDATE public.bank_transactions SET
        is_reconciled = true, reconciled_at = COALESCE(reconciled_at, now()), reconciled_invoice_id = r.pid,
        note = concat_ws(' | ', NULLIF(btrim(note), ''), '23/12/2026: fattura 1901 Poggesi Fabio & C. (migration 612)')
      WHERE id = ANY (r.movimenti);
    END IF;

    UPDATE public.payables SET
      payment_date = r.pagata_il,
      payment_method = r.metodo::public.payment_method,
      is_provisional_paid = false,
      bank_transaction_id = r.bt,
      notes = concat_ws(E'\n', NULLIF(btrim(notes), ''), r.nota)
    WHERE id = r.pid;

    INSERT INTO public.document_corrections (company_id, statement_id, document_label, target_table, target_id, field, old_value, new_value, reason)
    SELECT p.company_id, s.id, s.filename, 'payables', r.pid, x.f, x.o, x.w, '612: pagata con carta secondo l''estratto e i DDT'
    FROM (SELECT b.id, b.filename FROM public.bank_statements b
          WHERE b.id = COALESCE((SELECT c.statement_id FROM public.card_transactions c WHERE c.id = r.righe_carta[1]),
                                (SELECT t.statement_id FROM public.bank_transactions t WHERE t.id = r.bt))) s
    CROSS JOIN (VALUES ('payment_date', p.payment_date::text, r.pagata_il::text),
                       ('payment_method', p.payment_method::text, r.metodo),
                       ('is_provisional_paid', p.is_provisional_paid::text, 'false'),
                       ('bank_transaction_id', NULL, r.bt::text)) x(f, o, w)
    WHERE x.o IS DISTINCT FROM x.w;

    INSERT INTO public.payable_actions (payable_id, action_type, old_status, new_status, amount, payment_method, note)
    SELECT r.pid, 'conferma_estratto_carta', p.status, y.status, y.gross_amount, r.metodo::public.payment_method, r.nota
    FROM public.payables y WHERE y.id = r.pid;

    INSERT INTO public.reconciliation_log (company_id, bank_transaction_id, payable_id, match_type, confidence, status, notes, confirmed_at, applied_amount)
    SELECT p.company_id, m.bt, r.pid, 'auto_exact', 1, 'applied', 'fattura pagata con la carta (migration 612)', now(), m.imp
    FROM (SELECT r.bt AS bt, r.tot AS imp WHERE r.righe_carta IS NOT NULL
          UNION ALL
          SELECT b.id, -b.amount FROM public.bank_transactions b WHERE b.id = ANY (r.movimenti)) m;
  END LOOP;
END $$;

COMMIT;

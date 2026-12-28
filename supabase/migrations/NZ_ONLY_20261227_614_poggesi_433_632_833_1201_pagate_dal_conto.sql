-- 614 (solo NZ) · POGGESI FABIO & C. SAS (insegna «Ferramenta Soldi»): 433, 632, 833 e 1201
--
-- Seguito di 611 e 612, richiesta di Patrizio. Pagamenti veri sul conto BCC 7334, provati
-- dai DDT citati in fattura (righe + IVA 22%):
--   433  48,80:  DDT 1458 del 20/03 19,20 + DDT 1510 del 24/03 29,60, carta di debito *453
--   632  117,76: DDT 1915 del 14/04, carta di debito *453
--   833  19,00:  DDT 2666 del 20/05 7,00 (bonifico «Saldo DDT 2666») + DDT 2849 del 28/05 12,00 (*453)
--   1201 59,80:  DDT 3944 del 20/07, carta di debito *453
-- Le prime tre erano chiuse dal go-live (bonifico del 17/06/2026), la 1201 in contanti provvisoria.
-- Backup in _bkp_614_poggesi. Rollback nel file _ROLLBACK.
BEGIN;

CREATE TABLE public._bkp_614_poggesi AS
SELECT 'payables'::text AS tabella, p.id, to_jsonb(p) AS riga FROM public.payables p
 WHERE p.supplier_vat = '05805450482' AND p.invoice_number IN ('433','632','833','1201')
UNION ALL
SELECT 'bank_transactions', b.id, to_jsonb(b) FROM public.bank_transactions b
 WHERE b.id IN ('afdfaf6e-f356-4a9f-b6ab-46dbfe68a050','e9da4d51-9521-4e36-aefa-5e08e6400f4c','d19bcff6-2d60-422c-a054-652c56b14015',
                '5f0e9a6d-15c2-4d31-8d6c-d8daf5706606','e1da9f81-a9cc-40a6-a17d-f697648e6a6b','45b1f2b0-7fa1-4e31-8589-60bb27c8d0dc');
ALTER TABLE public._bkp_614_poggesi ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_614_poggesi FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  r record;
  p record;
  v_n int;
  v_tot numeric;
BEGIN
  FOR r IN
    SELECT * FROM (VALUES
      ('ece0e6a4-ec37-4aef-9928-9a3ce3a02fa6'::uuid, '433', 48.80, 'bonifico_ordinario', DATE '2026-03-24',
       'e9da4d51-9521-4e36-aefa-5e08e6400f4c'::uuid,
       ARRAY['afdfaf6e-f356-4a9f-b6ab-46dbfe68a050','e9da4d51-9521-4e36-aefa-5e08e6400f4c']::uuid[],
       '27/12/2026: pagata con la carta di debito BCC *453 («Ferramenta Soldi»): 19,20 il 20/03 e 29,60 il 24/03/2026, come i DDT 1458 e 1510 (Patrizio, migration 614).'),
      ('13e75cd3-449f-4d55-a693-6b77df518a14', '632', 117.76, 'bonifico_ordinario', DATE '2026-04-14',
       'd19bcff6-2d60-422c-a054-652c56b14015',
       ARRAY['d19bcff6-2d60-422c-a054-652c56b14015']::uuid[],
       '27/12/2026: pagata con la carta di debito BCC *453 («Ferramenta Soldi») il 14/04/2026, come il DDT 1915 (Patrizio, migration 614).'),
      ('fc077ec9-5f92-4470-a3be-457d94257cdd', '833', 19.00, 'bonifico_ordinario', DATE '2026-05-28',
       'e1da9f81-a9cc-40a6-a17d-f697648e6a6b',
       ARRAY['5f0e9a6d-15c2-4d31-8d6c-d8daf5706606','e1da9f81-a9cc-40a6-a17d-f697648e6a6b']::uuid[],
       '27/12/2026: pagata 7,00 con bonifico del 20/05/2026 («Saldo DDT 2666») e 12,00 con la carta di debito BCC *453 («Ferramenta Soldi») il 28/05/2026, come il DDT 2849 (Patrizio, migration 614).'),
      ('e6f4584a-a419-4085-8701-97c169de3e8d', '1201', 59.80, 'contanti', DATE '2026-07-20',
       '45b1f2b0-7fa1-4e31-8589-60bb27c8d0dc',
       ARRAY['45b1f2b0-7fa1-4e31-8589-60bb27c8d0dc']::uuid[],
       '27/12/2026: pagata con la carta di debito BCC *453 («Ferramenta Soldi») il 20/07/2026, come il DDT 3944 (Patrizio, migration 614).')
    ) v(pid, num, tot, metodo_prima, pagata_il, bt, movimenti, nota)
  LOOP
    SELECT * INTO p FROM public.payables WHERE id = r.pid FOR UPDATE;
    IF p.invoice_number IS DISTINCT FROM r.num OR p.supplier_vat IS DISTINCT FROM '05805450482'
       OR p.gross_amount IS DISTINCT FROM r.tot OR p.payment_method::text IS DISTINCT FROM r.metodo_prima
       OR p.bank_transaction_id IS NOT NULL OR p.status::text <> 'pagato' THEN
      RAISE EXCEPTION '614: la fattura % non e'' nello stato atteso', r.num;
    END IF;
    SELECT count(*), -sum(b.amount) INTO v_n, v_tot FROM public.bank_transactions b
    WHERE b.id = ANY (r.movimenti) AND b.description ~* 'ferramenta soldi|poggesi fabio' AND b.reconciled_invoice_id IS NULL
      AND NOT EXISTS (SELECT 1 FROM public.payables q WHERE q.bank_transaction_id = b.id);
    IF v_n <> cardinality(r.movimenti) OR v_tot <> r.tot THEN
      RAISE EXCEPTION '614: movimenti non attesi per la %', r.num;
    END IF;

    UPDATE public.bank_transactions SET
      is_reconciled = true, reconciled_at = COALESCE(reconciled_at, now()), reconciled_invoice_id = r.pid,
      note = concat_ws(' | ', NULLIF(btrim(note), ''), '27/12/2026: fattura ' || r.num || ' Poggesi Fabio & C. (migration 614)')
    WHERE id = ANY (r.movimenti);

    UPDATE public.payables SET
      payment_date = r.pagata_il,
      payment_method = 'carta_debito',
      is_provisional_paid = false,
      bank_transaction_id = r.bt,
      notes = concat_ws(E'\n', NULLIF(btrim(notes), ''), r.nota)
    WHERE id = r.pid;

    INSERT INTO public.document_corrections (company_id, document_label, target_table, target_id, field, old_value, new_value, reason)
    SELECT p.company_id, 'Movimenti conto BCC 7334', 'payables', r.pid, x.f, x.o, x.w, '614: pagamento vero dai movimenti del conto e dai DDT'
    FROM (VALUES ('payment_date', p.payment_date::text, r.pagata_il::text),
                 ('payment_method', p.payment_method::text, 'carta_debito'),
                 ('is_provisional_paid', p.is_provisional_paid::text, 'false'),
                 ('bank_transaction_id', NULL, r.bt::text)) x(f, o, w)
    WHERE x.o IS DISTINCT FROM x.w;

    INSERT INTO public.payable_actions (payable_id, action_type, old_status, new_status, amount, payment_method, note)
    SELECT r.pid, 'conferma_estratto_carta', p.status, y.status, y.gross_amount, 'carta_debito', r.nota
    FROM public.payables y WHERE y.id = r.pid;

    INSERT INTO public.reconciliation_log (company_id, bank_transaction_id, payable_id, match_type, confidence, status, notes, confirmed_at, applied_amount)
    SELECT p.company_id, b.id, r.pid, 'auto_exact', 1, 'applied', 'pagamento della fattura (migration 614)', now(), -b.amount
    FROM public.bank_transactions b WHERE b.id = ANY (r.movimenti);
  END LOOP;
END $$;

COMMIT;

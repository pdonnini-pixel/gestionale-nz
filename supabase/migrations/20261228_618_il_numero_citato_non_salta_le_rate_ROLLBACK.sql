-- ROLLBACK di 20261228_618_il_numero_citato_non_salta_le_rate.sql — NZ + Zago.
--
-- Rimette l'apertura di prima: la causale che cita il numero della fattura torna a
-- saltare del tutto il confronto fra candidate, anche fra rate della stessa fattura.
-- Si ferma senza toccare niente se il blocco non c'e' o non e' unico. Non tocca la 617
-- ne' la 594: ognuna ha il suo rollback, da eseguire DOPO questo (ordine: 619, 618, 617,
-- 595, 594). Il rollback della 619 va eseguito PRIMA di questo, altrimenti qui il blocco
-- non si trova (la 619 ha aggiunto due righe dentro la sottoquery delle sorelle).
--
-- Dopo il rollback torna possibile che un addebito con il numero in causale finisca
-- sulla rata sbagliata della stessa fattura, come il 21/12/2026 con Torino Fashion
-- Village 2084 (SDD del 21/12 sulla rata del 20/01/2027 invece che su quella del 20/12).

BEGIN;

DO $do$
DECLARE
  v_src text;
  v_old text;
  v_sost text;
  v_n integer;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_src
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'rerun_bijective_reconciliation';

  IF v_src IS NULL THEN
    RAISE EXCEPTION 'rerun_bijective_reconciliation non esiste su questo database';
  END IF;

  IF position('618:' in v_src) = 0 THEN
    RAISE NOTICE 'rerun_bijective_reconciliation: il blocco della 618 non c''e'', non la tocco';
    RETURN;
  END IF;

  v_old := '      AND ((public.invoice_cited_in_text(coalesce(v_pay.invoice_number, ''''),' || E'\n' ||
    '                                         public.causale_per_numeri(bt.description), 2)' || E'\n' ||
    '            -- 618: il numero citato dice QUALE FATTURA, non quale rata: le rate della' || E'\n' ||
    '            -- stessa fattura hanno lo stesso numero. Quindi la citazione non salta il' || E'\n' ||
    '            -- confronto se esiste una rata libera della stessa fattura, dello stesso' || E'\n' ||
    '            -- importo, con la scadenza piu'' vicina a questo movimento.' || E'\n' ||
    '            AND NOT EXISTS (' || E'\n' ||
    '              SELECT 1 FROM public.payables r' || E'\n' ||
    '               WHERE r.id <> v_pay.id' || E'\n' ||
    '                 AND r.company_id = v_pay.company_id' || E'\n' ||
    '                 AND r.supplier_name = v_pay.supplier_name' || E'\n' ||
    '                 AND r.invoice_number = v_pay.invoice_number' || E'\n' ||
    '                 AND r.bank_transaction_id IS NULL' || E'\n' ||
    '                 AND r.gross_amount > 0' || E'\n' ||
    '                 AND abs(r.gross_amount - v_pay.gross_amount) <= 0.02' || E'\n' ||
    '                 AND r.status IN (''da_pagare'', ''in_scadenza'', ''scaduto'', ''pagato'')' || E'\n' ||
    '                 AND r.due_date IS NOT NULL AND v_pay.due_date IS NOT NULL' || E'\n' ||
    '                 AND abs(bt.transaction_date - r.due_date) < abs(bt.transaction_date - v_pay.due_date)' || E'\n' ||
    '                 AND bt.transaction_date >= r.invoice_date - 15' || E'\n' ||
    '                 AND NOT public.coppia_esclusa(bt.id, r.id)' || E'\n' ||
    '                 AND NOT EXISTS (SELECT 1 FROM public.payable_credit_note_links l2' || E'\n' ||
    '                                  WHERE l2.payable_id = r.id AND l2.status = ''pending'')))' || E'\n' ||
    '           OR NOT EXISTS (';

  v_sost := '      AND (public.invoice_cited_in_text(coalesce(v_pay.invoice_number, ''''),' || E'\n' ||
    '                                        public.causale_per_numeri(bt.description), 2)' || E'\n' ||
    '           OR NOT EXISTS (';

  v_n := (length(v_src) - length(replace(v_src, v_old, ''))) / length(v_old);
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'rollback 618: il blocco da togliere compare % volte', v_n;
  END IF;

  EXECUTE replace(v_src, v_old, v_sost);
  RAISE NOTICE 'rerun_bijective_reconciliation: la citazione del numero torna a saltare il confronto';
END
$do$;

COMMIT;

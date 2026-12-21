-- ROLLBACK di 20261221_594_fattura_piu_vicina_al_movimento.sql — NZ + Zago.
--
-- Toglie dalla WHERE del giro interno di rerun_bijective_reconciliation il blocco
-- della «fattura piu' vicina», innestando sul testo vivo al contrario. Si ferma
-- senza toccare niente se il blocco non c'e' o non e' unico.
--
-- Dopo il rollback il motore torna a dare il movimento alla scadenza piu' vecchia
-- rimasta libera fra quelle dello stesso fornitore e importo: e' il comportamento
-- che ha portato il POS VAIMO del 09/12/2026 sulla fattura del 27/03.
--
-- ORDINE: se c'e' anche la 595, si esegue PRIMA il suo rollback. La 595 inserisce
-- due condizioni dentro il blocco della 594, quindi questo rollback non lo
-- riconoscerebbe piu' e si fermerebbe con un'eccezione, senza toccare niente.

BEGIN;

DO $do$
DECLARE
  v_src text;
  v_old text;
  v_n integer;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_src
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'rerun_bijective_reconciliation';

  IF v_src IS NULL THEN
    RAISE EXCEPTION 'rerun_bijective_reconciliation non esiste su questo database';
  END IF;

  IF position('594:' in v_src) = 0 THEN
    RAISE NOTICE 'rerun_bijective_reconciliation: il blocco della 594 non c''e'', non la tocco';
    RETURN;
  END IF;

  v_old :=
    '      -- 594: fra piu'' scadenze dello stesso fornitore e dello stesso importo vince' || E'\n' ||
    '      -- quella con la data fattura piu'' vicina al movimento. Prima decideva l''ordine' || E'\n' ||
    '      -- del giro esterno (data fattura crescente), quindi la piu'' vecchia rimasta' || E'\n' ||
    '      -- libera prendeva il movimento: il POS VAIMO del 09/12/2026 da 12,20 e'' finito' || E'\n' ||
    '      -- sulla fattura del 27/03 mentre quella del 09/12 restava aperta. Chi ha il' || E'\n' ||
    '      -- proprio numero di fattura citato in causale non fa questo confronto.' || E'\n' ||
    '      AND (public.invoice_cited_in_text(coalesce(v_pay.invoice_number, ''''),' || E'\n' ||
    '                                        public.causale_per_numeri(bt.description), 2)' || E'\n' ||
    '           OR NOT EXISTS (' || E'\n' ||
    '             SELECT 1 FROM public.payables q' || E'\n' ||
    '              WHERE q.id <> v_pay.id' || E'\n' ||
    '                AND q.company_id = v_pay.company_id' || E'\n' ||
    '                AND q.supplier_name = v_pay.supplier_name' || E'\n' ||
    '                AND q.bank_transaction_id IS NULL' || E'\n' ||
    '                AND q.gross_amount > 0' || E'\n' ||
    '                AND abs(q.gross_amount - v_pay.gross_amount) <= 0.02' || E'\n' ||
    '                AND q.status IN (''da_pagare'', ''in_scadenza'', ''scaduto'', ''pagato'')' || E'\n' ||
    '                AND q.invoice_date IS NOT NULL' || E'\n' ||
    '                AND abs(bt.transaction_date - q.invoice_date) < abs(bt.transaction_date - v_inv_date)' || E'\n' ||
    '                AND bt.transaction_date >= q.invoice_date - 15' || E'\n' ||
    '                AND (bt.transaction_date >= q.invoice_date' || E'\n' ||
    '                     OR abs(abs(bt.amount) - q.gross_amount) <= 0.02)' || E'\n' ||
    '                AND NOT public.coppia_esclusa(bt.id, q.id)' || E'\n' ||
    '                AND (NOT public.causale_cita_fattura(bt.description)' || E'\n' ||
    '                     OR public.invoice_cited_in_text(coalesce(q.invoice_number, ''''),' || E'\n' ||
    '                                                     public.causale_per_numeri(bt.description), 2))' || E'\n' ||
    '                AND NOT EXISTS (SELECT 1 FROM public.payable_credit_note_links l' || E'\n' ||
    '                                 WHERE l.payable_id = q.id AND l.status = ''pending'')))' || E'\n';

  v_n := (length(v_src) - length(replace(v_src, v_old, ''))) / length(v_old);
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'rollback 594: il blocco da togliere compare % volte', v_n;
  END IF;

  EXECUTE replace(v_src, v_old, '');
  RAISE NOTICE 'rerun_bijective_reconciliation: tolta la regola della fattura piu vicina';
END
$do$;

COMMIT;

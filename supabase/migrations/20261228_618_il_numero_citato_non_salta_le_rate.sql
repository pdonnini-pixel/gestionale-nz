-- 20261228_618_il_numero_citato_non_salta_le_rate.sql — NZ + Zago.
--
-- IL CASO (rilievo del revisore del database, 28/12/2026). Il confronto della 594 e
-- della 617 si salta del tutto quando la causale cita il numero della fattura: e' la
-- prova piu' forte. Ma le rate di una stessa fattura hanno tutte lo **stesso numero**,
-- quindi fra loro la citazione non distingue niente e torna a decidere l'ordine del
-- giro. Esempi veri: Wolf Group 357 («CF-357» e «SALDO FATTURA 357» in causale),
-- Colette 292/2026 («CF 292»), Torino Fashion Village 2084 («FATT. EMESSE 9/2084») e
-- DWS 26VAL-1129 («Fattura NEW ZAGO SRL ,26VAL-1129», su tre SDD identici: sono le tre
-- rate). Le citazioni sono tutte vere: il punto non e' che il motore legga male, e' che
-- il numero della fattura non distingue una rata dall'altra.
--
-- MISURA (28/12/2026, su NZ): le rate agganciate a un movimento che cita il loro
-- numero sono **35**, e fra queste **4** avevano una sorella libera con la scadenza
-- piu' vicina. Nessun importo sbagliato: sono scambi fra rate della stessa fattura.
--
-- LA CORREZIONE. Il numero citato dice QUALE FATTURA, non quale rata. Quindi la
-- citazione non salta piu' il confronto quando esiste una rata **libera della stessa
-- fattura**, dello stesso importo, che potrebbe prendere quel movimento e ha la
-- scadenza STRETTAMENTE piu' vicina. Fuori da questo caso tutto resta come prima: chi
-- ha il numero citato e nessuna sorella piu' vicina continua a saltare il confronto.
--
-- COME: innesto sul testo vivo (pg_get_functiondef + replace), con il controllo che la
-- riga da sostituire ci sia una volta sola. La parentesi in piu' aperta per il ramo del
-- numero citato si chiude dentro il ramo stesso, quindi la chiusura del blocco resta
-- com'era: un primo tentativo che ne aggiungeva una in fondo e' stato rifiutato da
-- Postgres («syntax error at or near ")"») e la transazione si e' annullata da sola,
-- senza lasciare niente a meta'. Dove il cambiamento c'e' gia' (il corpo nomina
-- «618:») la migration non tocca niente e lo dice.
--
-- Rollback: 20261228_618_il_numero_citato_non_salta_le_rate_ROLLBACK.sql
-- Ordine dei rollback, dal piu' recente: 618, 617, 595, 594.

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

  IF position('594:' in v_src) = 0 THEN
    RAISE EXCEPTION 'manca il blocco della 594: applicare prima quella';
  END IF;

  IF position('618:' in v_src) > 0 THEN
    RAISE NOTICE 'rerun_bijective_reconciliation: gia aggiornata, non la tocco';
    RETURN;
  END IF;

  -- 1) apertura: la citazione del numero vale solo se nessuna rata sorella e' piu' vicina
  v_old := '      AND (public.invoice_cited_in_text(coalesce(v_pay.invoice_number, ''''),' || E'\n' ||
           '                                        public.causale_per_numeri(bt.description), 2)' || E'\n' ||
           '           OR NOT EXISTS (';
  v_n := (length(v_src) - length(replace(v_src, v_old, ''))) / length(v_old);
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'la 618 non trova l''apertura del blocco (trovata % volte)', v_n;
  END IF;

  v_sost := '      AND ((public.invoice_cited_in_text(coalesce(v_pay.invoice_number, ''''),' || E'\n' ||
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
  v_src := replace(v_src, v_old, v_sost);

  EXECUTE v_src;
  RAISE NOTICE 'rerun_bijective_reconciliation: il numero citato non salta piu il confronto fra rate';
END
$do$;

COMMIT;

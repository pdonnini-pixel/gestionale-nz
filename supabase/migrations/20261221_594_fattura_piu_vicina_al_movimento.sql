-- 20261221_594_fattura_piu_vicina_al_movimento.sql — NZ + Zago.
--
-- IL CASO. Il POS del 09/12/2026 da 12,20 a VAIMO Valmontone e' stato agganciato
-- alla fattura 71c43 del 27/03/2026, mentre la 71c217 e' del 09/12, stesso importo,
-- e restava aperta. Nessun importo sbagliato (per una scadenza gia' «pagato» quel
-- percorso fa solo il collegamento), ma il movimento di dicembre risultava di una
-- fattura di marzo.
--
-- LA CAUSA. In rerun_bijective_reconciliation il giro esterno scorre le scadenze
-- ordinate per data fattura CRESCENTE: la piu' vecchia dello stesso fornitore e
-- importo arriva per prima e prende il movimento. Il giro interno non ha nessun
-- tetto su quanto tardi possa arrivare un pagamento (il pavimento e' «data fattura
-- meno 15 giorni», sopra niente), quindi un movimento di otto mesi dopo le sembra
-- buono. Chi ha la data giusta lo trova gia' preso.
--
-- LA CORREZIONE. Una scadenza non prende un movimento se esiste un'altra scadenza
-- libera dello stesso fornitore e dello stesso importo con la data fattura
-- STRETTAMENTE piu' vicina a quel movimento, e che quel movimento potrebbe davvero
-- prenderlo (stesso pavimento, stessa regola sull'anticipo, non esclusa a mano,
-- senza note di credito in sospeso, e col numero citato in causale se la causale ne
-- cita uno). «Strettamente» serve a non bloccarsi a vicenda: a parita' di distanza
-- decide l'ordine di prima. Chi ha il proprio numero di fattura citato in causale
-- salta del tutto il confronto: quella resta la prova piu' forte.
--
-- MISURA PRIMA DI APPLICARE (21/12/2026). Agganci di questo percorso dal 23/07:
-- 98 in tutto, 9 oltre i 60 giorni di distanza, 1 solo oltre i 150. Solo tre
-- avevano una scadenza libera piu' vicina: VAIMO (6 candidate piu' vicine, 257
-- giorni), EPPI e ATENA, queste due con fatture mensili a importo fisso tutte gia'
-- pagate, dove quale movimento vada su quale mese e' indifferente. Ripetendo il
-- giro del motore sulle scadenze aperte di oggi: NZ 2 coppie, Zago 1, e la regola
-- nuova non ne blocca nessuna (il «3» di una prima stima contava anche due scadenze
-- che si contendevano lo stesso movimento: il motore e' sequenziale e ne serve una).
--
-- COME: innesto sul testo vivo (pg_get_functiondef + replace), con il controllo che
-- la riga di aggancio ci sia una volta sola. Dove il cambiamento c'e' gia' (il corpo
-- nomina «594:») la migration non tocca niente e lo dice.
--
-- Rollback: 20261221_594_fattura_piu_vicina_al_movimento_ROLLBACK.sql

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

  IF position('594:' in v_src) > 0 THEN
    RAISE NOTICE 'rerun_bijective_reconciliation: gia aggiornata, non la tocco';
    RETURN;
  END IF;

  -- la riga dove si innesta: subito prima dell'ORDER BY del giro interno
  v_old := '    -- 356: un movimento successivo alla fattura vince sempre su un anticipo.';
  v_n := (length(v_src) - length(replace(v_src, v_old, ''))) / length(v_old);
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'rerun_bijective_reconciliation: la riga di aggancio compare % volte', v_n;
  END IF;

  v_sost :=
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
    '                                 WHERE l.payable_id = q.id AND l.status = ''pending'')))' || E'\n' ||
    v_old;

  EXECUTE replace(v_src, v_old, v_sost);
  RAISE NOTICE 'rerun_bijective_reconciliation: innestata la regola della fattura piu vicina';
END
$do$;

COMMIT;

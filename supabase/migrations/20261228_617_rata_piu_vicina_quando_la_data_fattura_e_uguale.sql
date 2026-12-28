-- 20261228_617_rata_piu_vicina_quando_la_data_fattura_e_uguale.sql — NZ + Zago.
--
-- IL CASO. La regola della 594 fa cedere il posto alla scadenza con la DATA FATTURA
-- piu' vicina al movimento. Le rate di una stessa fattura hanno tutte la stessa data
-- fattura, quindi fra loro quel confronto non decide niente e vince l'ordine del
-- giro. Il 21/12/2026 l'addebito SDD di Torino Fashion Village da 452,82 (fattura
-- 2084 in tre rate da 451,82) e' finito sulla rata del 20/01/2027, mentre quella del
-- 20/12 e' rimasta senza il suo movimento.
--
-- LA CORREZIONE. A parita' di data fattura decide la SCADENZA, che e' il campo che
-- distingue una rata dall'altra: una scadenza cede il posto anche a chi ha la stessa
-- distanza di data fattura ma una scadenza STRETTAMENTE piu' vicina al movimento.
-- «Strettamente» a tutti e due i livelli, come nella 594: a parita' piena resta
-- l'ordine di prima, e nessuna coppia si blocca a vicenda.
--
-- MISURA PRIMA DI APPLICARE (28/12/2026). Su tutta la storia di quel percorso: 101
-- agganci, **3** finiti su una rata la cui scadenza non era la piu' vicina (Colette
-- 292/2026, DWS 26VAL-1129 e questa di Torino Fashion Village), tutti e tre scambi
-- fra rate della stessa fattura e dello stesso importo: nessun importo sbagliato,
-- nessuna fattura lasciata aperta. Prova sul caso vero: con la regola nuova la rata
-- del 20/01 cede il posto (la rata del 20/12 e' a un giorno dal movimento) e quella
-- del 20/12 non cede a nessuno.
--
-- Nota: gli agganci gia' fatti non cambiano. Il movimento del 21/12 resta dov'e',
-- perche' e' gia' riconciliato e il motore non lo riguarda piu'; spostarlo sarebbe
-- una correzione di dati a parte.
--
-- COME: innesto sul testo vivo (pg_get_functiondef + replace), con il controllo che
-- la riga da sostituire ci sia una volta sola. Dove il cambiamento c'e' gia' (il
-- corpo nomina «617:») la migration non tocca niente e lo dice.
--
-- Rollback: 20261228_617_rata_piu_vicina_quando_la_data_fattura_e_uguale_ROLLBACK.sql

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

  IF position('617:' in v_src) > 0 THEN
    RAISE NOTICE 'rerun_bijective_reconciliation: gia aggiornata, non la tocco';
    RETURN;
  END IF;

  v_old := '                AND abs(bt.transaction_date - q.invoice_date) < abs(bt.transaction_date - v_inv_date)';
  v_n := (length(v_src) - length(replace(v_src, v_old, ''))) / length(v_old);
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'la riga di aggancio della 617 compare % volte', v_n;
  END IF;

  v_sost :=
    '                -- 617: a parita'' di data fattura decide la scadenza della rata. Le' || E'\n' ||
    '                -- rate di una stessa fattura hanno la stessa data fattura, quindi fra' || E'\n' ||
    '                -- loro il confronto sulla data fattura non decide niente e vinceva' || E'\n' ||
    '                -- l''ordine del giro: l''SDD del 21/12/2026 di Torino Fashion Village' || E'\n' ||
    '                -- e'' finito sulla rata del 20/01/2027 invece che su quella del 20/12.' || E'\n' ||
    '                AND (abs(bt.transaction_date - q.invoice_date) < abs(bt.transaction_date - v_inv_date)' || E'\n' ||
    '                     OR (abs(bt.transaction_date - q.invoice_date) = abs(bt.transaction_date - v_inv_date)' || E'\n' ||
    '                         AND q.due_date IS NOT NULL AND v_pay.due_date IS NOT NULL' || E'\n' ||
    '                         AND abs(bt.transaction_date - q.due_date) < abs(bt.transaction_date - v_pay.due_date)))';

  EXECUTE replace(v_src, v_old, v_sost);
  RAISE NOTICE 'rerun_bijective_reconciliation: a parita di data fattura decide la scadenza';
END
$do$;

COMMIT;

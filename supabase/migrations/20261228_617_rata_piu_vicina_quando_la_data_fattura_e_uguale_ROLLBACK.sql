-- ROLLBACK di 20261228_617_rata_piu_vicina_quando_la_data_fattura_e_uguale.sql — NZ + Zago.
--
-- Rimette il confronto della sola data fattura, togliendo il livello sulla scadenza.
-- Si ferma senza toccare niente se il blocco non c'e' o non e' unico. Non tocca la
-- regola della 594: per quella c'e' il suo rollback, da eseguire DOPO questo.
--
-- Dopo il rollback torna possibile che un addebito finisca sulla rata sbagliata
-- della stessa fattura, come e' successo il 21/12/2026 con Torino Fashion Village.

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

  IF position('617:' in v_src) = 0 THEN
    RAISE NOTICE 'rerun_bijective_reconciliation: il blocco della 617 non c''e'', non la tocco';
    RETURN;
  END IF;

  v_old :=
    '                -- 617: a parita'' di data fattura decide la scadenza della rata. Le' || E'\n' ||
    '                -- rate di una stessa fattura hanno la stessa data fattura, quindi fra' || E'\n' ||
    '                -- loro il confronto sulla data fattura non decide niente e vinceva' || E'\n' ||
    '                -- l''ordine del giro: l''SDD del 21/12/2026 di Torino Fashion Village' || E'\n' ||
    '                -- e'' finito sulla rata del 20/01/2027 invece che su quella del 20/12.' || E'\n' ||
    '                AND (abs(bt.transaction_date - q.invoice_date) < abs(bt.transaction_date - v_inv_date)' || E'\n' ||
    '                     OR (abs(bt.transaction_date - q.invoice_date) = abs(bt.transaction_date - v_inv_date)' || E'\n' ||
    '                         AND q.due_date IS NOT NULL AND v_pay.due_date IS NOT NULL' || E'\n' ||
    '                         AND abs(bt.transaction_date - q.due_date) < abs(bt.transaction_date - v_pay.due_date)))';

  v_sost := '                AND abs(bt.transaction_date - q.invoice_date) < abs(bt.transaction_date - v_inv_date)';

  v_n := (length(v_src) - length(replace(v_src, v_old, ''))) / length(v_old);
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'rollback 617: il blocco da togliere compare % volte', v_n;
  END IF;

  EXECUTE replace(v_src, v_old, v_sost);
  RAISE NOTICE 'rerun_bijective_reconciliation: tolto il livello sulla scadenza';
END
$do$;

COMMIT;

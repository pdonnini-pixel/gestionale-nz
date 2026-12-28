-- ROLLBACK di 20261228_619_stessa_fattura_anche_nella_data.sql — NZ + Zago.
--
-- Toglie la condizione sulla data fattura dalla sottoquery delle rate sorelle: «stessa
-- fattura» torna a essere solo fornitore piu' numero. Si ferma senza toccare niente se il
-- blocco non c'e' o non e' unico. Non tocca 618, 617, 595 e 594: ognuna ha il suo
-- rollback, da eseguire DOPO questo (ordine: 619, 618, 617, 595, 594).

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

  IF position('619:' in v_src) = 0 THEN
    RAISE NOTICE 'rerun_bijective_reconciliation: il blocco della 619 non c''e'', non la tocco';
    RETURN;
  END IF;

  v_old := '                 AND r.invoice_number = v_pay.invoice_number' || E'\n' ||
    '                 -- 619: stesso numero non basta, serve anche la stessa data fattura:' || E'\n' ||
    '                 -- un fornitore che riparte dalla numerazione ogni anno avrebbe due' || E'\n' ||
    '                 -- fatture diverse con lo stesso numero.' || E'\n' ||
    '                 AND r.invoice_date IS NOT DISTINCT FROM v_pay.invoice_date' || E'\n';

  v_sost := '                 AND r.invoice_number = v_pay.invoice_number' || E'\n';

  v_n := (length(v_src) - length(replace(v_src, v_old, ''))) / length(v_old);
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'rollback 619: il blocco da togliere compare % volte', v_n;
  END IF;

  EXECUTE replace(v_src, v_old, v_sost);
  RAISE NOTICE 'rerun_bijective_reconciliation: tolta la condizione sulla data fattura';
END
$do$;

COMMIT;

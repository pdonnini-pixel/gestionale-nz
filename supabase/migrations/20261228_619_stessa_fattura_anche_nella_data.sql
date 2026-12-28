-- 20261228_619_stessa_fattura_anche_nella_data.sql — NZ + Zago.
--
-- IL CASO (rilievo di tutti e due i revisori sulla 618, 28/12/2026). La 618 riconosce le
-- «rate della stessa fattura» da fornitore e numero, senza guardare la data della
-- fattura. Un fornitore che riparte dalla numerazione ogni anno (la 5 del 2025 e la 5 del
-- 2026, stesso importo) farebbe risultare sorelle due fatture diverse: la piu' vecchia
-- perderebbe la scorciatoia della citazione senza motivo. Non si perde nessun aggancio,
-- perche' la scelta torna al confronto della 594 e della 617, ma la 618 diventerebbe piu'
-- larga di quello che dice.
--
-- LA CORREZIONE. Una rata e' sorella solo se ha anche la **stessa data fattura**, che e'
-- il campo con cui la 617 distingue una fattura dall'altra. `IS NOT DISTINCT FROM` cosi'
-- due date mancanti contano come uguali, come fa il resto del giro.
--
-- COME: innesto sul testo vivo (pg_get_functiondef + replace), con il controllo che la
-- riga da sostituire ci sia una volta sola. Dove il cambiamento c'e' gia' (il corpo
-- nomina «619:») la migration non tocca niente e lo dice.
--
-- Rollback: 20261228_619_stessa_fattura_anche_nella_data_ROLLBACK.sql
-- Ordine dei rollback, dal piu' recente: 619, 618, 617, 595, 594.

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
    RAISE EXCEPTION 'manca il blocco della 618: applicare prima quella';
  END IF;

  IF position('617:' in v_src) = 0 THEN
    RAISE EXCEPTION 'manca il blocco della 617: senza quello la 618 non ha effetto fra sorelle';
  END IF;

  IF position('619:' in v_src) > 0 THEN
    RAISE NOTICE 'rerun_bijective_reconciliation: gia aggiornata, non la tocco';
    RETURN;
  END IF;

  v_old := '                 AND r.invoice_number = v_pay.invoice_number' || E'\n';
  v_n := (length(v_src) - length(replace(v_src, v_old, ''))) / length(v_old);
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'la 619 non trova la riga del numero di fattura (trovata % volte)', v_n;
  END IF;

  v_sost := '                 AND r.invoice_number = v_pay.invoice_number' || E'\n' ||
    '                 -- 619: stesso numero non basta, serve anche la stessa data fattura:' || E'\n' ||
    '                 -- un fornitore che riparte dalla numerazione ogni anno avrebbe due' || E'\n' ||
    '                 -- fatture diverse con lo stesso numero.' || E'\n' ||
    '                 AND r.invoice_date IS NOT DISTINCT FROM v_pay.invoice_date' || E'\n';
  v_src := replace(v_src, v_old, v_sost);

  EXECUTE v_src;
  RAISE NOTICE 'rerun_bijective_reconciliation: sorella solo con la stessa data fattura';
END
$do$;

COMMIT;

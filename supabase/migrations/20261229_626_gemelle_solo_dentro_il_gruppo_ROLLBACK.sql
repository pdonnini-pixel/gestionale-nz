-- ROLLBACK di 20261229_626_gemelle_solo_dentro_il_gruppo.sql — NZ + Zago.
--
-- Rimette la chiamata prudente nel primo giro di `fn_payroll_sync` e toglie la
-- funzione delle gemelle. `fn_payroll_subset` resta come la 626 l'ha lasciata, cioe'
-- prudente: quella e' la versione di sempre, e il rollback della 621 non serve piu'.
--
-- Dopo questo rollback le buste di una filiale con due netti uguali tornano a non
-- trovare la loro disposizione, e la domanda in Documenti banca torna a nascere.
-- I collegamenti gia' creati non si toccano: sono dati veri.

BEGIN;

DO $do$
DECLARE
  v_src text;
  v_old text;
  v_n   integer;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_src
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'fn_payroll_sync';

  IF v_src IS NULL THEN
    RAISE EXCEPTION 'fn_payroll_sync non esiste su questo database';
  END IF;

  IF position('fn_payroll_subset_gemelle(g.ids' in v_src) = 0 THEN
    RAISE NOTICE 'fn_payroll_sync: la chiamata alle gemelle non c''e'', non la tocco';
    RETURN;
  END IF;

  v_old := '        -- 626: qui le buste sono gia'' raggruppate per filiale e tipo, quindi due' || E'\n' ||
           '        -- buste di pari netto sono intercambiabili. Il secondo giro (filiali' || E'\n' ||
           '        -- mescolate) e le deleghe F24 restano sulla funzione prudente.' || E'\n' ||
           '        v_match := public.fn_payroll_subset_gemelle(g.ids, g.amts, v_target);';
  v_n := (length(v_src) - length(replace(v_src, v_old, ''))) / length(v_old);
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'rollback 626: il blocco da togliere compare % volte', v_n;
  END IF;

  EXECUTE replace(v_src, v_old,
    '        v_match := public.fn_payroll_subset(g.ids, g.amts, v_target);');
  RAISE NOTICE 'fn_payroll_sync: il primo giro torna alla funzione prudente';
END
$do$;

DROP FUNCTION IF EXISTS public.fn_payroll_subset_gemelle(uuid[], numeric[], numeric);

COMMIT;

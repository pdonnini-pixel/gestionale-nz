-- 20261230_639 — i messaggi della chiusura automatica in italiano corretto
--
-- Due cose che legge chi lavora, non il database:
--   a) «la quota fissa della carta, la stessa su altri 1 addebiti» non e' italiano. Ora:
--      «su un altro addebito» oppure «su altri N addebiti».
--   b) la coda «(il problema e' stato risolto fuori da questa pagina, migration 622)»
--      si attaccava a **ogni** chiusura automatica, anche a quelle dove non c'e' nessun
--      problema risolto altrove (la quota fissa non l'ha risolta nessuno: e' sempre
--      stata quella), e cita il numero di una migration, che a chi legge non dice
--      niente. Tolta.
--
-- Rollback (vale per la 634 e per le 636-639 sul ramo del residuo carta): riapplicare
-- `20261229_625_domande_chiuse_bene.sql`, che contiene la funzione intera nella forma
-- di allora. L'innesto su `apply_card_statement` (parte A della 636) si toglie invece
-- con `20261230_636_carta_non_chiede_quello_che_sa_ROLLBACK.sql`.
--
-- Tenant: NZ + Zago.

BEGIN;

DO $do$
DECLARE
  v_src text;
  v_a text;
  v_b text;
  v_n integer;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_src
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'bank_doc_questions_chiudi_risolte';
  IF v_src IS NULL THEN RAISE EXCEPTION 'bank_doc_questions_chiudi_risolte non esiste'; END IF;
  IF position('639:' in v_src) > 0 THEN
    RAISE NOTICE 'gia'' aggiornata'; RETURN;
  END IF;

  -- a) «la stessa su altri 1 addebiti» non e' italiano.
  v_a :=
'                        || '' e'''' la quota fissa della carta, la stessa su altri '' || v_n' || E'\n' ||
'                        || '' addebiti: non c''''e'''' niente da chiarire.'';' || E'\n';
  v_n := (length(v_src) - length(replace(v_src, v_a, ''))) / length(v_a);
  IF v_n <> 1 THEN RAISE EXCEPTION 'la 639 non trova il messaggio della quota fissa (% volte)', v_n; END IF;
  v_b :=
'                        || '' e'''' la quota fissa della carta: la stessa differenza c''''e''''''' || E'\n' ||
'                        || CASE WHEN v_n = 1 THEN '' su un altro addebito''' || E'\n' ||
'                                ELSE '' su altri '' || v_n || '' addebiti'' END' || E'\n' ||
'                        || ''. Non c''''e'''' niente da chiarire.''; -- 639: in italiano' || E'\n';
  v_src := replace(v_src, v_a, v_b);

  -- b) la coda diceva «risolto fuori da questa pagina» anche quando non era vero (la
  --    quota fissa non l'ha risolta nessuno altrove) e citava il numero di una
  --    migration, che a chi legge non dice niente.
  v_a := E'\n' ||
'                          || '' (il problema e'''' stato risolto fuori da questa pagina, migration 622)''';
  v_n := (length(v_src) - length(replace(v_src, v_a, ''))) / length(v_a);
  IF v_n <> 1 THEN RAISE EXCEPTION 'la 639 non trova la coda del messaggio (% volte)', v_n; END IF;
  v_src := replace(v_src, v_a, '');

  EXECUTE v_src;
  RAISE NOTICE 'chiusura automatica: messaggi in italiano corretto';
END
$do$;

COMMIT;

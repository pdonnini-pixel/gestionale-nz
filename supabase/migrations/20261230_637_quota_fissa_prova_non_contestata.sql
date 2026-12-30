-- 20261230_637 — la quota fissa va provata da un addebito mai contestato
--
-- Primo ritocco della 636 dopo la prova sui dati veri: con «almeno due altri addebiti»
-- la regola non sarebbe mai scattata, perche' gli estratti dei mesi prima di settembre
-- 2026 non hanno l'addebito collegato (`settled_bank_transaction_id` vuoto) e quindi il
-- residuo dal vivo non si puo' ricalcolare per loro. Misura su NZ: per l'addebito del
-- 26/10 gli altri addebiti con la stessa differenza risultano 1, non 2.
--
-- Qui: basta un altro addebito, ma quell'altro non deve avere a sua volta una domanda
-- aperta sul residuo (due anomalie dello stesso importo non si chiudono a vicenda).
-- Questo filtro viene tolto subito dopo dalla 638: vedi li' il perche'.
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
  IF position('637:' in v_src) > 0 THEN
    RAISE NOTICE 'gia'' aggiornata'; RETURN;
  END IF;

  v_a :=
'             AND (SELECT round(-b636.amount, 2)' || E'\n' ||
'                         - round(COALESCE((SELECT sum(-(ct636.amount + COALESCE(ct636.fee, 0)))' || E'\n' ||
'                                             FROM public.card_transactions ct636' || E'\n' ||
'                                             JOIN public.bank_statements s638 ON s638.id = ct636.statement_id' || E'\n' ||
'                                            WHERE s638.settled_bank_transaction_id = s636.settled_bank_transaction_id), 0), 2)' || E'\n' ||
'                    FROM public.bank_transactions b636' || E'\n' ||
'                   WHERE b636.id = s636.settled_bank_transaction_id) = round(v_tot - v_resto, 2);' || E'\n' ||
'          IF v_n >= 2 THEN' || E'\n';
  v_n := (length(v_src) - length(replace(v_src, v_a, ''))) / length(v_a);
  IF v_n <> 1 THEN RAISE EXCEPTION 'la 637 non trova il conteggio della 636 (trovato % volte)', v_n; END IF;

  v_b :=
'             AND (SELECT round(-b636.amount, 2)' || E'\n' ||
'                         - round(COALESCE((SELECT sum(-(ct636.amount + COALESCE(ct636.fee, 0)))' || E'\n' ||
'                                             FROM public.card_transactions ct636' || E'\n' ||
'                                             JOIN public.bank_statements s638 ON s638.id = ct636.statement_id' || E'\n' ||
'                                            WHERE s638.settled_bank_transaction_id = s636.settled_bank_transaction_id), 0), 2)' || E'\n' ||
'                    FROM public.bank_transactions b636' || E'\n' ||
'                   WHERE b636.id = s636.settled_bank_transaction_id) = round(v_tot - v_resto, 2)' || E'\n' ||
'             -- 637: un altro addebito con la stessa differenza fa prova solo se quella' || E'\n' ||
'             -- differenza non e'' a sua volta da chiarire. Senza questo, due anomalie' || E'\n' ||
'             -- dello stesso importo si chiuderebbero a vicenda.' || E'\n' ||
'             AND NOT EXISTS (SELECT 1 FROM public.bank_document_questions q637' || E'\n' ||
'                              WHERE q637.company_id = p_company' || E'\n' ||
'                                AND q637.kind = ''carta_residuo_addebito''' || E'\n' ||
'                                AND q637.status = ''aperta''' || E'\n' ||
'                                AND q637.bank_transaction_id = s636.settled_bank_transaction_id);' || E'\n' ||
'          -- 637: basta un altro addebito, perche'' ora la prova e'' forte: stessa carta,' || E'\n' ||
'          -- residuo ricalcolato dal vivo e differenza mai contestata. Gli estratti dei' || E'\n' ||
'          -- mesi prima di settembre 2026 non hanno l''addebito collegato, quindi con due' || E'\n' ||
'          -- la regola non sarebbe mai scattata.' || E'\n' ||
'          IF v_n >= 1 THEN' || E'\n';

  v_src := replace(v_src, v_a, v_b);
  EXECUTE v_src;
  RAISE NOTICE 'chiusura automatica: la quota fissa va provata da un addebito non contestato';
END
$do$;

COMMIT;

-- ROLLBACK della 20261230_634 — il residuo della carta torna a guardare solo gli
-- estratti del contesto della domanda.
--
-- SUPERATO: dopo le migration 636-639 il blocco della 634 non esiste piu' in quella
-- forma. Per tornare indietro sul ramo del residuo carta si riapplica
-- `20261229_625_domande_chiuse_bene.sql`, che contiene la funzione intera.
-- Da eseguire solo se la chiusura automatica dovesse chiudere domande che invece
-- servono. Rimette il blocco com'era dopo la 625: il residuo si ricalcola solo sugli
-- estratti scritti nel contesto e la quota fissa non chiude piu' la domanda.
--
-- Tenant: NZ + Zago.

BEGIN;

DO $do$
DECLARE
  v_src text;
  v_nuovo text;
  v_vecchio text;
  v_n integer;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_src
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'bank_doc_questions_chiudi_risolte';
  IF v_src IS NULL THEN
    RAISE EXCEPTION 'bank_doc_questions_chiudi_risolte non esiste su questo database';
  END IF;
  IF position('634:' in v_src) = 0 THEN
    RAISE NOTICE 'la 634 non e'' applicata, non la tocco';
    RETURN;
  END IF;

  v_nuovo :=
'      ELSE' || E'\n' ||
'        -- 634: tutti gli estratti che il gestionale ha collegato a questo addebito,' || E'\n' ||
'        -- non solo quelli che c''erano quando e'' nata la domanda. Due estratti dello' || E'\n' ||
'        -- stesso mese caricati di fila facevano chiedere al primo un residuo che il' || E'\n' ||
'        -- secondo spiegava (69,20 + 3,29 = 72,49, NZ ottobre 2026).' || E'\n' ||
'        SELECT round(COALESCE(sum(-(ct.amount + COALESCE(ct.fee, 0))), 0), 2) INTO v_resto' || E'\n' ||
'          FROM public.card_transactions ct' || E'\n' ||
'         WHERE ct.company_id = p_company' || E'\n' ||
'           AND (ct.statement_id IN (SELECT s634.id FROM public.bank_statements s634' || E'\n' ||
'                                     WHERE s634.company_id = p_company' || E'\n' ||
'                                       AND s634.settled_bank_transaction_id = v_bt)' || E'\n' ||
'                OR (q.context ? ''statements''' || E'\n' ||
'                    AND ct.statement_id = ANY (ARRAY(SELECT jsonb_array_elements_text(q.context->''statements'')::uuid))));' || E'\n' ||
'        IF abs(v_tot - v_resto) <= 0.01 THEN' || E'\n' ||
'          v_perche := ''Le spese degli estratti ora fanno '' || public.fn_eur_it(v_resto)' || E'\n' ||
'                      || '' e coprono l''''addebito di '' || public.fn_eur_it(v_tot)' || E'\n' ||
'                      || '': il residuo non c''''e'''' piu''''.'';' || E'\n' ||
'        ELSE' || E'\n' ||
'          -- 634: la stessa differenza gia'' vista su un altro addebito e'' la quota' || E'\n' ||
'          -- fissa della carta (BCC: 3,29 al mese). Il gestionale lo sa gia'' e non' || E'\n' ||
'          -- lo chiede piu''.' || E'\n' ||
'          SELECT count(*) INTO v_n' || E'\n' ||
'            FROM (SELECT (s634.applied_summary->''addebito''->>''residuo'') AS r' || E'\n' ||
'                    FROM public.bank_statements s634' || E'\n' ||
'                   WHERE s634.company_id = p_company' || E'\n' ||
'                     AND s634.settled_bank_transaction_id IS DISTINCT FROM v_bt' || E'\n' ||
'                     AND s634.applied_summary->''addebito''->>''residuo'' ~ ''^[0-9]+(\.[0-9]+)?$''' || E'\n' ||
'                   OFFSET 0) z634' || E'\n' ||
'           WHERE z634.r::numeric = round(v_tot - v_resto, 2);' || E'\n' ||
'          IF v_n > 0 THEN' || E'\n' ||
'            v_perche := ''Il conto torna: le spese degli estratti fanno '' || public.fn_eur_it(v_resto)' || E'\n' ||
'                        || '' e la differenza di '' || public.fn_eur_it(round(v_tot - v_resto, 2))' || E'\n' ||
'                        || '' e'''' la quota fissa della carta, la stessa su altri '' || v_n' || E'\n' ||
'                        || '' addebiti: non c''''e'''' niente da chiarire.'';' || E'\n' ||
'          END IF;' || E'\n' ||
'        END IF;' || E'\n' ||
'      END IF;' || E'\n';

  v_vecchio :=
'      ELSIF q.context ? ''statements'' THEN' || E'\n' ||
'        SELECT round(COALESCE(sum(-(ct.amount + COALESCE(ct.fee, 0))), 0), 2) INTO v_resto' || E'\n' ||
'          FROM public.card_transactions ct' || E'\n' ||
'         WHERE ct.company_id = p_company' || E'\n' ||
'           AND ct.statement_id = ANY (ARRAY(SELECT jsonb_array_elements_text(q.context->''statements'')::uuid));' || E'\n' ||
'        IF abs(v_tot - v_resto) <= 0.01 THEN' || E'\n' ||
'          v_perche := ''Le spese degli estratti ora fanno '' || public.fn_eur_it(v_resto)' || E'\n' ||
'                      || '' e coprono l''''addebito di '' || public.fn_eur_it(v_tot)' || E'\n' ||
'                      || '': il residuo non c''''e'''' piu''''.'';' || E'\n' ||
'        END IF;' || E'\n' ||
'      END IF;' || E'\n';

  v_n := (length(v_src) - length(replace(v_src, v_nuovo, ''))) / length(v_nuovo);
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'il rollback della 634 non trova il blocco (trovato % volte)', v_n;
  END IF;

  v_src := replace(v_src, v_nuovo, v_vecchio);
  EXECUTE v_src;
  RAISE NOTICE 'bank_doc_questions_chiudi_risolte: tornata alla versione della 625';
END
$do$;

COMMIT;

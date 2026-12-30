-- 20261230_638 — la quota fissa si prova con la carta e il residuo dal vivo
--
-- La prova della 637 ha mostrato il suo difetto: riaperte le due domande della quota
-- fissa, ciascuna bloccava l'altra (ognuna era «una domanda aperta su quell'altro
-- addebito») e tutte e due restavano aperte per sempre. Cioe' esattamente la lista da
-- compilare a mano che le regole del progetto vietano.
--
-- Qui si toglie quel filtro. La prova resta forte lo stesso:
--   - stessa carta (stesso emittente, come fa la 473);
--   - residuo **ricalcolato dal vivo** per ogni altro addebito, non letto da
--     `applied_summary`, che puo' contenere il valore parziale di allora;
--   - la differenza e il numero di addebiti finiscono scritti in «vedi perche'», dove
--     si leggono.
-- **Limite noto**, scritto qui perche' non si perda: due differenze anomale uguali al
-- centesimo sulla stessa carta si chiuderebbero a vicenda. Fra chiedere ogni mese una
-- cosa che il gestionale sa gia' e questo rischio, Patrizio ha scelto il secondo
-- («se hai un estratto conto devi ricostruire l'importo», 30/12/2026).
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
  IF position('638:' in v_src) > 0 THEN
    RAISE NOTICE 'gia'' aggiornata'; RETURN;
  END IF;

  v_a :=
'             -- 637: un altro addebito con la stessa differenza fa prova solo se quella' || E'\n' ||
'             -- differenza non e'' a sua volta da chiarire. Senza questo, due anomalie' || E'\n' ||
'             -- dello stesso importo si chiuderebbero a vicenda.' || E'\n' ||
'             AND NOT EXISTS (SELECT 1 FROM public.bank_document_questions q637' || E'\n' ||
'                              WHERE q637.company_id = p_company' || E'\n' ||
'                                AND q637.kind = ''carta_residuo_addebito''' || E'\n' ||
'                                AND q637.status = ''aperta''' || E'\n' ||
'                                AND q637.bank_transaction_id = s636.settled_bank_transaction_id);' || E'\n';
  v_n := (length(v_src) - length(replace(v_src, v_a, ''))) / length(v_a);
  IF v_n <> 1 THEN RAISE EXCEPTION 'la 638 non trova il filtro della 637 (trovato % volte)', v_n; END IF;

  v_b :=
'             ;' || E'\n' ||
'          -- 638: tolto il filtro della 637 sulle domande ancora aperte. Due domande sulla' || E'\n' ||
'          -- stessa quota fissa si bloccavano a vicenda e restavano aperte per sempre,' || E'\n' ||
'          -- cioe'' la lista da compilare a mano che le regole vietano. La prova resta' || E'\n' ||
'          -- forte: stessa carta, residuo ricalcolato dal vivo (non quello salvato), e la' || E'\n' ||
'          -- differenza con il numero di addebiti finisce scritta in «vedi perche''», dove' || E'\n' ||
'          -- si legge. Limite noto: due differenze anomale uguali al centesimo sulla' || E'\n' ||
'          -- stessa carta si chiuderebbero a vicenda.' || E'\n';

  v_src := replace(v_src, v_a, v_b);
  EXECUTE v_src;
  RAISE NOTICE 'chiusura automatica: quota fissa provata da stessa carta e residuo dal vivo';
END
$do$;

COMMIT;

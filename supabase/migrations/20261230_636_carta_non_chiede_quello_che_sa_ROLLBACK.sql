-- ROLLBACK della parte A della 20261230_636 — la fattura pagata con la carta torna a
-- essere chiesta invece di essere staccata.
--
-- Da eseguire solo se lo stacco automatico si rivelasse sbagliato, cioe' se si
-- scoprisse un caso in cui il movimento del conto con piu' fatture pagava davvero
-- anche quella poi trovata sull'estratto della carta.
--
-- Il ramo del residuo (parte B della 636 e le 637-639) non si tocca qui: per quello si
-- riapplica `20261229_625_domande_chiuse_bene.sql`.
--
-- Tenant: NZ + Zago.

BEGIN;

DO $do$
DECLARE
  v_src text;
  v_a text;
  v_n integer;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_src
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'apply_card_statement';
  IF v_src IS NULL THEN RAISE EXCEPTION 'apply_card_statement non esiste'; END IF;
  IF position('636:' in v_src) = 0 THEN
    RAISE NOTICE 'la 636 non e'' applicata, non la tocco'; RETURN;
  END IF;

  v_a :=
'    -- 636: l''estratto della carta comanda. Se il movimento del conto paga anche altre' || E'\n' ||
'    -- fatture, l''aggancio di QUESTA era un di piu'' preso largo: si stacca, senza' || E'\n' ||
'    -- chiedere niente, e la riprende l''addebito della carta piu'' avanti. Resta la' || E'\n' ||
'    -- domanda solo quando quel movimento ha solo questa fattura: li'' i soldi sono' || E'\n' ||
'    -- usciti davvero due volte.' || E'\n' ||
'    IF p.bank_transaction_id IS NOT NULL' || E'\n' ||
'       AND NOT EXISTS (SELECT 1 FROM public.bank_statements b636' || E'\n' ||
'                       WHERE b636.company_id = v_company AND b636.doc_kind = ''carta''' || E'\n' ||
'                         AND b636.settled_bank_transaction_id = p.bank_transaction_id)' || E'\n' ||
'       AND NOT EXISTS (SELECT 1 FROM public.bank_transactions bx636' || E'\n' ||
'                       WHERE bx636.id = p.bank_transaction_id' || E'\n' ||
'                         AND bx636.description ~* ''(CARTA DEL CREDITO COOPERATIVO|ADDEBITO DIRETTO CARTA|ADD\.? ?DIRETTO CARTA|POSIZIONE CARTA|CARTA ?MONTEPASCHI|SALDO CARTA|ESTRATTO CONTO CARTA)'')' || E'\n' ||
'       AND (SELECT count(*) FROM public.payables p636' || E'\n' ||
'             WHERE p636.company_id = v_company' || E'\n' ||
'               AND p636.bank_transaction_id = p.bank_transaction_id) > 1 THEN' || E'\n' ||
'      INSERT INTO public.document_corrections' || E'\n' ||
'        (company_id, statement_id, document_label, target_table, target_id, field, old_value, new_value, reason)' || E'\n' ||
'      VALUES (v_company, st.id, v_label, ''payables'', p.id, ''bank_transaction_id'',' || E'\n' ||
'              p.bank_transaction_id::text, NULL,' || E'\n' ||
'              ''636: l''''estratto della carta dice che e'''' pagata con la carta; quel movimento del conto paga anche altre fatture'');' || E'\n' ||
'      UPDATE public.reconciliation_log SET status = ''rejected'',' || E'\n' ||
'             notes = COALESCE(notes, '''') || '' | '' || to_char(now() AT TIME ZONE ''Europe/Rome'', ''DD/MM/YYYY'')' || E'\n' ||
'                     || '' (636): pagata con la carta secondo l''''estratto '' || COALESCE(st.filename, '''')' || E'\n' ||
'       WHERE payable_id = p.id AND bank_transaction_id = p.bank_transaction_id AND status <> ''rejected'';' || E'\n' ||
'      UPDATE public.payables SET bank_transaction_id = NULL WHERE id = p.id;' || E'\n' ||
'      v_corrette := v_corrette + 1;' || E'\n' ||
'      SELECT * INTO p FROM public.payables WHERE id = v_one;' || E'\n' ||
'    END IF;' || E'\n' || E'\n';

  v_n := (length(v_src) - length(replace(v_src, v_a, ''))) / length(v_a);
  IF v_n <> 1 THEN RAISE EXCEPTION 'il rollback della 636 non trova il blocco (trovato % volte)', v_n; END IF;

  v_src := replace(v_src, v_a, '');
  IF position('636:' in v_src) > 0 THEN
    RAISE EXCEPTION 'resta traccia della 636 nel corpo: non eseguo';
  END IF;
  EXECUTE v_src;
  RAISE NOTICE 'apply_card_statement: tolto lo stacco automatico della 636';
END
$do$;

COMMIT;

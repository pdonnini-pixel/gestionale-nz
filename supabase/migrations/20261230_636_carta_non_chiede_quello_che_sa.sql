-- 20261230_636 — la carta non chiede quello che il gestionale sa gia' (rilievi dei revisori)
--
-- Due cose, tutte e due nate dalla revisione della 634 e 635.
--
-- A) LA FATTURA CHE L'ESTRATTO DICE PAGATA CON LA CARTA NON SI CHIEDE PIU'.
-- Patrizio, 30/12/2026: «se l'estratto della carta dice che e' stata pagata con la
-- carta, non c'e' da fare domande. E' certo, vuol dire che il gestionale per qualche
-- motivo ha sbagliato». La 635 ha corretto la singola fattura Trenitalia, ma il motore
-- avrebbe rifatto la stessa domanda al prossimo caso. Ora, nel ramo 4 di
-- `apply_card_statement`: se il movimento del conto a cui la fattura e' agganciata paga
-- **anche altre fatture**, l'aggancio di questa era un di piu' preso largo dal motore.
-- Si stacca da sola, con la traccia in `document_corrections` e la riga di
-- riconciliazione archiviata, e la riprende l'addebito della carta piu' avanti, nella
-- stessa funzione. **Si chiede solo quando quel movimento ha solo questa fattura**,
-- perche' allora i soldi sono usciti davvero due volte e lo deve guardare una persona.
--
-- B) LA «QUOTA FISSA» NON E' PIU' UN IMPORTO UGUALE QUALSIASI.
-- Nella 634 la chiusura automatica chiudeva la domanda se lo stesso importo compariva
-- come residuo di un qualunque altro addebito. Tre buchi, trovati dai revisori:
--   - non filtrava per carta: un residuo vero di Montepaschi si chiudeva perche' lo
--     stesso importo era registrato sulla BCC;
--   - bastava **un** precedente, e come precedente valeva anche il residuo parziale
--     rimasto scritto sul primo estratto di una coppia (il 72,49 di ottobre) o una
--     differenza mai spiegata (il 53,29 di agosto): due anomalie dello stesso importo
--     si chiudevano a vicenda;
--   - `count(*)` contava gli estratti, non gli addebiti, quindi il messaggio diceva un
--     numero gonfiato.
-- Ora: stessa carta (stesso emittente, come fa la 473), residuo **ricalcolato dal vivo**
-- per ogni altro addebito (non lo si legge da `applied_summary`, che puo' essere il
-- valore parziale di allora), e servono **almeno due altri addebiti** con quella stessa
-- differenza. Su NZ la quota di 3,29 € ne ha cinque: la regola regge, le anomalie no.
--
-- Tenant: NZ + Zago.
-- Rollback: 20261230_636_carta_non_chiede_quello_che_sa_ROLLBACK.sql

BEGIN;

-- ── A) apply_card_statement: stacca invece di chiedere ──────────────────────
DO $do$
DECLARE
  v_src text;
  v_a text;
  v_b text;
  v_n integer;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_src
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'apply_card_statement';
  IF v_src IS NULL THEN RAISE EXCEPTION 'apply_card_statement non esiste'; END IF;
  IF position('636:' in v_src) > 0 THEN
    RAISE NOTICE 'apply_card_statement gia'' aggiornata'; RETURN;
  END IF;

  v_a := E'    -- 4) Gia'' pagata con un altro movimento del conto: non si tocca, si chiede.\n';
  v_n := (length(v_src) - length(replace(v_src, v_a, ''))) / length(v_a);
  IF v_n <> 1 THEN RAISE EXCEPTION 'la 636 non trova il ramo 4 (trovato % volte)', v_n; END IF;

  v_b :=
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
'    END IF;' || E'\n' ||
E'\n' || v_a;

  v_src := replace(v_src, v_a, v_b);
  EXECUTE v_src;
  RAISE NOTICE 'apply_card_statement: la fattura pagata con la carta non si chiede piu''';
END
$do$;

-- ── B) la quota fissa: stessa carta, residuo dal vivo, almeno due addebiti ──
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
  IF position('636:' in v_src) > 0 THEN
    RAISE NOTICE 'chiusura automatica gia'' aggiornata'; RETURN;
  END IF;

  v_a :=
'          SELECT count(*) INTO v_n' || E'\n' ||
'            FROM (SELECT (s634.applied_summary->''addebito''->>''residuo'') AS r' || E'\n' ||
'                    FROM public.bank_statements s634' || E'\n' ||
'                   WHERE s634.company_id = p_company' || E'\n' ||
'                     AND s634.settled_bank_transaction_id IS DISTINCT FROM v_bt' || E'\n' ||
'                     AND s634.applied_summary->''addebito''->>''residuo'' ~ ''^[0-9]+(\.[0-9]+)?$''' || E'\n' ||
'                   OFFSET 0) z634' || E'\n' ||
'           WHERE z634.r::numeric = round(v_tot - v_resto, 2);' || E'\n' ||
'          IF v_n > 0 THEN' || E'\n';
  v_n := (length(v_src) - length(replace(v_src, v_a, ''))) / length(v_a);
  IF v_n <> 1 THEN RAISE EXCEPTION 'la 636 non trova il conteggio della 634 (trovato % volte)', v_n; END IF;

  v_b :=
'          -- 636: la quota fissa e'' la stessa differenza, sulla STESSA carta, su almeno' || E'\n' ||
'          -- due altri addebiti, con il residuo ricalcolato dal vivo (quello scritto in' || E'\n' ||
'          -- applied_summary puo'' essere il parziale di allora). Cosi'' due anomalie dello' || E'\n' ||
'          -- stesso importo non si chiudono a vicenda.' || E'\n' ||
'          SELECT count(DISTINCT s636.settled_bank_transaction_id) INTO v_n' || E'\n' ||
'            FROM public.bank_statements s636' || E'\n' ||
'           WHERE s636.company_id = p_company' || E'\n' ||
'             AND s636.doc_kind = ''carta''' || E'\n' ||
'             AND s636.settled_bank_transaction_id IS NOT NULL' || E'\n' ||
'             AND s636.settled_bank_transaction_id IS DISTINCT FROM v_bt' || E'\n' ||
'             AND btrim(regexp_replace(COALESCE(s636.source_label, ''''), ''\s*\*\s*\d{3,4}\s*$'', '''')) =' || E'\n' ||
'                 (SELECT btrim(regexp_replace(COALESCE(s637.source_label, ''''), ''\s*\*\s*\d{3,4}\s*$'', ''''))' || E'\n' ||
'                    FROM public.bank_statements s637' || E'\n' ||
'                   WHERE s637.company_id = p_company AND s637.settled_bank_transaction_id = v_bt' || E'\n' ||
'                   LIMIT 1)' || E'\n' ||
'             AND (SELECT round(-b636.amount, 2)' || E'\n' ||
'                         - round(COALESCE((SELECT sum(-(ct636.amount + COALESCE(ct636.fee, 0)))' || E'\n' ||
'                                             FROM public.card_transactions ct636' || E'\n' ||
'                                             JOIN public.bank_statements s638 ON s638.id = ct636.statement_id' || E'\n' ||
'                                            WHERE s638.settled_bank_transaction_id = s636.settled_bank_transaction_id), 0), 2)' || E'\n' ||
'                    FROM public.bank_transactions b636' || E'\n' ||
'                   WHERE b636.id = s636.settled_bank_transaction_id) = round(v_tot - v_resto, 2);' || E'\n' ||
'          IF v_n >= 2 THEN' || E'\n';

  v_src := replace(v_src, v_a, v_b);
  EXECUTE v_src;
  RAISE NOTICE 'chiusura automatica: la quota fissa ora si misura sulla stessa carta e su piu'' addebiti';
END
$do$;

COMMIT;

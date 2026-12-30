-- 20261230_634 — il residuo della carta si ricostruisce da solo, non si chiede
--
-- Patrizio, 30/12/2026: «se hai un estratto conto devi ricostruire l'importo, vedere la
-- differenza, c'e' scritto 72,49, accanto ci sara' una descrizione di qualcosa».
--
-- I FATTI, misurati su NZ. L'addebito mensile della carta BCC supera sempre la somma
-- degli estratti di **3,29 €**, tutti i mesi: 25/06, 27/07, 28/09, 26/10, 25/11 (ad
-- agosto 53,29, cioe' 3,29 piu' altro da guardare a parte). E' la quota fissa della
-- carta, non un mistero da chiedere ogni mese.
--
-- Le due domande aperte erano tutte e due figlie dello stesso difetto:
--   - 3,29 € (addebito del 26/10): nata il 04/11, prima che la 473 imparasse a non
--     chiedere un residuo gia' visto in un altro mese;
--   - 72,49 € (addebito del 25/11): nata il 04/12 mentre si caricavano i due estratti
--     di ottobre. Il primo elaborato (*3145) ha visto solo se stesso, 2.253,37, e ha
--     chiesto 72,49. Il secondo (*5388, 69,20) ha visto il gruppo intero, 2.322,57, e
--     ha scritto il residuo giusto, 3,29, senza chiedere niente. **69,20 + 3,29 =
--     72,49**: la domanda era gia' superata nel momento stesso in cui e' nata.
--
-- IL DIFETTO: `bank_doc_questions_chiudi_risolte` ricalcola il residuo solo sugli
-- estratti scritti nel contesto della domanda (`q.context->'statements'`), cioe' quelli
-- che c'erano allora. Un estratto arrivato dopo per lo stesso addebito non entra nel
-- conto, e la domanda resta aperta con un numero che non e' piu' vero.
--
-- COSA CAMBIA (innesto sul corpo vivo):
--   1. il residuo si ricalcola su **tutti** gli estratti che il gestionale ha collegato
--      a quell'addebito, piu' quelli del contesto;
--   2. se la differenza che resta e' la stessa gia' registrata per un altro addebito
--      (la quota fissa), la domanda si chiude da sola scrivendo quante volte si e'
--      vista. Non si chiede piu' una cosa che il gestionale sa gia'.
-- Quello che resta davvero senza spiegazione continua a essere chiesto.
--
-- Tenant: NZ + Zago.
-- Rollback: 20261230_634_residuo_carta_ricostruito_ROLLBACK.sql

BEGIN;

DO $do$
DECLARE
  v_src text;
  v_vecchio text;
  v_nuovo text;
  v_n integer;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_src
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'bank_doc_questions_chiudi_risolte';
  IF v_src IS NULL THEN
    RAISE EXCEPTION 'bank_doc_questions_chiudi_risolte non esiste su questo database';
  END IF;
  IF position('634:' in v_src) > 0 THEN
    RAISE NOTICE 'gia'' aggiornata, non la tocco';
    RETURN;
  END IF;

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

  v_n := (length(v_src) - length(replace(v_src, v_vecchio, ''))) / length(v_vecchio);
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'la 634 non trova il punto atteso (trovato % volte)', v_n;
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
'          -- fissa della carta (BCC: 3,29 € al mese). Il gestionale lo sa gia'' e non' || E'\n' ||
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

  v_src := replace(v_src, v_vecchio, v_nuovo);
  EXECUTE v_src;
  RAISE NOTICE 'bank_doc_questions_chiudi_risolte: il residuo della carta si ricostruisce dal gruppo intero';
END
$do$;

COMMIT;

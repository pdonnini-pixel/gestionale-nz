-- 20261229_622_domande_banca_si_chiudono_da_sole.sql — NZ + Zago.
--
-- IL CASO (Patrizio, 29/12/2026). In Banche → Documenti banca c'erano otto domande
-- aperte, alcune di inizio novembre. Il problema di fondo: una domanda nasce quando
-- un caricamento trova qualcosa che non torna, ma **si chiude solo se qualcuno
-- risponde in chat**. Se invece il problema viene risolto altrove (il collegamento
-- busta-disposizione nasce nelle paghe, l'effetto si abbina nella distinta, la
-- fattura si sgancia nello Scadenzario), la domanda resta li' a chiedere una cosa
-- gia' fatta. E' successo due volte, il 01 e il 02/12, e tutte e due si sono chiuse a
-- mano con una migration (506 e 520, sulla distinta).
--
-- LA REGOLA, come la 1a regola granitica del progetto: il gestionale non chiede
-- all'utente un dato che puo' ricavare da solo, e **non lascia aperta una domanda
-- il cui problema non esiste piu'**.
--
-- COSA FA. `bank_doc_questions_chiudi_risolte(company)` guarda una per una le
-- domande aperte e, per i tipi di cui sa verificare l'esito, controlla sui dati
-- veri se il problema c'e' ancora. Se non c'e' piu': `status = 'risolta'`,
-- `resolution` con scritto **cosa** l'ha risolta e **quando**, e un messaggio di
-- sistema nel thread, cosi' in chat si legge la ragione della chiusura invece di
-- vedere sparire una riga.
--
-- I CRITERI, tipo per tipo (chi aggiunge un tipo di domanda aggiunga qui il suo):
--   stipendio_non_abbinato  la disposizione ha ora buste collegate
--                           (payroll_payment_links sul suo bank_transaction_id)
--   buste_non_pagate        nessuna busta di quel mese e filiale e' piu' scoperta
--   carta_residuo_addebito  il residuo fra addebito e spese degli estratti e' sceso
--                           a zero (un centesimo di tolleranza)
--   carta_fattura_gia_pagata il doppio pagamento non c'e' piu': o la riga della
--                           carta non punta piu' a quella fattura, o la fattura non
--                           ha piu' il movimento di conto
--   riba_non_trovata        la riga della distinta e' abbinata (matched/confirmed)
--   riga_ambigua            e le rate agganciate tornano con l'importo della riga
--   movimento_non_in_estratto il movimento non c'e' piu' (era un doppione, tolto)
-- `quadratura` NON si chiude da sola: per dire che un saldo torna serve il
-- documento, non un calcolo nostro.
--
-- QUANDO GIRA. Ogni notte, in coda a `run_daily_reconciliation()`, dopo che tutti
-- gli altri motori hanno fatto il loro lavoro: cosi' una domanda risolta durante il
-- giorno sparisce entro la mattina. E su richiesta, dalla pagina, con la RPC
-- `bank_doc_chiudi_risolte()`, perche' chi ha appena sistemato una cosa veda
-- l'elenco pulirsi subito.
--
-- NON TOCCA: le domande il cui problema c'e' ancora, quelle di tipo `quadratura`,
-- i dati di banca, le buste, le rate. Non cancella niente: cambia solo lo stato di
-- una domanda, e lo scrive.
--
-- CORRETTA DALLA 625 (stesso giorno, rilievi dei revisori): il criterio della carta
-- guardava solo `ct.payable_id` e non `extra_payable_ids`, il ramo della distinta
-- usava `riga_ambigua` al posto di `riba_ambigua`, i due rami che cercano un
-- movimento sparito non scattavano (la colonna e' ON DELETE SET NULL) e l'UPDATE non
-- ricontrollava lo stato. Questo file resta com'e' stato applicato: la versione viva
-- della funzione e' quella della 625.
--
-- Rollback: 20261229_622_domande_banca_si_chiudono_da_sole_ROLLBACK.sql

BEGIN;

CREATE OR REPLACE FUNCTION public.bank_doc_questions_chiudi_risolte(p_company uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
DECLARE
  q        record;
  v_perche text;
  v_chiuse int := 0;
  v_per_tipo jsonb := '{}'::jsonb;
  v_n      int;
  v_tot    numeric;
  v_resto  numeric;
  v_rata   record;
BEGIN
  IF p_company IS NULL THEN
    RETURN jsonb_build_object('chiuse', 0, 'motivo', 'nessuna azienda');
  END IF;

  FOR q IN
    SELECT * FROM public.bank_document_questions
     WHERE company_id = p_company AND status = 'aperta'
     ORDER BY created_at
  LOOP
    v_perche := NULL;

    -- 1) la disposizione per emolumenti ha trovato le sue buste
    IF q.kind = 'stipendio_non_abbinato' AND q.bank_transaction_id IS NOT NULL THEN
      SELECT count(*), string_agg(DISTINCT l.outlet_code || ' ' || l.month || '/' || l.year, ', ')
        INTO v_n, v_perche
        FROM public.payroll_payment_links l
       WHERE l.bank_transaction_id = q.bank_transaction_id;
      IF v_n > 0 THEN
        v_perche := 'La disposizione risulta ora collegata a ' || v_n
                    || CASE WHEN v_n = 1 THEN ' busta paga' ELSE ' buste paga' END
                    || ' (' || COALESCE(v_perche, '?') || '): l''abbinamento e'' stato fatto nelle paghe.';
      ELSE
        v_perche := NULL;
      END IF;

    -- 2) le buste di quel mese e filiale non sono piu' scoperte
    ELSIF q.kind = 'buste_non_pagate'
      AND q.context ? 'year' AND q.context ? 'month' AND q.context ? 'outlet_code' THEN
      SELECT count(*) FILTER (WHERE l.id IS NULL), count(*)
        INTO v_n, v_tot
        FROM public.employee_cost_slips s
        LEFT JOIN public.payroll_payment_links l ON l.slip_id = s.id
       WHERE s.company_id = p_company
         AND s.year = (q.context->>'year')::int
         AND s.month = (q.context->>'month')::int
         AND COALESCE(s.outlet_code, '?') = (q.context->>'outlet_code')
         AND COALESCE(s.netto, 0) > 0;
      IF v_tot > 0 AND v_n = 0 THEN
        v_perche := 'Tutte le ' || v_tot::int || ' buste di quel mese risultano ora pagate: '
                    || 'il collegamento con la banca e'' stato fatto nelle paghe.';
      END IF;

    -- 3) il residuo dell'addebito della carta e' sceso a zero
    ELSIF q.kind = 'carta_residuo_addebito' AND q.bank_transaction_id IS NOT NULL THEN
      SELECT round(-b.amount, 2) INTO v_tot
        FROM public.bank_transactions b WHERE b.id = q.bank_transaction_id;
      IF v_tot IS NULL THEN
        v_perche := 'Il movimento dell''addebito non c''e'' piu'': la domanda non ha piu'' oggetto.';
      ELSIF q.context ? 'statements' THEN
        SELECT round(COALESCE(sum(-(ct.amount + COALESCE(ct.fee, 0))), 0), 2) INTO v_resto
          FROM public.card_transactions ct
         WHERE ct.statement_id = ANY (ARRAY(SELECT jsonb_array_elements_text(q.context->'statements')::uuid));
        IF abs(v_tot - v_resto) <= 0.01 THEN
          v_perche := 'Le spese degli estratti ora fanno ' || public.fn_eur_it(v_resto)
                      || ' e coprono l''addebito di ' || public.fn_eur_it(v_tot)
                      || ': il residuo non c''e'' piu''.';
        END IF;
      END IF;

    -- 4) la fattura non risulta piu' pagata due volte
    ELSIF q.kind = 'carta_fattura_gia_pagata'
      AND q.context ? 'payable_id' AND q.context ? 'card_transaction_id' THEN
      SELECT count(*) INTO v_n
        FROM public.card_transactions ct
        JOIN public.payables p ON p.id = ct.payable_id
       WHERE ct.id = (q.context->>'card_transaction_id')::uuid
         AND p.id = (q.context->>'payable_id')::uuid
         AND p.bank_transaction_id IS NOT NULL;
      IF v_n = 0 THEN
        v_perche := 'La fattura non risulta piu'' pagata due volte: o la spesa della carta e'' stata '
                    || 'staccata, o il movimento di conto e'' stato tolto dalla fattura.';
      END IF;

    -- 5) la riga della distinta e' stata abbinata, e le rate tornano
    ELSIF q.kind IN ('riba_non_trovata', 'riga_ambigua')
      AND q.riba_distinta_id IS NOT NULL AND q.context ? 'row_no' THEN
      SELECT rl.match_status, rl.raw_amount,
             (SELECT string_agg(p.invoice_number, ' + ' ORDER BY p.invoice_number)
                FROM public.payables p WHERE p.id = ANY (rl.matched_payable_ids)) AS numeri,
             (SELECT round(sum(p.gross_amount), 2)
                FROM public.payables p WHERE p.id = ANY (rl.matched_payable_ids)) AS somma
        INTO v_rata
        FROM public.riba_distinta_lines rl
       WHERE rl.distinta_id = q.riba_distinta_id
         AND rl.row_no = (q.context->>'row_no')::int
         AND rl.match_status IN ('matched', 'confirmed')
         AND COALESCE(array_length(rl.matched_payable_ids, 1), 0) > 0;
      IF FOUND AND v_rata.somma IS NOT NULL AND abs(v_rata.somma - v_rata.raw_amount) <= 0.011 THEN
        v_perche := 'L''effetto e'' ora abbinato nella distinta (' || v_rata.match_status
                    || ') alle rate ' || COALESCE(v_rata.numeri, '?')
                    || ', somma ' || public.fn_eur_it(v_rata.somma) || '.';
      END IF;

    -- 6) il movimento che l'estratto non conteneva e' stato tolto
    ELSIF q.kind = 'movimento_non_in_estratto' AND q.bank_transaction_id IS NOT NULL THEN
      IF NOT EXISTS (SELECT 1 FROM public.bank_transactions b WHERE b.id = q.bank_transaction_id) THEN
        v_perche := 'Il movimento non c''e'' piu'' nel gestionale: era un doppione ed e'' stato tolto.';
      END IF;
    END IF;

    IF v_perche IS NOT NULL THEN
      UPDATE public.bank_document_questions
         SET status = 'risolta',
             resolution = 'Chiusa da sola il '
                          || to_char(now() AT TIME ZONE 'Europe/Rome', 'DD/MM/YYYY')
                          || ': ' || v_perche
                          || ' (il problema e'' stato risolto fuori da questa pagina, migration 622)',
             resolved_at = now(),
             updated_at = now()
       WHERE id = q.id;

      INSERT INTO public.bank_document_messages (company_id, question_id, author, body)
      VALUES (p_company, q.id, 'sistema', 'Non serve piu'' rispondere: ' || v_perche);

      v_chiuse := v_chiuse + 1;
      v_per_tipo := jsonb_set(v_per_tipo, ARRAY[q.kind],
                              to_jsonb(COALESCE((v_per_tipo->>q.kind)::int, 0) + 1));
    END IF;
  END LOOP;

  RETURN jsonb_build_object('chiuse', v_chiuse, 'per_tipo', v_per_tipo);
END;
$function$;

REVOKE ALL ON FUNCTION public.bank_doc_questions_chiudi_risolte(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bank_doc_questions_chiudi_risolte(uuid) TO service_role;

-- RPC per la pagina: chi sta guardando l'elenco lo vede pulirsi subito, senza
-- aspettare la notte. L'azienda viene dal JWT, mai da chi chiama.
CREATE OR REPLACE FUNCTION public.bank_doc_chiudi_risolte()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
DECLARE v_company uuid;
BEGIN
  PERFORM public.ruoli_operativi_non_qui(); -- migration 380
  v_company := public.get_my_company_id();
  IF v_company IS NULL THEN
    RETURN jsonb_build_object('chiuse', 0, 'motivo', 'nessuna azienda nel profilo');
  END IF;
  RETURN public.bank_doc_questions_chiudi_risolte(v_company);
END;
$function$;

REVOKE ALL ON FUNCTION public.bank_doc_chiudi_risolte() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bank_doc_chiudi_risolte() TO authenticated, service_role;

COMMIT;

-- 20261229_625_domande_chiuse_bene.sql — NZ + Zago.
--
-- Correzioni alla 622, tutte da rilievi dei revisori del 29/12/2026. La 622 e' gia'
-- applicata e il suo cron gira ogni mattina, quindi non si riscrive: si corregge qui.
--
-- 1. BLOCCANTE: `carta_fattura_gia_pagata` si chiudeva da sola quando la fattura
--    contestata stava in `card_transactions.extra_payable_ids`. La domanda nasce per
--    OGNI scadenza della spesa (migration 473), ma il controllo guardava solo
--    `ct.payable_id`: per le altre il conto dava zero e la domanda veniva chiusa con
--    scritto che il doppio pagamento non c'era piu', il che era falso. Oggi su NZ non
--    e' ancora successo (zero domande di quel tipo su una scadenza «extra»), ma il
--    criterio era sbagliato. Ora guarda anche `extra_payable_ids`.
-- 2. Il tipo della distinta e' `riba_ambigua` (migration 267 e 347), non
--    `riga_ambigua`, che e' la riga ambigua dell'ESTRATTO CONTO (263) e non ha
--    `riba_distinta_id`: il ramo non poteva scattare. Ora e' quello giusto.
-- 3. `bank_document_questions.bank_transaction_id` e' ON DELETE SET NULL (verificato:
--    `confdeltype = 'n'`), quindi quando il movimento viene tolto la colonna si
--    svuota e i due rami che cercano proprio un movimento sparito
--    (`movimento_non_in_estratto`, e l'addebito della carta) non scattavano mai.
--    L'id si rilegge da `subject_key`, dove resta scritto.
-- 4. L'UPDATE ora ricontrolla `status = 'aperta'` e il messaggio di sistema si scrive
--    solo `IF FOUND`: la RPC parte a ogni apertura della pagina e dopo ogni risposta,
--    quindi puo' correre insieme al cron o a un'altra scheda, e senza il filtro
--    sovrascriveva la risoluzione scritta da `bank-doc-chat`.
-- 5. Difesa in profondita': ogni lettura filtra `company_id`, anche dove
--    l'identificativo arriva dal `context` della domanda.
--
-- COSA NON CAMBIA: i criteri gia' prudenti (stipendi, buste, residuo della carta,
-- `riba_non_trovata`) e il fatto che la `quadratura` non si chiuda mai da sola.
--
-- LIMITE NOTO (rilievo, non corretto qui): il residuo della carta si misura sommando
-- le righe degli estratti elencati in `context.statements`. Un estratto dello stesso
-- addebito caricato DOPO la domanda non e' in quell'elenco, quindi la domanda resta
-- aperta anche se il residuo e' stato spiegato: sbaglia per eccesso di prudenza, che
-- e' il verso giusto.
--
-- Rollback: 20261229_625_domande_chiuse_bene_ROLLBACK.sql (rimette la 622)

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
  v_bt     uuid;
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

    -- 625: il movimento della domanda. La chiave esterna e' ON DELETE SET NULL,
    -- quindi quando il movimento viene tolto la colonna si svuota: l'id resta solo
    -- in subject_key («bt-non-in-estratto:<id>», «carta-residuo:<id>»), da cui lo
    -- si rilegge. Senza questo i due rami che cercano un movimento sparito non
    -- scattavano mai (rilievo dei revisori, 29/12/2026).
    v_bt := q.bank_transaction_id;
    IF v_bt IS NULL AND q.subject_key ~ '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      v_bt := (regexp_match(q.subject_key, '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$'))[1]::uuid;
    END IF;

    IF q.kind = 'stipendio_non_abbinato' AND v_bt IS NOT NULL THEN
      SELECT count(*), string_agg(DISTINCT l.outlet_code || ' ' || l.month || '/' || l.year, ', ')
        INTO v_n, v_perche
        FROM public.payroll_payment_links l
       WHERE l.bank_transaction_id = v_bt AND l.company_id = p_company;
      IF v_n > 0 THEN
        v_perche := 'La disposizione risulta ora collegata a ' || v_n
                    || CASE WHEN v_n = 1 THEN ' busta paga' ELSE ' buste paga' END
                    || ' (' || COALESCE(v_perche, '?') || '): l''abbinamento e'' stato fatto nelle paghe.';
      ELSE
        v_perche := NULL;
      END IF;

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

    ELSIF q.kind = 'carta_residuo_addebito' THEN
      SELECT round(-b.amount, 2) INTO v_tot
        FROM public.bank_transactions b WHERE b.id = v_bt AND b.company_id = p_company;
      IF v_tot IS NULL THEN
        v_perche := 'Il movimento dell''addebito non c''e'' piu'': la domanda non ha piu'' oggetto.';
      ELSIF q.context ? 'statements' THEN
        SELECT round(COALESCE(sum(-(ct.amount + COALESCE(ct.fee, 0))), 0), 2) INTO v_resto
          FROM public.card_transactions ct
         WHERE ct.company_id = p_company
           AND ct.statement_id = ANY (ARRAY(SELECT jsonb_array_elements_text(q.context->'statements')::uuid));
        IF abs(v_tot - v_resto) <= 0.01 THEN
          v_perche := 'Le spese degli estratti ora fanno ' || public.fn_eur_it(v_resto)
                      || ' e coprono l''addebito di ' || public.fn_eur_it(v_tot)
                      || ': il residuo non c''e'' piu''.';
        END IF;
      END IF;

    ELSIF q.kind = 'carta_fattura_gia_pagata'
      AND q.context ? 'payable_id' AND q.context ? 'card_transaction_id' THEN
      -- 625: la domanda nasce per OGNI scadenza della spesa (473), quindi anche per
      -- quelle in extra_payable_ids. Guardare solo ct.payable_id faceva risultare
      -- risolta una domanda su una scadenza del gruppo, con un doppio pagamento che
      -- spariva dall'elenco senza essere stato guardato.
      SELECT count(*) INTO v_n
        FROM public.card_transactions ct
        JOIN public.payables p
          ON p.id = ct.payable_id
          OR p.id = ANY (COALESCE(ct.extra_payable_ids, '{}'::uuid[]))
       WHERE ct.id = (q.context->>'card_transaction_id')::uuid
         AND ct.company_id = p_company
         AND p.id = (q.context->>'payable_id')::uuid
         AND p.bank_transaction_id IS NOT NULL;
      IF v_n = 0 THEN
        v_perche := 'La fattura non risulta piu'' pagata due volte: o la spesa della carta e'' stata '
                    || 'staccata, o il movimento di conto e'' stato tolto dalla fattura.';
      END IF;

    -- 625: il tipo della distinta e' «riba_ambigua» (migration 267 e 347).
    -- «riga_ambigua» e' un'altra cosa, la riga ambigua dell'ESTRATTO CONTO (263):
    -- non ha riba_distinta_id, quindi finiva in un ramo che non poteva scattare.
    ELSIF q.kind IN ('riba_non_trovata', 'riba_ambigua')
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

    ELSIF q.kind = 'movimento_non_in_estratto' AND v_bt IS NOT NULL THEN
      IF NOT EXISTS (SELECT 1 FROM public.bank_transactions b WHERE b.id = v_bt) THEN
        v_perche := 'Il movimento non c''e'' piu'' nel gestionale: era un doppione ed e'' stato tolto.';
      END IF;
    END IF;

    IF v_perche IS NOT NULL THEN
      -- 625: l'UPDATE ricontrolla lo stato. La RPC parte a ogni apertura della
      -- pagina e dopo ogni risposta in chat, quindi puo' correre insieme al cron o a
      -- un'altra scheda: senza questo filtro si sovrascriveva la risoluzione scritta
      -- da bank-doc-chat e si aggiungeva un secondo messaggio uguale.
      UPDATE public.bank_document_questions
         SET status = 'risolta',
             resolution = 'Chiusa da sola il '
                          || to_char(now() AT TIME ZONE 'Europe/Rome', 'DD/MM/YYYY')
                          || ': ' || v_perche
                          || ' (il problema e'' stato risolto fuori da questa pagina, migration 622)',
             resolved_at = now(),
             updated_at = now()
       WHERE id = q.id AND status = 'aperta' AND company_id = p_company;

      IF FOUND THEN
        INSERT INTO public.bank_document_messages (company_id, question_id, author, body)
        VALUES (p_company, q.id, 'sistema', 'Non serve piu'' rispondere: ' || v_perche);

        v_chiuse := v_chiuse + 1;
        v_per_tipo := jsonb_set(v_per_tipo, ARRAY[q.kind],
                                to_jsonb(COALESCE((v_per_tipo->>q.kind)::int, 0) + 1));
      END IF;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('chiuse', v_chiuse, 'per_tipo', v_per_tipo);
END;
$function$;

REVOKE ALL ON FUNCTION public.bank_doc_questions_chiudi_risolte(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bank_doc_questions_chiudi_risolte(uuid) TO service_role;

COMMIT;

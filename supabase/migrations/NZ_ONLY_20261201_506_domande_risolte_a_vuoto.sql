-- =============================================================================
-- NZ_ONLY — le domande rimaste aperte su righe di distinta gia' risolte
-- Applicata su NZ il 01/12/2026 via MCP. Dati NZ-specifici: non si replica.
-- Solo `status` e `resolution` di 2 domande. Backup in _bkp_domande_chiuse_20261201.
-- =============================================================================
--
-- IL CASO. Patrizio, 01/12/2026: «b sì». Sulla distinta del 27/11 due domande
-- erano rimaste aperte su righe che il lavoro aveva gia' risolto:
--   riga 1  ARCO SPEDIZIONI, 504,10 €  (`matched`, rata V1/0075877 da 504,10)
--   riga 4  S.B.A., 11.083,94 €        (`confirmed`, 983FV2026 + 965FV2026)
-- Sulla riga 4 la domanda diceva ancora «ha 4 rate», il quadro di prima del
-- ritorno a due rate del 30/11. Chi apre l'elenco delle domande legge due cose
-- da fare che sono gia' fatte.
--
-- COSA FA. Chiude le domande di questa distinta la cui riga e' `matched` o
-- `confirmed` e ha rate agganciate, scrivendo nella risoluzione quali rate sono e
-- quanto fanno. Si chiude SOLO se il conto torna, con un centesimo di tolleranza
-- per l'arrotondamento della divisione in rate (la riga 4 fa 11.083,95 contro
-- 11.083,94: e' il centesimo noto, vedi PAYMENT_PLAN_NOTES). Se non torna, la
-- domanda resta aperta e la migration lo segnala.
--
-- NON TOCCA: le domande delle righe ancora `unmatched` (i cinque effetti
-- cumulativi), nessuna rata, nessun importo.
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public._bkp_domande_chiuse_20261201 AS
SELECT q.id, q.subject_key, q.status, q.resolution, q.resolved_at, q.question
  FROM public.bank_document_questions q
 WHERE q.riba_distinta_id = '7d739331-f9ba-4849-aed0-b62505b9fcc5';
ALTER TABLE public._bkp_domande_chiuse_20261201 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_domande_chiuse_20261201 FROM anon, authenticated;

DO $$
DECLARE
  v_chiuse int := 0;
  r        record;
  v_testo  text;
BEGIN
  FOR r IN
    SELECT q.id AS qid, rl.row_no, rl.raw_supplier, rl.raw_amount, rl.match_status,
           (SELECT string_agg(p.invoice_number, ' + ' ORDER BY p.invoice_number)
              FROM public.payables p WHERE p.id = ANY (rl.matched_payable_ids)) AS numeri,
           (SELECT round(sum(p.gross_amount), 2)
              FROM public.payables p WHERE p.id = ANY (rl.matched_payable_ids)) AS somma
      FROM public.bank_document_questions q
      JOIN public.riba_distinta_lines rl
        ON rl.distinta_id = q.riba_distinta_id
       AND rl.row_no = (q.context->>'row_no')::int
     WHERE q.riba_distinta_id = '7d739331-f9ba-4849-aed0-b62505b9fcc5'
       AND q.status <> 'risolta'
       AND rl.match_status IN ('matched', 'confirmed')
       AND COALESCE(array_length(rl.matched_payable_ids, 1), 0) > 0
     ORDER BY rl.row_no
  LOOP
    IF r.somma IS NULL OR abs(r.somma - r.raw_amount) > 0.011 THEN
      RAISE WARNING '506: riga % lasciata aperta, le rate fanno % contro %',
        r.row_no, r.somma, r.raw_amount;
      CONTINUE;
    END IF;

    v_testo := 'Risolta il 01/12/2026: l''effetto e'' gia'' abbinato nella distinta ('
               || r.match_status || ') alle rate ' || COALESCE(r.numeri, '?')
               || ', somma ' || to_char(r.somma, 'FM999G999D00') || ' €'
               || CASE WHEN abs(r.somma - r.raw_amount) > 0.001
                       THEN ' (un centesimo di arrotondamento sulla divisione in rate)'
                       ELSE '' END
               || '. La domanda era rimasta aperta dopo l''abbinamento.';

    UPDATE public.bank_document_questions
       SET status = 'risolta',
           resolution = v_testo,
           resolved_at = now(),
           updated_at = now()
     WHERE id = r.qid;
    v_chiuse := v_chiuse + 1;
  END LOOP;

  IF v_chiuse = 0 THEN
    RAISE EXCEPTION '506: nessuna domanda chiusa, controllare prima di ripetere';
  END IF;
  RAISE NOTICE '506: % domande chiuse', v_chiuse;
END $$;

COMMIT;

-- =============================================================================
-- ESITO VERIFICATO su NZ il 01/12/2026: 2 domande chiuse (righe 1 e 4).
-- Restano aperte le 5 dei cinque effetti cumulativi, che e' giusto.
-- =============================================================================

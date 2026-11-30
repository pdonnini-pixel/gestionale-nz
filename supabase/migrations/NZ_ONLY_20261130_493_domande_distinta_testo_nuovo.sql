-- =============================================================================
-- NZ_ONLY — Le 7 domande aperte della distinta 139611727 prendono il testo nuovo
-- Applicata su NZ il 30/11/2026 via MCP. Dati NZ-specifici: non si replica.
-- Solo UPDATE del testo e del fornitore sulle righe. Backup in
-- public._bkp_riba_domande_20261130 e public._bkp_riba_righe_20261130.
-- =============================================================================
--
-- PERCHE'. La 490 cambia la domanda che il motore fa quando un effetto cumulativo
-- non trova le sue rate: non piu' «ma nel gestionale non trovo rate che tornino.
-- Le fatture sono registrate?», ma di chi e' l'effetto, quante rate di quel
-- fornitore scadono quel giorno, quanto sommano e quanto manca. Il testo nuovo
-- vale pero' solo per le domande FUTURE: `fn_bank_doc_ask` non riscrive una
-- domanda che esiste gia' (e fa bene, e' il suo mestiere).
--
-- Le 7 domande che Sabrina ha davanti adesso, nate alle 08:41 del 30/11, portano
-- quindi ancora il testo vecchio, che le chiede una cosa che il sistema sa
-- (le fatture ci sono tutte). Patrizio, 30/11/2026: «Sì, riscrivile».
--
-- COSA FA.
--   1. Backup del testo di prima e delle righe di distinta.
--   2. Riscrive la domanda con lo stesso format della 490, prendendo il contenuto
--      da `riba_gruppo_proposto` (la stessa funzione che userebbe il motore).
--   3. Scrive sulle righe `matched_supplier_id` e la nota con rate, somma e
--      differenza: cosi' il modale della distinta mostra le rate di QUEL fornitore
--      invece di tutte, che e' la parte che serve davvero per comporre a mano.
--
-- NON FA. Non tocca nessun importo, nessuna rata, nessuno stato: ne' delle
-- scadenze, ne' delle righe di distinta (il `match_status` resta `unmatched`).
--
-- Rollback: NZ_ONLY_20261130_493_domande_distinta_testo_nuovo_ROLLBACK.sql
-- =============================================================================

BEGIN;

CREATE TABLE public._bkp_riba_domande_20261130 AS
SELECT q.* FROM public.bank_document_questions q
WHERE q.riba_distinta_id = '7d739331-f9ba-4849-aed0-b62505b9fcc5' AND q.status = 'aperta';
ALTER TABLE public._bkp_riba_domande_20261130 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_riba_domande_20261130 FROM anon, authenticated;

CREATE TABLE public._bkp_riba_righe_20261130 AS
SELECT rl.* FROM public.riba_distinta_lines rl
WHERE rl.distinta_id = '7d739331-f9ba-4849-aed0-b62505b9fcc5';
ALTER TABLE public._bkp_riba_righe_20261130 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_riba_righe_20261130 FROM anon, authenticated;

DO $$
DECLARE
  v_q      int := 0;
  v_righe  int := 0;
  r        record;
  v_grp    jsonb;
  v_testo  text;
BEGIN
  FOR r IN
    SELECT q.id AS q_id, rl.id AS line_id, rl.company_id, rl.distinta_id, rl.row_no,
           rl.raw_supplier, rl.raw_vat, rl.raw_amount, rl.raw_due_date, rl.raw_causale,
           d.supporto, d.file_name
      FROM public.bank_document_questions q
      JOIN public.riba_distinte d ON d.id = q.riba_distinta_id
      JOIN public.riba_distinta_lines rl
        ON rl.distinta_id = d.id AND rl.row_no = (q.context->>'row_no')::int
     WHERE q.riba_distinta_id = '7d739331-f9ba-4849-aed0-b62505b9fcc5'
       AND q.status = 'aperta'
       AND q.kind = 'riba_non_trovata'
  LOOP
    v_grp := public.riba_gruppo_proposto(r.company_id, r.distinta_id, r.row_no, r.raw_vat,
               r.raw_supplier, r.raw_amount, r.raw_due_date, r.raw_causale);

    v_testo := format('Nella distinta %s c''e'' un effetto di %s a favore di %s (P.IVA %s) con scadenza %s («%s»): %s',
                 COALESCE(r.supporto, r.file_name, ''), public.fn_eur_it(r.raw_amount),
                 COALESCE(r.raw_supplier, '?'), COALESCE(NULLIF(r.raw_vat, ''), '?'),
                 to_char(r.raw_due_date, 'DD/MM/YYYY'), left(COALESCE(r.raw_causale, ''), 120),
                 COALESCE(v_grp->>'testo', 'nel gestionale non trovo rate che tornino'));

    UPDATE public.bank_document_questions
       SET question = v_testo, updated_at = now()
     WHERE id = r.q_id AND status = 'aperta';
    v_q := v_q + 1;

    UPDATE public.riba_distinta_lines
       SET matched_supplier_id = COALESCE(matched_supplier_id, NULLIF(v_grp->>'fornitore_id', '')::uuid),
           note = CASE WHEN COALESCE((v_grp->>'n')::int, 0) > 0
                       THEN (v_grp->>'n') || ' rate il ' || to_char(r.raw_due_date, 'DD/MM/YYYY')
                            || ' per ' || public.fn_eur_it((v_grp->>'somma')::numeric)
                            || ', differenza ' || public.fn_eur_it((v_grp->>'differenza')::numeric)
                       ELSE note END
     WHERE id = r.line_id;
    v_righe := v_righe + 1;
  END LOOP;

  IF v_q = 0 THEN
    RAISE EXCEPTION 'Nessuna domanda aperta da riscrivere: controllare prima di ripetere';
  END IF;
  RAISE NOTICE 'Riscritte % domande e % righe', v_q, v_righe;
END $$;

COMMIT;

-- =============================================================================
-- VERIFICA
--   SELECT left(question, 200) FROM public.bank_document_questions
--    WHERE riba_distinta_id = '7d739331-f9ba-4849-aed0-b62505b9fcc5' AND status = 'aperta';
--   -- nessuna deve contenere «Le fatture sono registrate?»
--   SELECT raw_supplier, matched_supplier_id IS NOT NULL AS con_fornitore, note
--     FROM public.riba_distinta_lines
--    WHERE distinta_id = '7d739331-f9ba-4849-aed0-b62505b9fcc5' AND match_status = 'unmatched';
-- =============================================================================

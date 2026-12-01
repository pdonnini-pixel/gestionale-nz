-- =============================================================================
-- NZ_ONLY — le DOMANDE aperte della distinta del 27/11/2026 prendono i numeri di oggi
-- Applicata su NZ il 01/12/2026 via MCP. Dati NZ-specifici: non si replica.
-- Solo il campo `question` di 5 domande. Backup in _bkp_domande_distinta_20261201.
-- =============================================================================
--
-- IL CASO, che e' il seguito della 503. La 503 ha sistemato la nota sulla riga di
-- distinta, ma il testo che Sabrina legge davvero sta in `bank_document_questions`,
-- e la 493 ce l'aveva copiato il 30/11. Da allora i dati sono cambiati di nuovo
-- (la 500 su SHINE), e la domanda di SHINE diceva ancora «ha 6 rate che scadono il
-- 30/11/2026 per 8.091,65 €» quando le rate sono 2. Rilievo trovato il 01/12 anche
-- dal revisore del database, che ha chiesto la verifica: confermata sui dati.
--
-- COSA FA. Per ogni domanda aperta di quella distinta la cui riga e' ancora
-- `unmatched`, tiene il prefisso che descrive l'effetto (numero della distinta,
-- importo, fornitore, P.IVA, scadenza, causale: quello non invecchia, viene dal
-- documento) e sostituisce solo la **coda**, cioe' la parte che il motore genera,
-- con quello che `riba_gruppo_proposto` dice adesso. Il prefisso si riconosce dal
-- marcatore «»): » con cui la 490 separa le due parti; se non c'e', la domanda si
-- lascia com'e'.
--
-- NON TOCCA lo stato di nessuna domanda, nessuna rata, nessun aggancio. In
-- particolare NON chiude le due domande che restano aperte su righe gia' risolte
-- (riga 1 ARCO, abbinata; riga 4 S.B.A. 11.083,94, confermata): se una domanda va
-- chiusa lo decide Patrizio, non una migration.
-- =============================================================================

BEGIN;

CREATE TABLE public._bkp_domande_distinta_20261201 AS
SELECT q.id, q.subject_key, q.status, q.question, q.context
  FROM public.bank_document_questions q
 WHERE q.riba_distinta_id = '7d739331-f9ba-4849-aed0-b62505b9fcc5';
ALTER TABLE public._bkp_domande_distinta_20261201 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_domande_distinta_20261201 FROM anon, authenticated;

DO $$
DECLARE
  v_distinta uuid := '7d739331-f9ba-4849-aed0-b62505b9fcc5';
  v_used     uuid[];
  v_marker   text := '»): ';
  v_scritte  int := 0;
  v_saltate  int := 0;
  r          record;
  v_testo    text;
  v_pos      int;
  v_nuova    text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.riba_distinte d WHERE d.id = v_distinta) THEN
    RAISE EXCEPTION '504: distinta non trovata';
  END IF;

  SELECT COALESCE(array_agg(u) FILTER (WHERE u IS NOT NULL), ARRAY[]::uuid[])
    INTO v_used
    FROM public.riba_distinta_lines rl
    LEFT JOIN LATERAL unnest(COALESCE(rl.matched_payable_ids, ARRAY[]::uuid[])) AS u ON true
   WHERE rl.distinta_id = v_distinta AND rl.match_status <> 'unmatched';

  FOR r IN
    SELECT q.id AS qid, q.question,
           rl.company_id, rl.row_no, rl.raw_vat, rl.raw_supplier,
           rl.raw_amount, rl.raw_due_date, rl.raw_causale
      FROM public.bank_document_questions q
      JOIN public.riba_distinta_lines rl
        ON rl.distinta_id = q.riba_distinta_id
       AND rl.row_no = (q.context->>'row_no')::int
     WHERE q.riba_distinta_id = v_distinta
       AND q.status <> 'risolta'
       AND rl.match_status = 'unmatched'       -- solo le righe ancora da risolvere
     ORDER BY rl.row_no
  LOOP
    v_pos := position(v_marker in r.question);
    IF v_pos = 0 THEN
      -- domanda con un altro formato: non si tocca
      v_saltate := v_saltate + 1;
      CONTINUE;
    END IF;

    v_testo := public.riba_gruppo_proposto(r.company_id, v_distinta, r.row_no,
                 r.raw_vat, r.raw_supplier, r.raw_amount, r.raw_due_date,
                 r.raw_causale, v_used) ->> 'testo';

    IF v_testo IS NULL OR length(btrim(v_testo)) = 0 THEN
      v_saltate := v_saltate + 1;
      CONTINUE;
    END IF;

    v_nuova := left(r.question, v_pos + length(v_marker) - 1) || v_testo;

    IF v_nuova <> r.question THEN
      UPDATE public.bank_document_questions
         SET question = v_nuova, updated_at = now()
       WHERE id = r.qid;
      v_scritte := v_scritte + 1;
    END IF;
  END LOOP;

  IF v_scritte = 0 THEN
    RAISE EXCEPTION '504: nessuna domanda riscritta, controllare prima di ripetere';
  END IF;
  IF v_saltate > 0 THEN
    RAISE WARNING '504: % domande lasciate come stavano', v_saltate;
  END IF;

  RAISE NOTICE '504: % domande riscritte', v_scritte;
END $$;

COMMIT;

-- =============================================================================
-- VERIFICA
--   SELECT q.subject_key, left(q.question, 240) FROM public.bank_document_questions q
--    WHERE q.riba_distinta_id = '7d739331-f9ba-4849-aed0-b62505b9fcc5'
--      AND q.status <> 'risolta' ORDER BY q.subject_key;
-- =============================================================================

-- =============================================================================
-- NZ_ONLY — le note delle righe non abbinate della distinta del 27/11/2026
--           riscritte con quello che il motore dice OGGI
-- Applicata su NZ il 01/12/2026 via MCP. Dati NZ-specifici: non si replica.
-- Solo il campo `note` di 5 righe. Backup in public._bkp_note_distinta_20261201.
-- =============================================================================
--
-- IL CASO. `fn_bank_doc_ask` non riscrive una domanda che esiste gia', e fa bene
-- (migration 493). Ma la nota sulla riga di distinta resta quella del giorno del
-- caricamento, e da allora i dati sono cambiati due volte: il 30/11 S.B.A. e'
-- tornata a due rate (487 e 488), il 01/12 SHINE e' tornata a una rata per fattura
-- (500). Risultato, letto il 01/12 sulle 5 righe non abbinate:
--
--   riga 3  S.B.A.      nota «4 rate per 27.516,25 €, differenza -10.836,90 €»
--                       oggi   2 rate per 16.926,40 €, mancano 247,05 €
--   riga 5  MIAN        nota «16 rate per 48.143,03 €»
--                       oggi   16 rate per 48.664,58 €, mancano 232,20 €
--   riga 14 GRUPPO F.B. nota «1 rate per 12.115,27 €, differenza 3.805,79 €»
--                       oggi   una rata per 17.904,11 €, mancano 3.805,79 €
--   riga 17 SHINE       nota «6 rate per 7.949,52 €»
--                       oggi   2 rate per 8.091,65 €, mancano 4.313,92 €
--   riga 2  TANESINI    importo uguale, testo nuovo piu' chiaro
--
-- Quattro note su cinque dicono numeri che non esistono piu': chi apre la distinta
-- legge un quadro falso. Patrizio, 01/12/2026: «fai il merge e riscrivi anche la nota».
--
-- COSA FA. Per ogni riga ancora non abbinata di quella distinta chiede a
-- `riba_gruppo_proposto` il testo di adesso e lo scrive in `note`, passandole le rate
-- che le righe abbinate hanno gia' consumato (`p_used`), come fa il caricamento vero.
-- Non tocca importi, agganci, stati: solo il testo che una persona legge.
--
-- NON TOCCA: le 27 righe abbinate, le altre distinte, nessuna rata.
-- =============================================================================

BEGIN;

CREATE TABLE public._bkp_note_distinta_20261201 AS
SELECT rl.id, rl.distinta_id, rl.row_no, rl.raw_supplier, rl.raw_amount, rl.note
  FROM public.riba_distinta_lines rl
  JOIN public.riba_distinte d ON d.id = rl.distinta_id
 WHERE d.doc_date = '2026-11-27' AND d.file_name LIKE 'RI.BA%30112026%';
ALTER TABLE public._bkp_note_distinta_20261201 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_note_distinta_20261201 FROM anon, authenticated;

DO $$
DECLARE
  v_distinta uuid;
  v_used     uuid[];
  v_scritte  int := 0;
  v_vuote    int := 0;
  r          record;
  v_testo    text;
BEGIN
  SELECT d.id INTO v_distinta
    FROM public.riba_distinte d
   WHERE d.doc_date = '2026-11-27' AND d.file_name LIKE 'RI.BA%30112026%';
  IF v_distinta IS NULL THEN
    RAISE EXCEPTION '503: distinta del 27/11/2026 non trovata';
  END IF;

  -- le rate che le righe gia' abbinate hanno consumato: il motore non le riusa
  SELECT COALESCE(array_agg(u) FILTER (WHERE u IS NOT NULL), ARRAY[]::uuid[])
    INTO v_used
    FROM public.riba_distinta_lines rl
    LEFT JOIN LATERAL unnest(COALESCE(rl.matched_payable_ids, ARRAY[]::uuid[])) AS u ON true
   WHERE rl.distinta_id = v_distinta AND rl.match_status <> 'unmatched';

  FOR r IN
    SELECT rl.id, rl.company_id, rl.row_no, rl.raw_vat, rl.raw_supplier,
           rl.raw_amount, rl.raw_due_date, rl.raw_causale, rl.note
      FROM public.riba_distinta_lines rl
     WHERE rl.distinta_id = v_distinta AND rl.match_status = 'unmatched'
     ORDER BY rl.row_no
  LOOP
    v_testo := public.riba_gruppo_proposto(r.company_id, v_distinta, r.row_no,
                 r.raw_vat, r.raw_supplier, r.raw_amount, r.raw_due_date,
                 r.raw_causale, v_used) ->> 'testo';

    IF v_testo IS NULL OR length(btrim(v_testo)) = 0 THEN
      -- mai sostituire una nota con il vuoto: si lascia quella che c'e'
      v_vuote := v_vuote + 1;
      CONTINUE;
    END IF;

    IF COALESCE(r.note, '') <> v_testo THEN
      UPDATE public.riba_distinta_lines
         SET note = v_testo
       WHERE id = r.id;
      v_scritte := v_scritte + 1;
    END IF;
  END LOOP;

  IF v_scritte = 0 THEN
    RAISE EXCEPTION '503: nessuna nota riscritta, controllare prima di ripetere';
  END IF;
  IF v_vuote > 0 THEN
    RAISE WARNING '503: % righe senza testo, note lasciate come stavano', v_vuote;
  END IF;

  RAISE NOTICE '503: % note riscritte sulla distinta del 27/11/2026', v_scritte;
END $$;

COMMIT;

-- =============================================================================
-- VERIFICA
--   SELECT rl.row_no, rl.raw_supplier, rl.note
--     FROM public.riba_distinta_lines rl
--     JOIN public.riba_distinte d ON d.id = rl.distinta_id
--    WHERE d.doc_date = '2026-11-27' AND rl.match_status = 'unmatched'
--    ORDER BY rl.row_no;
-- =============================================================================

-- =============================================================================
-- ROLLBACK 489 — il ripiego della distinta torna a cercare solo per P.IVA
-- =============================================================================
-- Le due funzioni di lettura (riba_prima_parola, riba_stesso_fornitore) restano:
-- non decidono niente da sole e non danno fastidio a nessuno. Si rimette solo la
-- condizione di prima dentro apply_riba_distinta. Conseguenza: l'effetto di ARCO
-- SPEDIZIONI (e ogni creditore che in distinta porta il codice fiscale invece
-- della partita IVA) torna fra le «rate non trovate».
-- =============================================================================

BEGIN;

DO $patch$
DECLARE v_def text; v_new text;
BEGIN
  SELECT pg_get_functiondef('public.apply_riba_distinta(uuid,jsonb,text)'::regprocedure) INTO v_def;

  v_new := replace(v_def,
'        -- 489: per identificativo (P.IVA o codice fiscale) sempre; per nome solo se la
        -- causale porta un numero di fattura, cosi'' il nome da solo non decide mai.
        AND (public.riba_stesso_fornitore(v_company, py.supplier_id, py.supplier_vat, r.vat, NULL)
             OR (v_n > 0 AND public.riba_stesso_fornitore(v_company, py.supplier_id, py.supplier_vat, r.vat, r.benef)))',
'        AND (regexp_replace(upper(COALESCE(py.supplier_vat, '''')), ''[^0-9]'', '''', ''g'') = r.vat
             OR py.supplier_id IN (SELECT s.id FROM public.suppliers s
                                   WHERE s.company_id = v_company
                                     AND (regexp_replace(upper(COALESCE(s.vat_number, '''')), ''[^0-9]'', '''', ''g'') = r.vat
                                          OR regexp_replace(upper(COALESCE(s.partita_iva, '''')), ''[^0-9]'', '''', ''g'') = r.vat)))');

  v_new := replace(v_new,
    'IF v_best IS NULL AND v_second_dist IS NULL AND (r.vat <> '''' OR public.riba_prima_parola(r.benef) IS NOT NULL) THEN',
    'IF v_best IS NULL AND v_second_dist IS NULL AND r.vat <> '''' THEN');

  IF position('riba_stesso_fornitore' in v_new) > 0 OR position('riba_prima_parola' in v_new) > 0 THEN
    RAISE EXCEPTION 'Rollback 489: nel testo restano chiamate alle funzioni nuove, non ho trovato tutto';
  END IF;
  IF v_new = v_def THEN
    RAISE EXCEPTION 'Rollback 489: non ho trovato niente da rimettere a posto';
  END IF;

  EXECUTE v_new;
END
$patch$;

COMMIT;

-- Per togliere anche le due funzioni di lettura:
--   DROP FUNCTION IF EXISTS public.riba_stesso_fornitore(uuid, uuid, text, text, text);
--   DROP FUNCTION IF EXISTS public.riba_prima_parola(text);
--
-- ATTENZIONE (rilievo del revisore-codice): quei due DROP si eseguono SOLO dopo
-- aver disfatto anche la 490 e la 491. `riba_gruppo_proposto` (490) chiama
-- `riba_prima_parola`, e `apply_riba_distinta` con l'innesto della 490 chiama
-- `riba_gruppo_proposto`: togliendo le funzioni prima, il caricamento di una
-- distinta si romperebbe con «function does not exist».

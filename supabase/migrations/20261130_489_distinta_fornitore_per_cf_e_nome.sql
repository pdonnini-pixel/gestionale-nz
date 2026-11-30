-- =============================================================================
-- 489 — Distinta RiBa: il fornitore si riconosce anche per codice fiscale e per nome
-- NZ + Zago. Nessun dato toccato: due funzioni di lettura e un innesto nel motore.
-- =============================================================================
--
-- IL CASO (distinta MPS 139611727 del 27/11/2026, caricata il 30/11 da Sabrina).
-- L'effetto di 504,10 a favore di ARCO SPEDIZIONI con scadenza 10/12 e causale
-- «Per la fattura num.0075877 del 31-10-26» e' finito fra le «rate non trovate»,
-- e al suo posto e' arrivata una domanda a chi lavora. Ma la fattura c'era, aperta:
-- V1/0075877, 504,10, scadenza 10/12/2026, metodo Ri.Ba.
--
-- PERCHE' NON LA TROVAVA. Nella distinta la partita del creditore e' 00327210183,
-- che e' il CODICE FISCALE; nelle fatture di ARCO c'e' la P.IVA 08975100150.
-- apply_riba_distinta cercava solo per P.IVA (payables.supplier_vat,
-- suppliers.vat_number, suppliers.partita_iva), quindi non arrivava al fornitore.
-- Il numero, invece, lo leggeva bene: «0075877» trova «V1/0075877».
-- Il ripiego sul nome era previsto dalle note della fase 2.1 (06/08/2026) ma non
-- era mai stato scritto.
--
-- COSA CAMBIA. Solo il RIPIEGO, cioe' il ramo che entra in gioco quando i numeri
-- della causale non danno nessuna combinazione. Il ramo principale (combinazione
-- dalle fatture citate) non si tocca: allargarlo al nome rischierebbe di pescare
-- fatture di un altro fornitore.
--
-- Nel ripiego il fornitore si riconosce:
--   * per identificativo: P.IVA o CODICE FISCALE (suppliers.fiscal_code,
--     suppliers.codice_fiscale, oltre a vat_number e partita_iva) — sempre;
--   * per NOME (prima parola significativa) — solo se la causale porta almeno un
--     numero di fattura, perche' il nome da solo non deve mai decidere.
-- Restano tutti i controlli di prima: importo uguale al centesimo, scadenza entro
-- 5 giorni, nessun movimento bancario sulla rata, almeno un numero della causale
-- presente nel numero della rata, e UNA SOLA rata candidata (due: non si scegle).
--
-- MISURA sui dati veri (NZ, distinta 139611727, 30/11/2026). Con la condizione
-- nuova le rate candidate per le 7 righe senza aggancio sono:
--   ARCO 504,10            → 1  (V1/0075877, 504,10, 10/12, da pagare)  ✔
--   MIAN 48.375,23         → 0     S.B.A. 16.679,35 → 0     S.B.A. 11.083,94 → 0
--   GRUPPO F.B. 15.921,06  → 0     SHINE 12.263,44  → 0     TANESINI 6.561,77 → 0
-- Cioe': aggancia l'unico effetto che ha una rata sola di pari importo e non
-- tocca gli altri sei, che sono effetti cumulativi (li prende la 490).
-- I 51 fornitori che hanno un codice fiscale diverso dalla P.IVA ora sono
-- raggiungibili anche da quello.
--
-- Rollback: 20261130_489_distinta_fornitore_per_cf_e_nome_ROLLBACK.sql
-- =============================================================================

BEGIN;

-- 1. La prima parola «buona» del nome di un creditore in distinta.
--    Serve a restringere, mai a decidere: la decisione la prendono importo e numero.
--    «ARCO SPEDIZIONI SPA 20052 MONZA» → ARCO
--    «S.B.A. SRL SAN GIUSEPPE VESUVIANO80» → SAN  (le sigle di 1-2 lettere cadono)
--    «TANESINI SRL .» → TANESINI
CREATE OR REPLACE FUNCTION public.riba_prima_parola(p_nome text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
  SELECT p
    FROM regexp_split_to_table(regexp_replace(upper(COALESCE(p_nome, '')), '[^A-Z]', ' ', 'g'), '\s+')
         WITH ORDINALITY t(p, o)
   WHERE length(p) >= 3
     AND p NOT IN ('SPA','SRL','SNC','SAS','SOCIO','UNICO','SOCIETA','SOCIET','RESPONSABILITA',
                   'LIMITATA','UNIPERSONALE','UNIPERSO','AZIENDA','GROUP','ITALIA','ITALY',
                   'VIA','VIALE','PIAZZA','CORSO','DEI','DEL','DELLA','DELLE','CON')
   ORDER BY o
   LIMIT 1;
$function$;

COMMENT ON FUNCTION public.riba_prima_parola(text) IS
  '489: prima parola significativa del nome di un creditore in distinta RiBa. Restringe la ricerca, non decide.';

-- 2. Questa rata e' dello stesso fornitore della riga di distinta?
--    p_nome NULL  → si guarda solo l'identificativo (P.IVA o codice fiscale).
--    p_nome dato  → vale anche il nome (prima parola), da usare solo dove la
--                   causale porta un numero di fattura.
CREATE OR REPLACE FUNCTION public.riba_stesso_fornitore(
  p_company uuid, p_supplier_id uuid, p_supplier_vat text, p_vat text, p_nome text DEFAULT NULL)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
  SELECT
    -- per identificativo: la partita scritta sulla rata
    (COALESCE(p_vat, '') <> ''
     AND regexp_replace(upper(COALESCE(p_supplier_vat, '')), '[^0-9]', '', 'g') = p_vat)
    -- per identificativo: P.IVA o codice fiscale della scheda fornitore
    OR (COALESCE(p_vat, '') <> '' AND p_supplier_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.suppliers s
           WHERE s.id = p_supplier_id AND s.company_id = p_company
             AND (regexp_replace(upper(COALESCE(s.vat_number, '')),     '[^0-9]', '', 'g') = p_vat
               OR regexp_replace(upper(COALESCE(s.partita_iva, '')),    '[^0-9]', '', 'g') = p_vat
               OR regexp_replace(upper(COALESCE(s.fiscal_code, '')),    '[^0-9]', '', 'g') = p_vat
               OR regexp_replace(upper(COALESCE(s.codice_fiscale, '')), '[^0-9]', '', 'g') = p_vat)))
    -- per nome: la prima parola del creditore compare come parola nel fornitore
    OR (public.riba_prima_parola(p_nome) IS NOT NULL AND p_supplier_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.suppliers s
           WHERE s.id = p_supplier_id AND s.company_id = p_company
             AND (' ' || regexp_replace(upper(COALESCE(s.name, '')), '[^A-Z]', ' ', 'g') || ' ')
                 LIKE ('% ' || public.riba_prima_parola(p_nome) || ' %')));
$function$;

COMMENT ON FUNCTION public.riba_stesso_fornitore(uuid, uuid, text, text, text) IS
  '489: la rata e'' del fornitore della riga di distinta? P.IVA o codice fiscale sempre; il nome solo dove la causale porta un numero di fattura.';

REVOKE ALL ON FUNCTION public.riba_prima_parola(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.riba_stesso_fornitore(uuid, uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.riba_prima_parola(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.riba_stesso_fornitore(uuid, uuid, text, text, text) TO authenticated, service_role;

-- 3. L'innesto nel motore, sul testo vivo della funzione (lezione della 333:
--    il corpo non si riscrive a mano, si sostituisce il pezzo e si verifica).
DO $patch$
DECLARE
  v_def text;
  v_new text;
  v_cond_vecchia text;
  v_cond_nuova text;
BEGIN
  SELECT pg_get_functiondef('public.apply_riba_distinta(uuid,jsonb,text)'::regprocedure) INTO v_def;

  -- 3a. La condizione del fornitore nel ripiego diventa una chiamata alle funzioni nuove.
  v_cond_vecchia :=
'        AND (regexp_replace(upper(COALESCE(py.supplier_vat, '''')), ''[^0-9]'', '''', ''g'') = r.vat
             OR py.supplier_id IN (SELECT s.id FROM public.suppliers s
                                   WHERE s.company_id = v_company
                                     AND (regexp_replace(upper(COALESCE(s.vat_number, '''')), ''[^0-9]'', '''', ''g'') = r.vat
                                          OR regexp_replace(upper(COALESCE(s.partita_iva, '''')), ''[^0-9]'', '''', ''g'') = r.vat)))';
  v_cond_nuova :=
'        -- 489: per identificativo (P.IVA o codice fiscale) sempre; per nome solo se la
        -- causale porta un numero di fattura, cosi'' il nome da solo non decide mai.
        AND (public.riba_stesso_fornitore(v_company, py.supplier_id, py.supplier_vat, r.vat, NULL)
             OR (v_n > 0 AND public.riba_stesso_fornitore(v_company, py.supplier_id, py.supplier_vat, r.vat, r.benef)))';

  IF position(v_cond_vecchia in v_def) = 0 THEN
    RAISE EXCEPTION '489: nel ripiego di apply_riba_distinta non trovo la condizione sul fornitore da sostituire';
  END IF;
  v_new := replace(v_def, v_cond_vecchia, v_cond_nuova);

  -- 3b. Il ripiego parte anche quando la partita non c'e' o non e' nostra, purche'
  --     il nome dica qualcosa.
  IF position('IF v_best IS NULL AND v_second_dist IS NULL AND r.vat <> '''' THEN' in v_new) = 0 THEN
    RAISE EXCEPTION '489: non trovo la riga che apre il ripiego di apply_riba_distinta';
  END IF;
  v_new := replace(v_new,
    'IF v_best IS NULL AND v_second_dist IS NULL AND r.vat <> '''' THEN',
    'IF v_best IS NULL AND v_second_dist IS NULL AND (r.vat <> '''' OR public.riba_prima_parola(r.benef) IS NOT NULL) THEN');

  IF v_new = v_def THEN
    RAISE EXCEPTION '489: l''innesto non ha cambiato niente';
  END IF;
  IF position('riba_stesso_fornitore' in v_new) = 0 OR position('riba_prima_parola' in v_new) = 0 THEN
    RAISE EXCEPTION '489: nel testo nuovo mancano le chiamate alle funzioni di riconoscimento';
  END IF;

  EXECUTE v_new;
END
$patch$;

COMMIT;

-- =============================================================================
-- VERIFICA (NZ e Zago)
--   SELECT public.riba_prima_parola('ARCO SPEDIZIONI SPA 20052 MONZA');   -- ARCO
--   SELECT public.riba_prima_parola('S.B.A. SRL SAN GIUSEPPE VESUVIANO80'); -- SAN
--
-- Che l'innesto sia dentro:
--   SELECT position('riba_stesso_fornitore' in prosrc) > 0 AS innestata,
--          md5(prosrc) AS impronta
--     FROM pg_proc WHERE oid = 'public.apply_riba_distinta(uuid,jsonb,text)'::regprocedure;
-- L'impronta deve essere la stessa su NZ e su Zago.
-- =============================================================================

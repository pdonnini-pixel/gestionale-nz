-- =============================================================================
-- 492 — Distinta RiBa: il nome del creditore vale solo se la partita non porta a
--       nessun fornitore; e un numero di fattura lunghissimo non ferma piu' tutto
-- NZ + Zago. Due rilievi dei revisori sulla 489 e sulla 490, che sono applicate.
-- =============================================================================
--
-- RILIEVO 1 (revisore-codice, IMPORTANTE). Nella 489 il ripiego per NOME valeva
-- anche quando la partita della distinta identificava benissimo il fornitore.
-- Scenario: un effetto a favore di «GRUPPO F.B. …» con P.IVA valida, causale che
-- cita il numero 1234; un altro fornitore con «GRUPPO» nel nome ha una rata dello
-- stesso importo al centesimo, scadenza entro 5 giorni e un numero che contiene
-- 1234. Se e' l'unica candidata, veniva chiusa la rata del fornitore SBAGLIATO.
-- Probabilita' bassa, ma sono soldi, e contraddice la regola del progetto
-- «aggancio per P.IVA, non per nome» (PAYMENT_PLAN_NOTES.md).
--
-- Da qui il nome vale SOLO se la partita della distinta non porta a nessun
-- fornitore dell'azienda. E' il caso per cui era nato (ARCO SPEDIZIONI, che in
-- distinta porta il codice fiscale 00327210183, assente da ogni scheda), e non
-- tocca gli altri. Il resto dei controlli non cambia: importo al centesimo,
-- scadenza entro 5 giorni, numero della causale presente nella rata, una sola
-- candidata.
--
-- RILIEVO 2 (revisore-codice e revisore-database, qualita'). In
-- riba_gruppo_proposto il numero di fattura veniva portato a `int` per
-- confrontarlo con l'intervallo «DA x A y». Un numero con dieci o piu' cifre
-- (per esempio 20261130123456) fa «integer out of range», e l'errore non ferma
-- solo quella riga: abortisce tutto il caricamento della distinta. Ora il
-- confronto passa da un CASE, che garantisce l'ordine delle verifiche, usa
-- bigint e scarta i numeri piu' lunghi di 9 cifre invece di esplodere.
--
-- MISURA sui dati veri (NZ, distinta 139611727): il riconoscimento di ARCO
-- SPEDIZIONI resta (una rata candidata, V1/0075877 da 504,10 al 10/12) e gli
-- altri sei effetti restano a zero candidati, come prima.
--
-- Rollback: 20261130_492_distinta_nome_solo_se_partita_sconosciuta_ROLLBACK.sql
-- =============================================================================

BEGIN;

-- 1. Il nome vale solo dove la partita non porta a nessun fornitore.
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
    -- per nome: la prima parola del creditore compare come parola nel fornitore,
    -- 492: ma SOLO se la partita della distinta non porta a nessun fornitore di
    -- questa azienda. Dove la partita e' buona comanda lei: il nome non deve
    -- poter spostare l'aggancio su un altro fornitore.
    OR (public.riba_prima_parola(p_nome) IS NOT NULL AND p_supplier_id IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM public.suppliers s0
           WHERE s0.company_id = p_company AND COALESCE(p_vat, '') <> ''
             AND (regexp_replace(upper(COALESCE(s0.vat_number, '')),     '[^0-9]', '', 'g') = p_vat
               OR regexp_replace(upper(COALESCE(s0.partita_iva, '')),    '[^0-9]', '', 'g') = p_vat
               OR regexp_replace(upper(COALESCE(s0.fiscal_code, '')),    '[^0-9]', '', 'g') = p_vat
               OR regexp_replace(upper(COALESCE(s0.codice_fiscale, '')), '[^0-9]', '', 'g') = p_vat))
        AND EXISTS (
          SELECT 1 FROM public.suppliers s
           WHERE s.id = p_supplier_id AND s.company_id = p_company
             AND (' ' || regexp_replace(upper(COALESCE(s.name, '')), '[^A-Z]', ' ', 'g') || ' ')
                 LIKE ('% ' || public.riba_prima_parola(p_nome) || ' %')));
$function$;

COMMENT ON FUNCTION public.riba_stesso_fornitore(uuid, uuid, text, text, text) IS
  '489/492: la rata e'' del fornitore della riga di distinta? P.IVA o codice fiscale sempre; il nome solo dove la partita della distinta non porta a nessun fornitore e la causale porta un numero di fattura.';

-- 2. Un numero di fattura lunghissimo non deve piu' fermare l'intera distinta.
DO $patch$
DECLARE v_def text; v_new text;
BEGIN
  SELECT pg_get_functiondef('public.riba_gruppo_proposto(uuid,uuid,int,text,text,numeric,date,text,uuid[])'::regprocedure)
    INTO v_def;

  IF position('     AND (v_da IS NULL
          OR (regexp_match(COALESCE(py.invoice_number, ''''), ''([0-9]+)''))[1]::int BETWEEN v_da AND v_a);' in v_def) = 0 THEN
    RAISE EXCEPTION '492: non trovo il confronto con l''intervallo in riba_gruppo_proposto';
  END IF;

  v_new := replace(v_def,
'     AND (v_da IS NULL
          OR (regexp_match(COALESCE(py.invoice_number, ''''), ''([0-9]+)''))[1]::int BETWEEN v_da AND v_a);',
'     -- 492: il CASE garantisce l''ordine delle verifiche. Un numero piu'' lungo di
     -- 9 cifre si scarta, non manda in errore tutto il caricamento della distinta.
     AND (v_da IS NULL
          OR CASE
               WHEN (regexp_match(COALESCE(py.invoice_number, ''''), ''([0-9]+)''))[1] IS NULL THEN false
               WHEN length((regexp_match(COALESCE(py.invoice_number, ''''), ''([0-9]+)''))[1]) > 9 THEN false
               ELSE (regexp_match(COALESCE(py.invoice_number, ''''), ''([0-9]+)''))[1]::bigint
                      BETWEEN v_da AND v_a
             END);');

  IF v_new = v_def THEN
    RAISE EXCEPTION '492: l''innesto in riba_gruppo_proposto non ha cambiato niente';
  END IF;

  EXECUTE v_new;
END
$patch$;

COMMIT;

-- =============================================================================
-- VERIFICA (NZ e Zago)
--   -- ARCO: la partita della distinta (codice fiscale) non e' su nessuna scheda,
--   -- quindi il nome vale ancora:
--   SELECT public.riba_stesso_fornitore(
--            (SELECT company_id FROM public.suppliers WHERE id = '<arco>'),
--            '<arco>', '08975100150', '00327210183', 'ARCO SPEDIZIONI SPA 20052 MONZA');
--   -- atteso true
--
--   -- Un creditore la cui partita e' nota: il nome non vale piu'.
--   SELECT public.riba_stesso_fornitore(
--            '<company>', '<altro fornitore con GRUPPO nel nome>', '<sua piva>',
--            '03612621213', 'GRUPPO F.B. S.R.L.');
--   -- atteso false
--
--   SELECT md5(prosrc) FROM pg_proc
--    WHERE oid = 'public.riba_gruppo_proposto(uuid,uuid,int,text,text,numeric,date,text,uuid[])'::regprocedure;
--   -- la stessa impronta su NZ e su Zago
-- =============================================================================

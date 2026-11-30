-- =============================================================================
-- ROLLBACK 492 — il nome torna a valere anche con la partita nota, e il numero
-- di fattura torna a essere portato a int
-- =============================================================================
-- Attenzione: rimette le due cose che i revisori hanno segnalato il 30/11/2026,
-- cioe' il rischio di agganciare la rata di un altro fornitore per somiglianza di
-- nome, e l'errore «integer out of range» che abortisce tutto il caricamento di
-- una distinta. Serve solo se la 492 si e' rivelata un errore mio.
-- =============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.riba_stesso_fornitore(
  p_company uuid, p_supplier_id uuid, p_supplier_vat text, p_vat text, p_nome text DEFAULT NULL)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
  SELECT
    (COALESCE(p_vat, '') <> ''
     AND regexp_replace(upper(COALESCE(p_supplier_vat, '')), '[^0-9]', '', 'g') = p_vat)
    OR (COALESCE(p_vat, '') <> '' AND p_supplier_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.suppliers s
           WHERE s.id = p_supplier_id AND s.company_id = p_company
             AND (regexp_replace(upper(COALESCE(s.vat_number, '')),     '[^0-9]', '', 'g') = p_vat
               OR regexp_replace(upper(COALESCE(s.partita_iva, '')),    '[^0-9]', '', 'g') = p_vat
               OR regexp_replace(upper(COALESCE(s.fiscal_code, '')),    '[^0-9]', '', 'g') = p_vat
               OR regexp_replace(upper(COALESCE(s.codice_fiscale, '')), '[^0-9]', '', 'g') = p_vat)))
    OR (public.riba_prima_parola(p_nome) IS NOT NULL AND p_supplier_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.suppliers s
           WHERE s.id = p_supplier_id AND s.company_id = p_company
             AND (' ' || regexp_replace(upper(COALESCE(s.name, '')), '[^A-Z]', ' ', 'g') || ' ')
                 LIKE ('% ' || public.riba_prima_parola(p_nome) || ' %')));
$function$;

DO $patch$
DECLARE v_def text; v_new text;
BEGIN
  SELECT pg_get_functiondef('public.riba_gruppo_proposto(uuid,uuid,int,text,text,numeric,date,text,uuid[])'::regprocedure)
    INTO v_def;
  v_new := replace(v_def,
'     -- 492: il CASE garantisce l''ordine delle verifiche. Un numero piu'' lungo di
     -- 9 cifre si scarta, non manda in errore tutto il caricamento della distinta.
     AND (v_da IS NULL
          OR CASE
               WHEN (regexp_match(COALESCE(py.invoice_number, ''''), ''([0-9]+)''))[1] IS NULL THEN false
               WHEN length((regexp_match(COALESCE(py.invoice_number, ''''), ''([0-9]+)''))[1]) > 9 THEN false
               ELSE (regexp_match(COALESCE(py.invoice_number, ''''), ''([0-9]+)''))[1]::bigint
                      BETWEEN v_da AND v_a
             END);',
'     AND (v_da IS NULL
          OR (regexp_match(COALESCE(py.invoice_number, ''''), ''([0-9]+)''))[1]::int BETWEEN v_da AND v_a);');
  IF v_new = v_def THEN
    RAISE EXCEPTION 'Rollback 492: non trovo il CASE da rimettere a posto';
  END IF;
  EXECUTE v_new;
END
$patch$;

COMMIT;

-- 579 — Una scadenza messa a mano non deve raddoppiare quella già arrivata dalla fattura SDI.
--
-- Caso del 16/12/2026 su Zago: Publiacqua, fattura 7026011001580511 del 23/11/2026
-- (43,73 €). La scadenza era già nata il 27/11 dalla fattura elettronica; alle 12:09
-- del 16/12 la stessa è stata inserita a mano da «Aggiungi scadenza» ed è passata.
-- fn_prevent_duplicate_payable (ramo manuale) cerca i doppioni solo fra le scadenze
-- a mano (electronic_invoice_id IS NULL), quindi non vedeva quella SDI.
--
-- Regola: una riga a mano (senza fattura elettronica) con lo stesso numero di documento
-- (normalizzato) e lo stesso fornitore (scheda o P.IVA) di una scadenza SDI non annullata
-- non si salva (RETURN NULL). La pagina conta le righe salvate e lo dice.
-- La rata non conta: un documento a mano diviso in rate diverse da quelle della fattura
-- non deve salvarsi a metà (revisore, 16/12/2026). Restano libere le previsioni, le
-- ricorrenze e le note di credito (importo negativo).
-- Trigger a parte, dopo trg_payable_fill_supplier_vat e trg_prevent_duplicate_payable
-- (ordine alfabetico dei BEFORE INSERT): nessuna modifica alla funzione esistente.

BEGIN;

CREATE OR REPLACE FUNCTION public.fn_prevent_manual_dup_of_sdi_payable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_norm text;
BEGIN
  IF NEW.electronic_invoice_id IS NOT NULL OR NEW.acube_uuid IS NOT NULL
     OR NEW.is_forecast IS TRUE OR NEW.recurring_cost_id IS NOT NULL
     OR COALESCE(NEW.gross_amount, 0) < 0 THEN
    RETURN NEW;
  END IF;
  v_norm := public.fn_normalize_invoice_number(NEW.invoice_number);
  IF COALESCE(v_norm, '') = '' THEN RETURN NEW; END IF;
  IF NEW.supplier_id IS NULL AND COALESCE(NEW.supplier_vat, '') = '' THEN RETURN NEW; END IF;

  IF EXISTS (
    SELECT 1 FROM public.payables p
    WHERE p.company_id = NEW.company_id
      AND p.electronic_invoice_id IS NOT NULL
      AND p.status IS DISTINCT FROM 'annullato'
      AND public.fn_normalize_invoice_number(p.invoice_number) = v_norm
      AND ((NEW.supplier_id IS NOT NULL AND p.supplier_id = NEW.supplier_id)
           OR (COALESCE(NEW.supplier_vat, '') <> '' AND p.supplier_vat = NEW.supplier_vat))
  ) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_prevent_duplicate_payable_sdi ON public.payables;
CREATE TRIGGER trg_prevent_duplicate_payable_sdi
  BEFORE INSERT ON public.payables
  FOR EACH ROW EXECUTE FUNCTION public.fn_prevent_manual_dup_of_sdi_payable();

COMMIT;

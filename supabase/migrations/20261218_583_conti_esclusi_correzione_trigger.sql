-- 583 — Correzione della 581 (revisori, 18/12/2026)
--
-- 1) fn_conto_escluso_scarta leggeva NEW.company_id anche su acube_accounts, che
--    quella colonna non ha: ogni INSERT in acube_accounts dava «record "new" has no
--    field "company_id"» (provato sul database vivo). Così si sarebbe fermato lo
--    scarico dei conti A-Cube su NZ e Zago. Ora i due casi sono rami separati.
-- 2) L'elenco dei conti esclusi non si legge dall'app: Patrizio vuole che di un
--    conto chiuso non si veda niente. Il trigger è SECURITY DEFINER e non ha
--    bisogno del permesso di lettura di authenticated.

BEGIN;

CREATE OR REPLACE FUNCTION public.fn_conto_escluso_scarta()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_iban text := upper(replace(COALESCE(NEW.iban, ''), ' ', ''));
BEGIN
  IF v_iban = '' THEN
    RETURN NEW;
  END IF;
  IF TG_TABLE_NAME = 'bank_accounts' THEN
    IF EXISTS (SELECT 1 FROM public.bank_conti_esclusi e
               WHERE upper(replace(e.iban, ' ', '')) = v_iban
                 AND e.company_id = NEW.company_id) THEN
      RETURN NULL;
    END IF;
  ELSE
    -- acube_accounts non ha company_id: ogni database è di una sola azienda.
    IF EXISTS (SELECT 1 FROM public.bank_conti_esclusi e
               WHERE upper(replace(e.iban, ' ', '')) = v_iban) THEN
      RETURN NULL;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_conto_escluso_scarta() FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS bank_conti_esclusi_select ON public.bank_conti_esclusi;
REVOKE ALL ON public.bank_conti_esclusi FROM anon, authenticated;

COMMIT;

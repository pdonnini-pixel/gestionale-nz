-- ROLLBACK della 20261230_630 — un conto nuovo torna a entrare da solo.
--
-- ATTENZIONE: questo rollback rimette il comportamento che ha gia' fatto danni due
-- volte (Zago 01/12/2026, NZ 21/05/2026: sette mesi di movimenti di un'altra attivita'
-- dentro i conti di New Zago). Eseguirlo solo se la quarantena blocca un conto vero e
-- non c'e' altro modo di farlo entrare; la strada normale e'
-- `SELECT public.conto_riconosci('IT...')`, che e' fatta apposta.
--
-- Cosa fa: rimette il trigger nella forma di prima (qualunque conto entra, con
-- `is_active = true`) e toglie le due funzioni di decisione.
-- NON cancella `bank_conti_da_riconoscere`: dentro c'e' la traccia dei conti visti e
-- delle decisioni prese. Se dovesse servire toglierla, con una migration a parte e la
-- conferma di Patrizio.
--
-- Tenant: NZ + Zago.

BEGIN;

CREATE OR REPLACE FUNCTION public.sync_acube_account_to_bank_account()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
DECLARE
  v_company_id UUID;
  v_bank_account_id UUID;
BEGIN
  IF NOT NEW.enabled THEN RETURN NEW; END IF;
  SELECT id INTO v_company_id FROM public.companies LIMIT 1;
  IF v_company_id IS NULL THEN RETURN NEW; END IF;

  INSERT INTO public.bank_accounts (
    id, company_id, bank_name, account_name, iban, account_type,
    currency, current_balance, is_active, is_manual,
    acube_account_uuid, balance_updated_at
  ) VALUES (
    gen_random_uuid(), v_company_id, NEW.provider_name, NEW.name, NEW.iban,
    CASE NEW.nature WHEN 'checking' THEN 'corrente' WHEN 'savings' THEN 'risparmio'
      WHEN 'credit_card' THEN 'carta_credito' WHEN 'debit_card' THEN 'carta_debito'
      WHEN 'card' THEN 'carta' WHEN 'loan' THEN 'finanziamento' WHEN 'mortgage' THEN 'mutuo'
      ELSE NEW.nature END,
    NEW.currency_code,
    -- migration 577: saldo della banca, non il «previsto»
    COALESCE(public.acube_saldo_banca(NEW.extra || jsonb_build_object('balance', NEW.balance)), NEW.balance),
    true, false, NEW.uuid, now()
  )
  ON CONFLICT (acube_account_uuid) DO UPDATE SET
    bank_name = EXCLUDED.bank_name, account_name = EXCLUDED.account_name, iban = EXCLUDED.iban,
    currency = EXCLUDED.currency, current_balance = EXCLUDED.current_balance,
    is_active = EXCLUDED.is_active, balance_updated_at = now()
  RETURNING id INTO v_bank_account_id;
  UPDATE public.acube_accounts SET bank_account_id = v_bank_account_id WHERE uuid = NEW.uuid;
  RETURN NEW;
END; $function$;

DROP FUNCTION IF EXISTS public.conto_riconosci(text);
DROP FUNCTION IF EXISTS public.conto_non_e_nostro(text, text);

COMMIT;

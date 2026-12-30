-- 20261230_631 — l'avviso del conto nuovo non blocca lo scarico della banca
--
-- La 630 fa restare fuori il conto che il gestionale non conosce e avvisa il
-- Super Advisor. La prova in transazione annullata ha mostrato che l'avviso
-- usava la categoria 'banche', che notifications_category_check non ammette:
-- l'intero scarico A-Cube sarebbe fallito proprio nel momento in cui arriva un
-- conto estraneo, cioe' il caso per cui la regola esiste.
--
-- Qui: categoria 'anomalia' (quella giusta per questo avviso) e le due
-- scritture della quarantena avvolte in un sotto-blocco con EXCEPTION. Se per
-- qualunque motivo la riga in attesa o l'avviso non si scrivono, lo scarico va
-- avanti e il conto resta comunque fuori da bank_accounts, che e' la cosa che
-- conta.
--
-- Tenant: NZ + Zago.

CREATE OR REPLACE FUNCTION public.sync_acube_account_to_bank_account()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
DECLARE
  v_company_id UUID;
  v_bank_account_id UUID;
  v_conosciuto boolean;
BEGIN
  IF NOT NEW.enabled THEN RETURN NEW; END IF;
  SELECT id INTO v_company_id FROM public.companies LIMIT 1;
  IF v_company_id IS NULL THEN RETURN NEW; END IF;

  -- 630: conto gia' conosciuto? Stesso uuid A-Cube oppure stesso IBAN.
  SELECT EXISTS (
    SELECT 1 FROM public.bank_accounts ba
     WHERE ba.acube_account_uuid = NEW.uuid
        OR (NEW.iban IS NOT NULL AND ba.iban = NEW.iban)
  ) INTO v_conosciuto;

  IF NOT v_conosciuto THEN
    -- 630: non entra. Resta in attesa che il Super Advisor dica se e' dell'azienda.
    -- 631: ne' la riga in attesa ne' l'avviso devono far fallire lo scarico della banca:
    -- il conto resta comunque fuori, che e' la cosa che conta.
    BEGIN
      INSERT INTO public.bank_conti_da_riconoscere
        (company_id, iban, acube_uuid, provider_name, account_name, nature, saldo)
      VALUES (v_company_id, NEW.iban, NEW.uuid, NEW.provider_name, NEW.name, NEW.nature, NEW.balance)
      ON CONFLICT (company_id, iban) DO NOTHING;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING '[630] conto in attesa non registrato (% ): %', COALESCE(right(NEW.iban, 6), '?'), SQLERRM;
    END;

    BEGIN
      INSERT INTO public.notifications
        (company_id, user_id, title, message, category, severity, action_url, action_label,
         reference_type, reference_id)
      SELECT v_company_id, up.id,
             'Conto nuovo dalla banca: e'' dell''azienda?',
             'Lo scarico della banca ha portato un conto che il gestionale non conosce ('
               || COALESCE(NEW.provider_name, 'banca') || ', IBAN che finisce '
               || COALESCE(right(NEW.iban, 6), '?')
               || '). Finche'' non lo riconosci resta fuori: nessun movimento viene scaricato '
               || 'e nessun calcolo lo usa. E'' gia'' successo due volte che arrivasse il conto '
               || 'di un''altra attivita''.',
             'anomalia', 'warning', '/banche?tab=documenti', 'Vedi i conti in attesa',
             'bank_conto_da_riconoscere', NULL
        FROM public.user_profiles up
       WHERE up.company_id = v_company_id AND up.role = 'super_advisor'
         AND NOT EXISTS (
           SELECT 1 FROM public.notifications n
            WHERE n.company_id = v_company_id AND n.user_id = up.id
              AND n.reference_type = 'bank_conto_da_riconoscere'
              AND n.message LIKE '%' || COALESCE(right(NEW.iban, 6), '?') || '%');
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING '[630] avviso del conto nuovo non inviato (%): %', COALESCE(right(NEW.iban, 6), '?'), SQLERRM;
    END;

    RETURN NEW;
  END IF;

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

-- Verifica (NZ e Zago): un conto mai visto non entra, finisce in attesa e avvisa.
--   BEGIN;
--   INSERT INTO public.acube_accounts (uuid, business_registry_uuid, account_id, provider_name,
--     name, nature, balance, currency_code, enabled, iban, extra)
--   SELECT gen_random_uuid(), a.business_registry_uuid, 'prova-630', 'BANCA DI PROVA',
--          'CONTO DI PROVA 630', 'checking', 1234.56, 'EUR', true,
--          'IT00X0000000000000000999630', '{}'::jsonb FROM public.acube_accounts a LIMIT 1;
--   SELECT (SELECT count(*) FROM public.bank_accounts WHERE iban = 'IT00X0000000000000000999630'),
--          (SELECT count(*) FROM public.bank_conti_da_riconoscere WHERE iban = 'IT00X0000000000000000999630'),
--          (SELECT count(*) FROM public.notifications WHERE reference_type = 'bank_conto_da_riconoscere');
--   ROLLBACK;
-- Esito del 30/12/2026: NZ 0 / 1 / 2, Zago 0 / 1 / 2.

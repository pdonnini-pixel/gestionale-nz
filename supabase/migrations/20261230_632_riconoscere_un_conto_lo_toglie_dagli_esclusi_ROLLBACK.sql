-- ROLLBACK della 20261230_632 — riconoscere un conto non lo toglie piu' dagli esclusi.
--
-- Rimette `conto_riconosci` come la scriveva la 630. Da fare solo se il passaggio
-- «togli dagli esclusi» desse problemi: senza, un conto riconosciuto che era escluso
-- entra in bank_accounts ma la sua riga A-Cube viene scartata a ogni scarico (trigger
-- della 581) e il saldo non si aggiorna piu'.
--
-- Tenant: NZ + Zago.

CREATE OR REPLACE FUNCTION public.conto_riconosci(p_iban text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
DECLARE v_company uuid; v_a record; v_id uuid;
BEGIN
  IF (SELECT public.get_my_role()) <> 'super_advisor' THEN
    RAISE EXCEPTION 'Solo il Super Advisor puo'' riconoscere un conto bancario';
  END IF;
  v_company := public.get_my_company_id();

  SELECT * INTO v_a FROM public.acube_accounts WHERE iban = p_iban ORDER BY created_at DESC LIMIT 1;
  IF v_a IS NULL THEN
    RETURN jsonb_build_object('fatto', false, 'motivo', 'Nessun conto con questo IBAN fra quelli arrivati dalla banca');
  END IF;

  INSERT INTO public.bank_accounts (
    id, company_id, bank_name, account_name, iban, account_type, currency,
    current_balance, is_active, is_manual, acube_account_uuid, balance_updated_at)
  VALUES (gen_random_uuid(), v_company, v_a.provider_name, v_a.name, v_a.iban,
          CASE v_a.nature WHEN 'checking' THEN 'corrente' WHEN 'savings' THEN 'risparmio'
            WHEN 'credit_card' THEN 'carta_credito' WHEN 'debit_card' THEN 'carta_debito'
            WHEN 'card' THEN 'carta' WHEN 'loan' THEN 'finanziamento' WHEN 'mortgage' THEN 'mutuo'
            ELSE v_a.nature END,
          v_a.currency_code,
          COALESCE(public.acube_saldo_banca(v_a.extra || jsonb_build_object('balance', v_a.balance)), v_a.balance),
          true, false, v_a.uuid, now())
  ON CONFLICT (acube_account_uuid) DO UPDATE SET is_active = true, balance_updated_at = now()
  RETURNING id INTO v_id;

  UPDATE public.acube_accounts SET bank_account_id = v_id WHERE uuid = v_a.uuid;
  UPDATE public.bank_conti_da_riconoscere
     SET stato = 'riconosciuto', deciso_da = auth.uid(), deciso_il = now()
   WHERE company_id = v_company AND iban = p_iban;

  RETURN jsonb_build_object('fatto', true, 'conto', v_id);
END; $function$;

REVOKE ALL ON FUNCTION public.conto_riconosci(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.conto_riconosci(text) TO authenticated, service_role;

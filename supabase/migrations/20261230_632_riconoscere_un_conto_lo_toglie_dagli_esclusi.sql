-- 20261230_632 — riconoscere un conto lo toglie anche dagli esclusi
--
-- Nella 630 `conto_riconosci(iban)` fa entrare il conto in bank_accounts ma non
-- guarda l'elenco dei conti esclusi (581). Se un conto era stato escluso e poi si
-- decide che e' dell'azienda, resterebbe dentro ma ogni scarico successivo
-- scarterebbe la sua riga A-Cube (trigger della 581): il conto non si aggiornerebbe
-- mai piu' e nessuno capirebbe perche'.
--
-- Qui: riconoscere un conto lo toglie dagli esclusi, e resta scritto chi l'ha fatto
-- nella riga in attesa. Nessun'altra logica cambia.
--
-- Tenant: NZ + Zago.
-- Rollback: 20261230_632_riconoscere_un_conto_lo_toglie_dagli_esclusi_ROLLBACK.sql

CREATE OR REPLACE FUNCTION public.conto_riconosci(p_iban text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
DECLARE v_company uuid; v_a record; v_id uuid; v_era_escluso boolean;
BEGIN
  IF (SELECT public.get_my_role()) <> 'super_advisor' THEN
    RAISE EXCEPTION 'Solo il Super Advisor puo'' riconoscere un conto bancario';
  END IF;
  v_company := public.get_my_company_id();

  SELECT * INTO v_a FROM public.acube_accounts WHERE iban = p_iban ORDER BY created_at DESC LIMIT 1;
  IF v_a IS NULL THEN
    RETURN jsonb_build_object('fatto', false, 'motivo', 'Nessun conto con questo IBAN fra quelli arrivati dalla banca');
  END IF;

  -- 632: se era fra gli esclusi va tolto, altrimenti ogni scarico successivo
  -- scarterebbe la sua riga A-Cube e il conto non si aggiornerebbe mai piu'.
  DELETE FROM public.bank_conti_esclusi
   WHERE company_id = v_company AND iban = p_iban;
  v_era_escluso := FOUND;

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

  RETURN jsonb_build_object('fatto', true, 'conto', v_id, 'era_escluso', v_era_escluso);
END; $function$;

REVOKE ALL ON FUNCTION public.conto_riconosci(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.conto_riconosci(text) TO authenticated, service_role;

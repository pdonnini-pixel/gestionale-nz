-- 20261230_630_conto_nuovo_non_entra_da_solo.sql — NZ + Zago.
--
-- LA REGOLA (Patrizio, 30/12/2026): «deve essere risolto a monte». Un conto corrente
-- che arriva dallo scarico della banca **non entra piu' da solo** nel gestionale.
-- Resta in attesa finche' Patrizio non dice che e' dell'azienda.
--
-- PERCHE'. E' gia' successo due volte: il 01/12/2026 su Zago (conto finale 4177, tolto
-- con la 582) e il 21/05/2026 su NZ (il conto di un'altra attivita', tolto con la 627,
-- che per sette mesi ha portato 131 movimenti dentro i conti di New Zago e 55 incassi
-- sulle chiusure di Franciacorta). Tutte e due le volte il conto e' entrato da solo,
-- con `is_active = true`, al primo collegamento. L'elenco dei conti esclusi (581)
-- serve ma arriva dopo: va riempito a mano **quando il danno e' gia' fatto**, e il
-- consenso A-Cube si rinnova ogni pochi mesi.
--
-- COSA CAMBIA. Il trigger `sync_acube_account_to_bank_account`:
--   - conto gia' conosciuto (stesso uuid A-Cube o stesso IBAN): tutto come prima,
--     compreso l'aggiornamento del saldo;
--   - conto mai visto: **non crea niente** in `bank_accounts`. Lo scrive in
--     `bank_conti_da_riconoscere` e manda una notifica ai Super Advisor. Senza riga in
--     `bank_accounts` nessun movimento puo' essere scritto (vale per ogni strada di
--     scarico: cron SQL, edge acube-ob-accounts-sync, acube-ob-tx-sync), quindi niente
--     entra nei conti dell'azienda;
--   - conto gia' negli esclusi: il trigger della 581 lo scarta prima ancora.
--
-- POI DECIDE PATRIZIO, con due funzioni riservate al Super Advisor:
--   `conto_riconosci(iban)`     -> il conto entra davvero e da li' in poi si scaricano
--                                 i suoi movimenti;
--   `conto_non_e_nostro(iban, motivo)` -> finisce negli esclusi e non torna mai piu'.
--
-- Rollback: 20261230_630_conto_nuovo_non_entra_da_solo_ROLLBACK.sql

BEGIN;

CREATE TABLE IF NOT EXISTS public.bank_conti_da_riconoscere (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  iban          text NOT NULL,
  acube_uuid    uuid,
  provider_name text,
  account_name  text,
  nature        text,
  saldo         numeric,
  visto_il      timestamptz NOT NULL DEFAULT now(),
  stato         text NOT NULL DEFAULT 'in_attesa',   -- in_attesa | riconosciuto | escluso
  deciso_da     uuid,
  deciso_il     timestamptz,
  UNIQUE (company_id, iban)
);

ALTER TABLE public.bank_conti_da_riconoscere ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bank_conti_da_riconoscere_select ON public.bank_conti_da_riconoscere;
CREATE POLICY bank_conti_da_riconoscere_select ON public.bank_conti_da_riconoscere
  FOR SELECT TO authenticated
  USING (company_id = (SELECT public.get_my_company_id())
         AND (SELECT public.get_my_role()) = 'super_advisor');

GRANT SELECT ON public.bank_conti_da_riconoscere TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bank_conti_da_riconoscere TO service_role;

-- ── il trigger: un conto mai visto resta fuori ──────────────────────────────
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
    -- 630: non entra. Resta in attesa che Patrizio dica se e' dell'azienda.
    INSERT INTO public.bank_conti_da_riconoscere
      (company_id, iban, acube_uuid, provider_name, account_name, nature, saldo)
    VALUES (v_company_id, NEW.iban, NEW.uuid, NEW.provider_name, NEW.name, NEW.nature, NEW.balance)
    ON CONFLICT (company_id, iban) DO NOTHING;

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
           'banche', 'warning', '/banche?tab=documenti', 'Vedi i conti in attesa',
           'bank_conto_da_riconoscere', NULL
      FROM public.user_profiles up
     WHERE up.company_id = v_company_id AND up.role = 'super_advisor'
       AND NOT EXISTS (
         SELECT 1 FROM public.notifications n
          WHERE n.company_id = v_company_id AND n.user_id = up.id
            AND n.reference_type = 'bank_conto_da_riconoscere'
            AND n.message LIKE '%' || COALESCE(right(NEW.iban, 6), '?') || '%');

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

-- ── le due decisioni, solo per il Super Advisor ─────────────────────────────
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

CREATE OR REPLACE FUNCTION public.conto_non_e_nostro(p_iban text, p_motivo text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
DECLARE v_company uuid;
BEGIN
  IF (SELECT public.get_my_role()) <> 'super_advisor' THEN
    RAISE EXCEPTION 'Solo il Super Advisor puo'' escludere un conto bancario';
  END IF;
  IF COALESCE(btrim(p_motivo), '') = '' THEN
    RAISE EXCEPTION 'Scrivi il motivo: resta scritto accanto al conto escluso';
  END IF;
  v_company := public.get_my_company_id();

  INSERT INTO public.bank_conti_esclusi (company_id, iban, motivo)
  VALUES (v_company, p_iban, p_motivo)
  ON CONFLICT (company_id, iban) DO UPDATE SET motivo = EXCLUDED.motivo;

  UPDATE public.bank_conti_da_riconoscere
     SET stato = 'escluso', deciso_da = auth.uid(), deciso_il = now()
   WHERE company_id = v_company AND iban = p_iban;

  DELETE FROM public.acube_accounts WHERE iban = p_iban AND bank_account_id IS NULL;

  RETURN jsonb_build_object('fatto', true);
END; $function$;

REVOKE ALL ON FUNCTION public.conto_riconosci(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.conto_non_e_nostro(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.conto_riconosci(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.conto_non_e_nostro(text, text) TO authenticated, service_role;

COMMIT;

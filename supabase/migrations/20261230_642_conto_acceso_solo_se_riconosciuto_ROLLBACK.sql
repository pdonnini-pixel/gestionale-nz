-- ROLLBACK della 642: torna alla 633.
-- ATTENZIONE: un conto spento gia' in elenco torna a riaccendersi da solo.
-- Su NZ, dopo la 641, vuol dire anche il conto personale (il trigger dei doppioni scatta prima
-- di quello degli esclusi): non eseguirlo senza un altro blocco.
-- Restano la colonna `intestatario` e le righe «riconosciuto»: sono traccia, non danno noia.
-- Tenant: NZ + Zago.
BEGIN;
SELECT cron.unschedule('conti-banca-fermi');
DROP TRIGGER IF EXISTS a_movimento_conto_non_ammesso ON public.bank_transactions;
DROP TRIGGER IF EXISTS trg_bank_accounts_non_riconosciuto_upd ON public.bank_accounts;
DROP TRIGGER IF EXISTS a_conto_collegamento_fermo ON public.bank_accounts;
DROP FUNCTION IF EXISTS public.fn_conto_collegamento_fermo();
DROP FUNCTION IF EXISTS public.fn_movimento_conto_non_ammesso_scarta();
DROP FUNCTION IF EXISTS public.avvisa_conti_banca_fermi();

CREATE OR REPLACE FUNCTION public.conto_in_attesa_registra(
  p_company uuid, p_iban text, p_uuid uuid, p_banca text, p_nome text,
  p_natura text, p_saldo numeric)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
DECLARE v_chiave text := COALESCE(right(p_iban, 6), p_uuid::text);
BEGIN
  -- Ne' la riga in attesa ne' l'avviso devono far fallire lo scarico della banca:
  -- il conto resta comunque fuori, che e' la cosa che conta (631).
  BEGIN
    INSERT INTO public.bank_conti_da_riconoscere
      (company_id, iban, acube_uuid, provider_name, account_name, nature, saldo)
    SELECT p_company, p_iban, p_uuid, p_banca, p_nome, p_natura, p_saldo
     WHERE NOT EXISTS (
       SELECT 1 FROM public.bank_conti_da_riconoscere q
        WHERE q.company_id = p_company
          AND (q.acube_uuid = p_uuid OR (p_iban IS NOT NULL AND q.iban = p_iban)));
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING '[633] conto in attesa non registrato (%): %', v_chiave, SQLERRM;
  END;

  BEGIN
    INSERT INTO public.notifications
      (company_id, user_id, title, message, category, severity, action_url, action_label,
       reference_type, reference_id)
    SELECT p_company, up.id,
           'Conto nuovo dalla banca: e'' dell''azienda?',
           'Lo scarico della banca ha portato un conto che il gestionale non conosce ('
             || COALESCE(p_banca, 'banca') || ', '
             || CASE WHEN p_iban IS NULL THEN 'senza IBAN' ELSE 'IBAN che finisce ' || right(p_iban, 6) END
             || '). Finche'' non lo riconosci resta fuori: nessun movimento viene scaricato '
             || 'e nessun calcolo lo usa. E'' gia'' successo due volte che arrivasse il conto '
             || 'di un''altra attivita''.',
           'anomalia', 'warning', '/banche?tab=documenti', 'Vedi i conti in attesa',
           'bank_conto_da_riconoscere', NULL
      FROM public.user_profiles up
     WHERE up.company_id = p_company AND up.role = 'super_advisor'
       AND NOT EXISTS (
         SELECT 1 FROM public.notifications n
          WHERE n.company_id = p_company AND n.user_id = up.id
            AND n.reference_type = 'bank_conto_da_riconoscere'
            AND n.message LIKE '%' || v_chiave || '%');
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING '[633] avviso del conto nuovo non inviato (%): %', v_chiave, SQLERRM;
  END;
END; $function$;

CREATE OR REPLACE FUNCTION public.fn_conto_non_riconosciuto_ferma()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
DECLARE v_stato text;
BEGIN
  -- Un conto messo a mano dal gestionale non c'entra: qui si guardano solo quelli
  -- che arrivano dalla banca.
  IF NEW.acube_account_uuid IS NULL THEN RETURN NEW; END IF;

  -- Conto gia' presente (stesso uuid o stesso IBAN): e' un aggiornamento, passa.
  IF EXISTS (SELECT 1 FROM public.bank_accounts ba
              WHERE ba.id IS DISTINCT FROM NEW.id
                AND (ba.acube_account_uuid = NEW.acube_account_uuid
                     OR (NEW.iban IS NOT NULL AND ba.iban = NEW.iban))) THEN
    RETURN NEW;
  END IF;

  -- Riconosciuto dal Super Advisor? Allora entra. `conto_in_attesa_decidi` scrive
  -- lo stato PRIMA di inserire, apposta per passare di qui.
  SELECT q.stato INTO v_stato FROM public.bank_conti_da_riconoscere q
   WHERE q.company_id = NEW.company_id
     AND (q.acube_uuid = NEW.acube_account_uuid
          OR (NEW.iban IS NOT NULL AND q.iban = NEW.iban))
   ORDER BY (q.stato = 'riconosciuto') DESC
   LIMIT 1;
  IF v_stato = 'riconosciuto' THEN RETURN NEW; END IF;

  PERFORM public.conto_in_attesa_registra(
    NEW.company_id, NEW.iban, NEW.acube_account_uuid, NEW.bank_name,
    NEW.account_name, NEW.account_type, NEW.current_balance);
  RAISE WARNING '[633] conto non riconosciuto, non entra: %', COALESCE(right(NEW.iban, 6), NEW.acube_account_uuid::text);
  RETURN NULL;
END; $function$;

CREATE OR REPLACE FUNCTION public.conto_in_attesa_decidi(
  p_id uuid, p_nostro boolean, p_motivo text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
DECLARE v_company uuid; v_q record; v_a record; v_id uuid; v_spenti int := 0;
BEGIN
  IF (SELECT public.get_my_role()) IS DISTINCT FROM 'super_advisor' THEN
    RAISE EXCEPTION 'Solo il Super Advisor puo'' decidere su un conto bancario';
  END IF;
  v_company := public.get_my_company_id();
  IF v_company IS NULL THEN RAISE EXCEPTION 'Nessuna azienda per questo utente'; END IF;

  SELECT * INTO v_q FROM public.bank_conti_da_riconoscere
   WHERE id = p_id AND company_id = v_company;
  IF v_q IS NULL THEN
    RETURN jsonb_build_object('fatto', false, 'motivo', 'Questo conto non e'' fra quelli in attesa');
  END IF;

  IF p_nostro THEN
    -- Prima lo stato, poi l'INSERT: il trigger della 633 guarda lo stato.
    UPDATE public.bank_conti_da_riconoscere
       SET stato = 'riconosciuto', deciso_da = auth.uid(), deciso_il = now()
     WHERE id = p_id;

    -- Se era fra gli esclusi va tolto, altrimenti ogni scarico successivo
    -- scarterebbe la sua riga A-Cube (trigger della 581) e il saldo non si
    -- aggiornerebbe mai piu'. Vale anche se la riga A-Cube non c'e' piu'.
    IF v_q.iban IS NOT NULL THEN
      DELETE FROM public.bank_conti_esclusi WHERE company_id = v_company AND iban = v_q.iban;
    END IF;

    SELECT * INTO v_a FROM public.acube_accounts
     WHERE uuid = v_q.acube_uuid OR (v_q.iban IS NOT NULL AND iban = v_q.iban)
     ORDER BY created_at DESC LIMIT 1;
    IF v_a IS NULL THEN
      -- Capita se il conto era stato escluso e la sua riga A-Cube cancellata: adesso
      -- non e' piu' escluso, quindi rientra al primo scarico e da li' entra davvero.
      RETURN jsonb_build_object('fatto', true, 'conto', NULL,
        'nota', 'Riconosciuto. Il conto entra al primo scarico della banca: la sua riga non c''e'' piu''.');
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
    RETURN jsonb_build_object('fatto', true, 'conto', v_id);
  END IF;

  IF COALESCE(btrim(p_motivo), '') = '' THEN
    RAISE EXCEPTION 'Scrivi il motivo: resta scritto accanto al conto escluso';
  END IF;

  IF v_q.iban IS NOT NULL THEN
    INSERT INTO public.bank_conti_esclusi (company_id, iban, motivo)
    VALUES (v_company, v_q.iban, p_motivo)
    ON CONFLICT (company_id, iban) DO UPDATE SET motivo = EXCLUDED.motivo;
  END IF;

  UPDATE public.bank_conti_da_riconoscere
     SET stato = 'escluso', deciso_da = auth.uid(), deciso_il = now()
   WHERE id = p_id;

  -- Se per qualche strada era gia' entrato, si spegne: i movimenti NON si
  -- cancellano (lo decide una persona, con backup: vedi la 627).
  UPDATE public.bank_accounts
     SET is_active = false
   WHERE company_id = v_company AND is_active
     AND (acube_account_uuid = v_q.acube_uuid OR (v_q.iban IS NOT NULL AND iban = v_q.iban));
  GET DIAGNOSTICS v_spenti = ROW_COUNT;

  DELETE FROM public.acube_accounts
   WHERE (uuid = v_q.acube_uuid OR (v_q.iban IS NOT NULL AND iban = v_q.iban))
     AND bank_account_id IS NULL;

  RETURN jsonb_build_object('fatto', true, 'conti_spenti', v_spenti);
END; $function$;

DROP FUNCTION IF EXISTS public.conto_ammesso(uuid, text, uuid);
DROP FUNCTION IF EXISTS public.conto_intestatario(jsonb);
DROP FUNCTION IF EXISTS public.conto_nome_confronto(text);
COMMIT;

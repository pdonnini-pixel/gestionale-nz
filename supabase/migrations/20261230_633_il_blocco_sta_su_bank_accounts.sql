-- 20261230_633 — il blocco del conto nuovo sta su bank_accounts, non sul trigger A-Cube
--
-- PERCHE'. La 630 metteva la quarantena nel trigger di `acube_accounts`, ma quel
-- trigger non e' l'unica strada che scrive `bank_accounts`: ci scrivono anche
--   - la funzione del cron `acube_ob_sync_all_production` (migration 098, poi 244 e 592):
--     `IF NOT FOUND THEN INSERT INTO bank_accounts ...`, e nello stesso giro importa i
--     movimenti agganciandoli per `acube_account_uuid`;
--   - la Edge Function `acube-ob-accounts-sync`, chiamata da «Aggiorna conti» e al
--     rinnovo del consenso: `from("bank_accounts").insert(bankPayload)`.
-- Con la sola 630 il conto finiva in attesa **e** veniva inserito lo stesso, attivo, con i
-- suoi movimenti: la quarantena non serviva a niente e il riquadro diceva il falso.
-- Trovato dai tre revisori; la prova della 630 esercitava solo il trigger, non i chiamanti.
-- Verificato sul vivo: `acube_ob_sync_all_production` contiene `INSERT INTO bank_accounts`
-- su NZ e su Zago. Nessun conto era ancora rimasto in attesa (la tabella era vuota).
--
-- COSA FA. Il blocco passa in un punto solo, dove il conto nasce davvero:
--   trigger BEFORE INSERT su `bank_accounts`. Una riga che porta un `acube_account_uuid`
--   mai visto (ne' per uuid ne' per IBAN) e non riconosciuta **non viene scritta**:
--   finisce in `bank_conti_da_riconoscere` e arriva l'avviso ai Super Advisor.
--   Vale per tutte e tre le strade, perche' tutte passano di li'.
-- Il trigger di `acube_accounts` torna quindi alla forma semplice di prima della 630:
-- la logica sta in un posto solo.
--
-- ALTRO (rilievi dei revisori):
--   - il conto in attesa si identifica anche con l'uuid A-Cube: una carta o un conto senza
--     IBAN prima non poteva nemmeno essere messo in attesa (`iban NOT NULL`) e quindi non
--     poteva piu' essere riconosciuto;
--   - una funzione sola per decidere, `conto_in_attesa_decidi(id, nostro, motivo)`, che
--     lavora sulla riga in attesa e vale anche per i conti senza IBAN;
--   - `IS DISTINCT FROM 'super_advisor'`: con il ruolo NULL il controllo non scattava
--     (finora falliva solo per caso, su un NOT NULL piu' a valle);
--   - «Non e' dell'azienda» spegne anche un conto che fosse gia' entrato (`is_active`
--     a false), senza cancellare nessun movimento;
--   - riconoscere un conto lo toglie dagli esclusi anche se la sua riga A-Cube non c'e'
--     piu' (ci rientra al primo scarico).
--
-- Tenant: NZ + Zago.
-- Rollback: 20261230_633_il_blocco_sta_su_bank_accounts_ROLLBACK.sql

BEGIN;

-- 1. Il conto in attesa puo' non avere IBAN: lo identifica l'uuid A-Cube.
ALTER TABLE public.bank_conti_da_riconoscere ALTER COLUMN iban DROP NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS bank_conti_da_riconoscere_uuid_uq
  ON public.bank_conti_da_riconoscere (company_id, acube_uuid)
 WHERE acube_uuid IS NOT NULL;

-- 2. Mettere in attesa e avvisare: un posto solo, usato dal trigger.
--    Non e' una funzione dell'API: nessun GRANT a authenticated.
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

REVOKE ALL ON FUNCTION public.conto_in_attesa_registra(uuid, text, uuid, text, text, text, numeric)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.conto_in_attesa_registra(uuid, text, uuid, text, text, text, numeric)
  TO service_role;

-- 3. IL BLOCCO, nel punto in cui il conto nasce davvero.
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

DROP TRIGGER IF EXISTS trg_bank_accounts_non_riconosciuto ON public.bank_accounts;
CREATE TRIGGER trg_bank_accounts_non_riconosciuto
  BEFORE INSERT ON public.bank_accounts
  FOR EACH ROW EXECUTE FUNCTION public.fn_conto_non_riconosciuto_ferma();

-- 4. Il trigger di acube_accounts torna semplice: la logica sta in un posto solo.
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

  -- 633: se il conto non e' riconosciuto, il trigger su bank_accounts ferma
  -- questo INSERT, lo mette in attesa e avvisa. Qui non serve altro: niente riga
  -- in bank_accounts, quindi nessun movimento puo' essere scritto.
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

  IF v_bank_account_id IS NOT NULL THEN
    UPDATE public.acube_accounts SET bank_account_id = v_bank_account_id WHERE uuid = NEW.uuid;
  END IF;
  RETURN NEW;
END; $function$;

-- 5. La decisione: una funzione sola, sulla riga in attesa (vale anche senza IBAN).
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

REVOKE ALL ON FUNCTION public.conto_in_attesa_decidi(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.conto_in_attesa_decidi(uuid, boolean, text) TO authenticated, service_role;

-- 6. Le due funzioni della 630 restano (si usano anche da SQL) ma passano di qui.
CREATE OR REPLACE FUNCTION public.conto_riconosci(p_iban text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
DECLARE v_id uuid;
BEGIN
  IF (SELECT public.get_my_role()) IS DISTINCT FROM 'super_advisor' THEN
    RAISE EXCEPTION 'Solo il Super Advisor puo'' riconoscere un conto bancario';
  END IF;
  SELECT id INTO v_id FROM public.bank_conti_da_riconoscere
   WHERE company_id = public.get_my_company_id() AND iban = p_iban
   ORDER BY visto_il DESC LIMIT 1;
  IF v_id IS NULL THEN
    RETURN jsonb_build_object('fatto', false, 'motivo', 'Nessun conto in attesa con questo IBAN');
  END IF;
  RETURN public.conto_in_attesa_decidi(v_id, true, NULL);
END; $function$;

CREATE OR REPLACE FUNCTION public.conto_non_e_nostro(p_iban text, p_motivo text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
DECLARE v_id uuid; v_company uuid;
BEGIN
  IF (SELECT public.get_my_role()) IS DISTINCT FROM 'super_advisor' THEN
    RAISE EXCEPTION 'Solo il Super Advisor puo'' escludere un conto bancario';
  END IF;
  IF COALESCE(btrim(p_motivo), '') = '' THEN
    RAISE EXCEPTION 'Scrivi il motivo: resta scritto accanto al conto escluso';
  END IF;
  v_company := public.get_my_company_id();

  SELECT id INTO v_id FROM public.bank_conti_da_riconoscere
   WHERE company_id = v_company AND iban = p_iban
   ORDER BY visto_il DESC LIMIT 1;
  IF v_id IS NOT NULL THEN
    RETURN public.conto_in_attesa_decidi(v_id, false, p_motivo);
  END IF;

  -- Conto mai passato dall'attesa (per esempio uno gia' dentro da prima): si
  -- iscrive comunque fra gli esclusi e si spegne, senza toccare i movimenti.
  INSERT INTO public.bank_conti_esclusi (company_id, iban, motivo)
  VALUES (v_company, p_iban, p_motivo)
  ON CONFLICT (company_id, iban) DO UPDATE SET motivo = EXCLUDED.motivo;
  UPDATE public.bank_accounts SET is_active = false
   WHERE company_id = v_company AND iban = p_iban AND is_active;
  DELETE FROM public.acube_accounts WHERE iban = p_iban AND bank_account_id IS NULL;
  RETURN jsonb_build_object('fatto', true);
END; $function$;

REVOKE ALL ON FUNCTION public.conto_riconosci(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.conto_non_e_nostro(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.conto_riconosci(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.conto_non_e_nostro(text, text) TO authenticated, service_role;

COMMIT;

-- VERIFICA, su NZ e Zago, in transazione annullata. Vanno provate le tre strade:
--   1) trigger A-Cube:  INSERT in acube_accounts con IBAN nuovo
--   2) cron SQL:        INSERT INTO bank_accounts (... acube_account_uuid ...) a mano
--   3) edge function:   stesso INSERT del punto 2, e uno con iban NULL (una carta)
-- In tutti e tre i casi: 0 righe in bank_accounts, 1 in bank_conti_da_riconoscere.
--
-- Esito del 30/12/2026, identico sui due tenant:
--   tre strade insieme -> entrati in bank_accounts 0, in attesa 3 (uno senza IBAN),
--                         avvisi 6 (tre conti per due Super Advisor);
--   conto riconosciuto -> entra (1), i conti attivi salgono di uno, niente resta in attesa;
--   conto conosciuto che si aggiorna -> nessuna regressione.
-- Impronta md5 di tutte le funzioni di public: 888ea215c89f3a94a79793312446756b (516
-- funzioni) su NZ e su Zago.

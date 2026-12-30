-- Migration 642 - Un conto della banca entra e resta acceso SOLO se riconosciuto.
--
-- PERCHE' (30/12/2026). La 633 fermava solo i conti mai visti. Un conto gia' in elenco
-- ma spento passava: il cron `acube_ob_sync_all_production` fa `is_active = enabled` su
-- ogni conto che la banca segnala. Il 28/12, al rinnovo del consenso BCC, si e' acceso
-- cosi' un conto personale arrivato a maggio e rimasto spento: 142 movimenti estranei
-- nei conti dell'azienda. Nello stesso rinnovo il conto aziendale e' rimasto fuori e
-- nessuno ha avvisato: il saldo a video era fermo.
--
-- COSA CAMBIA
--   1. Regola unica (`conto_ammesso`): non fra gli esclusi E riconosciuto. «E' gia' in
--      elenco» non basta piu'. Vale per INSERT e UPDATE di bank_accounts e per i
--      movimenti che arrivano dallo scarico.
--   2. I conti attivi di oggi con intestatario uguale all'azienda (o non dichiarato
--      dalla banca, come Intesa) sono segnati riconosciuti qui: nessuno si spegne.
--   3. Nei conti in attesa si vede l'intestatario che dichiara la banca.
--   4. Ogni sei ore si controlla se un conto attivo ha smesso di aggiornarsi: avviso
--      ai Super Advisor, al piu' uno a settimana per conto.
--
-- Tenant: NZ + Zago. Rollback: 20261230_642_conto_acceso_solo_se_riconosciuto_ROLLBACK.sql

BEGIN;

ALTER TABLE public.bank_conti_da_riconoscere ADD COLUMN IF NOT EXISTS intestatario text;

-- «08457 05463 000000012345 conti correnti ROSSI S.R.L.» -> «ROSSI S.R.L.»
CREATE OR REPLACE FUNCTION public.conto_intestatario(p_extra jsonb)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT NULLIF(btrim(regexp_replace(p_extra->'extra'->>'accountName',
         '^[0-9[:space:]]*(cont[oi] corrent[ei])?[[:space:]]*', '', 'i')), '')
$function$;

-- Confronto per uguaglianza, non per «contiene»: NEW ZAGO contiene ZAGO.
CREATE OR REPLACE FUNCTION public.conto_nome_confronto(p_nome text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT regexp_replace(regexp_replace(upper(COALESCE(p_nome, '')), '[^A-Z0-9]', '', 'g'),
         '(SRL|SPA|SRLS|SNC|SAS)$', '')
$function$;

CREATE OR REPLACE FUNCTION public.conto_ammesso(p_company uuid, p_iban text, p_uuid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT NOT EXISTS (SELECT 1 FROM public.bank_conti_esclusi e
                      WHERE e.company_id = p_company AND p_iban IS NOT NULL
                        AND upper(replace(e.iban, ' ', '')) = upper(replace(p_iban, ' ', '')))
     AND EXISTS (SELECT 1 FROM public.bank_conti_da_riconoscere q
                  WHERE q.company_id = p_company AND q.stato = 'riconosciuto'
                    AND (q.acube_uuid = p_uuid OR (p_iban IS NOT NULL AND q.iban = p_iban)))
$function$;

-- I conti di oggi, gia' buoni.
INSERT INTO public.bank_conti_da_riconoscere
  (company_id, iban, acube_uuid, provider_name, account_name, nature, intestatario, stato, deciso_il)
SELECT ba.company_id, ba.iban, ba.acube_account_uuid, ba.bank_name, ba.account_name,
       ba.account_type, public.conto_intestatario(a.extra), 'riconosciuto', now()
  FROM public.bank_accounts ba
  JOIN public.companies c ON c.id = ba.company_id
  LEFT JOIN public.acube_accounts a ON a.uuid = ba.acube_account_uuid
 WHERE ba.acube_account_uuid IS NOT NULL AND ba.is_active
   AND (public.conto_intestatario(a.extra) IS NULL
        OR public.conto_nome_confronto(public.conto_intestatario(a.extra)) = public.conto_nome_confronto(c.name))
ON CONFLICT DO NOTHING;

-- Se un conto acceso resta senza riconoscimento ci si ferma: spegnerlo di nascosto
-- sarebbe peggio del problema che si corregge.
DO $$
DECLARE v text;
BEGIN
  SELECT string_agg(right(COALESCE(ba.iban, ba.id::text), 4), ', ') INTO v FROM public.bank_accounts ba
   WHERE ba.is_active AND ba.acube_account_uuid IS NOT NULL
     AND NOT public.conto_ammesso(ba.company_id, ba.iban, ba.acube_account_uuid);
  IF v IS NOT NULL THEN RAISE EXCEPTION 'Conti attivi non riconosciuti (ultime cifre): %', v; END IF;
END $$;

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
      (company_id, iban, acube_uuid, provider_name, account_name, nature, saldo, intestatario)
    SELECT p_company, p_iban, p_uuid, p_banca, p_nome, p_natura, p_saldo,
           (SELECT public.conto_intestatario(a.extra) FROM public.acube_accounts a WHERE a.uuid = p_uuid)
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
DECLARE v_deciso boolean;
BEGIN
  -- Un conto messo a mano, non collegato alla banca, non c'entra.
  IF NEW.acube_account_uuid IS NULL THEN RETURN NEW; END IF;
  IF public.conto_ammesso(NEW.company_id, NEW.iban, NEW.acube_account_uuid) THEN RETURN NEW; END IF;

  -- Gia' escluso da una persona: si ferma in silenzio. Altrimenti si chiede.
  v_deciso := EXISTS (SELECT 1 FROM public.bank_conti_esclusi e
                       WHERE e.company_id = NEW.company_id AND NEW.iban IS NOT NULL
                         AND upper(replace(e.iban, ' ', '')) = upper(replace(NEW.iban, ' ', '')))
           OR EXISTS (SELECT 1 FROM public.bank_conti_da_riconoscere q
                       WHERE q.company_id = NEW.company_id AND q.stato = 'escluso'
                         AND (q.acube_uuid = NEW.acube_account_uuid
                              OR (NEW.iban IS NOT NULL AND q.iban = NEW.iban)));
  IF NOT v_deciso THEN
    PERFORM public.conto_in_attesa_registra(
      NEW.company_id, NEW.iban, NEW.acube_account_uuid, NEW.bank_name,
      NEW.account_name, NEW.account_type, NEW.current_balance);
    RAISE WARNING '[642] conto non riconosciuto, fermo: %', COALESCE(right(NEW.iban, 6), NEW.acube_account_uuid::text);
  END IF;

  IF TG_OP = 'INSERT' THEN RETURN NULL; END IF;

  -- Conto gia' in elenco: resta com'era, spento. Se era un conto messo a mano, non si
  -- collega alla banca e resta acceso come prima.
  IF OLD.acube_account_uuid IS NOT NULL OR v_deciso THEN NEW.is_active := false; ELSE NEW.is_active := OLD.is_active; END IF;
  NEW.acube_account_uuid := OLD.acube_account_uuid;
  NEW.current_balance    := OLD.current_balance;
  NEW.balance_updated_at := OLD.balance_updated_at;
  RETURN NEW;
END; $function$;

DROP TRIGGER IF EXISTS trg_bank_accounts_non_riconosciuto_upd ON public.bank_accounts;
CREATE TRIGGER trg_bank_accounts_non_riconosciuto_upd
  BEFORE UPDATE OF is_active, acube_account_uuid, current_balance, iban ON public.bank_accounts
  FOR EACH ROW WHEN (NEW.acube_account_uuid IS NOT NULL)
  EXECUTE FUNCTION public.fn_conto_non_riconosciuto_ferma();

-- Dall'API un conto non si puo' travestire da un altro: chi puo' scrivere bank_accounts
-- (il contabile) non cambia ne' il collegamento con la banca ne' l'IBAN di un conto
-- collegato. NON e' SECURITY DEFINER apposta: current_user distingue la chiamata diretta
-- dallo scarico, che gira come proprietario anche se lo lancia una persona.
CREATE OR REPLACE FUNCTION public.fn_conto_collegamento_fermo()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF current_user = 'authenticated'
     AND (SELECT public.get_my_role()) IS DISTINCT FROM 'super_advisor'
     AND ((NEW.acube_account_uuid IS NOT NULL AND NEW.acube_account_uuid IS DISTINCT FROM OLD.acube_account_uuid)
          OR (OLD.acube_account_uuid IS NOT NULL AND NEW.iban IS DISTINCT FROM OLD.iban)) THEN
    RAISE EXCEPTION 'Solo il Super Advisor puo'' cambiare IBAN o collegamento di un conto della banca';
  END IF;
  RETURN NEW;
END; $function$;

DROP TRIGGER IF EXISTS a_conto_collegamento_fermo ON public.bank_accounts;
CREATE TRIGGER a_conto_collegamento_fermo
  BEFORE UPDATE OF iban, acube_account_uuid ON public.bank_accounts
  FOR EACH ROW EXECUTE FUNCTION public.fn_conto_collegamento_fermo();

-- I movimenti: lo scarico li aggancia per uuid anche se il conto e' spento.
-- Il nome comincia per «a» perche' deve girare prima di trg_bank_tx_adopt_estratto.
CREATE OR REPLACE FUNCTION public.fn_movimento_conto_non_ammesso_scarta()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF EXISTS (SELECT 1 FROM public.bank_accounts ba
              WHERE ba.id = NEW.bank_account_id AND ba.acube_account_uuid IS NOT NULL
                AND NOT public.conto_ammesso(ba.company_id, ba.iban, ba.acube_account_uuid)) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END; $function$;

DROP TRIGGER IF EXISTS a_movimento_conto_non_ammesso ON public.bank_transactions;
CREATE TRIGGER a_movimento_conto_non_ammesso
  BEFORE INSERT ON public.bank_transactions
  FOR EACH ROW WHEN (NEW.source = 'acube_ob')
  EXECUTE FUNCTION public.fn_movimento_conto_non_ammesso_scarta();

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
    -- 642: se il conto c'era gia' (stesso IBAN) il trigger dei doppioni aggiorna quella
    -- riga e annulla l'INSERT: v_id restava vuoto.
    IF v_id IS NULL THEN
      SELECT id INTO v_id FROM public.bank_accounts
       WHERE company_id = v_company AND acube_account_uuid = v_a.uuid LIMIT 1;
    END IF;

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

-- Un conto attivo che non si aggiorna piu'. Si guarda acube_accounts, non
-- bank_accounts.balance_updated_at: quello lo riscrive anche «Aggiorna movimenti».
CREATE OR REPLACE FUNCTION public.avvisa_conti_banca_fermi()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_n int;
BEGIN
  INSERT INTO public.notifications
    (company_id, user_id, title, message, category, severity, action_url, action_label,
     reference_type, reference_id)
  SELECT ba.company_id, up.id,
         'Un conto della banca non si aggiorna',
         'Il conto ' || COALESCE(ba.bank_name, 'della banca')
           || CASE WHEN ba.iban IS NULL THEN '' ELSE ' che finisce ' || right(ba.iban, 4) END
           || ' non riceve dati dalla banca: saldo e movimenti a video non sono aggiornati. '
           || 'Di solito succede quando al rinnovo del consenso il conto non viene selezionato: '
           || 'rifai il collegamento scegliendo questo conto.',
         'anomalia', 'critical', '/banche', 'Vai a Banche', 'bank_conto_fermo', ba.id
    FROM public.bank_accounts ba
    JOIN public.acube_accounts a ON a.uuid = ba.acube_account_uuid
    JOIN public.user_profiles up ON up.company_id = ba.company_id AND up.role = 'super_advisor'
   WHERE ba.is_active
     AND (NOT a.enabled OR a.updated_at < now() - interval '26 hours')
     AND NOT EXISTS (SELECT 1 FROM public.notifications n
                      WHERE n.user_id = up.id AND n.reference_type = 'bank_conto_fermo'
                        AND n.reference_id = ba.id AND n.created_at > now() - interval '7 days');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END; $function$;

REVOKE ALL ON FUNCTION public.conto_ammesso(uuid, text, uuid), public.avvisa_conti_banca_fermi(),
  public.conto_intestatario(jsonb), public.conto_nome_confronto(text),
  public.fn_movimento_conto_non_ammesso_scarta(), public.fn_conto_collegamento_fermo() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.conto_ammesso(uuid, text, uuid), public.avvisa_conti_banca_fermi(),
  public.conto_intestatario(jsonb), public.conto_nome_confronto(text) TO service_role;

-- Venti minuti dopo ogni scarico (01:20, 07:20, 13:20, 19:20 ora di Roma d'inverno).
SELECT cron.schedule('conti-banca-fermi', '20 0,6,12,18 * * *', 'SELECT public.avvisa_conti_banca_fermi();');

COMMIT;

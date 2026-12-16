-- 577 — Saldo del conto: quello della banca, non il «previsto» scelto da A-Cube
--
-- Patrizio, 16/12/2026: sul conto MPS di New Zago (finale 1460) il gestionale
-- mostrava 336.411,58 €, in banca c'erano 421.132,68 €. A-Cube manda per ogni
-- conto più saldi della banca (extra.rawBalance) e ne sceglie uno come
-- «balance»: per MPS sceglie il saldo «expected» (previsto), che lì è 80.000 €
-- sotto il saldo «authorised» (416.411,58 €, il più vicino a quello in banca).
--
-- Regola nuova, in una funzione sola usata da tutti e tre i punti che scrivono
-- il saldo (giro automatico, collegamento acube_accounts → bank_accounts e
-- Edge Function acube-ob-accounts-sync, che ne ha la copia in TypeScript):
--   * se il saldo scelto da A-Cube è proprio il «previsto» e la banca ne manda
--     un altro, si prende quello, in quest'ordine: contabile di chiusura,
--     contabile infragiornaliero, disponibile infragiornaliero, autorizzato;
--   * in tutti gli altri casi resta il saldo di A-Cube come prima.
-- Così cambia solo dove A-Cube aveva scelto il previsto: oggi il conto MPS di
-- New Zago. Su Zago i due conti MPS hanno previsto = autorizzato (nessun numero
-- cambia) e gli altri conti non usano il previsto.
--
-- Il giro automatico ora salva anche la risposta intera del conto (extra):
-- prima la scriveva solo al primo inserimento, e i saldi della banca restavano
-- quelli del giorno del collegamento (Zago: 01/12/2026).
--
-- Nessun movimento toccato. Il saldo del conto MPS di New Zago si riallinea
-- subito dalla risposta già salvata (ultima lettura 16/12/2026 10:39).

BEGIN;

CREATE OR REPLACE FUNCTION public.acube_saldo_banca(p_acc jsonb)
RETURNS numeric
LANGUAGE plpgsql
STABLE
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_bal numeric;
  v_raw jsonb;
  v_prev numeric;
  v_tipo text;
  v_val numeric;
BEGIN
  IF p_acc IS NULL THEN RETURN NULL; END IF;
  v_bal := NULLIF(p_acc->>'balance', '')::numeric;

  BEGIN
    v_raw := (p_acc->'extra'->>'rawBalance')::jsonb;
  EXCEPTION WHEN OTHERS THEN
    RETURN v_bal;
  END;
  IF v_raw IS NULL OR jsonb_typeof(v_raw->'balances') <> 'array' THEN
    RETURN v_bal;
  END IF;

  SELECT (b->'balanceAmount'->>'amount')::numeric INTO v_prev
  FROM jsonb_array_elements(v_raw->'balances') b
  WHERE b->>'balanceType' = 'expected'
  LIMIT 1;

  -- A-Cube non ha scelto il previsto: il suo saldo resta.
  IF v_bal IS NULL OR v_prev IS NULL OR v_bal <> v_prev THEN
    RETURN v_bal;
  END IF;

  FOREACH v_tipo IN ARRAY ARRAY['closingBooked','interimBooked','interimAvailable','authorised'] LOOP
    SELECT (b->'balanceAmount'->>'amount')::numeric INTO v_val
    FROM jsonb_array_elements(v_raw->'balances') b
    WHERE b->>'balanceType' = v_tipo
      AND b->'balanceAmount'->>'amount' IS NOT NULL
    LIMIT 1;
    IF v_val IS NOT NULL THEN RETURN v_val; END IF;
  END LOOP;

  RETURN v_bal;
EXCEPTION WHEN OTHERS THEN
  RETURN v_bal;
END;
$function$;

REVOKE ALL ON FUNCTION public.acube_saldo_banca(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.acube_saldo_banca(jsonb) TO authenticated, service_role;

-- Collegamento acube_accounts → bank_accounts: stesso corpo, saldo dalla regola.
CREATE OR REPLACE FUNCTION public.sync_acube_account_to_bank_account()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
DECLARE v_company_id UUID; v_bank_account_id UUID;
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

-- Giro automatico: stesso corpo, saldo dalla regola e risposta intera salvata.
CREATE OR REPLACE FUNCTION public.acube_ob_sync_all_production(p_since text DEFAULT NULL::text)
 RETURNS TABLE(fiscal_id text, accounts integer, transactions integer, error text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_creds RECORD;
  v_jwt TEXT;
  v_login_resp http_response;
  v_acc_resp http_response;
  v_tx_resp http_response;
  v_br RECORD;
  v_acc JSONB;
  v_company_id UUID;
  v_acc_count INT;
  v_tx_count INT;
  v_err TEXT;
  v_started TIMESTAMPTZ := clock_timestamp();
  v_tot_tx INT := 0;
  v_err_agg TEXT := NULL;
  v_run_id UUID;
  v_all_ids UUID[] := '{}';
  v_batch UUID[];
  v_since TEXT;
  v_page INT;
  v_max_pages INT := 60;
  v_all_tx JSONB;
  v_items JSONB;
  v_len INT;
BEGIN
  PERFORM public.ruoli_operativi_non_qui(); -- migration 380
  PERFORM public.richiedi_profilo_gestionale(); -- migration 364
  -- Timeout: 30s per chiamata HTTP (il default dell'estensione http è 5s e
  -- bastava un rallentamento di A-Cube per far fallire il giro), 170s per
  -- l'intera funzione, come già fanno le due sync fatture. Il secondo serve
  -- al lancio manuale dal frontend, dove il ruolo authenticated si ferma a 8s.
  PERFORM set_config('statement_timeout','170000', true);
  PERFORM http_set_curlopt('CURLOPT_TIMEOUT','30');

  SELECT id INTO v_company_id FROM public.companies LIMIT 1;

  v_since := COALESCE(NULLIF(p_since,''), to_char((now() - interval '120 days')::date, 'YYYY-MM-DD'));

  SELECT email, password INTO v_creds FROM get_acube_credentials('production') LIMIT 1;
  SELECT * INTO v_login_resp FROM http(('POST',
    'https://common.api.acubeapi.com/login',
    ARRAY[http_header('Accept','application/json')],
    'application/json',
    json_build_object('email', v_creds.email, 'password', v_creds.password)::text
  )::http_request);
  v_jwt := (v_login_resp.content::jsonb)->>'token';
  IF v_jwt IS NULL THEN
    INSERT INTO public.sync_runs(company_id, feed, origine, status, items_downloaded, error_message, duration_ms, run_at)
    VALUES (v_company_id, 'banche', 'auto_cron', 'errore', 0,
            'login_failed: ' || COALESCE(LEFT(v_login_resp.content,200),'no body'),
            (extract(epoch from clock_timestamp()-v_started)*1000)::int, now());
    RETURN QUERY SELECT 'LOGIN'::text, 0, 0, 'login_failed: ' || COALESCE(LEFT(v_login_resp.content,200), 'no body');
    RETURN;
  END IF;

  FOR v_br IN
    SELECT abr.uuid AS br_uuid, abr.fiscal_id, abr.business_name
    FROM acube_business_registries abr
    WHERE abr.stage = 'production' AND abr.enabled = true
  LOOP
    v_acc_count := 0; v_tx_count := 0; v_err := NULL;

    BEGIN
      SELECT * INTO v_acc_resp FROM http((
        'GET',
        format('https://ob.api.acubeapi.com/business-registry/%s/accounts', v_br.fiscal_id),
        ARRAY[http_header('Authorization','Bearer '||v_jwt), http_header('Accept','application/json')],
        NULL, NULL
      )::http_request);

      IF v_acc_resp.status = 200 THEN
        FOR v_acc IN SELECT acc FROM jsonb_array_elements(v_acc_resp.content::jsonb) AS acc(acc)
          WHERE (acc->>'enabled')::boolean LOOP

          INSERT INTO acube_accounts (uuid, business_registry_uuid, account_id, account_number, iban, bban, swift,
            name, nature, provider_name, provider_country, currency_code, balance, enabled, connection_id, consent_expires_at, extra)
          VALUES (
            (v_acc->>'uuid')::uuid, v_br.br_uuid, v_acc->>'accountId', v_acc->>'accountNumber', v_acc->>'iban', v_acc->>'bban', v_acc->>'swift',
            COALESCE(v_acc->>'name', v_acc->>'iban'), v_acc->>'nature', v_acc->>'providerName', 'IT',
            v_acc->>'currencyCode', (v_acc->>'balance')::numeric, (v_acc->>'enabled')::boolean,
            v_acc->>'connectionId', (v_acc->>'consentExpiresAt')::timestamptz, v_acc
          )
          -- migration 577: anche la risposta intera, così i saldi della banca restano di oggi
          ON CONFLICT (uuid) DO UPDATE SET balance=EXCLUDED.balance, enabled=EXCLUDED.enabled,
            extra=EXCLUDED.extra, updated_at=now();

          UPDATE bank_accounts SET
            current_balance = public.acube_saldo_banca(v_acc), -- migration 577
            balance_updated_at = now(),
            is_active = (v_acc->>'enabled')::boolean,
            updated_at = now()
          WHERE acube_account_uuid = (v_acc->>'uuid')::uuid;

          IF NOT FOUND THEN
            INSERT INTO bank_accounts (company_id, bank_name, iban, account_name, account_type, currency,
              is_active, is_manual, current_balance, balance_updated_at, acube_account_uuid)
            VALUES (v_company_id,
              COALESCE(v_acc->>'providerName', 'Banca'),
              v_acc->>'iban',
              COALESCE(v_acc->>'name', v_acc->>'iban'),
              'conto_corrente', v_acc->>'currencyCode',
              true, false,
              public.acube_saldo_banca(v_acc), now(), -- migration 577
              (v_acc->>'uuid')::uuid);
          END IF;

          v_acc_count := v_acc_count + 1;
        END LOOP;

        v_all_tx := '[]'::jsonb;
        v_page := 1;
        LOOP
          EXIT WHEN v_page > v_max_pages;
          SELECT * INTO v_tx_resp FROM http((
            'GET',
            format('https://ob.api.acubeapi.com/business-registry/%s/transactions?madeOn[strictly_after]=%s&itemsPerPage=100&page=%s',
                   v_br.fiscal_id, v_since, v_page),
            ARRAY[http_header('Authorization','Bearer '||v_jwt), http_header('Accept','application/ld+json')],
            NULL, NULL
          )::http_request);
          EXIT WHEN v_tx_resp.status <> 200;
          v_items := (v_tx_resp.content::jsonb)->'hydra:member';
          v_len := COALESCE(jsonb_array_length(v_items), 0);
          EXIT WHEN v_len = 0;
          v_all_tx := v_all_tx || v_items;
          EXIT WHEN v_len < 100;
          v_page := v_page + 1;
        END LOOP;

        IF jsonb_array_length(v_all_tx) > 0 THEN
          WITH ins AS (
            INSERT INTO bank_transactions (
              company_id, bank_account_id, transaction_date, booking_date, value_date,
              amount, currency, description, status, source, acube_transaction_id, raw_data, is_reconciled,
              acube_dedup_hash
            )
            SELECT v_company_id, ba.id,
              (LEFT(x->>'madeOn',10))::date, (LEFT(x->>'madeOn',10))::date, (LEFT(x->>'madeOn',10))::date,
              (x->>'amount')::numeric, x->>'currencyCode', x->>'description',
              'booked', 'acube_ob', x->>'transactionId', x, false,
              public.bank_tx_canonical_hash_occ(
                ba.id, (LEFT(x->>'madeOn',10))::date, (x->>'amount')::numeric, x->>'description',
                (row_number() OVER (
                  PARTITION BY ba.id, LEFT(x->>'madeOn',10), x->>'amount', LEFT(COALESCE(x->>'description',''),40)
                  ORDER BY x->>'transactionId'))::int
              )
            FROM jsonb_array_elements(v_all_tx) AS x
            JOIN bank_accounts ba ON ba.company_id = v_company_id
                                 AND ba.acube_account_uuid = (x->'account'->>'uuid')::uuid
            ON CONFLICT (acube_dedup_hash) WHERE acube_dedup_hash IS NOT NULL DO NOTHING
            RETURNING id
          )
          SELECT COALESCE(array_agg(id), '{}') INTO v_batch FROM ins;
          v_tx_count := COALESCE(array_length(v_batch, 1), 0);
          v_all_ids := v_all_ids || v_batch;
        END IF;
      ELSE
        v_err := format('accounts HTTP %s: %s', v_acc_resp.status, LEFT(v_acc_resp.content, 150));
      END IF;
    EXCEPTION WHEN OTHERS THEN
      v_err := SQLERRM;
    END;

    v_tot_tx := v_tot_tx + v_tx_count;
    IF v_err IS NOT NULL THEN
      v_err_agg := concat_ws(' | ', v_err_agg, v_br.fiscal_id || ': ' || v_err);
    END IF;

    RETURN QUERY SELECT v_br.fiscal_id, v_acc_count, v_tx_count, v_err;
  END LOOP;

  INSERT INTO public.sync_runs(company_id, feed, origine, status, items_downloaded, error_message, duration_ms, run_at)
  VALUES (v_company_id, 'banche', 'auto_cron',
          CASE WHEN v_err_agg IS NOT NULL THEN 'parziale' ELSE 'ok' END::public.sync_status,
          v_tot_tx, CASE WHEN v_err_agg IS NOT NULL THEN LEFT(v_err_agg,4000) ELSE NULL END,
          (extract(epoch from clock_timestamp()-v_started)*1000)::int, now())
  RETURNING id INTO v_run_id;

  IF array_length(v_all_ids, 1) > 0 THEN
    UPDATE public.bank_transactions SET sync_run_id = v_run_id WHERE id = ANY(v_all_ids);
  END IF;

  INSERT INTO public.sync_run_details
    (sync_run_id, company_id, feed, detail_type, label, reference, items_count, amount, extra)
  SELECT v_run_id, v_company_id, 'banche', 'banca',
         COALESCE(NULLIF(ba.bank_name,''), 'Banca'),
         min(ba.iban),
         COALESCE(sum(m.cnt), 0)::int,
         sum(ba.current_balance),
         jsonb_build_object('accounts', count(*)::int)
  FROM public.bank_accounts ba
  LEFT JOIN LATERAL (
    SELECT count(*)::int AS cnt FROM public.bank_transactions bt
    WHERE bt.bank_account_id = ba.id AND bt.sync_run_id = v_run_id
  ) m ON true
  WHERE ba.company_id = v_company_id
    AND ba.acube_account_uuid IS NOT NULL
    AND ba.is_active
  GROUP BY ba.bank_name;
END;
$function$;

-- Riallineo subito i conti attivi dalla risposta già salvata, solo dove il
-- numero cambia (oggi: MPS New Zago, 336.411,58 → 416.411,58). Reversibile:
-- il valore di prima resta in acube_accounts.balance.
UPDATE public.bank_accounts ba
SET current_balance = public.acube_saldo_banca(a.extra || jsonb_build_object('balance', a.balance)),
    updated_at = now()
FROM public.acube_accounts a
WHERE a.uuid = ba.acube_account_uuid
  AND a.enabled
  AND ba.is_active
  AND public.acube_saldo_banca(a.extra || jsonb_build_object('balance', a.balance)) IS DISTINCT FROM ba.current_balance
  AND ba.current_balance = a.balance;

COMMIT;

-- 20261221_592_saldo_banca_anche_su_zago.sql
--
-- PARITA' DEI TENANT (Regola #0). Il 16/12/2026 su NZ e' stata applicata una
-- migration registrata come «20261216_577_saldo_banca_contabile» che NON e' mai
-- finita nel repository e NON e' mai arrivata su Zago. Da allora i due database
-- divergevano: 491 funzioni su NZ contro 490 su Zago, impronte diverse.
-- Differenze trovate il 21/12/2026 nel controllo settimanale:
--   * public.acube_saldo_banca(jsonb): presente solo su NZ;
--   * public.acube_ob_sync_all_production(text): su NZ scrive in bank_accounts il
--     saldo contabile della banca e tiene l'intera risposta in acube_accounts.extra;
--   * public.sync_acube_account_to_bank_account(): stessa cosa sul trigger.
-- Su Zago il saldo mostrato restava quello «previsto» di A-Cube.
--
-- Questo file porta su Zago lo stesso testo che gira su NZ e lascia la traccia
-- versionata che mancava. Non tocca nessun dato: solo tre funzioni.
--
-- COME: la funzione nuova si crea per intero; le due esistenti si innestano sul
-- testo vivo (pg_get_functiondef + replace, con il controllo che ogni riga da
-- sostituire ci sia e sia unica), per non sovrascrivere il resto del corpo.
-- Su un database dove il cambiamento c'e' gia' (NZ) le due funzioni innestate si
-- saltano da sole: se il corpo nomina gia' acube_saldo_banca la migration lo dice e
-- non le tocca. La funzione pura, invece, viene SEMPRE ricreata (CREATE OR REPLACE)
-- e i permessi riscritti: il testo qui sotto e' quello vivo su NZ al 21/12/2026,
-- quindi rigiocare il file li' non cambia niente, ma chi lo rigioca dopo averla
-- ritoccata a mano se la ritrova sovrascritta.
--
-- Rollback: 20261221_592_saldo_banca_anche_su_zago_ROLLBACK.sql (rimette il saldo
-- di A-Cube nelle due funzioni e lascia la funzione pura, che da sola non fa nulla).

BEGIN;

-- 1. La funzione pura, identica a quella viva su NZ.
--    Sceglie il saldo contabile della banca (closingBooked, interimBooked,
--    interimAvailable, authorised) solo quando A-Cube ha messo nel suo «balance»
--    il saldo «expected», cioe' il previsto. In ogni altro caso, e a ogni errore,
--    restituisce il saldo di A-Cube: non puo' peggiorare quello che c'e'.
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

-- PUBLIC, non solo anon: un CREATE FUNCTION da' EXECUTE a PUBLIC, e anon lo eredita.
-- Su NZ anon non puo' eseguirla, qui deve valere lo stesso.
REVOKE ALL ON FUNCTION public.acube_saldo_banca(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.acube_saldo_banca(jsonb) TO authenticated, service_role;

-- 2. Innesto su acube_ob_sync_all_production e sync_acube_account_to_bank_account.
DO $do$
DECLARE
  v_src text;
  v_new text;
  v_old text;
  v_sost text;
  v_n integer;
BEGIN
  -- 2a. acube_ob_sync_all_production(text)
  SELECT pg_get_functiondef(p.oid) INTO v_src
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'acube_ob_sync_all_production';

  IF v_src IS NULL THEN
    RAISE NOTICE 'acube_ob_sync_all_production non esiste: salto';
  ELSIF position('acube_saldo_banca' in v_src) > 0 THEN
    RAISE NOTICE 'acube_ob_sync_all_production: gia aggiornata, non la tocco';
  ELSE
    v_new := v_src;

    -- (a) la risposta intera resta in extra, cosi i saldi della banca sono di oggi
    v_old := '          ON CONFLICT (uuid) DO UPDATE SET balance=EXCLUDED.balance, enabled=EXCLUDED.enabled, updated_at=now();';
    v_sost := '          -- migration 577: anche la risposta intera, così i saldi della banca restano di oggi' || E'\n'
           || '          ON CONFLICT (uuid) DO UPDATE SET balance=EXCLUDED.balance, enabled=EXCLUDED.enabled,' || E'\n'
           || '            extra=EXCLUDED.extra, updated_at=now();';
    v_n := (length(v_new) - length(replace(v_new, v_old, ''))) / length(v_old);
    IF v_n <> 1 THEN
      RAISE EXCEPTION 'acube_ob_sync_all_production: la riga ON CONFLICT attesa compare % volte', v_n;
    END IF;
    v_new := replace(v_new, v_old, v_sost);

    -- (b) aggiornamento del conto gia' presente
    v_old := '            current_balance = (v_acc->>''balance'')::numeric,';
    v_sost := '            current_balance = public.acube_saldo_banca(v_acc), -- migration 577';
    v_n := (length(v_new) - length(replace(v_new, v_old, ''))) / length(v_old);
    IF v_n <> 1 THEN
      RAISE EXCEPTION 'acube_ob_sync_all_production: la riga current_balance attesa compare % volte', v_n;
    END IF;
    v_new := replace(v_new, v_old, v_sost);

    -- (c) inserimento del conto nuovo
    v_old := '              (v_acc->>''balance'')::numeric, now(),';
    v_sost := '              public.acube_saldo_banca(v_acc), now(), -- migration 577';
    v_n := (length(v_new) - length(replace(v_new, v_old, ''))) / length(v_old);
    IF v_n <> 1 THEN
      RAISE EXCEPTION 'acube_ob_sync_all_production: la riga di INSERT attesa compare % volte', v_n;
    END IF;
    v_new := replace(v_new, v_old, v_sost);

    EXECUTE v_new;
    RAISE NOTICE 'acube_ob_sync_all_production: innestata';
  END IF;

  -- 2b. sync_acube_account_to_bank_account()
  SELECT pg_get_functiondef(p.oid) INTO v_src
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'sync_acube_account_to_bank_account';

  IF v_src IS NULL THEN
    RAISE NOTICE 'sync_acube_account_to_bank_account non esiste: salto';
  ELSIF position('acube_saldo_banca' in v_src) > 0 THEN
    RAISE NOTICE 'sync_acube_account_to_bank_account: gia aggiornata, non la tocco';
  ELSE
    v_old := '    NEW.currency_code, NEW.balance, true, false, NEW.uuid, now()';
    v_sost := '    NEW.currency_code,' || E'\n'
           || '    -- migration 577: saldo della banca, non il «previsto»' || E'\n'
           || '    COALESCE(public.acube_saldo_banca(NEW.extra || jsonb_build_object(''balance'', NEW.balance)), NEW.balance),' || E'\n'
           || '    true, false, NEW.uuid, now()';
    v_n := (length(v_src) - length(replace(v_src, v_old, ''))) / length(v_old);
    IF v_n <> 1 THEN
      RAISE EXCEPTION 'sync_acube_account_to_bank_account: la riga attesa compare % volte', v_n;
    END IF;
    EXECUTE replace(v_src, v_old, v_sost);
    RAISE NOTICE 'sync_acube_account_to_bank_account: innestata';
  END IF;
END
$do$;

COMMIT;

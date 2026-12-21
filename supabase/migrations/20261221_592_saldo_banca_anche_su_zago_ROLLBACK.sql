-- ROLLBACK di 20261221_592_saldo_banca_anche_su_zago.sql
--
-- Rimette nelle due funzioni il saldo di A-Cube al posto di quello contabile,
-- innestando sul testo vivo come fa la 592, al contrario. Si ferma senza toccare
-- niente se una riga attesa non c'e' o non e' unica.
--
-- I permessi scritti dalla 593 (niente ad anon e a PUBLIC, esecuzione ad
-- authenticated e service_role) restano come sono: questo rollback non li tocca.
--
-- La funzione public.acube_saldo_banca(jsonb) NON si cancella: e' pura, non legge
-- nessuna tabella e, se nessuno la chiama, non fa niente. Toglierla a mano solo
-- con la conferma di Patrizio, dopo aver controllato che nessuna funzione la citi
-- (grep su pg_get_functiondef).
--
-- ATTENZIONE: su NZ questo rollback riporterebbe il saldo «previsto» anche li',
-- cioe' annullerebbe la migration del 16/12 che Patrizio ha voluto. Eseguirlo solo
-- sul tenant dove si vuole davvero tornare indietro.

BEGIN;

DO $do$
DECLARE
  v_src text;
  v_new text;
  v_old text;
  v_sost text;
  v_n integer;
BEGIN
  -- acube_ob_sync_all_production(text)
  SELECT pg_get_functiondef(p.oid) INTO v_src
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'acube_ob_sync_all_production';

  IF v_src IS NULL THEN
    RAISE NOTICE 'acube_ob_sync_all_production non esiste: salto';
  ELSIF position('acube_saldo_banca' in v_src) = 0 THEN
    RAISE NOTICE 'acube_ob_sync_all_production: gia senza acube_saldo_banca, non la tocco';
  ELSE
    v_new := v_src;

    v_old := '          -- migration 577: anche la risposta intera, così i saldi della banca restano di oggi' || E'\n'
          || '          ON CONFLICT (uuid) DO UPDATE SET balance=EXCLUDED.balance, enabled=EXCLUDED.enabled,' || E'\n'
          || '            extra=EXCLUDED.extra, updated_at=now();';
    v_sost := '          ON CONFLICT (uuid) DO UPDATE SET balance=EXCLUDED.balance, enabled=EXCLUDED.enabled, updated_at=now();';
    v_n := (length(v_new) - length(replace(v_new, v_old, ''))) / length(v_old);
    IF v_n <> 1 THEN
      RAISE EXCEPTION 'rollback 592: il blocco ON CONFLICT compare % volte', v_n;
    END IF;
    v_new := replace(v_new, v_old, v_sost);

    v_old := '            current_balance = public.acube_saldo_banca(v_acc), -- migration 577';
    v_sost := '            current_balance = (v_acc->>''balance'')::numeric,';
    v_n := (length(v_new) - length(replace(v_new, v_old, ''))) / length(v_old);
    IF v_n <> 1 THEN
      RAISE EXCEPTION 'rollback 592: la riga current_balance compare % volte', v_n;
    END IF;
    v_new := replace(v_new, v_old, v_sost);

    v_old := '              public.acube_saldo_banca(v_acc), now(), -- migration 577';
    v_sost := '              (v_acc->>''balance'')::numeric, now(),';
    v_n := (length(v_new) - length(replace(v_new, v_old, ''))) / length(v_old);
    IF v_n <> 1 THEN
      RAISE EXCEPTION 'rollback 592: la riga di INSERT compare % volte', v_n;
    END IF;
    v_new := replace(v_new, v_old, v_sost);

    EXECUTE v_new;
    RAISE NOTICE 'acube_ob_sync_all_production: riportata al saldo di A-Cube';
  END IF;

  -- sync_acube_account_to_bank_account()
  SELECT pg_get_functiondef(p.oid) INTO v_src
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'sync_acube_account_to_bank_account';

  IF v_src IS NULL THEN
    RAISE NOTICE 'sync_acube_account_to_bank_account non esiste: salto';
  ELSIF position('acube_saldo_banca' in v_src) = 0 THEN
    RAISE NOTICE 'sync_acube_account_to_bank_account: gia senza acube_saldo_banca, non la tocco';
  ELSE
    v_old := '    NEW.currency_code,' || E'\n'
          || '    -- migration 577: saldo della banca, non il «previsto»' || E'\n'
          || '    COALESCE(public.acube_saldo_banca(NEW.extra || jsonb_build_object(''balance'', NEW.balance)), NEW.balance),' || E'\n'
          || '    true, false, NEW.uuid, now()';
    v_sost := '    NEW.currency_code, NEW.balance, true, false, NEW.uuid, now()';
    v_n := (length(v_src) - length(replace(v_src, v_old, ''))) / length(v_old);
    IF v_n <> 1 THEN
      RAISE EXCEPTION 'rollback 592: il blocco VALUES compare % volte', v_n;
    END IF;
    EXECUTE replace(v_src, v_old, v_sost);
    RAISE NOTICE 'sync_acube_account_to_bank_account: riportata al saldo di A-Cube';
  END IF;
END
$do$;

COMMIT;

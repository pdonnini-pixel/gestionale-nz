-- =============================================================================
-- ROLLBACK 507 (applicata come 505) — il motore torna a cercare fra tutte le rate scadute
-- =============================================================================
-- Toglie l'innesto dalla funzione vecchia e lascia la funzione nuova in piedi ma
-- non chiamata da nessuno (non si droppa: puo' essere stata usata a mano, e i
-- suoi agganci restano comunque scritti sulle rate).
-- Dopo questo rollback gli addebiti «EFFETTI RITIRATI» con piu' di 25 rate
-- scadute nella finestra tornano a non chiudersi («troppi_candidati»).
-- =============================================================================

BEGIN;

DO $mig$
DECLARE
  v_def text;
  v_new text := $new$
  -- 505: prima la strada della distinta. «NUM.EFFETTI: N» conta gli effetti, che
  -- sono le righe della distinta: cercarli fra tutte le rate scadute e' cercare
  -- nel posto sbagliato, ed e' il motivo dei «troppi_candidati» del 01/12/2026.
  v_dist := public.try_match_riba_effetti_da_distinta(p_bt_id, p_dry_run);
  IF COALESCE((v_dist ->> 'matched')::boolean, false) THEN
    RETURN v_dist;
  END IF;
$new$;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'try_match_riba_effetti_bank_transaction';
  IF v_def IS NULL THEN
    RAISE EXCEPTION 'Rollback 507: la funzione non esiste';
  END IF;
  IF position('try_match_riba_effetti_da_distinta' in v_def) = 0 THEN
    RAISE EXCEPTION 'Rollback 507: la 505 non risulta applicata';
  END IF;

  v_def := replace(v_def, v_new, '');
  v_def := replace(v_def, $c$  v_dist jsonb; -- 505
$c$, '');

  IF position('try_match_riba_effetti_da_distinta' in v_def) <> 0 THEN
    RAISE EXCEPTION 'Rollback 507: l''innesto e'' ancora nel corpo, mi fermo';
  END IF;

  EXECUTE v_def;
END $mig$;

COMMIT;

-- =============================================================================
-- ROLLBACK della 20261202_519 — il controllo RiBa torna su tutte le scadenze
-- Rimette la riga com'era, sempre innestando sul testo vivo.
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_nuovo   CONSTANT text := 'count(*) FILTER (WHERE gross_amount > 0 AND NOT public.fn_payable_is_riba(id)),';
  v_vecchio CONSTANT text := 'count(*) FILTER (WHERE NOT public.fn_payable_is_riba(id)),';
  v_def text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'rpc_confirm_riba_distinta_line';
  IF position(v_nuovo IN v_def) = 0 THEN
    RAISE NOTICE 'ROLLBACK 519: la 519 non risulta applicata, non faccio niente';
    RETURN;
  END IF;
  v_def := replace(v_def, v_nuovo, v_vecchio);
  EXECUTE v_def;
  RAISE NOTICE 'ROLLBACK 519: il controllo RiBa vale di nuovo per tutte le scadenze';
END $$;

COMMIT;

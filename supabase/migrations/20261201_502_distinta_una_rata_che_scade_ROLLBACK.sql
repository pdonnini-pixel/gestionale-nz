-- =============================================================================
-- ROLLBACK 502 — il verbo torna fisso al plurale
-- =============================================================================
-- Rimette «ha una rata che scadono» e «2 rate che scade», che sono sbagliati:
-- serve solo se l'innesto avesse rotto qualcos'altro nel corpo della funzione.
-- =============================================================================

BEGIN;

DO $mig$
DECLARE
  v_def text;
  v_new_ok text := $new$format('il fornitore e'' %s: %s',
                      v_nome,
                      CASE WHEN v_n = 1
                        THEN format('una rata che scade il %s torna esatta all''importo dell''effetto',
                                    to_char(p_due, 'DD/MM/YYYY'))
                        ELSE format('%s rate che scadono il %s tornano esatte all''importo dell''effetto',
                                    v_n, to_char(p_due, 'DD/MM/YYYY'))
                      END)$new$;
  v_old_ok text := $old$format('il fornitore e'' %s: %s che scade il %s torna esatta all''importo dell''effetto',
                      v_nome,
                      CASE WHEN v_n = 1 THEN 'una rata' ELSE v_n || ' rate' END,
                      to_char(p_due, 'DD/MM/YYYY'))$old$;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'riba_gruppo_proposto';
  IF v_def IS NULL THEN
    RAISE EXCEPTION 'Rollback 502: riba_gruppo_proposto non esiste';
  END IF;
  IF position(v_new_ok in v_def) = 0 THEN
    RAISE EXCEPTION 'Rollback 502: la 502 non risulta applicata';
  END IF;

  v_def := replace(v_def, v_new_ok, v_old_ok);
  v_def := replace(v_def, $c$ha %s il %s per %s%s.$c$, $c$ha %s che scadono il %s per %s%s.$c$);
  v_def := replace(v_def, $c$CASE WHEN v_n = 1 THEN 'una rata che scade' ELSE v_n || ' rate che scadono' END,$c$,
                          $c$CASE WHEN v_n = 1 THEN 'una rata' ELSE v_n || ' rate' END,$c$);

  EXECUTE v_def;
END $mig$;

COMMIT;

-- =============================================================================
-- ROLLBACK 491 — via la funzione che lega una distinta a piu' addebiti
-- =============================================================================
-- La funzione non e' chiamata da nessun cron: togliendola, le distinte pagate con
-- piu' addebiti «effetti ritirati» tornano a restare da riconciliare a mano.
--
-- Gli agganci GIA' FATTI non si disfano qui: si disfano uno per uno con
-- undo_reconcile_movement(movimento), che e' la via normale e lascia la sua
-- traccia nel registro della riconciliazione.
-- =============================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.riba_distinta_addebiti(uuid, boolean);

COMMIT;

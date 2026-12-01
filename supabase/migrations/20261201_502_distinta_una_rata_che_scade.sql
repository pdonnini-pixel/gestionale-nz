-- =============================================================================
-- 502 — nel testo della distinta il verbo concorda col numero delle rate
-- NZ + Zago. Solo il testo che legge una persona: nessun calcolo cambia.
-- =============================================================================
-- Il verbo era fisso mentre il soggetto puo' essere singolare o plurale, e nei due
-- rami del messaggio si leggeva:
--   «ha una rata che scadono il 30/11/2026 per 17.904,11 €»  (riga GRUPPO F.B.
--    della distinta del 27/11/2026, vista il 01/12)
--   «2 rate che scade il 30/11/2026 torna esatta all'importo dell'effetto»
-- Dopo la 502:
--   «ha una rata che scade il 30/11/2026 per 17.904,11 €»
--   «ha 21 rate che scadono il 30/11/2026 per 6.603,86 €»
--   «una rata che scade il 30/11/2026 torna esatta all'importo dell'effetto»
--   «2 rate che scadono il 30/11/2026 tornano esatte all'importo dell'effetto»
--
-- Innesto sul testo vivo della funzione (pg_get_functiondef + replace), per non
-- riscrivere a mano un corpo lungo e non perdere niente per strada. Ogni pezzo da
-- sostituire e' cercato prima: se non c'e', la migration si ferma e non tocca nulla.
-- =============================================================================

BEGIN;

DO $mig$
DECLARE
  v_def text;

  -- ramo con la differenza: il verbo entra nel CASE insieme al soggetto
  v_old_diff text := $old$ha %s che scadono il %s per %s%s.$old$;
  v_new_diff text := $new$ha %s il %s per %s%s.$new$;
  v_old_case text := $old$CASE WHEN v_n = 1 THEN 'una rata' ELSE v_n || ' rate' END,
                      to_char(p_due, 'DD/MM/YYYY'), public.fn_eur_it(v_somma),$old$;
  v_new_case text := $new$CASE WHEN v_n = 1 THEN 'una rata che scade' ELSE v_n || ' rate che scadono' END,
                      to_char(p_due, 'DD/MM/YYYY'), public.fn_eur_it(v_somma),$new$;

  -- ramo «torna esatta»: due frasi intere, una al singolare e una al plurale
  v_old_ok text := $old$format('il fornitore e'' %s: %s che scade il %s torna esatta all''importo dell''effetto',
                      v_nome,
                      CASE WHEN v_n = 1 THEN 'una rata' ELSE v_n || ' rate' END,
                      to_char(p_due, 'DD/MM/YYYY'))$old$;
  v_new_ok text := $new$format('il fornitore e'' %s: %s',
                      v_nome,
                      CASE WHEN v_n = 1
                        THEN format('una rata che scade il %s torna esatta all''importo dell''effetto',
                                    to_char(p_due, 'DD/MM/YYYY'))
                        ELSE format('%s rate che scadono il %s tornano esatte all''importo dell''effetto',
                                    v_n, to_char(p_due, 'DD/MM/YYYY'))
                      END)$new$;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'riba_gruppo_proposto';

  IF v_def IS NULL THEN
    RAISE EXCEPTION '502: riba_gruppo_proposto non esiste, niente da correggere';
  END IF;

  IF position(v_old_diff in v_def) = 0 THEN
    RAISE EXCEPTION '502: non trovo il testo del ramo con la differenza';
  END IF;
  IF position(v_old_case in v_def) = 0 THEN
    RAISE EXCEPTION '502: non trovo il CASE del ramo con la differenza';
  END IF;
  IF position(v_old_ok in v_def) = 0 THEN
    RAISE EXCEPTION '502: non trovo il testo del ramo «torna esatta»';
  END IF;

  v_def := replace(v_def, v_old_diff, v_new_diff);
  v_def := replace(v_def, v_old_case, v_new_case);
  v_def := replace(v_def, v_old_ok,   v_new_ok);

  -- l'innesto ha prodotto quello che voleva, e non ha lasciato in giro il plurale fisso
  IF position($c$una rata che scade$c$ in v_def) = 0
     OR position($c$rate che scadono$c$ in v_def) = 0
     OR position($c$tornano esatte$c$ in v_def) = 0 THEN
    RAISE EXCEPTION '502: l''innesto non ha prodotto il testo atteso, mi fermo';
  END IF;
  IF position($c$che scadono il %s per$c$ in v_def) <> 0
     OR position($c$%s che scade il %s torna esatta$c$ in v_def) <> 0 THEN
    RAISE EXCEPTION '502: il testo vecchio e'' ancora nel corpo, mi fermo';
  END IF;

  EXECUTE v_def;
END $mig$;

COMMIT;

-- =============================================================================
-- VERIFICA (NZ e Zago devono dare la stessa impronta)
--   SELECT md5(p.prosrc) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
--    WHERE n.nspname='public' AND p.proname='riba_gruppo_proposto';
-- =============================================================================

-- 20261229_626_gemelle_solo_dentro_il_gruppo.sql — NZ + Zago.
--
-- IL CASO (rilievo del revisore del database, 29/12/2026). La 621 ha rilassato il
-- pareggio in `fn_payroll_subset`: due combinazioni fatte degli stessi importi non
-- sono un pareggio da rifiutare. Giusto per le buste di una stessa filiale, ma
-- quella funzione **non serve solo a quello**:
--   - `fn_payroll_sync` la usa anche al secondo giro, dove le buste di TUTTE le
--     filiali sono mescolate: due netti uguali in filiali diverse non sono affatto
--     equivalenti, e il collegamento avrebbe segnato pagata la filiale sbagliata;
--   - la usa per scegliere le **deleghe F24** che compongono il versamento del mese:
--     li' due deleghe di pari importo possono essere di imposte diverse, e sceglierne
--     una a caso chiude una scadenza fiscale sul movimento sbagliato.
-- Nessuno dei due casi e' ancora successo, ma il rischio e' reale e il secondo tocca
-- le imposte.
--
-- LA CORREZIONE. `fn_payroll_subset` torna **prudente come prima della 621**: ogni
-- pareggio fa rifiutare la soluzione. Il rilassamento vive in una funzione a parte,
-- `fn_payroll_subset_gemelle`, usata in un posto solo: il primo giro di
-- `fn_payroll_sync`, dove le buste sono gia' raggruppate **per filiale e per tipo di
-- cedolino**, quindi due buste di pari netto sono davvero intercambiabili. Il secondo
-- giro e le deleghe F24 restano sulla funzione prudente.
--
-- COME: la funzione prudente si riscrive per intero (e' corta); l'uso nel primo giro
-- si innesta sul testo vivo di `fn_payroll_sync` sostituendo la riga esatta della
-- chiamata, che nel corpo compare una volta sola.
--
-- Rollback: 20261229_626_gemelle_solo_dentro_il_gruppo_ROLLBACK.sql

BEGIN;

-- 1) La funzione di sempre, prudente: qualunque pareggio -> nessuna scelta.
CREATE OR REPLACE FUNCTION public.fn_payroll_subset(p_ids uuid[], p_amts numeric[], p_target numeric)
 RETURNS uuid[]
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  n int := COALESCE(array_length(p_ids, 1), 0);
  v_mask int;
  v_sum numeric;
  v_cnt int;
  v_best int := 0;
  v_best_mask int := 0;
  v_ties int := 0;
  i int;
  v_out uuid[] := ARRAY[]::uuid[];
BEGIN
  IF n = 0 THEN RETURN NULL; END IF;
  SELECT sum(x) INTO v_sum FROM unnest(p_amts) x;
  IF round(v_sum, 2) = round(p_target, 2) THEN RETURN p_ids; END IF;
  IF n > 16 THEN RETURN NULL; END IF;
  FOR v_mask IN 1 .. (1 << n) - 2 LOOP
    v_sum := 0; v_cnt := 0;
    FOR i IN 1 .. n LOOP
      IF (v_mask & (1 << (i - 1))) <> 0 THEN v_sum := v_sum + p_amts[i]; v_cnt := v_cnt + 1; END IF;
    END LOOP;
    IF round(v_sum, 2) = round(p_target, 2) THEN
      IF v_cnt > v_best THEN v_best := v_cnt; v_best_mask := v_mask; v_ties := 1;
      ELSIF v_cnt = v_best THEN v_ties := v_ties + 1; END IF;
    END IF;
  END LOOP;
  IF v_best = 0 OR v_ties > 1 THEN RETURN NULL; END IF;
  FOR i IN 1 .. n LOOP
    IF (v_best_mask & (1 << (i - 1))) <> 0 THEN v_out := v_out || p_ids[i]; END IF;
  END LOOP;
  RETURN v_out;
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_payroll_subset(uuid[], numeric[], numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_payroll_subset(uuid[], numeric[], numeric) TO authenticated, service_role;

-- 2) La variante che accetta le buste gemelle. Si usa SOLO dove l'insieme e' gia'
--    omogeneo (stessa filiale, stesso tipo di cedolino): li' due buste di pari netto
--    sono intercambiabili e scegliere l'una o l'altra non cambia niente di vero.
CREATE OR REPLACE FUNCTION public.fn_payroll_subset_gemelle(p_ids uuid[], p_amts numeric[], p_target numeric)
 RETURNS uuid[]
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  n int := COALESCE(array_length(p_ids, 1), 0);
  v_mask int;
  v_sum numeric;
  v_cnt int;
  v_best int := 0;
  v_best_mask int := 0;
  v_best_key text := NULL;
  v_key text;
  v_ties int := 0;
  i int;
  v_out uuid[] := ARRAY[]::uuid[];
BEGIN
  IF n = 0 THEN RETURN NULL; END IF;
  SELECT sum(x) INTO v_sum FROM unnest(p_amts) x;
  IF round(v_sum, 2) = round(p_target, 2) THEN RETURN p_ids; END IF;
  IF n > 16 THEN RETURN NULL; END IF;
  FOR v_mask IN 1 .. (1 << n) - 2 LOOP
    v_sum := 0; v_cnt := 0;
    FOR i IN 1 .. n LOOP
      IF (v_mask & (1 << (i - 1))) <> 0 THEN v_sum := v_sum + p_amts[i]; v_cnt := v_cnt + 1; END IF;
    END LOOP;
    IF round(v_sum, 2) = round(p_target, 2) THEN
      -- due combinazioni fatte degli stessi importi non sono un pareggio da
      -- rifiutare: cambia solo quale busta di pari netto sta dentro.
      SELECT string_agg(to_char(round(x, 2), 'FM9999999990.00'), '|' ORDER BY x)
        INTO v_key
        FROM unnest(p_amts) WITH ORDINALITY AS t(x, k)
       WHERE (v_mask & (1 << (t.k::int - 1))) <> 0;
      IF v_cnt > v_best THEN
        v_best := v_cnt; v_best_mask := v_mask; v_best_key := v_key; v_ties := 1;
      ELSIF v_cnt = v_best AND v_key IS DISTINCT FROM v_best_key THEN
        v_ties := v_ties + 1;
      END IF;
    END IF;
  END LOOP;
  IF v_best = 0 OR v_ties > 1 THEN RETURN NULL; END IF;
  FOR i IN 1 .. n LOOP
    IF (v_best_mask & (1 << (i - 1))) <> 0 THEN v_out := v_out || p_ids[i]; END IF;
  END LOOP;
  RETURN v_out;
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_payroll_subset_gemelle(uuid[], numeric[], numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_payroll_subset_gemelle(uuid[], numeric[], numeric) TO authenticated, service_role;

-- 3) Solo il primo giro di fn_payroll_sync usa la variante.
DO $do$
DECLARE
  v_src text;
  v_old text := '        v_match := public.fn_payroll_subset(g.ids, g.amts, v_target);';
  v_n   integer;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_src
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'fn_payroll_sync';

  IF v_src IS NULL THEN
    RAISE EXCEPTION 'fn_payroll_sync non esiste su questo database';
  END IF;

  IF position('fn_payroll_subset_gemelle(g.ids' in v_src) > 0 THEN
    RAISE NOTICE 'fn_payroll_sync: gia aggiornata, non la tocco';
    RETURN;
  END IF;

  v_n := (length(v_src) - length(replace(v_src, v_old, ''))) / length(v_old);
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'la 626 non trova la chiamata del primo giro (trovata % volte)', v_n;
  END IF;

  EXECUTE replace(v_src, v_old,
    '        -- 626: qui le buste sono gia'' raggruppate per filiale e tipo, quindi due' || E'\n' ||
    '        -- buste di pari netto sono intercambiabili. Il secondo giro (filiali' || E'\n' ||
    '        -- mescolate) e le deleghe F24 restano sulla funzione prudente.' || E'\n' ||
    '        v_match := public.fn_payroll_subset_gemelle(g.ids, g.amts, v_target);');
  RAISE NOTICE 'fn_payroll_sync: il primo giro accetta le buste gemelle';
END
$do$;

COMMIT;

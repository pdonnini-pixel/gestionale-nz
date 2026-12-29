-- ROLLBACK di 20261229_621_buste_stesso_netto_non_bloccano.sql — NZ + Zago.
--
-- Rimette la versione di prima: qualunque pareggio, anche fra combinazioni fatte
-- degli stessi importi, fa rifiutare la soluzione. Dopo questo rollback le buste
-- di una filiale con due netti uguali tornano a non trovare la loro disposizione,
-- e le domande di Documenti banca su quel gruppo tornano a nascere.
--
-- I collegamenti (payroll_payment_links) gia' creati NON si tolgono: sono dati
-- veri e corretti. Chi volesse disfarli deve farlo a mano, uno per uno.

BEGIN;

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

COMMIT;

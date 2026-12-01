-- =============================================================================
-- ROLLBACK 511 — le note di credito tornano a scalarsi tutte intere
-- =============================================================================
-- Rimette il comportamento per cui una nota divisa in rate viene sommata per
-- intero, quindi su S.B.A. torna il «mancano 247,05 €».
--
-- ORDINE: se e' applicata anche la 512, va eseguito PRIMA il suo rollback, perche'
-- questo cerca i blocchi nella forma che avevano con la 511.
-- Toglie tutti e tre gli innesti, compreso il suffisso sul testo del ramo che
-- quadra: lasciarlo avrebbe reso la 511 non riapplicabile, perche' la sua ancora
-- («END);») non esisteva piu'. Rilievo dei revisori, 01/12/2026.
-- =============================================================================

BEGIN;

DO $mig$
DECLARE
  v_def text;
  v_n1 text := $n$

  -- 511: una nota di credito divisa in rate si scala a pezzi. Se con TUTTE le rate
  -- delle note citate il conto non torna, si cerca il sottoinsieme che lo fa
  -- tornare: S.B.A. scala meta' della nota 142 su un effetto e meta' sull'altro.
  -- Si rinuncia se ci sono due composizioni diverse (numero di rate o somma
  -- diversi): due rate uguali della stessa nota sono invece la stessa cosa.
  IF v_diff <> 0 AND COALESCE(array_length(v_nc_ids, 1), 0) BETWEEN 2 AND 14 THEN
    WITH RECURSIVE nc AS (
      SELECT row_number() OVER (ORDER BY py.due_date, py.id) AS rn,
             py.id, py.gross_amount AS amt
        FROM public.payables py
       WHERE py.id = ANY (v_nc_ids)
    ), s(last_rn, tot, ids) AS (
      SELECT rn, amt::numeric, ARRAY[id] FROM nc
      UNION ALL
      SELECT c.rn, s.tot + c.amt, s.ids || c.id
        FROM s JOIN nc c ON c.rn > s.last_rn
    ), gruppi AS (
      -- gli id si aggregano come TESTO, non con array_agg: array_agg su una
      -- colonna che e' gia' un array produce un array a due dimensioni, e [1]
      -- su quello non da' il primo sottoarray ma un elemento vuoto.
      SELECT array_length(s.ids, 1) AS n_el, s.tot,
             min(array_to_string(s.ids, ',')) AS ids_txt
        FROM s
       WHERE round(p_amt - (v_somma + s.tot), 2) = 0
       GROUP BY array_length(s.ids, 1), s.tot
    )
    SELECT (SELECT count(*) FROM gruppi),
           (SELECT string_to_array(g.ids_txt, ',')::uuid[] FROM gruppi g
             ORDER BY g.n_el, g.ids_txt LIMIT 1),
           (SELECT g.tot FROM gruppi g ORDER BY g.n_el, g.ids_txt LIMIT 1)
      INTO v_nc_q, v_nc_ids_p, v_nc_somma_p;

    IF COALESCE(v_nc_q, 0) = 1 AND v_nc_ids_p IS NOT NULL THEN
      v_nc_ids   := v_nc_ids_p;
      v_nc_somma := v_nc_somma_p;
      v_diff     := round(p_amt - (v_somma + v_nc_somma), 2);
    END IF;
  END IF;$n$;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'riba_gruppo_proposto';
  IF v_def IS NULL THEN
    RAISE EXCEPTION 'Rollback 511: la funzione non esiste';
  END IF;
  IF position('v_nc_ids_p' in v_def) = 0 THEN
    RAISE EXCEPTION 'Rollback 511: la 511 non risulta applicata';
  END IF;

  v_def := replace(v_def, v_n1, '');
  v_def := replace(v_def, $c$  v_nc_ids_p uuid[];      -- 511: il sottoinsieme che fa tornare il conto
  v_nc_somma_p numeric;
  v_nc_q     int;
$c$, '');
  -- il terzo innesto: il testo del ramo che quadra torna come prima
  v_def := replace(v_def, $c$                      END)
               || CASE WHEN COALESCE(v_nc_somma, 0) <> 0
                       THEN format(', con note di credito scalate per %s',
                                   public.fn_eur_it(abs(v_nc_somma)))
                       ELSE '' END;$c$, $c$                      END);$c$);

  IF position('v_nc_ids_p' in v_def) <> 0
     OR position('note di credito scalate per' in v_def) <> 0 THEN
    RAISE EXCEPTION 'Rollback 511: la correzione e'' ancora nel corpo, mi fermo';
  END IF;

  EXECUTE v_def;
END $mig$;

COMMIT;

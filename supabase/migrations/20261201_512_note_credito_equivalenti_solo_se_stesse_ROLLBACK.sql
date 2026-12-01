-- =============================================================================
-- ROLLBACK 512 — torna il criterio «stesso numero di rate e stessa somma»
-- =============================================================================
-- Rimette il criterio largo della 511, che considera equivalenti 50+50 di una nota
-- e 60+40 di un'altra: serve solo se la 512 avesse rotto qualcos'altro.
-- ORDINE: questo rollback va eseguito PRIMA di quello della 511, che cerca il
-- blocco nella forma della 511.
-- =============================================================================

BEGIN;

DO $mig$
DECLARE
  v_def text;
  v_n text := $n$    WITH RECURSIVE nc AS (
      SELECT row_number() OVER (ORDER BY py.due_date, py.id) AS rn,
             py.id, py.gross_amount AS amt,
             COALESCE(py.invoice_number, '?') AS num
        FROM public.payables py
       WHERE py.id = ANY (v_nc_ids)
    ), s(last_rn, tot, ids, firma) AS (
      SELECT rn, amt::numeric, ARRAY[id], (num || ':' || amt)::text FROM nc
      UNION ALL
      SELECT c.rn, s.tot + c.amt, s.ids || c.id,
             s.firma || '|' || c.num || ':' || c.amt
        FROM s JOIN nc c ON c.rn > s.last_rn
    ), gruppi AS (
      -- 512: due composizioni sono la stessa cosa solo se usano le STESSE note per
      -- gli STESSI importi. La firma e' l'elenco «numero : importo» nell'ordine
      -- della ricerca: due meta' da 247,05 della nota 142 hanno la stessa firma e
      -- sono interscambiabili, 50+50 di una nota e 60+40 di un'altra no.
      -- Gli id si aggregano come TESTO, non con array_agg: array_agg su una
      -- colonna che e' gia' un array produce un array a due dimensioni, e [1]
      -- su quello non da' il primo sottoarray ma un elemento vuoto.
      SELECT min(array_length(s.ids, 1)) AS n_el, min(s.tot) AS tot,
             min(array_to_string(s.ids, ',')) AS ids_txt
        FROM s
       WHERE round(p_amt - (v_somma + s.tot), 2) = 0
       GROUP BY s.firma
    )$n$;
  v_o text := $o$    WITH RECURSIVE nc AS (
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
    )$o$;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'riba_gruppo_proposto';
  IF position('GROUP BY s.firma' in v_def) = 0 THEN
    RAISE EXCEPTION 'Rollback 512: la 512 non risulta applicata';
  END IF;
  v_def := replace(v_def, v_n, v_o);
  IF position('GROUP BY s.firma' in v_def) <> 0 THEN
    RAISE EXCEPTION 'Rollback 512: il criterio nuovo e ancora nel corpo, mi fermo';
  END IF;
  EXECUTE v_def;
END $mig$;

COMMIT;

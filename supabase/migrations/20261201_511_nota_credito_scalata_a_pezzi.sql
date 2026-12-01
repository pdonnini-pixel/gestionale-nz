-- =============================================================================
-- 511 — una nota di credito divisa in rate si scala a pezzi
-- NZ + Zago. Solo il corpo di riba_gruppo_proposto: nessun dato toccato.
-- =============================================================================
--
-- IL CASO. Patrizio, 01/12/2026: «insegnalo». S.B.A. spalma una nota di credito su
-- piu' effetti della stessa distinta: la nota 142 vale 494,10 € e sull'effetto da
-- 16.679,35 ne scala la META' (247,05), l'altra meta' sull'effetto successivo. Il
-- 01/12 la nota e' stata divisa in due rate da 247,05 (NZ_ONLY 509), ma il motore
-- raccoglieva **tutte** le rate della nota citata in causale, quindi sommava le due
-- meta' e continuava a dire «note di credito citate per 494,10 €, mancano 247,05 €»
-- anche dopo la divisione.
--
-- COSA FA. Quando con tutte le rate delle note citate il conto NON torna, cerca il
-- sottoinsieme delle loro rate che lo fa tornare al centesimo. Se lo trova, il
-- gruppo proposto porta solo quelle rate e la riga risulta quadrata.
--
-- QUANDO NON LO FA, per non indovinare al posto di una persona:
--   * se le note citate hanno una sola rata non c'e' niente da scegliere;
--   * se le rate sono piu' di 14 si rinuncia (i sottoinsiemi crescono come 2^n);
--   * se esistono DUE composizioni diverse si rinuncia e resta il testo con la
--     differenza. «Diverse» vuol dire con un numero di rate o una somma diversi:
--     due rate da 247,05 della stessa nota sono la stessa cosa e vanno bene, 50+50
--     contro 100 no, perche' la' la scelta cambia quale nota resta da usare.
--
-- Nota di metodo: questa funzione propone, non chiude. L'unico caso in cui una
-- riga si chiude da se' e' quando il fornitore ha UN SOLO effetto con quella
-- scadenza e il conto torna (`unico_effetto`), e allora la composizione e' certa.
-- Su S.B.A. gli effetti sono due, quindi la riga resta da confermare a mano, ma
-- con il gruppo giusto gia' pronto.
-- =============================================================================

BEGIN;

DO $mig$
DECLARE
  v_def text;
  v_o0 text := $o$  v_nc_somma numeric := 0;$o$;
  v_n0 text := $n$  v_nc_somma numeric := 0;
  v_nc_ids_p uuid[];      -- 511: il sottoinsieme che fa tornare il conto
  v_nc_somma_p numeric;
  v_nc_q     int;$n$;
  v_o1 text := $o$  v_diff := round(p_amt - (v_somma + COALESCE(v_nc_somma, 0)), 2);$o$;
  -- quando quadra, il testo deve dire anche quali note di credito sono entrate:
  -- senza questo si legge «2 rate tornano esatte» mentre le righe del gruppo sono
  -- tre, e chi conferma non capisce da dove esce il conto.
  v_o2 text := $o$                        ELSE format('%s rate che scadono il %s tornano esatte all''importo dell''effetto',
                                    v_n, to_char(p_due, 'DD/MM/YYYY'))
                      END);$o$;
  v_n2 text := $n$                        ELSE format('%s rate che scadono il %s tornano esatte all''importo dell''effetto',
                                    v_n, to_char(p_due, 'DD/MM/YYYY'))
                      END)
               || CASE WHEN COALESCE(v_nc_somma, 0) <> 0
                       THEN format(', con note di credito scalate per %s',
                                   public.fn_eur_it(abs(v_nc_somma)))
                       ELSE '' END;$n$;
  v_n1 text := $n$  v_diff := round(p_amt - (v_somma + COALESCE(v_nc_somma, 0)), 2);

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
    RAISE EXCEPTION '511: riba_gruppo_proposto non esiste';
  END IF;
  IF position('v_nc_ids_p' in v_def) <> 0 THEN
    RAISE EXCEPTION '511: la correzione c''e'' gia'', niente da fare';
  END IF;
  IF position(v_o0 in v_def) = 0 THEN RAISE EXCEPTION '511: non trovo il DECLARE'; END IF;
  IF position(v_o1 in v_def) = 0 THEN RAISE EXCEPTION '511: non trovo il calcolo della differenza'; END IF;

  IF position(v_o2 in v_def) = 0 THEN RAISE EXCEPTION '511: non trovo il testo del ramo che quadra'; END IF;

  v_def := replace(v_def, v_o0, v_n0);
  v_def := replace(v_def, v_o1, v_n1);
  v_def := replace(v_def, v_o2, v_n2);

  IF position('v_nc_ids_p uuid[]' in v_def) = 0
     OR position('si scala a pezzi' in v_def) = 0
     OR position('con note di credito scalate per' in v_def) = 0 THEN
    RAISE EXCEPTION '511: gli innesti non hanno prodotto il testo atteso, mi fermo';
  END IF;

  EXECUTE v_def;
END $mig$;

COMMIT;

-- =============================================================================
-- VERIFICA
--   La riga 3 della distinta del 27/11 (S.B.A., 16.679,35) deve passare da
--   «mancano 247,05 €» a un gruppo che quadra, con la meta' della nota 142:
--   WITH usate AS (SELECT COALESCE(array_agg(u) FILTER (WHERE u IS NOT NULL), ARRAY[]::uuid[]) AS ids
--     FROM public.riba_distinta_lines rl
--     LEFT JOIN LATERAL unnest(COALESCE(rl.matched_payable_ids, ARRAY[]::uuid[])) AS u ON true
--    WHERE rl.distinta_id = '<distinta>' AND rl.match_status <> 'unmatched')
--   SELECT rl.row_no, public.riba_gruppo_proposto(rl.company_id, rl.distinta_id, rl.row_no,
--            rl.raw_vat, rl.raw_supplier, rl.raw_amount, rl.raw_due_date, rl.raw_causale,
--            (SELECT ids FROM usate))
--     FROM public.riba_distinta_lines rl WHERE rl.distinta_id = '<distinta>';
--   E NZ e Zago devono avere la stessa impronta di md5(prosrc).
-- =============================================================================

-- =============================================================================
-- 512 — due composizioni di note di credito sono «la stessa cosa» solo se usano
--        le STESSE note per gli STESSI importi
-- NZ + Zago. Solo il corpo di riba_gruppo_proposto: nessun dato toccato.
-- =============================================================================
--
-- L'ERRORE DELLA 511, trovato dal revisore del database il 01/12/2026. Il criterio
-- di equivalenza fra le composizioni trovate era «stesso numero di rate e stessa
-- somma», e questo e' troppo largo:
--
--   nota 142 divisa in 50 + 50   →  50 + 50 = 100
--   nota 150 divisa in 60 + 40   →  60 + 40 = 100
--
-- Due rate, stessa somma: finivano nello stesso gruppo, quindi la funzione
-- credeva di avere UNA sola composizione e proponeva quella con l'uuid piu' basso.
-- Dove il fornitore ha un solo effetto con quella scadenza il chiamante chiude da
-- se' (`unico_effetto` + `quadra`), e avrebbe chiuso **la nota sbagliata**: la cassa
-- tornava uguale, ma restava aperta l'altra nota. Proprio la scelta che la 511
-- dichiarava di non voler fare.
--
-- COSA FA. L'equivalenza si misura sulla FIRMA della composizione: l'elenco
-- «numero della nota : importo» delle rate scelte, nell'ordine della ricerca, che
-- e' deterministico (scadenza, poi id). Cosi':
--   * due meta' da 247,05 della stessa nota 142 hanno la stessa firma e restano
--     interscambiabili, che e' il caso vero di S.B.A.;
--   * 50+50 della nota 142 e 60+40 della nota 150 hanno firme diverse, quindi sono
--     due composizioni e la funzione rinuncia, lasciando la differenza scritta.
--
-- Resta vero, e non lo cambia questa migration: la funzione guarda **una riga per
-- volta**, e `p_used` contiene solo le rate delle righe gia' abbinate. Due righe
-- dello stesso fornitore con la stessa scadenza, entrambe da comporre, possono
-- quindi ricevere la stessa proposta. Non si chiude niente da solo in quel caso
-- (`unico_effetto` e' false quando gli effetti sono due), e nel modale la scadenza
-- e il numero di rata di ogni riga si vedono. Sulla distinta del 27/11 il caso non
-- si presenta: la seconda riga di S.B.A. e' gia' confermata con altre fatture.
-- =============================================================================

BEGIN;

DO $mig$
DECLARE
  v_def text;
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
  -- e il testo concorda col numero: «una nota di credito scalata», non «note»
  v_o2 text := $o$               || CASE WHEN COALESCE(v_nc_somma, 0) <> 0
                       THEN format(', con note di credito scalate per %s',
                                   public.fn_eur_it(abs(v_nc_somma)))
                       ELSE '' END;$o$;
  v_n2 text := $n$               || CASE WHEN COALESCE(v_nc_somma, 0) = 0 THEN ''
                       WHEN COALESCE(array_length(v_nc_ids, 1), 0) = 1
                       THEN format(', con una nota di credito scalata per %s',
                                   public.fn_eur_it(abs(v_nc_somma)))
                       ELSE format(', con %s note di credito scalate per %s',
                                   array_length(v_nc_ids, 1),
                                   public.fn_eur_it(abs(v_nc_somma)))
                  END;$n$;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'riba_gruppo_proposto';
  IF v_def IS NULL THEN
    RAISE EXCEPTION '512: la funzione non esiste';
  END IF;
  IF position('GROUP BY s.firma' in v_def) <> 0 THEN
    RAISE EXCEPTION '512: la correzione esiste gia, niente da fare';
  END IF;
  IF position(v_o in v_def) = 0 THEN
    RAISE EXCEPTION '512: non trovo il blocco della 511 da correggere';
  END IF;
  IF position(v_o2 in v_def) = 0 THEN
    RAISE EXCEPTION '512: non trovo il testo delle note di credito';
  END IF;

  v_def := replace(v_def, v_o, v_n);
  v_def := replace(v_def, v_o2, v_n2);

  IF position('GROUP BY s.firma' in v_def) = 0
     OR position('s(last_rn, tot, ids, firma)' in v_def) = 0
     OR position('con una nota di credito scalata per' in v_def) = 0
     OR position('GROUP BY array_length(s.ids, 1), s.tot' in v_def) <> 0 THEN
    RAISE EXCEPTION '512: l innesto non ha prodotto il testo atteso, mi fermo';
  END IF;

  EXECUTE v_def;
END $mig$;

COMMIT;

-- =============================================================================
-- VERIFICA
--   La riga di S.B.A. deve continuare a quadrare con meta' della nota 142, e NZ e
--   Zago devono avere la stessa impronta di md5(prosrc).
-- =============================================================================

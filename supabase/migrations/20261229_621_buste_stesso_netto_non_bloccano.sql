-- 20261229_621_buste_stesso_netto_non_bloccano.sql — NZ + Zago.
--
-- IL CASO (Patrizio, 29/12/2026, dalle domande rimaste aperte in Documenti banca).
-- Tre delle otto domande aperte erano la stessa cosa:
--   - «la disposizione del 09/11/2026 di 7.082,43 € (6 bonifici) non corrisponde a
--      nessun gruppo di buste paga»
--   - «la disposizione del 10/11/2026 di 70,43 € (1 bonifico) non corrisponde…»
--   - «le buste paga di ottobre 2026 di VALMONTONE (7 persone, 7.152,86 €) non
--      trovano una disposizione in banca»
-- I numeri tornano perfettamente: le sette buste di quel mese fanno 7.152,86 in
-- tutto, cioe' 7.082,43 (sei bonifici il 09/11) + 70,43 (un bonifico il 10/11), e
-- due di quelle buste hanno lo stesso identico netto. Il dato c'era tutto: nessuno
-- doveva chiedere niente a nessuno. I netti delle singole buste non si scrivono
-- qui: il repository e' pubblico e su sette persone sarebbero riconducibili a chi
-- ci lavora (rilievo del revisore di sicurezza). Si leggono in Dipendenti.
--
-- PERCHE' NON LE TROVAVA. `fn_payroll_subset` rifiuta la soluzione quando ci sono
-- piu' combinazioni con lo stesso numero di buste che fanno l'importo cercato
-- (`v_ties > 1 → RETURN NULL`): prudenza giusta, perche' due gruppi diversi di
-- persone non si scelgono a caso. Ma qui le due combinazioni da sei sono fatte
-- degli STESSI IMPORTI: cambia solo quale delle due buste da 70,43 € sta dentro.
-- Erano indistinguibili, e il motore si fermava davanti a una scelta che non
-- cambiava niente.
--
-- LA CORREZIONE. Il pareggio conta solo se le combinazioni hanno importi DIVERSI.
-- Quando l'elenco ordinato degli importi coincide, la soluzione e' unica nei fatti
-- e si prende. Se i gruppi differiscono anche per un centesimo, la funzione
-- continua a non scegliere, come prima.
--
-- COSA SI ACCETTA. Con due buste di pari netto nella stessa filiale e nello stesso
-- mese, quale delle due persone risulti pagata da quale disposizione e' una
-- convenzione: l'importo, il mese, la filiale e il fatto che siano pagate tutte e
-- due sono esatti. Oggi invece non risultava pagata nessuna delle due.
--
-- NOTA DI LAVORAZIONE. Il primo tentativo scriveva `1 << (t.k - 1)` senza cast:
-- `WITH ORDINALITY` restituisce bigint e Postgres non ha l'operatore
-- `integer << bigint`, quindi la funzione sollevava eccezione appena trovava una
-- combinazione. Corretto con `t.k::int` e riapplicato subito, prima che il giro
-- notturno delle paghe la chiamasse.
--
-- Rollback: 20261229_621_buste_stesso_netto_non_bloccano_ROLLBACK.sql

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
  v_best_key text := NULL;   -- 621: gli importi della combinazione migliore, ordinati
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
      -- 621: due combinazioni fatte degli stessi importi non sono un pareggio da
      -- rifiutare: cambia solo quale busta di pari netto sta dentro, e il gruppo
      -- e' lo stesso nei fatti. Il pareggio vero (importi diversi) resta rifiutato.
      SELECT string_agg(to_char(round(x, 2), 'FM9999999990.00'), '|' ORDER BY x)
        INTO v_key
        FROM unnest(p_amts) WITH ORDINALITY AS t(x, k)
       WHERE (v_mask & (1 << (t.k::int - 1))) <> 0;   -- 621: k e' bigint, serve il cast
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

REVOKE ALL ON FUNCTION public.fn_payroll_subset(uuid[], numeric[], numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_payroll_subset(uuid[], numeric[], numeric) TO authenticated, service_role;

COMMIT;

-- =====================================================================
-- ROLLBACK 485 — la distinta torna a valere anche sui movimenti di carta
-- =====================================================================
-- Attenzione a cosa si sta facendo: questo rimette la scorciatoia che il
-- 26/11/2026 ha chiuso una pro forma di Ariccia contro un POS a Figline
-- Valdarno. Serve solo se la 485 si rivela un errore mio.
--
-- La funzione `movimento_pagamento_carta` resta: non decide niente da sola.
-- =====================================================================

BEGIN;

DO $patch$
DECLARE v_def text; v_new text;
BEGIN
  SELECT pg_get_functiondef('public.try_match_bank_transaction(uuid)'::regprocedure) INTO v_def;

  v_new := replace(v_def,
$o$
    -- 485: una distinta si paga per bonifico, RiBa o MAV, mai col POS di una
    -- carta. Su un movimento di carta la distinta prova che la fattura è stata
    -- messa in pagamento, non che QUESTO movimento sia il suo pagamento: quindi
    -- non vale né come identità né come punteggio, e il caso scende sotto gli 80
    -- punti e diventa una proposta da confermare a mano.
    IF v_carta THEN
      v_disp_hit := false;
    END IF;$o$, '');

  v_new := replace(v_new,
$o$
  -- 485: un pagamento con la carta presso un esercente.
  v_carta := public.movimento_pagamento_carta(v_bt.description);$o$, '');

  v_new := replace(v_new,
$o$  v_gap INTEGER;
  v_carta BOOLEAN;
BEGIN$o$,
$n$  v_gap INTEGER;
BEGIN$n$);

  IF v_new ~ 'v_carta' THEN
    RAISE EXCEPTION 'try_match_bank_transaction: non ho trovato le righe da togliere';
  END IF;
  EXECUTE v_new;
END
$patch$;

COMMIT;

-- Per togliere anche la funzione di lettura:
--   DROP FUNCTION IF EXISTS public.movimento_pagamento_carta(text);

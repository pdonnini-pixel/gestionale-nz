-- =====================================================================
-- 485 — Una distinta si paga per bonifico, non col POS di una carta. NZ + Zago.
-- =====================================================================
-- Il fatto (NZ, controllo settimanale del 30/11/2026). Il 26/11 il motore ha
-- chiuso la pro forma 247/2026 di DST ITALIA AMF (231,80, assistenza annua sul
-- registratore Epson) contro un pagamento col POS della carta *453 fatto il
-- 20/11 a Figline Valdarno da 230,94.
--
-- Che sia sbagliato lo dicono tre cose, e nessuna è un'opinione:
--  * DST ITALIA AMF ha sede ad Ariccia, in provincia di Roma, e in anagrafica si
--    paga con bonifico. Non incassa da un POS a Figline Valdarno.
--  * quella fattura era stata messa in distinta il 05/11 sulla BCC Valdarno per
--    231,80 a saldo, e un bonifico da 231,80 su quel conto a novembre non c'è:
--    il pagamento vero deve ancora arrivare, e intanto la fattura risultava
--    pagata;
--  * gli importi non combaciano, 231,80 contro 230,94. Nello stesso negozio
--    c'è un altro acquisto con la stessa carta il 12/11 da 172,99: sono spese di
--    negozio, non il pagamento di quella fattura.
--
-- ## Da dove viene l'errore
--
-- In `try_match_bank_transaction` l'identità del fornitore si può stabilire in
-- tre modi: il nome scritto in causale, il numero di fattura citato in causale,
-- oppure `v_disp_hit`, cioè «questa fattura è stata disposta in distinta su
-- questa banca in queste date». Il terzo modo porta anche 25 punti di
-- punteggio, e su quel movimento è stato l'unico ad accendersi: nome 0,95 punti,
-- numero zero, importo 48,14, bonus banca 10, distinta 25, totale 84,09, sopra
-- la soglia di 80 che fa chiudere da sé.
--
-- Per un bonifico quel ragionamento è sano, ed è lo stesso che il 26/11 ha
-- agganciato bene Futura Immobiliare. Ma **una distinta si paga per bonifico,
-- RiBa o MAV, mai col POS di una carta**: la distinta prova che la fattura è
-- stata messa in pagamento, non che QUEL movimento sia il suo pagamento. Su un
-- movimento di carta quella prova non vale niente, quindi non deve valere né
-- come identità né come punteggio.
--
-- ## Misura, prima di toccare il motore
--
-- Pagamenti con carta in tutta la storia di NZ: **179**. Di questi, 34 hanno una
-- fattura agganciata, e **uno solo** era in distinta su quella banca in quelle
-- date: l'errore del 26/11. Tutti gli altri agganci su carta hanno il nome del
-- fornitore scritto in causale e l'importo esatto al centesimo (DA YONG,
-- I' BIKKE, PRATESI, ANTICA CANTINA, SCARF, AREADOCKS, TRENITALIA, UNICOOP),
-- oppure li ha messi una persona a mano, oppure sono chiusure del go-live.
-- Quindi la regola nuova toglie quell'aggancio e non ne tocca nessun altro.
-- Su Zago i pagamenti con carta oggi sono zero: la migration ci va per parità e
-- lì non cambia niente.
--
-- Cosa NON cambia, perché conta: un movimento di carta resta abbinabile dal nome
-- in causale, dal numero di fattura e dall'estratto della carta (il ramo R27, che
-- legge il PDF dell'estratto: lì l'identità sta nel documento). E senza i 25
-- punti della distinta un caso come questo non sparisce, scende a 59 punti e
-- diventa una **proposta da confermare**: la decisione torna a una persona, che
-- è dove deve stare.
--
-- Come si riconosce un pagamento di carta: le tre forme che le banche usano nei
-- dati veri, «Operazione POS» (BCC), «PAGAMENTO TRAMITE POS» e «PAG.POS» (MPS).
-- Nessun'altra riga ci casca dentro: l'addebito mensile dell'estratto carte
-- («CARTA DEL CREDITO COOPERATIVO ***», «PAGAMENTO PER UTILIZZO CARTE DI
-- CREDITO»), la ricarica della prepagata e il bollo sul contratto di acquiring
-- non contengono nessuna delle tre, e parole come «IMPOSTE» o «DISPOSIZIONE»,
-- che hanno «POS» dentro, non vengono prese perché si cercano le forme intere.
--
-- NO DATA LOSS: aggiunge una funzione e innesta tre righe nel motore. Nessuna
-- riga di dati toccata, nessun aggancio esistente disfatto (lo stacco di quello
-- sbagliato è nella NZ_ONLY 486).
-- =====================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.movimento_pagamento_carta(p_causale text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
  -- Un pagamento fatto con la carta presso un esercente. Le tre forme sono
  -- quelle che compaiono nei dati veri: «Operazione POS Eurozona Del ... Carta
  -- *453 <esercente>» (BCC) e «PAGAMENTO TRAMITE POS PAG.POS MASTERCARD ...»
  -- (MPS). Si cercano per intero di proposito: «IMPOSTE», «DISPOSIZIONE» e
  -- «COMPETENZE» contengono POS e non sono pagamenti di carta.
  SELECT upper(coalesce(p_causale, '')) ~ '(OPERAZIONE POS\y|PAGAMENTO TRAMITE POS\y|PAG\.POS\y)';
$function$;

COMMENT ON FUNCTION public.movimento_pagamento_carta(text) IS
  '485: vero se la causale è un pagamento con la carta presso un esercente. Serve al motore per non prendere una distinta come prova di chi è stato pagato: una distinta si paga per bonifico, non col POS.';

REVOKE ALL ON FUNCTION public.movimento_pagamento_carta(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.movimento_pagamento_carta(text) TO authenticated, service_role;

-- Il testo del motore non si riscrive: si legge quello vivo con
-- pg_get_functiondef, si innestano le righe con replace() e si esegue solo se
-- l'md5 di partenza è quello atteso (uguale su NZ e Zago il 30/11/2026). Così la
-- riga della guardia 380 resta dov'è per costruzione, e il blocco esce da sé se
-- l'innesto c'è già. Dopo l'applicazione si confronta md5(prosrc) col repo:
-- è la regola nata il 23/11 con la 446.
DO $patch$
DECLARE v_def text; v_new text;
BEGIN
  SELECT pg_get_functiondef('public.try_match_bank_transaction(uuid)'::regprocedure) INTO v_def;
  IF v_def ~ 'movimento_pagamento_carta' THEN
    RAISE NOTICE 'try_match_bank_transaction: innesto già fatto, non faccio niente';
    RETURN;
  END IF;
  IF md5(v_def) <> '41e9ae4d96d9a3bc7f28daf0d4c08dfc' THEN
    RAISE EXCEPTION 'try_match_bank_transaction: il testo vivo non è quello atteso (md5 %), non innesto niente', md5(v_def);
  END IF;

  -- 1. la variabile
  v_new := replace(v_def,
$o$  v_gap INTEGER;
BEGIN$o$,
$n$  v_gap INTEGER;
  v_carta BOOLEAN;
BEGIN$n$);

  -- 2. si calcola una volta sola, prima del ciclo sulle fatture
  v_new := replace(v_new,
$o$  v_mov := abs(v_bt.amount);$o$,
$n$  v_mov := abs(v_bt.amount);
  -- 485: un pagamento con la carta presso un esercente.
  v_carta := public.movimento_pagamento_carta(v_bt.description);$n$);

  -- 3. su un movimento di carta la distinta non vale
  v_new := replace(v_new,
$o$    v_disp_hit := public.payable_in_distinta_for_movement(v_pay.id, v_bt.bank_account_id, v_bt.transaction_date);$o$,
$n$    v_disp_hit := public.payable_in_distinta_for_movement(v_pay.id, v_bt.bank_account_id, v_bt.transaction_date);
    -- 485: una distinta si paga per bonifico, RiBa o MAV, mai col POS di una
    -- carta. Su un movimento di carta la distinta prova che la fattura è stata
    -- messa in pagamento, non che QUESTO movimento sia il suo pagamento: quindi
    -- non vale né come identità né come punteggio, e il caso scende sotto gli 80
    -- punti e diventa una proposta da confermare a mano.
    IF v_carta THEN
      v_disp_hit := false;
    END IF;$n$);

  -- Tutti e tre gli innesti devono essere andati a segno.
  IF (length(v_new) - length(replace(v_new, 'v_carta', ''))) / length('v_carta') <> 3
     OR v_new !~ 'movimento_pagamento_carta' THEN
    RAISE EXCEPTION 'try_match_bank_transaction: attesi tre innesti, non eseguo';
  END IF;
  EXECUTE v_new;
END
$patch$;

-- Allinea i numeri nei commenti del codice vivo. Questo file è nato come 470 ed
-- è stato applicato così su NZ e Zago; poi i revisori hanno visto che 470 e 471
-- erano già usati su `main` da altre sessioni, e i file sono diventati 485 e
-- 486. Il blocco qui sotto porta i commenti del vivo da «470» a «485», così il
-- file racconta il database al carattere (la regola nata con la 446). Su un
-- tenant nuovo non trova niente da cambiare e passa oltre.
DO $numeri$
DECLARE v_def text; v_new text;
BEGIN
  SELECT pg_get_functiondef('public.try_match_bank_transaction(uuid)'::regprocedure) INTO v_def;
  IF v_def !~ '-- 470:' THEN
    RETURN;
  END IF;
  v_new := replace(v_def, '-- 470: un pagamento con la carta', '-- 485: un pagamento con la carta');
  v_new := replace(v_new, '-- 470: una distinta si paga per bonifico, RiBa o MAV', '-- 485: una distinta si paga per bonifico, RiBa o MAV');
  IF v_new ~ '-- 470:' THEN
    RAISE EXCEPTION 'try_match_bank_transaction: restano commenti con il numero vecchio, non eseguo';
  END IF;
  EXECUTE v_new;
END
$numeri$;

COMMIT;

-- =====================================================================
-- Verifica (su NZ e su Zago)
-- =====================================================================
--   SELECT public.movimento_pagamento_carta('Operazione POS Eurozona Del 20.11.26 09:42 Carta *453 MW FIGLINE VALDARNO') AS bcc,
--          public.movimento_pagamento_carta('PAGAMENTO TRAMITE POS PAG.POS MASTERCARD DEL 12/11') AS mps,
--          public.movimento_pagamento_carta('Carta del Credito Cooperativo ******283 CCP DIRECT ISSUING') AS estratto_carte,
--          public.movimento_pagamento_carta('IMPOSTE E TASSE IMPOSTE/TASSE DELEGHE I24') AS imposte,
--          public.movimento_pagamento_carta('VOSTRA DISPOSIZIONE A FAVORE DI N.D.') AS disposizione;
--   -- attesi: true, true, false, false, false
--
--   SELECT has_function_privilege('anon','public.movimento_pagamento_carta(text)','execute');
--   -- atteso: false
--
--   SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
--    WHERE n.nspname='public' AND p.proname='try_match_bank_transaction'
--      AND pg_get_functiondef(p.oid) ~ 'movimento_pagamento_carta'
--      AND pg_get_functiondef(p.oid) ~ 'ruoli_operativi_non_qui';
--   -- atteso: 1 (innesto fatto e guardia 380 al suo posto)
-- =====================================================================

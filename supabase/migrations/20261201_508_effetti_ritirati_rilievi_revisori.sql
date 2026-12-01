-- =============================================================================
-- 508 — «effetti ritirati dalla distinta»: i rilievi dei due revisori
-- NZ + Zago. Solo il corpo della funzione: nessun dato toccato.
-- =============================================================================
-- Correzioni alla funzione della 507 (applicata come 505), tutte da rilievi dei
-- revisori del 01/12/2026, in ordine di gravita':
--
-- 1. LE RATE DEVONO ESSERE IN REGOLA (sicurezza, medio). La funzione prendeva le
--    rate da `matched_payable_ids` senza nessun filtro, mentre il motore vecchio
--    scartava placeholder, stati fuori dal giro e rate con una nota di credito
--    ancora da applicare. Il quadrare della somma non dice niente sullo stato:
--    una rata annullata passava. Ora si rifiuta, con motivo `rate_non_in_regola`.
--    Stati ammessi: da_pagare, in_scadenza, scaduto, pagato, parziale e
--    nota_credito (le note di credito fanno parte degli effetti cumulativi).
--
-- 2. LA DATA DI PAGAMENTO NON SI SOVRASCRIVE (database, importante). Le rate su
--    cui lavora questa funzione sono spesso gia' chiuse dalla conferma della
--    distinta, che scrive `payment_date` (migration 148). L'UPDATE la buttava via
--    e ci metteva LEAST(scadenza, data del movimento), contro la regola «si
--    riempiono solo i campi vuoti». Ora un valore che c'e' gia' resta.
--
-- 3. TETTO ALLE COMBINAZIONI (database, importante). I due tagli della ricerca
--    valgono solo con importi diversi fra loro: con molti effetti dello stesso
--    importo (canoni fissi) ogni sottoinsieme passa i tagli, e Postgres tiene in
--    memoria tutto un livello della ricorsione prima del successivo. Con 40
--    candidati e N=12 si arriva a oltre 10^8 stati, e la riconciliazione notturna
--    gira su TUTTI i movimenti: un caso del genere fermerebbe anche gli altri.
--    Ora si contano prima le combinazioni possibili e sopra 2.000.000 si rinuncia
--    con motivo `troppe_combinazioni`. Un `statement_timeout` dentro la funzione
--    non servirebbe: non riavvia il timer dello statement in corso.
--
-- 4. I CANDIDATI ESCLUDONO GLI EFFETTI GIA' LEGATI A UN MOVIMENTO (database,
--    miglioramento). La scorciatoia li escludeva, la ricerca no: dopo che un
--    blocco si chiude, la ricerca poteva ancora scegliere effetti suoi, con il
--    risultato di sembrare ambigua e di rifare il lavoro ogni notte. Lo stesso
--    filtro nei candidati riduce lo spazio di ricerca e rende le soluzioni piu'
--    spesso uniche: e' anche la prima difesa contro il punto 3.
--
-- 5. BLOCCO DI RIGA SUL MOVIMENTO (sicurezza, medio). Senza `FOR UPDATE`, il cron
--    e una persona potevano lavorare sullo stesso movimento insieme e scrivere
--    due volte in `payable_actions` e `reconciliation_log`. La funzione vecchia
--    ha lo stesso limite, qui si chiude.
--
-- Innesti sul testo vivo, ognuno cercato prima: se un pezzo non c'e', la migration
-- si ferma e non tocca la funzione.
-- =============================================================================

BEGIN;

DO $mig$
DECLARE
  v_def text;
  v_o0 text := $o$  v_somma   numeric;$o$;
  v_n0 text := $n$  v_somma   numeric;
  v_comb    numeric;$n$;
  v_o1 text := $o$  SELECT * INTO v_bt FROM public.bank_transactions WHERE id = p_bt_id;$o$;
  v_n1 text := $n$  SELECT * INTO v_bt FROM public.bank_transactions WHERE id = p_bt_id FOR UPDATE;$n$;
  v_o2 text := $o$    RETURN jsonb_build_object('matched', false, 'reason', 'rate_gia_agganciate');
  END IF;$o$;
  v_n2 text := $n$    RETURN jsonb_build_object('matched', false, 'reason', 'rate_gia_agganciate');
  END IF;

  -- 508: i filtri che il motore vecchio applicava alle rate. Il quadrare della
  -- somma non dice niente sullo stato: una rata annullata o segnaposto, o con una
  -- nota di credito ancora da applicare, non si chiude.
  IF EXISTS (SELECT 1 FROM public.payables p
              WHERE p.id = ANY (v_ids)
                AND (p.company_id <> v_bt.company_id
                     OR COALESCE(p.is_placeholder, false)
                     OR p.status::text NOT IN ('da_pagare', 'in_scadenza', 'scaduto',
                                               'pagato', 'parziale', 'nota_credito')
                     OR EXISTS (SELECT 1 FROM public.payable_credit_note_links l
                                 WHERE l.payable_id = p.id AND l.status = 'pending'))) THEN
    RETURN jsonb_build_object('matched', false, 'reason', 'rate_non_in_regola');
  END IF;$n$;
  v_o3 text := $o$      payment_date = COALESCE(
        CASE WHEN COALESCE(v_pay.is_provisional_paid, false) THEN v_pay.payment_date END,
        LEAST(v_pay.due_date, v_bt.transaction_date)),$o$;
  v_n3 text := $n$      -- 508: una data di pagamento che c'e' gia' resta com'e'
      payment_date = COALESCE(v_pay.payment_date,
                              LEAST(v_pay.due_date, v_bt.transaction_date)),$n$;
  v_o4 text := $o$  IF v_liberi = v_n AND abs(v_somma - v_target) < 0.005 THEN
    v_sol := 1;
  ELSE
    v_rows := NULL;$o$;
  v_n4 text := $n$  IF v_liberi = v_n AND abs(v_somma - v_target) < 0.005 THEN
    v_sol := 1;
  ELSE
    v_rows := NULL;

  -- 508: quante combinazioni servirebbero. I tagli della ricerca valgono solo con
  -- importi diversi fra loro; con molti effetti uguali ogni sottoinsieme li passa,
  -- e un livello intero della ricorsione resta in memoria. Meglio rinunciare qui
  -- che far scadere il tempo di tutta la riconciliazione notturna.
  v_comb := 1;
  FOR i IN 1 .. v_n LOOP
    v_comb := v_comb * (v_liberi - v_n + i) / i;
    EXIT WHEN v_comb > 2000000;
  END LOOP;
  IF v_liberi < v_n OR v_comb > 2000000 THEN
    RETURN jsonb_build_object('matched', false, 'reason', 'troppe_combinazioni',
                              'effetti_liberi', v_liberi, 'da_prendere', v_n);
  END IF;$n$;
  v_o5 text := $o$  WITH RECURSIVE cand AS (
    SELECT row_number() OVER (ORDER BY rl.raw_amount DESC, rl.id) AS rn,
           rl.id, rl.raw_amount AS amt
      FROM public.riba_distinta_lines rl
     WHERE rl.distinta_id = v_dist
       AND rl.raw_due_date BETWEEN v_bt.transaction_date - 5 AND v_bt.transaction_date
       AND rl.raw_amount > 0
  ), s(last_rn, n, tot, ids) AS ($o$;
  v_n5 text := $n$  WITH RECURSIVE cand AS (
    SELECT row_number() OVER (ORDER BY rl.raw_amount DESC, rl.id) AS rn,
           rl.id, rl.raw_amount AS amt
      FROM public.riba_distinta_lines rl
     WHERE rl.distinta_id = v_dist
       AND rl.raw_due_date BETWEEN v_bt.transaction_date - 5 AND v_bt.transaction_date
       AND rl.raw_amount > 0
       -- 508: gli effetti gia' legati a un movimento non sono candidati
       AND NOT EXISTS (
             SELECT 1 FROM public.payables p
              WHERE p.id = ANY (COALESCE(rl.matched_payable_ids, ARRAY[]::uuid[]))
                AND p.bank_transaction_id IS NOT NULL)
  ), s(last_rn, n, tot, ids) AS ($n$;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'try_match_riba_effetti_da_distinta';
  IF v_def IS NULL THEN
    RAISE EXCEPTION '508: la funzione non esiste, applicare prima la 507';
  END IF;
  IF position('rate_non_in_regola' in v_def) <> 0 THEN
    RAISE EXCEPTION '508: le correzioni ci sono gia'', niente da fare';
  END IF;
  IF position(v_o0 in v_def) = 0 THEN RAISE EXCEPTION '508: non trovo il DECLARE'; END IF;
  IF position(v_o1 in v_def) = 0 THEN RAISE EXCEPTION '508: non trovo la lettura del movimento'; END IF;
  IF position(v_o2 in v_def) = 0 THEN RAISE EXCEPTION '508: non trovo il controllo delle rate agganciate'; END IF;
  IF position(v_o3 in v_def) = 0 THEN RAISE EXCEPTION '508: non trovo la data di pagamento'; END IF;
  IF position(v_o4 in v_def) = 0 THEN RAISE EXCEPTION '508: non trovo la scorciatoia'; END IF;
  IF position(v_o5 in v_def) = 0 THEN RAISE EXCEPTION '508: non trovo i candidati della ricerca'; END IF;

  v_def := replace(v_def, v_o0, v_n0);
  v_def := replace(v_def, v_o1, v_n1);
  v_def := replace(v_def, v_o2, v_n2);
  v_def := replace(v_def, v_o3, v_n3);
  v_def := replace(v_def, v_o4, v_n4);
  v_def := replace(v_def, v_o5, v_n5);

  IF position('FOR UPDATE' in v_def) = 0
     OR position('rate_non_in_regola' in v_def) = 0
     OR position('troppe_combinazioni' in v_def) = 0
     OR position('gli effetti gia'' legati a un movimento non sono candidati' in v_def) = 0
     OR position('ruoli_operativi_non_qui' in v_def) = 0 THEN
    RAISE EXCEPTION '508: gli innesti non hanno prodotto il testo atteso, mi fermo';
  END IF;

  EXECUTE v_def;
END $mig$;

COMMIT;

-- =============================================================================
-- VERIFICA
--   La prova a vuoto sui movimenti aperti deve dare gli stessi motivi di prima
--   (none_or_ambiguous sui due grossi), e NZ e Zago la stessa impronta:
--   SELECT md5(p.prosrc) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
--    WHERE n.nspname='public' AND p.proname='try_match_riba_effetti_da_distinta';
-- =============================================================================

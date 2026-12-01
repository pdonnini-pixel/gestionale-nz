-- =============================================================================
-- ROLLBACK 508 — la funzione torna senza i controlli aggiunti
-- =============================================================================
-- Rimette una funzione che puo' chiudere una rata annullata o segnaposto,
-- sovrascrivere una data di pagamento e lanciare una ricerca senza tetto: serve
-- solo se uno degli innesti avesse rotto qualcos'altro. Solo il corpo.
-- =============================================================================

BEGIN;

DO $mig$
DECLARE v_def text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'try_match_riba_effetti_da_distinta';
  IF v_def IS NULL THEN
    RAISE EXCEPTION 'Rollback 508: la funzione non esiste';
  END IF;
  IF position('rate_non_in_regola' in v_def) = 0 THEN
    RAISE EXCEPTION 'Rollback 508: la 508 non risulta applicata';
  END IF;

  -- 1. i filtri sulle rate
  v_def := replace(v_def, $c$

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
  END IF;$c$, '');

  -- 2. il tetto alle combinazioni
  v_def := replace(v_def, $c$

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
  END IF;$c$, '');

  -- 3. il filtro sui candidati
  v_def := replace(v_def, $c$
       -- 508: gli effetti gia' legati a un movimento non sono candidati
       AND NOT EXISTS (
             SELECT 1 FROM public.payables p
              WHERE p.id = ANY (COALESCE(rl.matched_payable_ids, ARRAY[]::uuid[]))
                AND p.bank_transaction_id IS NOT NULL)$c$, '');

  -- 4. la data di pagamento
  v_def := replace(v_def, $c$      -- 508: una data di pagamento che c'e' gia' resta com'e'
      payment_date = COALESCE(v_pay.payment_date,
                              LEAST(v_pay.due_date, v_bt.transaction_date)),$c$,
$c$      payment_date = COALESCE(
        CASE WHEN COALESCE(v_pay.is_provisional_paid, false) THEN v_pay.payment_date END,
        LEAST(v_pay.due_date, v_bt.transaction_date)),$c$);

  -- 5. il blocco di riga
  v_def := replace(v_def,
    $c$WHERE id = p_bt_id FOR UPDATE;$c$, $c$WHERE id = p_bt_id;$c$);

  -- 6. la variabile
  v_def := replace(v_def, $c$  v_somma   numeric;
  v_comb    numeric;$c$, $c$  v_somma   numeric;$c$);

  IF position('rate_non_in_regola' in v_def) <> 0
     OR position('troppe_combinazioni' in v_def) <> 0 THEN
    RAISE EXCEPTION 'Rollback 508: i controlli sono ancora nel corpo, mi fermo';
  END IF;

  EXECUTE v_def;
END $mig$;

COMMIT;

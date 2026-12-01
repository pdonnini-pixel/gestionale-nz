-- =============================================================================
-- ROLLBACK 510 — torna il tetto che si applica sempre
-- =============================================================================
-- Rimette il tetto della 508, che rinuncia anche dove la ricerca riuscirebbe:
-- serve solo se la 510 avesse rotto qualcos'altro.
-- =============================================================================

BEGIN;

DO $mig$
DECLARE
  v_def text;
  v_n1 text := $n$  -- 510: con meno effetti liberi di quelli richiesti non ci sono troppe
  -- combinazioni, non ce n'e' nessuna.
  IF v_liberi < v_n THEN
    RETURN jsonb_build_object('matched', false, 'reason', 'effetti_liberi_insufficienti',
                              'effetti_liberi', v_liberi, 'da_prendere', v_n);
  END IF;

  -- 510: il tetto alle combinazioni serve SOLO dove i tagli della ricerca non
  -- mordono, cioe' con molti effetti dello stesso importo: la' ogni sottoinsieme
  -- passa i tagli e un livello intero della ricorsione resta in memoria. Con
  -- importi quasi tutti diversi i tagli chiudono presto i rami, e un tetto sul
  -- numero di combinazioni rinuncerebbe a ricerche che riescono (la distinta del
  -- 27/11/2026: 30 effetti, 30 importi distinti, C(30,10) = 30 milioni).
  SELECT count(DISTINCT x.raw_amount) INTO v_distinti
    FROM (
      SELECT rl.raw_amount
        FROM public.riba_distinta_lines rl
       WHERE rl.distinta_id = v_dist
         AND rl.raw_due_date BETWEEN v_bt.transaction_date - 5 AND v_bt.transaction_date
         AND rl.raw_amount > 0
         AND NOT EXISTS (
               SELECT 1 FROM public.payables p
                WHERE p.id = ANY (COALESCE(rl.matched_payable_ids, ARRAY[]::uuid[]))
                  AND p.bank_transaction_id IS NOT NULL)
    ) x;

  IF v_distinti * 5 < v_liberi * 4 THEN
    v_comb := 1;
    FOR i IN 1 .. v_n LOOP
      v_comb := v_comb * (v_liberi - v_n + i) / i;
      EXIT WHEN v_comb > 2000000;
    END LOOP;
    IF v_comb > 2000000 THEN
      RETURN jsonb_build_object('matched', false, 'reason', 'troppi_effetti_uguali',
                                'effetti_liberi', v_liberi, 'importi_distinti', v_distinti,
                                'da_prendere', v_n);
    END IF;
  END IF;$n$;
  v_o1 text := $o$  -- 508: quante combinazioni servirebbero. I tagli della ricerca valgono solo con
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
  END IF;$o$;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'try_match_riba_effetti_da_distinta';
  IF v_def IS NULL THEN
    RAISE EXCEPTION 'Rollback 510: la funzione non esiste';
  END IF;
  IF position('troppi_effetti_uguali' in v_def) = 0 THEN
    RAISE EXCEPTION 'Rollback 510: la 510 non risulta applicata';
  END IF;

  v_def := replace(v_def, v_n1, v_o1);
  v_def := replace(v_def, $c$  v_comb    numeric;
  v_distinti int;$c$, $c$  v_comb    numeric;$c$);

  IF position('troppi_effetti_uguali' in v_def) <> 0 THEN
    RAISE EXCEPTION 'Rollback 510: la correzione e'' ancora nel corpo, mi fermo';
  END IF;

  EXECUTE v_def;
END $mig$;

COMMIT;

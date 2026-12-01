-- =============================================================================
-- 510 — il tetto alle combinazioni solo dove serve davvero
-- NZ + Zago. Solo il corpo della funzione: nessun dato toccato.
-- =============================================================================
--
-- L'ERRORE DELLA 508, trovato dal revisore del database il 01/12/2026 e verificato
-- sui dati: il tetto di 2.000.000 combinazioni spegneva proprio il caso per cui il
-- motore e' nato. Nella distinta 139611727 gli effetti con scadenza 30/11 sono 30 e
-- un addebito ne chiede 10: C(30,10) = 30.045.015, quindi la funzione avrebbe
-- risposto `troppe_combinazioni` e sarebbe tornata alla strada vecchia, che da'
-- `troppi_candidati`. Oggi sembrava funzionare solo perche' il primo blocco era
-- gia' chiuso e ne restavano 20 liberi: C(20,10) = 184.756, sotto la soglia. Una
-- distinta ricaricata da zero non si sarebbe agganciata piu'.
--
-- PERCHE' ERA SBAGLIATO. Il rischio di esplosione non viene dal NUMERO di effetti,
-- viene dagli effetti dello STESSO IMPORTO: solo la' ogni sottoinsieme passa i due
-- tagli della ricerca e un livello intero della ricorsione resta in memoria. Con
-- importi tutti diversi i tagli chiudono presto i rami senza speranza, e contare le
-- combinazioni misura una cosa che non c'entra. Misura del 01/12 su quella distinta:
-- 30 effetti, **30 importi distinti**, nessuna ripetizione.
--
-- COSA FA. Il tetto si applica solo quando gli importi distinti sono meno dell'80%
-- degli effetti liberi, cioe' quando le ripetizioni sono tante; il motivo diventa
-- `troppi_effetti_uguali` e porta con se' i numeri. Dove gli importi sono quasi
-- tutti diversi la ricerca parte, come prima della 508. E quando gli effetti liberi
-- sono meno di quelli richiesti il motivo e' `effetti_liberi_insufficienti`, non
-- «troppe combinazioni»: di combinazioni non ce n'e' nessuna.
-- =============================================================================

BEGIN;

DO $mig$
DECLARE
  v_def text;
  v_o0 text := $o$  v_comb    numeric;$o$;
  v_n0 text := $n$  v_comb    numeric;
  v_distinti int;$n$;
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
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'try_match_riba_effetti_da_distinta';
  IF v_def IS NULL THEN
    RAISE EXCEPTION '510: la funzione non esiste';
  END IF;
  IF position('troppi_effetti_uguali' in v_def) <> 0 THEN
    RAISE EXCEPTION '510: la correzione c''e'' gia'', niente da fare';
  END IF;
  IF position(v_o0 in v_def) = 0 THEN RAISE EXCEPTION '510: non trovo il DECLARE della 508'; END IF;
  IF position(v_o1 in v_def) = 0 THEN RAISE EXCEPTION '510: non trovo il tetto della 508'; END IF;

  v_def := replace(v_def, v_o0, v_n0);
  v_def := replace(v_def, v_o1, v_n1);

  IF position('troppi_effetti_uguali' in v_def) = 0
     OR position('effetti_liberi_insufficienti' in v_def) = 0
     OR position('troppe_combinazioni' in v_def) <> 0
     OR position('ruoli_operativi_non_qui' in v_def) = 0 THEN
    RAISE EXCEPTION '510: gli innesti non hanno prodotto il testo atteso, mi fermo';
  END IF;

  EXECUTE v_def;
END $mig$;

COMMIT;

-- =============================================================================
-- VERIFICA
--   Sui due addebiti ancora aperti la prova a vuoto deve dire «effetti_da_comporre»
--   (2 su 10 e 3 su 10), non un motivo che parla di combinazioni:
--   SELECT bt.amount, public.try_match_riba_effetti_da_distinta(bt.id, true)
--     FROM public.bank_transactions bt
--    WHERE bt.description ILIKE '%EFFETTI RITIRATI%'
--      AND NOT COALESCE(bt.is_reconciled,false) ORDER BY bt.amount;
-- =============================================================================

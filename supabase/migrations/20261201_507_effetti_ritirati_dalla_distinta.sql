-- =============================================================================
-- 507 — «EFFETTI RITIRATI»: i candidati sono gli EFFETTI della distinta,
--        non tutte le rate scadute negli ultimi cinque giorni
-- NZ + Zago. Nessun dato cambiato dalla migration: cambia come il motore cerca.
-- =============================================================================
--
-- SUL NUMERO: dentro la funzione, nelle note che scrive sulle rate e in
-- `reconciliation_log` si legge «migration 505», perche' con quel numero e' stata
-- applicata su NZ e Zago il 01/12/2026. Nel frattempo il 505 e' stato preso su
-- main da `20261201_505_settimane_bloccate_riposi`, quindi nel repo questa diventa
-- la 507. I testi dentro il corpo NON si cambiano: cambiarli vorrebbe dire
-- riscrivere la funzione viva e perdere l'allineamento al byte fra repo e
-- database, e le note gia' scritte sulle dieci rate chiuse direbbero comunque 505.
-- Rilievo del revisore del database, 01/12/2026.
--
-- IL CASO, misurato il 01/12/2026 sulla distinta 139611727 (file di Sabrina
-- «RI.BA 30112026.pdf», 32 effetti per 140.159,64 €). La banca ha addebitato i 30
-- effetti con scadenza 30/11 in TRE movimenti, e la descrizione di ognuno dice
-- quanti effetti contiene:
--
--   «EFFETTI RITIRATI - NUM.EFFETTI: 10 RIF.OP. 2611270023997»    3.050,91
--   «EFFETTI RITIRATI - NUM.EFFETTI: 10 RIF.OP. 2611270023998»   84.612,17
--   «EFFETTI RITIRATI - NUM.EFFETTI: 10 RIF.OP. 2611270023999»   49.330,83
--
-- e il conto torna al centesimo: 136.981,91 di effetti + 12,00 di commissioni
-- (0,40 x 30) = 136.993,91 addebitati.
--
-- `try_match_riba_effetti_bank_transaction` (438, tetto della 439) leggeva gia'
-- «NUM.EFFETTI» e toglieva le commissioni, ma cercava le combinazioni fra TUTTE le
-- rate dell'azienda scadute nei cinque giorni prima: 70 candidati, sopra il tetto
-- di 25, quindi «troppi_candidati» e nessun aggancio su tutti e tre.
--
-- L'ERRORE DI PROSPETTIVA. «NUM.EFFETTI: 10» non conta rate, conta EFFETTI, e gli
-- effetti sono le righe della distinta, con il loro importo. Cercare fra le rate
-- e' cercare nel posto sbagliato: sono piu' numerose, e un effetto cumulativo ne
-- contiene parecchie, quindi «10 effetti» non sono mai «10 rate».
--
-- COSA FA. Una funzione nuova, `try_match_riba_effetti_da_distinta`, provata prima
-- di quella vecchia. Trova la distinta di quel conto che contiene effetti scaduti
-- nella finestra, cerca gli N effetti la cui somma fa l'addebito meno le
-- commissioni, e se la combinazione e' UNICA aggancia tutte le rate di quegli
-- effetti al movimento. La vecchia strada resta: se la nuova non conclude, si
-- procede esattamente come prima.
--
-- Perche' adesso la ricerca e' possibile: 30 candidati invece di 70, e con gli
-- importi in ordine decrescente il taglio «con gli effetti che restano non ci
-- arrivo piu'» (v_target - tot <= (N - n) * amt) chiude presto quasi tutti i rami.
-- Misura del 01/12 sui tre addebiti: una sola combinazione per ognuno.
--
-- TRE ERRORI TROVATI SCRIVENDOLA, tutti dalla prova a vuoto (p_dry_run) prima di
-- toccare qualunque dato, e tutti da ricordare:
--   * `min(d.id)` non esiste: su uuid min() e max() non sono definiti, serve
--     `(array_agg(d.id ORDER BY d.id))[1]`;
--   * in una CTE ricorsiva il primo ramo deve avere lo STESSO tipo del secondo:
--     `raw_amount` e' numeric(14,2) e la somma diventa numeric senza precisione,
--     quindi il primo ramo vuole `amt::numeric`;
--   * il confronto fra rate e totale atteso va fatto sul LORDO, non sul residuo:
--     le rate di un effetto gia' confermato dalla distinta sono chiuse e il loro
--     residuo e' zero, quindi col residuo il conto dava 0 contro 3.046,91 e non
--     si chiudeva niente. Le rate legate a un altro movimento sono escluse da una
--     guardia a parte, e le note di credito entrano col segno meno.
--
-- LA SCORCIATOIA, che evita di cercare quando non serve: se gli effetti della
-- finestra ancora non legati a un movimento sono esattamente N e sommano il
-- totale atteso, sono quelli. E' il caso normale (un addebito per distinta) e
-- quello dell'ultimo blocco quando gli altri sono stati chiusi.
--
-- COSA RESTA FUORI, e va saputo: un blocco preso DA SOLO puo' avere piu' di una
-- combinazione valida. Il 01/12 i due addebiti grossi (84.612,17 e 49.330,83)
-- danno «due soluzioni» e la funzione non tocca niente, giustamente: l'unica
-- partizione dei 30 effetti in tre blocchi da dieci si trova solo risolvendo i
-- tre insieme, e questa funzione guarda un movimento per volta. Quei due si
-- chiuderanno dalla scorciatoia, appena i cinque effetti cumulativi che
-- contengono saranno composti.
--
-- LE GUARDIE, perche' qui si scrive su banca e scadenzario:
--   * la combinazione deve essere UNICA (due soluzioni = non si tocca niente);
--   * ogni effetto scelto deve avere le sue rate agganciate dalla distinta: se uno
--     e' ancora da comporre a mano la funzione si ferma e lo dice (e' il caso dei
--     due addebiti grossi del 30/11, che contengono i cinque effetti cumulativi);
--   * nessuna di quelle rate deve essere gia' legata a un altro movimento;
--   * la somma delle rate deve tornare all'addebito meno le commissioni, non solo
--     quella degli effetti: se i due conti non coincidono non si scrive.
--   * se due distinte dello stesso conto hanno effetti nella finestra, si rinuncia.
--
-- Rollback: 20261201_505_effetti_ritirati_dalla_distinta_ROLLBACK.sql
-- =============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.try_match_riba_effetti_da_distinta(
  p_bt_id uuid, p_dry_run boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_bt      RECORD;
  v_c       text;
  v_n       int;
  v_target  numeric;
  v_dist    uuid;
  v_quante  int;
  v_righe   int;
  v_liberi  int;
  v_sol     int;
  v_rows    uuid[];
  v_ids     uuid[];
  v_senza   int;
  v_somma   numeric;
  v_pay     RECORD;
  v_note    text;
  v_first   uuid;
BEGIN
  PERFORM public.ruoli_operativi_non_qui(); -- migration 380

  SELECT * INTO v_bt FROM public.bank_transactions WHERE id = p_bt_id;
  IF v_bt IS NULL OR v_bt.amount >= 0 OR COALESCE(v_bt.is_reconciled, false) THEN
    RETURN jsonb_build_object('matched', false, 'reason', 'not_applicable');
  END IF;

  v_c := upper(COALESCE(NULLIF(v_bt.statement_description, ''), v_bt.description, ''));
  IF v_c !~ 'EFFETTI RITIRATI' OR v_c ~ 'CRED:' THEN
    RETURN jsonb_build_object('matched', false, 'reason', 'not_anonymous_riba');
  END IF;

  v_n := (regexp_match(v_c, 'NUM\.?\s*EFFETTI:?\s*0*([0-9]+)'))[1]::int;
  IF v_n IS NULL OR v_n < 1 OR v_n > 40 THEN
    RETURN jsonb_build_object('matched', false, 'reason', 'num_effetti');
  END IF;
  v_target := abs(v_bt.amount) - v_n * 0.40;

  -- la distinta di questo conto con effetti scaduti nella finestra del movimento
  -- (array_agg)[1] e non min(): su uuid min() non esiste
  SELECT count(*), (array_agg(d.id ORDER BY d.id))[1] INTO v_quante, v_dist
    FROM public.riba_distinte d
   WHERE d.company_id = v_bt.company_id
     AND (v_bt.bank_account_id IS NULL OR d.bank_account_id IS NULL
          OR d.bank_account_id = v_bt.bank_account_id)
     AND EXISTS (SELECT 1 FROM public.riba_distinta_lines rl
                  WHERE rl.distinta_id = d.id
                    AND rl.raw_due_date BETWEEN v_bt.transaction_date - 5 AND v_bt.transaction_date);
  IF COALESCE(v_quante, 0) = 0 THEN
    RETURN jsonb_build_object('matched', false, 'reason', 'nessuna_distinta');
  END IF;
  IF v_quante > 1 THEN
    RETURN jsonb_build_object('matched', false, 'reason', 'piu_distinte', 'distinte', v_quante);
  END IF;

  SELECT count(*) INTO v_righe
    FROM public.riba_distinta_lines rl
   WHERE rl.distinta_id = v_dist
     AND rl.raw_due_date BETWEEN v_bt.transaction_date - 5 AND v_bt.transaction_date
     AND rl.raw_amount > 0;
  IF v_righe < v_n OR v_righe > 40 THEN
    RETURN jsonb_build_object('matched', false, 'reason', 'righe_fuori_scala', 'righe', v_righe);
  END IF;

  -- Scorciatoia, prima di cercare combinazioni: se gli effetti della finestra
  -- ancora NON legati a un movimento sono esattamente N e sommano il totale
  -- atteso, sono quelli e non c'e' niente da indovinare.
  SELECT array_agg(x.id ORDER BY x.id), count(*), COALESCE(sum(x.raw_amount), 0)
    INTO v_rows, v_liberi, v_somma
    FROM (
      SELECT rl.id, rl.raw_amount
        FROM public.riba_distinta_lines rl
       WHERE rl.distinta_id = v_dist
         AND rl.raw_due_date BETWEEN v_bt.transaction_date - 5 AND v_bt.transaction_date
         AND rl.raw_amount > 0
         AND NOT EXISTS (
               SELECT 1 FROM public.payables p
                WHERE p.id = ANY (COALESCE(rl.matched_payable_ids, ARRAY[]::uuid[]))
                  AND p.bank_transaction_id IS NOT NULL)
    ) x;

  IF v_liberi = v_n AND abs(v_somma - v_target) < 0.005 THEN
    v_sol := 1;
  ELSE
    v_rows := NULL;

  WITH RECURSIVE cand AS (
    SELECT row_number() OVER (ORDER BY rl.raw_amount DESC, rl.id) AS rn,
           rl.id, rl.raw_amount AS amt
      FROM public.riba_distinta_lines rl
     WHERE rl.distinta_id = v_dist
       AND rl.raw_due_date BETWEEN v_bt.transaction_date - 5 AND v_bt.transaction_date
       AND rl.raw_amount > 0
  ), s(last_rn, n, tot, ids) AS (
    SELECT rn, 1, amt::numeric, ARRAY[id]
      FROM cand
     WHERE amt <= v_target + 0.005
       AND v_target - amt <= (v_n - 1) * amt
    UNION ALL
    SELECT c.rn, s.n + 1, s.tot + c.amt, s.ids || c.id
      FROM s JOIN cand c ON c.rn > s.last_rn
     WHERE s.n < v_n
       AND s.tot + c.amt <= v_target + 0.005
       AND v_target - (s.tot + c.amt) <= (v_n - s.n - 1) * c.amt
  ), sol AS (
    SELECT ids FROM s WHERE n = v_n AND abs(tot - v_target) < 0.005 LIMIT 2
  )
  SELECT count(*), (SELECT ids FROM sol LIMIT 1) INTO v_sol, v_rows FROM sol;
  END IF;

  IF COALESCE(v_sol, 0) <> 1 OR v_rows IS NULL OR array_length(v_rows, 1) <> v_n THEN
    RETURN jsonb_build_object('matched', false, 'reason', 'none_or_ambiguous',
                              'soluzioni', v_sol, 'distinta', v_dist);
  END IF;

  SELECT count(*) INTO v_senza
    FROM public.riba_distinta_lines rl
   WHERE rl.id = ANY (v_rows)
     AND COALESCE(array_length(rl.matched_payable_ids, 1), 0) = 0;
  IF v_senza > 0 THEN
    RETURN jsonb_build_object('matched', false, 'reason', 'effetti_da_comporre',
                              'quanti', v_senza, 'su', v_n, 'distinta', v_dist);
  END IF;

  SELECT array_agg(DISTINCT u) INTO v_ids
    FROM public.riba_distinta_lines rl
    CROSS JOIN LATERAL unnest(rl.matched_payable_ids) AS u
   WHERE rl.id = ANY (v_rows);

  IF v_ids IS NULL OR array_length(v_ids, 1) < v_n THEN
    RETURN jsonb_build_object('matched', false, 'reason', 'rate_mancanti');
  END IF;
  IF EXISTS (SELECT 1 FROM public.payables p
              WHERE p.id = ANY (v_ids) AND p.bank_transaction_id IS NOT NULL) THEN
    RETURN jsonb_build_object('matched', false, 'reason', 'rate_gia_agganciate');
  END IF;

  -- Il confronto si fa sul LORDO delle rate, non sul residuo: le rate di un
  -- effetto gia' confermato dalla distinta sono chiuse e il loro residuo e' zero.
  SELECT COALESCE(sum(p.gross_amount), 0) INTO v_somma
    FROM public.payables p WHERE p.id = ANY (v_ids);
  IF abs(v_somma - v_target) >= 0.005 THEN
    RETURN jsonb_build_object('matched', false, 'reason', 'rate_non_quadrano',
                              'rate', v_somma, 'atteso', v_target);
  END IF;

  IF p_dry_run THEN
    RETURN jsonb_build_object('matched', true, 'dry_run', true, 'effetti', v_n,
                              'payable_ids', to_jsonb(v_ids), 'distinta', v_dist,
                              'by', 'riba_effetti_distinta');
  END IF;

  v_note := to_char(now() AT TIME ZONE 'Europe/Rome', 'DD/MM/YYYY')
            || ': pagata con RiBa, addebito «effetti ritirati» del '
            || to_char(v_bt.transaction_date, 'DD/MM/YYYY') || ' (' || v_n
            || ' effetti della distinta più 0,40 di commissione ciascuno, migration 505)';

  FOR v_pay IN SELECT * FROM public.payables WHERE id = ANY (v_ids) ORDER BY id LOOP
    IF v_first IS NULL THEN v_first := v_pay.id; END IF;
    UPDATE public.payables SET
      amount_paid = GREATEST(COALESCE(amount_paid, 0), gross_amount),
      payment_date = COALESCE(
        CASE WHEN COALESCE(v_pay.is_provisional_paid, false) THEN v_pay.payment_date END,
        LEAST(v_pay.due_date, v_bt.transaction_date)),
      is_provisional_paid = false,
      bank_transaction_id = p_bt_id,
      notes = CASE WHEN COALESCE(btrim(notes), '') = '' THEN v_note ELSE notes || E'\n' || v_note END,
      updated_at = now()
    WHERE id = v_pay.id;

    INSERT INTO public.payable_actions (payable_id, action_type, old_status, new_status, amount, note)
    SELECT v_pay.id, 'conferma_effetti_ritirati', v_pay.status, py.status, py.gross_amount, v_note
      FROM public.payables py WHERE py.id = v_pay.id;

    INSERT INTO public.reconciliation_log (company_id, bank_transaction_id, payable_id,
             match_type, confidence, status, applied_amount, linked_only, notes, confirmed_at)
    VALUES (v_bt.company_id, p_bt_id, v_pay.id, 'auto_exact', 95, 'applied',
            v_pay.gross_amount,   -- il lordo, come il confronto qui sopra
            COALESCE(v_pay.is_provisional_paid, false),
            'auto (505): effetti ritirati, gli N effetti della distinta + 0,40 ciascuno = addebito, unica combinazione',
            now());
  END LOOP;

  UPDATE public.reconciliation_log SET status = 'rejected',
         notes = COALESCE(notes, '') || ' | superata il '
                 || to_char(now() AT TIME ZONE 'Europe/Rome', 'DD/MM/YYYY')
                 || ': effetti ritirati abbinati dalla distinta (505)'
   WHERE bank_transaction_id = p_bt_id AND status = 'to_confirm';

  UPDATE public.bank_transactions
     SET is_reconciled = true, reconciled_at = now(), reconciled_invoice_id = v_first
   WHERE id = p_bt_id;

  RETURN jsonb_build_object('matched', true, 'auto', true, 'effetti', v_n,
                            'linked', array_length(v_ids, 1), 'by', 'riba_effetti_distinta');
END;
$fn$;

REVOKE ALL ON FUNCTION public.try_match_riba_effetti_da_distinta(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.try_match_riba_effetti_da_distinta(uuid, boolean) TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- La strada nuova si prova PRIMA di quella vecchia, con due innesti sul testo
-- vivo di try_match_riba_effetti_bank_transaction: una variabile in piu' nel
-- DECLARE e il tentativo subito dopo il calcolo del totale atteso. Se un pezzo
-- non si trova, la migration si ferma e non tocca la funzione.
-- -----------------------------------------------------------------------------
DO $mig$
DECLARE
  v_def text;
  v_old_decl text := $old$  v_ncand int;
BEGIN$old$;
  v_new_decl text := $new$  v_ncand int;
  v_dist jsonb; -- 505
BEGIN$new$;
  v_old_t text := $old$  v_target := abs(v_bt.amount) - v_n * 0.40;
$old$;
  v_new_t text := $new$  v_target := abs(v_bt.amount) - v_n * 0.40;

  -- 505: prima la strada della distinta. «NUM.EFFETTI: N» conta gli effetti, che
  -- sono le righe della distinta: cercarli fra tutte le rate scadute e' cercare
  -- nel posto sbagliato, ed e' il motivo dei «troppi_candidati» del 01/12/2026.
  v_dist := public.try_match_riba_effetti_da_distinta(p_bt_id, p_dry_run);
  IF COALESCE((v_dist ->> 'matched')::boolean, false) THEN
    RETURN v_dist;
  END IF;
$new$;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'try_match_riba_effetti_bank_transaction';
  IF v_def IS NULL THEN
    RAISE EXCEPTION '505: try_match_riba_effetti_bank_transaction non esiste';
  END IF;
  IF position(v_old_decl in v_def) = 0 THEN
    RAISE EXCEPTION '505: non trovo la fine del DECLARE';
  END IF;
  IF position(v_old_t in v_def) = 0 THEN
    RAISE EXCEPTION '505: non trovo il calcolo del totale atteso';
  END IF;
  IF position('try_match_riba_effetti_da_distinta' in v_def) <> 0 THEN
    RAISE EXCEPTION '505: l''innesto c''e'' gia'', niente da fare';
  END IF;

  v_def := replace(v_def, v_old_decl, v_new_decl);
  v_def := replace(v_def, v_old_t, v_new_t);

  IF position('v_dist jsonb; -- 505' in v_def) = 0
     OR position('RETURN v_dist;' in v_def) = 0
     OR position('ruoli_operativi_non_qui' in v_def) = 0 THEN
    RAISE EXCEPTION '505: l''innesto non ha prodotto il testo atteso, mi fermo';
  END IF;

  EXECUTE v_def;
END $mig$;

COMMIT;

-- =============================================================================
-- VERIFICA (prima in prova, senza scrivere)
--   SELECT bt.amount, public.try_match_riba_effetti_bank_transaction(bt.id, true)
--     FROM public.bank_transactions bt
--    WHERE bt.description ILIKE '%EFFETTI RITIRATI%' AND NOT COALESCE(bt.is_reconciled,false)
--    ORDER BY bt.amount;
--   NZ e Zago devono dare la stessa impronta:
--   SELECT md5(p.prosrc) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
--    WHERE n.nspname='public'
--      AND p.proname IN ('try_match_riba_effetti_bank_transaction',
--                        'try_match_riba_effetti_da_distinta') ORDER BY p.proname;
-- =============================================================================

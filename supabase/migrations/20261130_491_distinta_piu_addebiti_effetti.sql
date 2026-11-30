-- =============================================================================
-- 491 — Distinta RiBa pagata con PIU' addebiti «EFFETTI RITIRATI»
-- NZ + Zago. Nessun dato cancellato: si agganciano movimenti e rate.
-- =============================================================================
--
-- IL CASO (distinta MPS 139611727, 32 effetti per 140.159,64, scadenza 30/11/2026).
-- In banca il 30/11 sono arrivati TRE addebiti «EFFETTI RITIRATI», ciascuno di 10
-- effetti: 84.612,17 + 49.330,83 + 3.050,91 = 136.993,91. Tutti e tre sono rimasti
-- da riconciliare, e la distinta non e' stata legata a nessuno di essi.
--
-- PERCHE'. Due pezzi del motore si fermano:
--   * apply_riba_distinta cerca UN SOLO movimento che copra l'intera distinta
--     (array_length(v_ids,1) = 1): con tre addebiti non ne trova nessuno;
--   * try_match_effetti_ritirati_bank_transaction (363) parte da un movimento e
--     cerca la combinazione fra le righe della distinta, ma si arrende se i
--     candidati sono piu' di 16 (qui sono 25): «candidates_out_of_range».
--
-- I CONTI, sui dati veri. 140.159,64 meno i due effetti che scadono a dicembre
-- (ARCO 504,10 il 10/12 e Humatics 2.673,63 l'01/12) fa 136.981,91; piu' 0,40 di
-- commissione per ognuno dei 30 effetti del 30/11 (12,00) fa esattamente
-- 136.993,91, cioe' i tre addebiti. Torna al centesimo.
--
-- COME SI DIVIDONO I 30 EFFETTI FRA I TRE ADDEBITI. Il documento non lo dice: la
-- colonna «Rif. operazione» del PDF e' vuota. Si ricava dai numeri, e in modo
-- UNIVOCO: ogni addebito dichiara quanti effetti contiene («NUM.EFFETTI: 10»),
-- quindi per ciascuno si cerca il gruppo di quel numero di effetti che somma
-- all'addebito meno le commissioni. Partendo dall'addebito piu' PICCOLO il taglio
-- sulle somme parziali rende la ricerca rapida. Misura del 30/11/2026:
--   3.050,91 → una sola combinazione da 10 effetti (3.046,91 + 4,00)
--   49.330,83 → una sola combinazione fra i 20 che restano
--   84.612,17 → i 10 effetti rimasti, che tornano esatti
-- Se per un addebito le combinazioni sono zero o piu' di una, NON si aggancia
-- niente: la regola «solo cio' che si riscontra al centesimo» resta intera, e
-- l'ambiguita' non si risolve a caso.
--
-- I TAGLI SULLA RICERCA (rilievo del revisore database: senza, una distinta con
-- molti effetti e un solo addebito avrebbe generato ogni sottoinsieme, 2^n righe).
--   * se un addebito vale TUTTI gli effetti che restano, non si cerca niente:
--     si prendono e si verifica solo la somma;
--   * nella ricorsione un ramo muore appena non possono restare abbastanza effetti
--     per arrivare al numero dichiarato dall'addebito;
--   * la somma parziale non puo' superare il bersaglio;
--   * la funzione ha un tetto di tempo suo (60 secondi).
--
-- COSA FA.
--   riba_distinta_addebiti(distinta, scrivi) legge la distinta, mette insieme i
--   movimenti «EFFETTI RITIRATI» non riconciliati di quel conto e di quella data,
--   verifica che la somma torni, risolve la divisione e, con scrivi = true,
--   aggancia ogni rata al suo movimento, scrive il registro della riconciliazione,
--   marca i movimenti riconciliati e porta le righe della distinta a «confirmed».
--   Con scrivi = false (il default) dice solo cosa farebbe: si puo' guardare prima.
--
-- Rollback: 20261130_491_distinta_piu_addebiti_effetti_ROLLBACK.sql
-- (il DROP della funzione; gli agganci si disfano con undo_reconcile_movement,
--  che e' la via normale e lascia la sua traccia)
-- =============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.riba_distinta_addebiti(
  p_distinta uuid,
  p_scrivi boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
DECLARE
  d            record;
  v_due        date;
  v_eff_n      int;
  v_eff_somma  numeric;
  v_mov_somma  numeric;
  v_mov_n      int;
  v_mov        record;
  v_righe      uuid[];
  v_sets       int;
  v_target     numeric;
  v_k          int;
  v_assegnate  jsonb := '[]'::jsonb;
  v_pay        record;
  v_line       record;
  v_first      uuid;
  v_linked     int := 0;
  v_note       text;
  v_esito      jsonb;
  v_scadenze   int := 0;
  v_fatte      int := 0;
  v_tot_eff    int;      -- quanti effetti restano da dividere, per il taglio sulla ricorsione
  v_amb        boolean;  -- il primo tentativo ha trovato piu' di un gruppo: non si prova il secondo
  v_motivi     jsonb := '[]'::jsonb;
BEGIN
  PERFORM public.ruoli_operativi_non_qui(); -- migration 380
  -- Tetto di tempo: la ricerca della divisione e' combinatoria. Con i tagli qui sotto
  -- sui dati veri finisce in meno di un secondo, ma nessuna distinta deve poter
  -- tenere occupato il database.
  SET LOCAL statement_timeout = '60s';

  SELECT * INTO d FROM public.riba_distinte WHERE id = p_distinta;
  IF d IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'distinta non trovata');
  END IF;
  -- La distinta deve essere della propria azienda. Il service role (cron, chiamate da
  -- SQL) non ha azienda: per lui il controllo non si applica, come negli altri rami.
  IF public.get_my_company_id() IS NOT NULL AND d.company_id <> public.get_my_company_id() THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'distinta non trovata');
  END IF;
  IF COALESCE(d.status, '') <> 'confermata' THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'la distinta non e'' confermata');
  END IF;
  IF d.bank_account_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'la distinta non ha un conto');
  END IF;

  -- Una scadenza per volta: gli effetti di un giorno stanno negli addebiti di quel giorno.
  FOR v_due IN
    SELECT DISTINCT rl.raw_due_date
      FROM public.riba_distinta_lines rl
     WHERE rl.distinta_id = d.id
       AND rl.raw_amount > 0
       AND rl.raw_due_date IS NOT NULL
       AND rl.raw_due_date <= (now() AT TIME ZONE 'Europe/Rome')::date
       AND rl.match_status IN ('confirmed', 'matched')
       AND COALESCE(array_length(rl.matched_payable_ids, 1), 0) > 0
     ORDER BY 1
  LOOP
    v_scadenze := v_scadenze + 1;

    -- Gli effetti di quella scadenza che non hanno ancora un movimento.
    CREATE TEMP TABLE IF NOT EXISTS _eff (k int, line_id uuid, row_no int, amt numeric) ON COMMIT DROP;
    TRUNCATE _eff;
    INSERT INTO _eff (k, line_id, row_no, amt)
    SELECT row_number() OVER (ORDER BY rl.raw_amount, rl.row_no), rl.id, rl.row_no, rl.raw_amount::numeric
      FROM public.riba_distinta_lines rl
     WHERE rl.distinta_id = d.id
       AND rl.raw_due_date = v_due
       AND rl.raw_amount > 0
       AND rl.match_status IN ('confirmed', 'matched')
       AND COALESCE(array_length(rl.matched_payable_ids, 1), 0) > 0
       AND NOT EXISTS (SELECT 1 FROM public.payables py
                        WHERE py.id = ANY (rl.matched_payable_ids)
                          AND (py.bank_transaction_id IS NOT NULL
                               OR COALESCE(py.status::text, '') = 'annullato'));
    SELECT count(*), COALESCE(sum(amt), 0) INTO v_eff_n, v_eff_somma FROM _eff;
    IF v_eff_n = 0 THEN
      v_motivi := v_motivi || jsonb_build_object('scadenza', v_due, 'motivo', 'nessun effetto da agganciare');
      CONTINUE;
    END IF;
    IF v_eff_n > 40 THEN
      v_motivi := v_motivi || jsonb_build_object('scadenza', v_due, 'motivo', format('%s effetti: troppi per dividerli', v_eff_n));
      CONTINUE;
    END IF;

    -- Gli addebiti «effetti ritirati» di quel conto, da quella data fino a 7 giorni dopo.
    CREATE TEMP TABLE IF NOT EXISTS _mov (id uuid, amt numeric, n int, data date) ON COMMIT DROP;
    TRUNCATE _mov;
    INSERT INTO _mov (id, amt, n, data)
    SELECT bt.id, -bt.amount,
           (substring(bt.description FROM '(?i)NUM\.?\s*EFFETTI\s*:?\s*0*([1-9][0-9]{0,3})'))::int,
           bt.transaction_date
      FROM public.bank_transactions bt
     WHERE bt.company_id = d.company_id
       AND bt.bank_account_id = d.bank_account_id
       AND bt.amount < 0
       AND NOT COALESCE(bt.is_reconciled, false)
       AND bt.description ~* 'EFFETTI\s+RITIRATI'
       AND bt.description !~* 'CRED:'
       AND bt.transaction_date BETWEEN v_due AND v_due + 7;
    SELECT count(*), COALESCE(sum(amt), 0) INTO v_mov_n, v_mov_somma FROM _mov;
    IF v_mov_n = 0 THEN
      v_motivi := v_motivi || jsonb_build_object('scadenza', v_due, 'motivo', 'nessun addebito da agganciare');
      CONTINUE;
    END IF;
    IF v_mov_n > 6 THEN
      v_motivi := v_motivi || jsonb_build_object('scadenza', v_due, 'motivo', format('%s addebiti: troppi', v_mov_n));
      CONTINUE;
    END IF;
    -- Il totale deve tornare: effetti, piu' 0,40 di commissione per effetto (o senza).
    IF abs(v_mov_somma - v_eff_somma - 0.40 * v_eff_n) > 0.01 AND abs(v_mov_somma - v_eff_somma) > 0.01 THEN
      v_motivi := v_motivi || jsonb_build_object('scadenza', v_due, 'motivo',
        format('gli addebiti sono %s e gli effetti %s (%s effetti): non torna',
               public.fn_eur_it(v_mov_somma), public.fn_eur_it(v_eff_somma), v_eff_n));
      CONTINUE;
    END IF;

    -- La divisione, dal piu' piccolo: il taglio sulle somme parziali tiene i tempi bassi.
    v_assegnate := '[]'::jsonb;
    FOR v_mov IN SELECT * FROM _mov ORDER BY amt LOOP
      -- Quanti effetti dice l'addebito. Senza il dato si prendono tutti quelli che restano.
      v_k := COALESCE(v_mov.n, (SELECT count(*)::int FROM _eff));
      IF v_k < 1 OR v_k > (SELECT count(*) FROM _eff) THEN
        v_motivi := v_motivi || jsonb_build_object('addebito', v_mov.id, 'motivo',
          format('dice %s effetti ma ne restano %s', v_k, (SELECT count(*) FROM _eff)));
        v_assegnate := NULL;
        EXIT;
      END IF;
      -- L'importo degli effetti: l'addebito meno le commissioni (o l'addebito secco).
      v_righe := NULL; v_sets := 0; v_amb := false;
      SELECT count(*) INTO v_tot_eff FROM _eff;

      IF v_k = v_tot_eff THEN
        -- Prende tutto quello che resta: non c'e' niente da cercare, basta il conto.
        -- (Senza questo, con un addebito che vale tutti gli effetti la ricorsione
        --  genererebbe ogni sottoinsieme: 2^n righe.)
        SELECT array_agg(e.line_id), COALESCE(sum(e.amt), 0) INTO v_righe, v_target FROM _eff e;
        IF abs(v_target - (v_mov.amt - 0.40 * v_k)) > 0.01 AND abs(v_target - v_mov.amt) > 0.01 THEN
          v_righe := NULL;
        END IF;
      ELSE
        FOREACH v_target IN ARRAY ARRAY[v_mov.amt - 0.40 * v_k, v_mov.amt] LOOP
          IF v_righe IS NOT NULL OR v_amb THEN CONTINUE; END IF;
          WITH RECURSIVE combo AS (
            SELECT e.k, ARRAY[e.line_id] AS ids, e.amt::numeric AS tot, 1 AS cnt FROM _eff e
             WHERE 1 + (v_tot_eff - e.k) >= v_k
            UNION ALL
            SELECT e.k, combo.ids || e.line_id, (combo.tot + e.amt)::numeric, combo.cnt + 1
              FROM combo JOIN _eff e ON e.k > combo.k
             WHERE combo.cnt < v_k
               AND combo.tot + e.amt <= v_target + 0.01
               -- devono restare abbastanza effetti per arrivare a v_k: le chiavi sono
               -- di fila da 1 a v_tot_eff, quindi dopo e.k ce ne sono v_tot_eff - e.k
               AND combo.cnt + 1 + (v_tot_eff - e.k) >= v_k
          ), ok AS (
            SELECT ids FROM combo WHERE cnt = v_k AND abs(tot - v_target) <= 0.01
          )
          SELECT z.ids, count(*) OVER () INTO v_righe, v_sets FROM (SELECT ids FROM ok LIMIT 2) z LIMIT 1;
          IF COALESCE(v_sets, 0) > 1 THEN
            -- Piu' di un gruppo torna: ambiguo, e non si prova l'altro importo
            -- (sarebbe scegliere a caso fra due divisioni possibili).
            v_righe := NULL; v_amb := true;
          ELSIF COALESCE(v_sets, 0) <> 1 THEN
            v_righe := NULL;
          END IF;
        END LOOP;
      END IF;

      IF v_righe IS NULL THEN
        v_motivi := v_motivi || jsonb_build_object('addebito', v_mov.id, 'importo', v_mov.amt, 'motivo',
          CASE WHEN v_amb OR COALESCE(v_sets, 0) > 1 THEN 'piu'' gruppi di effetti tornano: non si sceglie'
               ELSE 'nessun gruppo di effetti torna a questo addebito' END);
        v_assegnate := NULL;
        EXIT;
      END IF;

      v_assegnate := v_assegnate || jsonb_build_object(
        'addebito', v_mov.id, 'importo', v_mov.amt, 'effetti', to_jsonb(v_righe));
      DELETE FROM _eff WHERE line_id = ANY (v_righe);
      -- Le chiavi devono restare di fila da 1 a quanti sono: il taglio della
      -- ricorsione conta gli effetti che vengono dopo come «v_tot_eff - e.k», e
      -- con i buchi lasciati dalla DELETE quel conto sarebbe sbagliato.
      WITH r AS (SELECT line_id, row_number() OVER (ORDER BY amt, line_id) AS nk FROM _eff)
      UPDATE _eff e SET k = r.nk FROM r WHERE r.line_id = e.line_id;
    END LOOP;

    IF v_assegnate IS NULL THEN CONTINUE; END IF;
    IF EXISTS (SELECT 1 FROM _eff) THEN
      v_motivi := v_motivi || jsonb_build_object('scadenza', v_due, 'motivo',
        format('%s effetti restano senza addebito', (SELECT count(*) FROM _eff)));
      CONTINUE;
    END IF;

    IF NOT p_scrivi THEN
      v_fatte := v_fatte + 1;
      CONTINUE;
    END IF;

    -- Si scrive: ogni rata al suo movimento.
    FOR v_esito IN SELECT jsonb_array_elements(v_assegnate) LOOP
      v_first := NULL;
      v_note := 'auto (distinta ' || COALESCE(d.supporto, d.file_name, '') || '): addebito degli effetti ritirati di '
                || public.fn_eur_it((v_esito->>'importo')::numeric) || ', divisione ricavata dai numeri (491)';
      FOR v_line IN
        SELECT rl.* FROM public.riba_distinta_lines rl
         WHERE rl.id IN (SELECT (x #>> '{}')::uuid FROM jsonb_array_elements(v_esito->'effetti') x)
      LOOP
        FOR v_pay IN SELECT * FROM public.payables WHERE id = ANY (v_line.matched_payable_ids) ORDER BY gross_amount DESC LOOP
          IF v_pay.gross_amount < 0 THEN CONTINUE; END IF;
          IF v_pay.bank_transaction_id IS NOT NULL THEN CONTINUE; END IF;
          IF v_first IS NULL THEN v_first := v_pay.id; END IF;
          UPDATE public.payables
             SET bank_transaction_id = (v_esito->>'addebito')::uuid,
                 amount_paid = GREATEST(COALESCE(amount_paid, 0), gross_amount),
                 payment_date = COALESCE(payment_date, v_line.raw_due_date),
                 is_provisional_paid = false,
                 updated_at = now()
           WHERE id = v_pay.id;
          INSERT INTO public.reconciliation_log
            (company_id, bank_transaction_id, payable_id, match_type, confidence, status, applied_amount, notes)
          VALUES (d.company_id, (v_esito->>'addebito')::uuid, v_pay.id, 'auto_exact', 95, 'applied',
                  v_pay.gross_amount, v_note);
          v_linked := v_linked + 1;
        END LOOP;
        UPDATE public.riba_distinta_lines SET match_status = 'confirmed'
         WHERE id = v_line.id AND match_status = 'matched';
      END LOOP;

      UPDATE public.reconciliation_log
         SET status = 'rejected', notes = COALESCE(notes, '') || ' | archiviata: addebito della distinta RiBa (491)'
       WHERE bank_transaction_id = (v_esito->>'addebito')::uuid AND status = 'to_confirm';
      UPDATE public.bank_transactions
         SET is_reconciled = true, reconciled_at = COALESCE(reconciled_at, now()),
             reconciled_invoice_id = COALESCE(reconciled_invoice_id, v_first)
       WHERE id = (v_esito->>'addebito')::uuid;
    END LOOP;

    v_fatte := v_fatte + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true, 'scritto', p_scrivi, 'scadenze', v_scadenze, 'scadenze_risolte', v_fatte,
    'rate_agganciate', v_linked, 'da_guardare', v_motivi);
END;
$function$;

COMMENT ON FUNCTION public.riba_distinta_addebiti(uuid, boolean) IS
  '491: lega una distinta RiBa ai suoi addebiti «effetti ritirati», anche quando sono piu'' di uno. La divisione si ricava dai numeri e solo se e'' univoca. Con scrivi = false dice solo cosa farebbe.';

REVOKE ALL ON FUNCTION public.riba_distinta_addebiti(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.riba_distinta_addebiti(uuid, boolean) TO authenticated, service_role;

COMMIT;

-- =============================================================================
-- VERIFICA (NZ)
--   SELECT public.riba_distinta_addebiti('<distinta>', false);   -- prova a vuoto
--   SELECT public.riba_distinta_addebiti('<distinta>', true);    -- aggancia
-- Atteso sulla distinta 139611727 del 30/11/2026: 3 addebiti agganciati, le rate
-- dei 30 effetti del 30/11 legate al loro movimento, i movimenti riconciliati.
-- =============================================================================

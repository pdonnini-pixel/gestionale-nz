-- 615 (NZ e Zago) · Il fornitore che in banca ha un altro nome
--
-- Patrizio, 27/12/2026: «insegna al gestionale che Ferramenta Soldi è Poggesi».
-- La banca scrive l'insegna del negozio, la fattura la ragione sociale (e spesso
-- MP01 contanti), quindi nessun motore le abbinava: otto fatture Poggesi corrette
-- a mano con 611, 612 e 614. Non bastava far leggere il nome ai motori: la fattura
-- differita arriva a fine mese, i POS sono sparsi nelle settimane prima, piu' d'uno
-- per fattura, e intanto close_non_supplier_movements li ha gia' chiusi come «carte».
--
-- suppliers.insegne: i nomi in banca. rerun_insegne_reconciliation(): per quei
-- fornitori somma le spese libere del mese della fattura (conto e carta) e chiude
-- solo se UNA SOLA combinazione torna al centesimo; con due non sceglie. Senza
-- insegne non fa niente. Gira ogni mattina dentro run_daily_reconciliation.
-- Quali insegne: vedi NZ_ONLY 616.
BEGIN;

ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS insegne text[];
COMMENT ON COLUMN public.suppliers.insegne IS
  'Nomi con cui il fornitore compare in banca e sugli estratti carta quando sono diversi dalla ragione sociale (615).';

CREATE OR REPLACE FUNCTION public.rerun_insegne_reconciliation()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
DECLARE
  p record;
  c record;
  v_n int;
  v_combi int;
  v_scelta int[];
  v_data date;
  v_metodo text;
  v_bt uuid;
  v_nota text;
  v_chiuse int := 0;
  v_ambigue int := 0;
  v_addebiti int := 0;
  v_errori int := 0;
BEGIN
  PERFORM public.ruoli_operativi_non_qui(); -- migration 380
  PERFORM public.richiedi_profilo_gestionale(); -- migration 364

  FOR p IN
    SELECT py.*, s.insegne,
           -- Nomi cercati in causale: le insegne e la ragione sociale intera, come
           -- frase e mai come singola parola («Ferramenta» da sola non basta).
           (SELECT array_agg(DISTINCT n) FROM (
              SELECT btrim(regexp_replace(lower(x), '[^a-z0-9]+', ' ', 'g')) AS n
              FROM unnest(s.insegne || ARRAY[COALESCE(NULLIF(s.ragione_sociale, ''), s.name)]) x) q
            WHERE length(n) >= 6) AS nomi
    FROM public.payables py
    JOIN public.suppliers s ON s.id = py.supplier_id AND s.company_id = py.company_id
    WHERE cardinality(s.insegne) > 0
      AND NOT COALESCE(s.is_deleted, false)
      AND py.bank_transaction_id IS NULL
      AND py.gross_amount > 0
      AND py.invoice_date IS NOT NULL
      AND NOT COALESCE(py.closed_manually, false)
      AND NOT COALESCE(py.is_placeholder, false)
      AND NOT COALESCE(py.is_forecast, false)
      AND (py.status::text IN ('da_pagare', 'in_scadenza', 'scaduto')
           OR (py.status::text = 'pagato' AND py.is_provisional_paid))
      AND NOT EXISTS (SELECT 1 FROM public.payable_credit_note_links l WHERE l.payable_id = py.id AND l.status = 'pending')
      AND NOT EXISTS (SELECT 1 FROM public.payable_actions a WHERE a.payable_id = py.id AND a.action_type = 'disposizione')
      AND NOT EXISTS (SELECT 1 FROM public.card_transactions k
                      WHERE k.payable_id = py.id OR py.id = ANY (COALESCE(k.extra_payable_ids, '{}'::uuid[])))
    ORDER BY py.invoice_date, py.id
  LOOP
  BEGIN -- una fattura che va in errore non ferma il giro
    -- Spese libere fatte a quel nome dal primo del mese della fattura a cinque
    -- giorni dopo: la fattura differita raccoglie i DDT del suo mese.
    DROP TABLE IF EXISTS pg_temp._insegne_spese;
    CREATE TEMP TABLE _insegne_spese ON COMMIT DROP AS
    SELECT row_number() OVER (ORDER BY z.giorno, z.id)::int AS n, z.*
    FROM (
      SELECT bt.id, 'conto'::text AS fonte, COALESCE(bt.value_date, bt.transaction_date) AS giorno,
             round(-bt.amount * 100)::bigint AS cent, bt.id AS bt_id,
             CASE WHEN public.movimento_pagamento_carta(bt.description) THEN 'carta_debito' ELSE 'bonifico_ordinario' END AS metodo,
             regexp_replace(lower(coalesce(bt.description, '') || ' ' || coalesce(bt.counterpart, '')), '[^a-z0-9]+', ' ', 'g') AS testo
      FROM public.bank_transactions bt
      WHERE bt.company_id = p.company_id AND bt.amount < 0
        AND bt.transaction_date BETWEEN date_trunc('month', p.invoice_date)::date AND p.invoice_date + 15
        -- Un movimento in attesa vale dopo 10 giorni e solo senza il gemello
        -- contabilizzato: alcuni restano «pending» per sempre in archivio.
        AND (bt.status IN ('posted', 'booked')
             OR (bt.status = 'pending' AND bt.transaction_date < CURRENT_DATE - 10
                 AND NOT EXISTS (SELECT 1 FROM public.bank_transactions g
                                 WHERE g.bank_account_id = bt.bank_account_id AND g.amount = bt.amount AND g.id <> bt.id
                                   AND g.status IN ('posted', 'booked')
                                   AND g.transaction_date BETWEEN bt.transaction_date - 3 AND bt.transaction_date + 7)))
        AND bt.reconciled_invoice_id IS NULL
        AND (NOT COALESCE(bt.is_reconciled, false) OR bt.note ~ 'chiuso automaticamente \(non-fornitore: carte\)')
        AND NOT EXISTS (SELECT 1 FROM public.payables q WHERE q.bank_transaction_id = bt.id)
        AND NOT EXISTS (SELECT 1 FROM public.reconciliation_log l WHERE l.bank_transaction_id = bt.id AND l.status = 'applied')
        AND NOT public.coppia_esclusa(bt.id, p.id)
      UNION ALL
      SELECT ct.id, 'carta', ct.purchase_date, round(-ct.amount * 100)::bigint, st.settled_bank_transaction_id,
             CASE WHEN st.source_label ~* 'prepagat' THEN 'carta_debito' ELSE 'carta_credito' END,
             regexp_replace(lower(coalesce(ct.description, '')), '[^a-z0-9]+', ' ', 'g')
      FROM public.card_transactions ct
      JOIN public.bank_statements st ON st.id = ct.statement_id
      WHERE ct.company_id = p.company_id AND ct.amount < 0
        AND ct.payable_id IS NULL AND ct.extra_payable_ids IS NULL
    ) z
    WHERE z.giorno BETWEEN date_trunc('month', p.invoice_date)::date AND p.invoice_date + 5
      AND EXISTS (SELECT 1 FROM unnest(p.nomi) x WHERE position(x IN z.testo) > 0);

    SELECT count(*) INTO v_n FROM _insegne_spese;
    CONTINUE WHEN v_n = 0;
    IF v_n > 12 THEN -- 2^n combinazioni: oltre non si indovina
      v_ambigue := v_ambigue + 1;
      CONTINUE;
    END IF;

    WITH RECURSIVE g AS (
      SELECT ARRAY[n] AS ns, n AS ultimo, cent AS tot FROM _insegne_spese
      UNION ALL
      SELECT g.ns || s.n, s.n, g.tot + s.cent FROM g JOIN _insegne_spese s ON s.n > g.ultimo
      WHERE g.tot + s.cent <= round(p.gross_amount * 100)
    ), ok AS (SELECT ns FROM g WHERE tot = round(p.gross_amount * 100) LIMIT 2)
    SELECT count(*), max(ns) INTO v_combi, v_scelta FROM (SELECT ns FROM ok) t;

    CONTINUE WHEN v_combi = 0;
    IF v_combi > 1 THEN
      v_ambigue := v_ambigue + 1;
      CONTINUE;
    END IF;

    -- La stessa spesa puo' essere di un'altra fattura aperta dello stesso fornitore
    -- (stesso importo, o importo pari a una delle spese scelte): non si sceglie.
    IF EXISTS (
      SELECT 1 FROM public.payables q
      WHERE q.supplier_id = p.supplier_id AND q.company_id = p.company_id AND q.id <> p.id
        AND q.bank_transaction_id IS NULL AND NOT COALESCE(q.closed_manually, false)
        AND (q.status::text IN ('da_pagare', 'in_scadenza', 'scaduto') OR (q.status::text = 'pagato' AND q.is_provisional_paid))
        AND EXISTS (SELECT 1 FROM _insegne_spese e WHERE e.n = ANY (v_scelta)
                      AND e.giorno BETWEEN date_trunc('month', q.invoice_date)::date AND q.invoice_date + 5
                      AND (q.gross_amount = p.gross_amount OR round(q.gross_amount * 100) = e.cent))
    ) THEN
      v_ambigue := v_ambigue + 1;
      CONTINUE;
    END IF;

    SELECT string_agg(public.fn_eur_it(cent / 100.0) || ' il ' || to_char(giorno, 'DD/MM/YYYY'), ' + ' ORDER BY n),
           max(giorno), (array_agg(metodo ORDER BY n DESC))[1],
           (array_agg(bt_id ORDER BY n DESC) FILTER (WHERE bt_id IS NOT NULL))[1]
      INTO v_nota, v_data, v_metodo, v_bt
    FROM _insegne_spese WHERE n = ANY (v_scelta);
    v_nota := to_char(now() AT TIME ZONE 'Europe/Rome', 'DD/MM/YYYY') || ': pagata, in banca il fornitore compare come «'
              || array_to_string(p.insegne, '», «') || '»: ' || v_nota || ' (615).';

    -- status esplicito: su una fattura MP01 ancora aperta fn_payable_auto_debit
    -- rimetterebbe «contanti».
    UPDATE public.payables SET
      status = 'pagato'::public.payable_status,
      amount_paid = GREATEST(COALESCE(amount_paid, 0), gross_amount),
      payment_date = v_data,
      payment_method = v_metodo::public.payment_method,
      is_provisional_paid = false,
      bank_transaction_id = v_bt,
      notes = concat_ws(E'\n', NULLIF(btrim(notes), ''), v_nota)
    WHERE id = p.id;

    FOR c IN SELECT * FROM _insegne_spese WHERE n = ANY (v_scelta) ORDER BY n LOOP
      IF c.fonte = 'carta' THEN
        UPDATE public.card_transactions SET payable_id = p.id WHERE id = c.id;
      ELSE
        UPDATE public.bank_transactions SET
          is_reconciled = true, reconciled_at = COALESCE(reconciled_at, now()), reconciled_invoice_id = p.id,
          note = concat_ws(' | ', NULLIF(btrim(note), ''), 'fattura ' || COALESCE(p.invoice_number, '?') || ' ' || COALESCE(p.supplier_name, '') || ' (615)')
        WHERE id = c.id;
      END IF;
      IF c.bt_id IS NOT NULL THEN
        INSERT INTO public.reconciliation_log (company_id, bank_transaction_id, payable_id, match_type, confidence, status, notes, confirmed_at, applied_amount)
        VALUES (p.company_id, c.bt_id, p.id, 'auto_exact', 1, 'applied', 'insegna del fornitore in causale, importo al centesimo (615)', now(), c.cent / 100.0);
      END IF;
    END LOOP;

    INSERT INTO public.document_corrections (company_id, document_label, target_table, target_id, field, old_value, new_value, reason)
    SELECT p.company_id, 'Movimenti di conto e carta', 'payables', p.id, x.f, x.o, x.w, '615: insegna del fornitore in causale'
    FROM (VALUES ('amount_paid', p.amount_paid::text, GREATEST(COALESCE(p.amount_paid, 0), p.gross_amount)::text),
                 ('payment_date', p.payment_date::text, v_data::text),
                 ('payment_method', p.payment_method::text, v_metodo),
                 ('is_provisional_paid', p.is_provisional_paid::text, 'false'),
                 ('bank_transaction_id', NULL, v_bt::text)) x(f, o, w)
    WHERE x.o IS DISTINCT FROM x.w;

    INSERT INTO public.payable_actions (payable_id, action_type, old_status, new_status, amount, payment_method, note)
    SELECT p.id, 'conferma_estratto_carta', p.status, y.status, y.gross_amount, y.payment_method, v_nota
    FROM public.payables y WHERE y.id = p.id;

    v_chiuse := v_chiuse + 1;
  EXCEPTION WHEN OTHERS THEN
    v_errori := v_errori + 1;
    RAISE WARNING '615: fattura % saltata: %', p.id, SQLERRM;
  END;
  END LOOP;

  -- L'addebito mensile della carta arriva dopo l'estratto: appena c'e', la fattura
  -- gia' legata alla spesa si appoggia a quello.
  FOR c IN
    SELECT py.id, py.company_id, st.settled_bank_transaction_id AS bt, sum(-ct.amount) AS imp
    FROM public.payables py
    JOIN public.suppliers s ON s.id = py.supplier_id AND cardinality(s.insegne) > 0
    JOIN public.card_transactions ct ON ct.payable_id = py.id
    JOIN public.bank_statements st ON st.id = ct.statement_id AND st.settled_bank_transaction_id IS NOT NULL
    WHERE py.bank_transaction_id IS NULL AND py.status::text = 'pagato'
    GROUP BY 1, 2, 3
  LOOP
    UPDATE public.payables SET bank_transaction_id = c.bt WHERE id = c.id AND bank_transaction_id IS NULL;
    CONTINUE WHEN NOT FOUND;
    INSERT INTO public.reconciliation_log (company_id, bank_transaction_id, payable_id, match_type, confidence, status, notes, confirmed_at, applied_amount)
    VALUES (c.company_id, c.bt, c.id, 'auto_exact', 1, 'applied', 'addebito mensile della carta (615)', now(), c.imp);
    v_addebiti := v_addebiti + 1;
  END LOOP;

  RETURN jsonb_build_object('chiuse', v_chiuse, 'ambigue', v_ambigue, 'addebiti_carta', v_addebiti, 'errori', v_errori);
END;
$function$;

REVOKE ALL ON FUNCTION public.rerun_insegne_reconciliation() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rerun_insegne_reconciliation() TO service_role;

-- Il giro quotidiano: uguale a prima, con la chiamata in piu'.
CREATE OR REPLACE FUNCTION public.run_daily_reconciliation()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
DECLARE
  v_disp jsonb; v_group jsonb; v_cum jsonb; v_comm jsonb; v_bij jsonb; v_amt jsonb; v_close jsonb;
  v_util jsonb; v_riba jsonb; v_cash jsonb; v_fisc jsonb; v_cat jsonb; v_ins jsonb;
  v_t0 timestamptz := clock_timestamp();
BEGIN
  PERFORM public.ruoli_operativi_non_qui(); -- migration 380
  PERFORM public.richiedi_profilo_gestionale(); -- migration 364
  SET LOCAL statement_timeout = '20min';

  v_disp := public.rerun_distinta_reconciliation();
  v_group := public.rerun_group_reconciliation();
  v_cum := public.rerun_cumulative_reconciliation();
  v_comm := public.rerun_commissioni_mps_reconciliation(false) - 'dettaglio'; -- 438
  v_ins := public.rerun_insegne_reconciliation(); -- 615: prima dei motori che guardano solo la ragione sociale
  v_bij := public.rerun_bijective_reconciliation();
  v_amt := public.rerun_amount_reconciliation();
  v_close := public.close_non_supplier_movements();
  v_util := public.close_utility_movements();
  v_riba := public.rerun_riba_provisional_close();
  v_cash := public.rerun_cash_card_provisional_close();
  v_fisc := public.close_paid_fiscal_deadlines();
  v_cat := public.clean_bank_category_conflicts();

  RETURN jsonb_build_object('distinte', v_disp, 'granitici', v_group, 'cumulativi', v_cum,
                            'commissioni_mps', v_comm,
                            'insegne', v_ins,
                            'biettivo', v_bij,
                            'importo_anonimo', v_amt, 'chiusi_non_fornitore', v_close,
                            'chiusi_utenze', v_util, 'riba_provvisorie', v_riba,
                            'contanti_carte_provvisorie', v_cash,
                            'scadenze_fiscali', v_fisc, 'etichette', v_cat,
                            'run_at', now(),
                            'durata_sec', round(extract(epoch from (clock_timestamp() - v_t0))::numeric, 1));
END;
$function$;

COMMIT;

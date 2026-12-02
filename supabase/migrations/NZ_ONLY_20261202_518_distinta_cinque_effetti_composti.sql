-- =============================================================================
-- NZ_ONLY — Distinta 139611727: composti i cinque effetti rimasti
-- Applicata su NZ il 02/12/2026 via MCP, su richiesta esplicita di Patrizio
-- («falle tu»). Dati NZ-specifici: non si replica.
-- Solo UPDATE e INSERT di registro. Backup in public._bkp_distinta_518_20261202.
-- =============================================================================
--
-- PERCHE' UNA MIGRATION E NON IL MODALE. La composizione di un effetto si fa dalla
-- pagina con `rpc_confirm_riba_distinta_line`, che pretende un utente con ruolo
-- `contabile` o `super_advisor` (legge `auth.uid()`): da una sessione tecnica
-- quell'utente non c'e'. Invece di impersonare una persona vera, questa migration
-- fa **le stesse identiche scritture** della funzione, con **le stesse guardie
-- sui dati** (l'unica che non puo' esserci e' proprio quella di ruolo), e lascia
-- `created_by` a NULL sui collegamenti delle note di credito: in `payable_actions`
-- resta scritto che a comporre e' stata questa migration.
--
-- La tabella di backup contiene scadenze di fornitori: nasce con RLS attiva e
-- `REVOKE ALL` ad anon e authenticated, e non va mai aperta all'API.
--
-- I CINQUE EFFETTI (distinta 139611727 del 27/11/2026, scadenza 30/11):
--
--   riga  2  TANESINI     6.561,77   21 fatture + meta' della nota 5/326
--   riga  3  S.B.A.      16.679,35   872FV r.2 + 890FV r.1 - meta' nota 142
--   riga  5  MIAN        48.375,23   16 fatture + nota 151 r.2 + nota 171 r.1
--   riga 14  GRUPPO FB   15.921,06   la sola rata 1 della 5828, gia' al netto
--   riga 17  SHINE       12.263,44   8 fatture + note 151/26 e 152/26
--
-- Tutti e cinque tornano al centesimo dopo le migration da 509 a 517, che hanno
-- allineato i piani di pagamento agli scadenzari dei fornitori.
--
-- COME SI SCELGONO LE RATE. Non per id scritti a mano: ogni insieme si ricava con
-- un criterio leggibile (fornitore, scadenza, stato, nessun movimento bancario) e
-- la migration **si ferma** se la somma non fa l'importo dell'effetto. Per GRUPPO
-- FB e S.B.A., che hanno piu' effetti con la stessa scadenza, le rate sono
-- indicate per numero di fattura e di rata.
--
-- COSA SCRIVE, per ogni effetto:
--   * sulle fatture: `amount_paid` = importo, `payment_date` = scadenza
--     dell'effetto se non c'era, `is_provisional_paid` = false, il conto di
--     addebito della distinta; lo stato lo ricalcola il trigger `trg_payable_status`;
--   * sulle note di credito: `closed_manually` = true, la data dell'effetto, il
--     motivo «Compensata nella distinta RiBa», il collegamento in
--     `payable_credit_note_links` (status `applied`) verso la fattura piu' grande;
--   * su ogni rata una riga in `payable_actions`;
--   * sulla riga della distinta: `matched_payable_ids`, `matched_payable_id` e
--     `match_status = 'confirmed'`.
--
-- GUARDIE, le stesse della funzione piu' una: le rate esistono e sono dell'azienda
-- giusta, le **fatture** sono tutte a ricevuta bancaria (`fn_payable_is_riba`; le
-- note di credito no, vedi la migration 519 applicata prima di questa: una nota
-- non si paga, si scala), tutte dello stesso
-- fornitore, almeno una e' una fattura, la somma fa l'importo dell'effetto al
-- centesimo, la riga non e' gia' confermata e nessuna rata e' gia' dentro un'altra
-- riga di distinta.
--
-- Rollback: NZ_ONLY_20261202_518_distinta_cinque_effetti_composti_ROLLBACK.sql
-- =============================================================================

BEGIN;

CREATE TABLE public._bkp_distinta_518_20261202 AS
SELECT p.* FROM public.payables p
 WHERE p.supplier_vat IN ('02206840395','03507621211','09215381212','03612621213','05363951210');
ALTER TABLE public._bkp_distinta_518_20261202 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_distinta_518_20261202 FROM anon, authenticated;

DO $$
DECLARE
  v_distinta CONSTANT uuid := '7d739331-f9ba-4849-aed0-b62505b9fcc5';
  v_company  uuid;
  v_bank     uuid;
  v_line     record;
  r          record;
  v_cnt int;  v_sum numeric;  v_bad int;  v_pos int;  v_sup int;
  v_first uuid;  v_pid uuid;  v_gross numeric;  v_fatti int := 0;
BEGIN
  SELECT d.company_id, d.bank_account_id INTO v_company, v_bank
    FROM public.riba_distinte d WHERE d.id = v_distinta;
  IF v_company IS NULL THEN
    RAISE EXCEPTION '518: distinta 139611727 non trovata, fermarsi';
  END IF;

  FOR r IN
    -- TANESINI: le 21 fatture del 30/11 e la meta' della nota 5/326
    SELECT 2 AS row_no, array_agg(p.id) AS ids FROM public.payables p
      WHERE p.supplier_vat = '02206840395' AND p.due_date = DATE '2026-11-30'
        AND COALESCE(p.status::text,'') <> 'annullato' AND p.bank_transaction_id IS NULL
    UNION ALL
    -- S.B.A.: le due rate che il fornitore cita, meno la meta' della nota 142
    SELECT 3, array_agg(p.id) FROM public.payables p
      WHERE p.supplier_vat = '03507621211'
        AND ((p.invoice_number = '872FV2026' AND p.installment_number = 2)
          OR (p.invoice_number = '890FV2026' AND p.installment_number = 1)
          OR (p.invoice_number = '142NC2026' AND p.installment_number = 2))
        AND COALESCE(p.status::text,'') <> 'annullato' AND p.bank_transaction_id IS NULL
    UNION ALL
    -- MIAN: le 16 fatture del 30/11, la rata 2 della nota 151 e la rata 1 della 171
    SELECT 5, array_agg(p.id) FROM public.payables p
      WHERE p.supplier_vat = '09215381212' AND p.due_date = DATE '2026-11-30'
        AND COALESCE(p.status::text,'') <> 'annullato' AND p.bank_transaction_id IS NULL
    UNION ALL
    -- GRUPPO FB: la sola rata 1 della 5828, gia' al netto delle sette note (516)
    SELECT 14, array_agg(p.id) FROM public.payables p
      WHERE p.supplier_vat = '03612621213' AND p.invoice_number = '5828'
        AND p.installment_number = 1
        AND COALESCE(p.status::text,'') <> 'annullato' AND p.bank_transaction_id IS NULL
    UNION ALL
    -- SHINE: le 8 rate del 30/11 e le due note 151/26 e 152/26
    SELECT 17, array_agg(p.id) FROM public.payables p
      WHERE p.supplier_vat = '05363951210' AND p.due_date = DATE '2026-11-30'
        AND COALESCE(p.status::text,'') <> 'annullato' AND p.bank_transaction_id IS NULL
  LOOP
    SELECT * INTO v_line FROM public.riba_distinta_lines
     WHERE distinta_id = v_distinta AND row_no = r.row_no AND company_id = v_company;
    IF NOT FOUND THEN
      RAISE EXCEPTION '518: riga % della distinta non trovata, fermarsi', r.row_no;
    END IF;
    IF v_line.match_status = 'confirmed' THEN
      RAISE EXCEPTION '518: la riga % e'' gia'' confermata, fermarsi', r.row_no;
    END IF;
    IF r.ids IS NULL OR array_length(r.ids, 1) IS NULL THEN
      RAISE EXCEPTION '518: nessuna rata trovata per la riga %, fermarsi', r.row_no;
    END IF;

    SELECT count(*), COALESCE(sum(p.gross_amount), 0),
           count(*) FILTER (WHERE p.gross_amount > 0 AND NOT public.fn_payable_is_riba(p.id)),
           count(*) FILTER (WHERE p.gross_amount > 0),
           count(DISTINCT p.supplier_id)
      INTO v_cnt, v_sum, v_bad, v_pos, v_sup
      FROM public.payables p WHERE p.id = ANY (r.ids) AND p.company_id = v_company;

    IF v_cnt <> array_length(r.ids, 1) THEN
      RAISE EXCEPTION '518: riga %, scadenze di un''altra azienda, fermarsi', r.row_no;
    END IF;
    IF v_bad > 0 THEN
      RAISE EXCEPTION '518: riga %, % scadenze non sono a ricevuta bancaria, fermarsi', r.row_no, v_bad;
    END IF;
    IF v_pos = 0 THEN
      RAISE EXCEPTION '518: riga %, serve almeno una fattura, fermarsi', r.row_no;
    END IF;
    IF v_sup > 1 THEN
      RAISE EXCEPTION '518: riga %, le scadenze sono di fornitori diversi, fermarsi', r.row_no;
    END IF;
    IF round(v_sum * 100)::bigint <> round(v_line.raw_amount * 100)::bigint THEN
      RAISE EXCEPTION '518: riga %, le rate fanno % e l''effetto e'' %, fermarsi',
        r.row_no, v_sum, v_line.raw_amount;
    END IF;
    IF EXISTS (SELECT 1 FROM public.riba_distinta_lines rl
                WHERE rl.id <> v_line.id AND rl.matched_payable_ids && r.ids) THEN
      RAISE EXCEPTION '518: riga %, una rata e'' gia'' dentro un altro effetto, fermarsi', r.row_no;
    END IF;

    SELECT p.id INTO v_first FROM public.payables p
     WHERE p.id = ANY (r.ids) AND p.gross_amount > 0
     ORDER BY p.gross_amount DESC LIMIT 1;

    FOREACH v_pid IN ARRAY r.ids LOOP
      SELECT p.gross_amount INTO v_gross FROM public.payables p WHERE p.id = v_pid;
      IF v_gross > 0 THEN
        UPDATE public.payables p
           SET amount_paid = p.gross_amount,
               payment_date = COALESCE(p.payment_date, v_line.raw_due_date, p.due_date),
               is_provisional_paid = false,
               payment_bank_account_id = COALESCE(p.payment_bank_account_id, v_bank)
         WHERE p.id = v_pid AND p.bank_transaction_id IS NULL;
        INSERT INTO public.payable_actions (payable_id, action_type, amount, note, performed_at)
        VALUES (v_pid, 'conferma_distinta_riba', v_gross,
                'Confermata da distinta RiBa (migration 518 del 02/12/2026, richiesta di Patrizio)', now());
      ELSE
        UPDATE public.payables
           SET closed_manually = true,
               payment_date = COALESCE(v_line.raw_due_date, CURRENT_DATE),
               manual_close_reason = 'Compensata nella distinta RiBa'
         WHERE id = v_pid;
        INSERT INTO public.payable_credit_note_links
          (company_id, payable_id, credit_note_payable_id, amount, status, created_by, applied_at)
        VALUES (v_company, v_first, v_pid, abs(v_gross), 'applied', NULL, now())
        ON CONFLICT (payable_id, credit_note_payable_id)
          DO UPDATE SET status = 'applied', amount = abs(v_gross), applied_at = now();
        INSERT INTO public.payable_actions (payable_id, action_type, amount, note, performed_at)
        VALUES (v_pid, 'abbinamento_nc_riba', abs(v_gross),
                'Nota di credito compensata nella distinta RiBa (migration 518 del 02/12/2026)', now());
      END IF;
    END LOOP;

    UPDATE public.riba_distinta_lines
       SET matched_payable_ids = r.ids, matched_payable_id = v_first, match_status = 'confirmed'
     WHERE id = v_line.id;

    v_fatti := v_fatti + 1;
    RAISE NOTICE '518: riga % composta con % rate per %', r.row_no, v_cnt, v_sum;
  END LOOP;

  IF v_fatti <> 5 THEN
    RAISE EXCEPTION '518: composti % effetti invece di 5, annullo', v_fatti;
  END IF;
END $$;

COMMIT;

-- =============================================================================
-- VERIFICA
--   SELECT row_no, raw_supplier, raw_amount, match_status,
--          array_length(matched_payable_ids, 1) AS rate
--     FROM public.riba_distinta_lines
--    WHERE distinta_id = '7d739331-f9ba-4849-aed0-b62505b9fcc5'
--    ORDER BY row_no;
--   Nessuna riga `unmatched`: tutte e 32 confermate o abbinate.
-- =============================================================================

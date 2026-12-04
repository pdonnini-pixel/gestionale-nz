-- =============================================================================
-- Le note di credito gia' importate riprendono le rate del loro documento
-- Applicata su NZ e Zago il 04/12/2026. Viene dopo la 538, che toglie la causa.
-- Solo UPDATE e INSERT. Backup in public._bkp_note_credito_rate_20261204.
-- =============================================================================
--
-- NUMERO DEL FILE E NUMERO APPLICATO. Questo file si chiama 538, ma sui tenant la
-- migration risulta registrata come **20261204_528**: quando l'ho applicata l'ultimo
-- numero su main era il 526, e nel frattempo sono entrate altre PR che hanno preso
-- 527, 528 e 529. Il testo SQL non cambia, quindi i database restano come sono: si
-- rinumera solo il file, per non avere due migration diverse con lo stesso numero
-- (rilievo del revisore del database, 04/12/2026). Dove il testo dentro la funzione
-- e dentro le note delle scadenze dice «migration 528», resta cosi': e' quello che
-- e' stato scritto davvero sui dati.
--
--
-- IL CASO. Fino alla 527 il trigger che crea le scadenze dalle fatture dello SDI
-- registrava ogni nota di credito come **una riga sola**, buttando il piano rate
-- scritto nel documento. Questa migration recupera quelle gia' importate.
--
-- COSA FA. Per ogni nota di credito che oggi ha **una sola scadenza** e il cui
-- documento ne dichiara **due o piu'** che sommano al totale (stessa tolleranza
-- della 527), riscrive la rata 1 con il primo importo e la prima data del
-- documento e crea le altre. L'ultima assorbe i centesimi: la somma resta identica
-- al totale della nota, quindi il credito verso il fornitore non cambia mai.
--
-- NON TOCCA una nota che abbia un impegno qualsiasi: un movimento bancario, una
-- chiusura a mano, un importo gia' consumato (`amount_paid`), un posto dentro una
-- riga di distinta o un collegamento di compensazione. Su NZ, il 04/12, questo
-- lascia fuori le tre note TANESINI 5/34, 5/7 e 5/73: sono di aprile-giugno, gia'
-- chiuse e gia' consumate a meta'. Toccarle riscriverebbe una storia finita.
--
-- MISURA del 04/12 su NZ (note degli ultimi 12 mesi): 5 note dichiarano piu' di
-- una rata; una (5/326) era gia' stata divisa a mano il 02/12, tre sono chiuse e
-- restano fuori, **una sola viene corretta qui**: TANESINI 5/471 del 20/11, 75,64,
-- che il documento mette in due rate da 37,82 al 31/01/2027 e al 28/02/2027.
--
-- GUARDIE: si ferma se dopo il lavoro una nota non somma piu' al suo totale.
-- Se non trova niente da correggere non fa niente e lo dice: su un tenant senza
-- note da recuperare e' un passaggio a vuoto, non un errore.
--
-- Rollback: 20261204_538_note_credito_gia_prese_a_rata_unica_ROLLBACK.sql
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public._bkp_note_credito_rate_20261204 AS
SELECT p.* FROM public.payables p WHERE false;
ALTER TABLE public._bkp_note_credito_rate_20261204 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_note_credito_rate_20261204 FROM anon, authenticated;

DO $$
DECLARE
  r        record;
  v_cols   text;  v_vals text;  v_new uuid;
  v_tot    numeric;  v_fatte int := 0;  v_rate int := 0;
  i        int;
BEGIN
  FOR r IN
    SELECT p.id AS payable_id, p.invoice_number, p.supplier_name, p.gross_amount,
           e.id AS inv_id,
           (SELECT count(*) FROM public.fn_parse_invoice_payments(e.xml_content) q
             WHERE q.due_date IS NOT NULL AND q.amount IS NOT NULL) AS n,
           (SELECT array_agg(q.due_date ORDER BY q.installment) FROM public.fn_parse_invoice_payments(e.xml_content) q
             WHERE q.due_date IS NOT NULL AND q.amount IS NOT NULL) AS dues,
           (SELECT array_agg(q.amount ORDER BY q.installment) FROM public.fn_parse_invoice_payments(e.xml_content) q
             WHERE q.due_date IS NOT NULL AND q.amount IS NOT NULL) AS amts,
           (SELECT coalesce(sum(q.amount), 0) FROM public.fn_parse_invoice_payments(e.xml_content) q
             WHERE q.due_date IS NOT NULL AND q.amount IS NOT NULL) AS somma
      FROM public.electronic_invoices e
      JOIN public.payables p ON p.electronic_invoice_id = e.id
     WHERE e.tipo_documento IN ('TD04','TD08')
       AND e.xml_content IS NOT NULL
       AND p.gross_amount < 0
       AND coalesce(p.status::text, '') <> 'annullato'
       AND coalesce(p.amount_paid, 0) = 0
       AND coalesce(p.closed_manually, false) = false
       AND p.bank_transaction_id IS NULL
       AND NOT EXISTS (SELECT 1 FROM public.riba_distinta_lines rl WHERE p.id = ANY (rl.matched_payable_ids))
       AND NOT EXISTS (SELECT 1 FROM public.payable_credit_note_links cl
                        WHERE cl.credit_note_payable_id = p.id AND cl.status = 'applied')
       AND (SELECT count(*) FROM public.payables p2 WHERE p2.electronic_invoice_id = e.id
             AND coalesce(p2.status::text,'') <> 'annullato') = 1
  LOOP
    CONTINUE WHEN r.n < 2;
    CONTINUE WHEN abs(r.somma - abs(r.gross_amount)) > greatest(0.05, abs(r.gross_amount) * 0.001);

    INSERT INTO public._bkp_note_credito_rate_20261204
    SELECT * FROM public.payables WHERE id = r.payable_id;

    -- l'ultima rata assorbe i centesimi
    r.amts[r.n] := round(abs(r.gross_amount)
                         - (SELECT coalesce(sum(a), 0) FROM unnest(r.amts[1:r.n-1]) a), 2);

    UPDATE public.payables
       SET gross_amount = -abs(r.amts[1]),
           net_amount = CASE WHEN gross_amount <> 0
                             THEN round(net_amount * abs(r.amts[1]) / abs(gross_amount), 2) ELSE net_amount END,
           vat_amount = CASE WHEN gross_amount <> 0
                             THEN round(vat_amount * abs(r.amts[1]) / abs(gross_amount), 2) ELSE vat_amount END,
           amount_remaining = -abs(r.amts[1]),
           due_date = r.dues[1],
           original_due_date = coalesce(original_due_date, r.dues[1]),
           installment_number = 1,
           installment_total = r.n,
           notes = coalesce(notes || ' | ', '')
                   || '04/12/2026: rate riprese dal documento (migration 528), erano state perse all''arrivo.',
           updated_at = now()
     WHERE id = r.payable_id;

    FOR i IN 2..r.n LOOP
      SELECT string_agg(quote_ident(c.column_name), ', ' ORDER BY c.ordinal_position),
             string_agg(CASE c.column_name
                 WHEN 'installment_number' THEN i::text
                 WHEN 'installment_total'  THEN r.n::text
                 WHEN 'gross_amount'       THEN quote_literal(-abs(r.amts[i]))
                 WHEN 'net_amount'         THEN 'round(net_amount * ' || quote_literal(abs(r.amts[i])) || ' / nullif(abs(gross_amount),0), 2)'
                 WHEN 'vat_amount'         THEN 'round(vat_amount * ' || quote_literal(abs(r.amts[i])) || ' / nullif(abs(gross_amount),0), 2)'
                 WHEN 'amount_remaining'   THEN quote_literal(-abs(r.amts[i]))
                 WHEN 'amount_paid'        THEN '0'
                 WHEN 'due_date'           THEN quote_literal(r.dues[i])
                 WHEN 'original_due_date'  THEN quote_literal(r.dues[i])
                 WHEN 'acube_uuid'         THEN 'NULL'
                 WHEN 'payment_date'       THEN 'NULL'
                 WHEN 'bank_transaction_id' THEN 'NULL'
                 WHEN 'is_provisional_paid' THEN 'false'
                 WHEN 'provisional_paid_at' THEN 'NULL'
                 WHEN 'closed_manually'    THEN 'false'
                 WHEN 'manual_close_reason' THEN 'NULL'
                 WHEN 'notes'              THEN quote_literal(
                       '04/12/2026: rata ' || i || ' di ' || r.n || ', ripresa dal documento (migration 528).')
                 WHEN 'created_at'         THEN 'now()'
                 WHEN 'updated_at'         THEN 'now()'
                 ELSE quote_ident(c.column_name) END, ', ' ORDER BY c.ordinal_position)
        INTO v_cols, v_vals
        FROM information_schema.columns c
       WHERE c.table_schema = 'public' AND c.table_name = 'payables'
         AND c.column_name NOT IN ('id', 'cash_movement_id');

      EXECUTE format('INSERT INTO public.payables (%s) SELECT %s FROM public._bkp_note_credito_rate_20261204 WHERE id = $1 RETURNING id',
                     v_cols, v_vals) INTO v_new USING r.payable_id;
      IF v_new IS NULL THEN
        RAISE EXCEPTION '528: la rata % di % non e'' stata creata, annullo', i, r.invoice_number;
      END IF;
      v_rate := v_rate + 1;
    END LOOP;

    SELECT round(sum(p.gross_amount), 2) INTO v_tot
      FROM public.payables p
     WHERE p.electronic_invoice_id = r.inv_id AND coalesce(p.status::text,'') <> 'annullato';
    IF v_tot <> round(r.gross_amount, 2) THEN
      RAISE EXCEPTION '528: dopo la divisione % somma % invece di %, annullo',
        r.invoice_number, v_tot, r.gross_amount;
    END IF;

    v_fatte := v_fatte + 1;
    RAISE NOTICE '528: % (%) divisa in % rate', r.invoice_number, r.supplier_name, r.n;
  END LOOP;

  IF v_fatte = 0 THEN
    RAISE NOTICE '528: nessuna nota da recuperare su questo tenant';
  ELSE
    RAISE NOTICE '528: % note riprese, % rate nuove', v_fatte, v_rate;
  END IF;
END $$;

COMMIT;

-- =============================================================================
-- VERIFICA
--   SELECT p.invoice_number, p.installment_number, p.installment_total, p.due_date, p.gross_amount
--     FROM public.payables p
--    WHERE p.id IN (SELECT id FROM public._bkp_note_credito_rate_20261204)
--       OR p.invoice_number IN (SELECT invoice_number FROM public._bkp_note_credito_rate_20261204)
--    ORDER BY p.invoice_number, p.installment_number;
-- =============================================================================

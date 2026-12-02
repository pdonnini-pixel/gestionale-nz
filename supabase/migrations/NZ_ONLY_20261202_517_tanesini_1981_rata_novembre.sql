-- =============================================================================
-- NZ_ONLY — TANESINI: la rata di novembre della 8/1981 vale 247,66, non 267,79
-- Applicata su NZ il 02/12/2026 via MCP. Dati NZ-specifici: non si replica.
-- Un UPDATE e un INSERT. Backup gia' fatto dalla 515:
-- public._bkp_tanesini_nc326_20261202.
-- =============================================================================
--
-- IL CASO. Dopo la 515 (nota 5/326 divisa a meta') all'effetto del 30/11 da
-- 6.561,77 € restavano 20,13 € di troppo, tutti sulla fattura 8/1981.
--
-- Lo scadenzario TANESINI del 30/11 mette la 8/1981 a **247,66 €**. E non e' un
-- caso isolato: anche l'effetto del 31/10 della distinta precedente valeva
-- 1.854,40 €, cioe' 247,66 per la 8/1981 piu' 267,79 per le altre sei fatture
-- gemelle. Il fornitore incassa quindi 247,66 € per volta su questa fattura, due
-- volte, mentre noi l'avevamo divisa in due rate uguali da 267,79 €.
--
-- La fattura elettronica dice 535,58 € (439,00 + 96,58 di IVA), e questo non si
-- tocca. Quello che cambia e' COME si divide:
--
--   rata 1   31/10/2026   267,79   resta com'e': ha il movimento della banca
--                                   (247,66 incassati) ed e' dentro la distinta
--                                   di ottobre, quindi non si tocca. Restano
--                                   aperti 20,13 €.
--   rata 2   30/11/2026   247,66   era 267,79: scende di 20,13
--   rata 3   31/12/2026    20,13   NUOVA, da pagare
--   ------------------------------
--            totale       535,58   come la fattura elettronica
--
-- Cosi' l'effetto del 30/11 torna al centesimo:
--   21 rate 6.583,73 - mezza nota 5/326 21,96 = 6.561,77.
--
-- I 20,13 della rata 1 e i 20,13 della rata 3 fanno 40,26 €: e' quello che
-- TANESINI non ci sta chiedendo con le RiBa (incassa 495,32 su 535,58). Il debito
-- NON si cancella: resta aperto e visibile finche' non arriva un documento che lo
-- spiega (una nota di credito, un accordo). Da chiedere al fornitore.
--
-- GUARDIE: si ferma se la rata 2 non vale 267,79, se ha un movimento bancario, una
-- chiusura a mano o e' dentro una riga di distinta, se la nuova divisione non
-- somma a 535,58 o se il debito verso TANESINI cambia.
--
-- Rollback: NZ_ONLY_20261202_517_tanesini_1981_rata_novembre_ROLLBACK.sql
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_vat  CONSTANT text := '02206840395';
  v_id   uuid;
  v_prima numeric;  v_dopo numeric;  v_tot numeric;
  v_cols text;  v_vals text;  v_new uuid;
BEGIN
  SELECT round(sum(p.gross_amount), 2) INTO v_prima
    FROM public.payables p
   WHERE p.supplier_vat = v_vat AND COALESCE(p.status::text, '') <> 'annullato';

  SELECT p.id INTO v_id
    FROM public.payables p
   WHERE p.supplier_vat = v_vat AND p.invoice_number = '8/1981'
     AND p.installment_number = 2
     AND COALESCE(p.status::text, '') <> 'annullato'
     AND round(p.gross_amount, 2) = 267.79
     AND p.bank_transaction_id IS NULL
     AND COALESCE(p.closed_manually, false) = false
     AND NOT EXISTS (SELECT 1 FROM public.riba_distinta_lines rl
                      WHERE p.id = ANY (rl.matched_payable_ids));
  IF v_id IS NULL THEN
    RAISE EXCEPTION '517: la rata 2 della 8/1981 non e'' libera da 267,79, fermarsi e guardarla';
  END IF;

  UPDATE public.payables
     SET gross_amount = 247.66, net_amount = 203.00, vat_amount = 44.66,
         amount_paid = CASE WHEN amount_paid > 0 THEN 247.66 ELSE amount_paid END,
         amount_remaining = CASE WHEN amount_paid > 0 THEN 0 ELSE 247.66 END,
         installment_total = 3,
         notes = COALESCE(notes || ' | ', '')
                 || '02/12/2026: rata portata a 247,66, come TANESINI la incassa negli effetti '
                 || 'di ottobre e novembre (scadenzario del fornitore). I 20,13 di differenza '
                 || 'vanno sulla rata 3.',
         updated_at = now()
   WHERE id = v_id;

  UPDATE public.payables
     SET installment_total = 3, updated_at = now()
   WHERE supplier_vat = v_vat AND invoice_number = '8/1981' AND installment_number = 1;

  SELECT string_agg(quote_ident(c.column_name), ', ' ORDER BY c.ordinal_position),
         string_agg(CASE c.column_name
             WHEN 'installment_number' THEN '3'
             WHEN 'installment_total'  THEN '3'
             WHEN 'gross_amount'       THEN '20.13'
             WHEN 'net_amount'         THEN '16.50'
             WHEN 'vat_amount'         THEN '3.63'
             WHEN 'due_date'           THEN quote_literal(DATE '2026-12-31')
             WHEN 'original_due_date'  THEN quote_literal(DATE '2026-12-31')
             WHEN 'status'             THEN quote_literal('da_pagare')
             WHEN 'acube_uuid'         THEN 'NULL'
             WHEN 'amount_paid'        THEN '0'
             WHEN 'amount_remaining'   THEN '20.13'
             WHEN 'payment_date'       THEN 'NULL'
             WHEN 'bank_transaction_id' THEN 'NULL'
             WHEN 'is_provisional_paid' THEN 'false'
             WHEN 'provisional_paid_at' THEN 'NULL'
             WHEN 'notes'              THEN quote_literal(
                   '02/12/2026: resto della fattura 8/1981. TANESINI ne incassa 247,66 per '
                   || 'effetto, due volte: questi 20,13, con i 20,13 ancora aperti sulla rata di '
                   || 'ottobre, sono i 40,26 che il fornitore non ha messo in RiBa. Da chiarire.')
             WHEN 'created_at'         THEN 'now()'
             WHEN 'updated_at'         THEN 'now()'
             ELSE quote_ident(c.column_name) END, ', ' ORDER BY c.ordinal_position)
    INTO v_cols, v_vals
    FROM information_schema.columns c
   WHERE c.table_schema = 'public' AND c.table_name = 'payables'
     AND c.column_name NOT IN ('id', 'cash_movement_id');

  EXECUTE format('INSERT INTO public.payables (%s) SELECT %s FROM public.payables WHERE id = $1 RETURNING id',
                 v_cols, v_vals) INTO v_new USING v_id;
  IF v_new IS NULL THEN
    RAISE EXCEPTION '517: la rata 3 non e'' stata creata, annullo';
  END IF;

  SELECT round(sum(p.gross_amount), 2) INTO v_tot
    FROM public.payables p
   WHERE p.supplier_vat = v_vat AND p.invoice_number = '8/1981'
     AND COALESCE(p.status::text, '') <> 'annullato';
  IF v_tot <> 535.58 THEN
    RAISE EXCEPTION '517: la fattura 8/1981 somma % invece di 535,58, annullo', v_tot;
  END IF;

  SELECT round(sum(p.gross_amount), 2) INTO v_dopo
    FROM public.payables p
   WHERE p.supplier_vat = v_vat AND COALESCE(p.status::text, '') <> 'annullato';
  IF v_prima <> v_dopo THEN
    RAISE EXCEPTION '517: il debito verso TANESINI e'' passato da % a %, annullo tutto', v_prima, v_dopo;
  END IF;

  RAISE NOTICE '517: 8/1981 divisa in 267,79 + 247,66 + 20,13, debito invariato a %', v_dopo;
END $$;

COMMIT;

-- =============================================================================
-- VERIFICA
--   SELECT installment_number, due_date, gross_amount, status FROM public.payables
--    WHERE supplier_vat = '02206840395' AND invoice_number = '8/1981'
--    ORDER BY installment_number;   -- 267,79 / 247,66 / 20,13
--
--   L'effetto del 30/11: 21 rate per 6.583,73 meno 21,96 = 6.561,77.
-- =============================================================================

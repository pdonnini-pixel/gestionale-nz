-- =============================================================================
-- NZ_ONLY — TANESINI: la nota di credito 5/326 divisa a meta'
-- Applicata su NZ il 02/12/2026 via MCP. Dati NZ-specifici: non si replica.
-- Solo UPDATE + un INSERT. Backup in public._bkp_tanesini_nc326_20261202.
-- =============================================================================
--
-- IL CASO. Lo scadenzario TANESINI del 30/11/2026 (arrivato via Sabrina il 02/12)
-- elenca l'effetto da 6.561,77 €: ventuno fatture per 6.583,73 € meno la nota
-- 5/326 per **21,96 €**. Da noi la nota e' una rata unica da 43,92 €: il fornitore
-- ne scala la meta' su questo effetto, come S.B.A. con la nota 142 (migration 509).
--
-- Con la sola meta' della nota l'effetto NON torna ancora: restano 20,13 € di
-- troppo, tutti sulla fattura 8/1981, che il fornitore mette a 247,66 € mentre da
-- noi la rata di novembre vale 267,79 €. Quei 20,13 li sistema la **migration
-- 517**, che divide la 8/1981 come la incassa il fornitore; la rata di ottobre non
-- si tocca, perche' ha gia' il movimento della banca. Senza la 517 la composizione
-- si fermerebbe con IMPORTO_NON_QUADRA: `rpc_confirm_riba_distinta_line` pretende
-- la quadratura al centesimo e non ha nessuna tolleranza.
--
-- COSA FA. La rata unica diventa la rata 1 di 2 con -21,96 € e nasce la rata 2 con
-- l'altra meta'. Le meta' sono esatte: 43,92 / 2 = 21,96, 36,00 / 2 = 18,00,
-- 7,92 / 2 = 3,96. La rata 1 resta al 30/11/2026 (il giorno dell'effetto), la rata
-- 2 va al 31/12/2026, quando TANESINI incassa le rate successive.
--
-- GUARDIE: si ferma se la nota non e' una rata unica libera, se non vale -43,92,
-- se le meta' non sono esatte o se il debito verso TANESINI cambia.
--
-- DOPO: applicata anche la 517, l'effetto si compone sulla riga 2 della distinta
-- 139611727 con le ventuno rate e la rata 1 di questa nota: 6.583,73 - 21,96 =
-- 6.561,77.
--
-- Rollback: NZ_ONLY_20261202_515_tanesini_nota_326_a_meta_ROLLBACK.sql
-- =============================================================================

BEGIN;

CREATE TABLE public._bkp_tanesini_nc326_20261202 AS
SELECT p.* FROM public.payables p WHERE p.supplier_vat = '02206840395';
ALTER TABLE public._bkp_tanesini_nc326_20261202 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_tanesini_nc326_20261202 FROM anon, authenticated;

DO $$
DECLARE
  v_id    uuid;
  v_g numeric;  v_n numeric;  v_v numeric;
  v_mg numeric; v_mn numeric; v_mv numeric;
  v_prima numeric; v_dopo numeric;
  v_cols text;  v_vals text;  v_new uuid;
BEGIN
  SELECT round(sum(p.gross_amount), 2) INTO v_prima
    FROM public.payables p
   WHERE p.supplier_vat = '02206840395' AND COALESCE(p.status::text, '') <> 'annullato';

  SELECT p.id, p.gross_amount, p.net_amount, p.vat_amount
    INTO v_id, v_g, v_n, v_v
    FROM public.payables p
   WHERE p.supplier_vat = '02206840395'
     AND p.invoice_number = '5/326'
     AND COALESCE(p.status::text, '') <> 'annullato'
     AND p.installment_total = 1 AND p.installment_number = 1
     AND p.bank_transaction_id IS NULL
     AND COALESCE(p.closed_manually, false) = false
     AND NOT EXISTS (SELECT 1 FROM public.riba_distinta_lines rl
                      WHERE p.id = ANY (rl.matched_payable_ids));
  IF v_id IS NULL THEN
    RAISE EXCEPTION '515: la nota 5/326 non e'' una rata unica libera, fermarsi e guardarla';
  END IF;
  IF round(v_g, 2) <> -43.92 THEN
    RAISE EXCEPTION '515: la nota 5/326 vale % invece di -43,92, fermarsi', v_g;
  END IF;

  v_mg := round(v_g / 2, 2);
  v_mn := round(v_n / 2, 2);
  v_mv := v_mg - v_mn;
  IF v_mg * 2 <> v_g OR v_mn * 2 <> v_n OR v_mv * 2 <> v_v THEN
    RAISE EXCEPTION '515: la nota non si divide in due meta'' esatte (% % %), fermarsi', v_g, v_n, v_v;
  END IF;

  UPDATE public.payables
     SET gross_amount = v_mg, net_amount = v_mn, vat_amount = v_mv,
         installment_number = 1, installment_total = 2,
         notes = COALESCE(notes || ' | ', '')
                 || '02/12/2026: nota divisa a meta'' (' || abs(v_mg) || ' €), perche'' TANESINI '
                 || 'ne ha scalata la meta'' sull''effetto del 30/11 (scadenzario del fornitore).',
         updated_at = now()
   WHERE id = v_id;

  SELECT string_agg(quote_ident(c.column_name), ', ' ORDER BY c.ordinal_position),
         string_agg(CASE c.column_name
             WHEN 'installment_number' THEN '2'
             WHEN 'installment_total'  THEN '2'
             WHEN 'gross_amount'       THEN quote_literal(v_mg)
             WHEN 'net_amount'         THEN quote_literal(v_mn)
             WHEN 'vat_amount'         THEN quote_literal(v_mv)
             WHEN 'due_date'           THEN quote_literal(DATE '2026-12-31')
             WHEN 'original_due_date'  THEN quote_literal(DATE '2026-12-31')
             WHEN 'acube_uuid'         THEN 'NULL'
             WHEN 'amount_paid'        THEN '0'
             WHEN 'payment_date'       THEN 'NULL'
             WHEN 'bank_transaction_id' THEN 'NULL'
             WHEN 'is_provisional_paid' THEN 'false'
             WHEN 'provisional_paid_at' THEN 'NULL'
             WHEN 'notes'              THEN quote_literal(
                   '02/12/2026: seconda meta'' della nota 5/326, da scalare su un effetto successivo.')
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
    RAISE EXCEPTION '515: la seconda meta'' non e'' stata creata, annullo';
  END IF;

  SELECT round(sum(p.gross_amount), 2) INTO v_dopo
    FROM public.payables p
   WHERE p.supplier_vat = '02206840395' AND COALESCE(p.status::text, '') <> 'annullato';
  IF v_prima <> v_dopo THEN
    RAISE EXCEPTION '515: il debito verso TANESINI e'' passato da % a %, annullo tutto', v_prima, v_dopo;
  END IF;

  RAISE NOTICE '515: nota 5/326 divisa in due da % €, debito invariato a %', v_mg, v_dopo;
END $$;

COMMIT;

-- =============================================================================
-- VERIFICA
--   SELECT invoice_number, installment_number, due_date, gross_amount FROM public.payables
--    WHERE supplier_vat = '02206840395' AND invoice_number = '5/326'
--      AND COALESCE(status::text,'') <> 'annullato' ORDER BY installment_number;
--   Due righe da -21,96: 30/11/2026 e 31/12/2026.
--   Subito dopo questa migration l'effetto fa 6.603,86 - 21,96 = 6.581,90 contro
--   6.561,77: i 20,13 che restano li toglie la 517.
-- =============================================================================

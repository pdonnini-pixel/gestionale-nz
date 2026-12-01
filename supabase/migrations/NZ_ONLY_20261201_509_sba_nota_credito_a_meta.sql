-- =============================================================================
-- NZ_ONLY — S.B.A.: la nota di credito 142 divisa a metà, come le fatture
-- Applicata su NZ il 01/12/2026 via MCP. Dati NZ-specifici: non si replica.
-- Solo UPDATE + un INSERT. Backup in public._bkp_sba_nc142_20261201.
-- =============================================================================
--
-- IL CASO. Patrizio, 01/12/2026: «c funziona così», cioè confermato che S.B.A.
-- spalma una nota di credito su più effetti. L'effetto da 16.679,35 € della
-- distinta 139611727 («872FV-890FV-142NC») torna esatto solo prendendo:
--
--   872FV2026 rata 2   10.591,55
--   890FV2026 rata 1    6.334,85
--   142NC2026 METÀ       -247,05
--   -------------------------------
--                      16.679,35   = l'effetto, al centesimo
--
-- La nota di credito vale 494,10 € e il fornitore ne ha scalata la metà su questo
-- effetto; l'altra metà resta per il prossimo. Nel gestionale la nota era una riga
-- unica, quindi l'effetto non si poteva comporre: la differenza di 247,05 è
-- esattamente metà di 494,10, ed è il motivo per cui il motore diceva «mancano
-- 247,05». Stesso trattamento che il 30/11 abbiamo dato alla fattura 1128 di
-- S.B.A. con la migration 488, e per lo stesso motivo.
--
-- COSA FA. La rata unica della nota diventa la rata 1 di 2 con metà importo, e
-- nasce la rata 2 con l'altra metà. Le metà sono esatte, senza centesimi da
-- recuperare: 494,10 / 2 = 247,05, 405,00 / 2 = 202,50, 89,10 / 2 = 44,55.
-- La scadenza resta quella della nota (07/09/2026) su entrambe: la nota non ha un
-- piano di pagamento suo, serve solo a scalare.
--
-- L'INSERT scrive i valori DENTRO la SELECT, non con un UPDATE dopo: gli indici
-- unici di `payables` (azienda + fornitore + numero + rata, e azienda + fattura
-- elettronica + rata) rifiutano una copia con lo stesso numero di rata. È la
-- stessa tecnica della 488. `acube_uuid` resta sulla rata 1 e la rata 2 nasce
-- senza, perché l'identificativo A-Cube è uno per documento.
--
-- GUARDIE: si ferma se la nota non è una rata unica, se è già stata divisa, se ha
-- un movimento bancario o una chiusura a mano, se è agganciata a una riga di
-- distinta, o se il debito verso S.B.A. cambia di un centesimo.
--
-- DOPO: l'effetto si compone con `rpc_confirm_riba_distinta_line` sulla riga 3
-- della distinta, con le tre rate qui sopra.
--
-- Rollback: NZ_ONLY_20261201_509_sba_nota_credito_a_meta_ROLLBACK.sql
-- =============================================================================

BEGIN;

CREATE TABLE public._bkp_sba_nc142_20261201 AS
SELECT p.* FROM public.payables p
  JOIN public.suppliers s ON s.id = p.supplier_id
 WHERE s.vat_number = '03507621211';
ALTER TABLE public._bkp_sba_nc142_20261201 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_sba_nc142_20261201 FROM anon, authenticated;

DO $$
DECLARE
  v_id      uuid;
  v_gross   numeric;
  v_net     numeric;
  v_vat     numeric;
  v_meta_g  numeric;
  v_meta_n  numeric;
  v_meta_v  numeric;
  v_prima   numeric;
  v_dopo    numeric;
  v_cols    text;
  v_vals    text;
  v_new     uuid;
BEGIN
  SELECT round(sum(p.gross_amount), 2) INTO v_prima
    FROM public.payables p JOIN public.suppliers s ON s.id = p.supplier_id
   WHERE s.vat_number = '03507621211' AND COALESCE(p.status::text, '') <> 'annullato';

  SELECT p.id, p.gross_amount, p.net_amount, p.vat_amount
    INTO v_id, v_gross, v_net, v_vat
    FROM public.payables p JOIN public.suppliers s ON s.id = p.supplier_id
   WHERE s.vat_number = '03507621211'
     AND p.invoice_number = '142NC2026'
     AND COALESCE(p.status::text, '') <> 'annullato'
     AND p.installment_total = 1
     AND p.installment_number = 1
     AND p.bank_transaction_id IS NULL
     AND COALESCE(p.closed_manually, false) = false
     AND NOT EXISTS (SELECT 1 FROM public.riba_distinta_lines rl
                      WHERE p.id = ANY (rl.matched_payable_ids));
  IF v_id IS NULL THEN
    RAISE EXCEPTION '509: la nota 142NC2026 non e'' una rata unica libera, fermarsi e guardarla';
  END IF;
  IF round(v_gross, 2) <> -494.10 THEN
    RAISE EXCEPTION '509: la nota vale % invece di -494,10, fermarsi', v_gross;
  END IF;

  -- le meta' sono esatte: nessun centesimo da recuperare
  v_meta_g := round(v_gross / 2, 2);
  v_meta_n := round(v_net / 2, 2);
  v_meta_v := round(v_vat / 2, 2);
  IF v_meta_g * 2 <> v_gross OR v_meta_n * 2 <> v_net OR v_meta_v * 2 <> v_vat THEN
    RAISE EXCEPTION '509: la nota non si divide in due meta'' esatte (% % %), fermarsi',
      v_gross, v_net, v_vat;
  END IF;

  -- la rata 1 prende la prima meta'
  UPDATE public.payables
     SET gross_amount = v_meta_g,
         net_amount = v_meta_n,
         vat_amount = v_meta_v,
         installment_number = 1,
         installment_total = 2,
         notes = COALESCE(notes || ' | ', '')
                 || '01/12/2026: nota divisa in due meta'' da ' || abs(v_meta_g)
                 || ' €, perche'' S.B.A. la scala su piu'' effetti (Patrizio).',
         updated_at = now()
   WHERE id = v_id;

  -- la rata 2 nasce con l'altra meta': i valori vanno DENTRO l'INSERT
  SELECT string_agg(quote_ident(c.column_name), ', ' ORDER BY c.ordinal_position),
         string_agg(CASE c.column_name
             WHEN 'installment_number' THEN '2'
             WHEN 'installment_total'  THEN '2'
             WHEN 'gross_amount'       THEN quote_literal(v_meta_g)
             WHEN 'net_amount'         THEN quote_literal(v_meta_n)
             WHEN 'vat_amount'         THEN quote_literal(v_meta_v)
             WHEN 'acube_uuid'         THEN 'NULL'
             WHEN 'amount_paid'        THEN '0'
             WHEN 'payment_date'       THEN 'NULL'
             WHEN 'bank_transaction_id' THEN 'NULL'
             WHEN 'is_provisional_paid' THEN 'false'
             WHEN 'provisional_paid_at' THEN 'NULL'
             WHEN 'notes'              THEN quote_literal(
                   '01/12/2026: seconda meta'' della nota 142, da scalare su un altro effetto.')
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
    RAISE EXCEPTION '509: la seconda meta'' non e'' stata creata, annullo';
  END IF;

  SELECT round(sum(p.gross_amount), 2) INTO v_dopo
    FROM public.payables p JOIN public.suppliers s ON s.id = p.supplier_id
   WHERE s.vat_number = '03507621211' AND COALESCE(p.status::text, '') <> 'annullato';
  IF v_prima <> v_dopo THEN
    RAISE EXCEPTION '509: il debito verso S.B.A. e'' passato da % a %, annullo tutto',
      v_prima, v_dopo;
  END IF;

  RAISE NOTICE '509: nota 142 divisa in due da % €, debito invariato a %', v_meta_g, v_dopo;
END $$;

COMMIT;

-- =============================================================================
-- VERIFICA
--   SELECT p.invoice_number, p.installment_number, p.installment_total, p.gross_amount
--     FROM public.payables p JOIN public.suppliers s ON s.id = p.supplier_id
--    WHERE s.vat_number = '03507621211' AND p.invoice_number = '142NC2026'
--      AND COALESCE(p.status::text,'') <> 'annullato' ORDER BY p.installment_number;
--   Due righe da -247,05, e il debito verso S.B.A. uguale a prima.
-- =============================================================================

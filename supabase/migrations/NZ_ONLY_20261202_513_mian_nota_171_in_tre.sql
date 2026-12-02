-- =============================================================================
-- NZ_ONLY — MIAN: la nota di credito 171 divisa in tre, come la scala il fornitore
-- Applicata su NZ il 02/12/2026 via MCP. Dati NZ-specifici: non si replica.
-- Solo UPDATE + due INSERT. Backup in public._bkp_mian_nc171_20261202.
-- =============================================================================
--
-- IL CASO. Il 01/12/2026 abbiamo chiesto a Sabrina il dettaglio di quattro effetti
-- della distinta 139611727 che non tornavano. MIAN ha risposto il 02/12 con lo
-- scadenzario del 26/11: l'effetto da 48.375,23 € del 30/11/2026 e' fatto da
-- sedici fatture (dalla 839 alla 1131) per 48.664,58 €, meno la nota 151 per
-- 173,24 € e meno la nota 171 per **116,11 €**.
--
-- La nota 151 da noi e' gia' in tre rate da 173,24 e infatti torna. La 171 invece
-- e' una rata unica da 348,31 €, e il fornitore ne scala un terzo per effetto:
-- 348,31 / 3 = 116,10, e sul primo effetto 116,11. La differenza di 232,20 € che
-- il motore segnalava («mancano 232,20») e' esattamente i due terzi che restano.
--
-- COSA FA. La rata unica diventa la rata 1 di 3 con 116,11 € e nascono la rata 2 e
-- la rata 3 con 116,10 € ciascuna. Le scadenze: 30/11/2026 la prima (il giorno
-- dell'effetto, l'unico che il documento prova), 31/12/2026 e 31/01/2027 le altre
-- due, cioe' i mesi in cui MIAN incassa le rate successive delle stesse fatture.
-- Se il prossimo scadenzario del fornitore dira' altro, si correggono: la nota non
-- ha un piano di pagamento suo, serve solo a scalare.
--
-- I centesimi: i terzi di 348,31, 285,50 e 62,81 non sono esatti. Le rate 2 e 3
-- prendono il terzo arrotondato e la rata 1 prende quello che resta, cosi' la
-- somma delle tre e' identica alla nota di partenza e la rata 1 vale 116,11 come
-- il documento del fornitore.
--
-- L'INSERT scrive i valori DENTRO la SELECT, come la 509: gli indici unici di
-- `payables` rifiutano una copia con lo stesso numero di rata. `acube_uuid` resta
-- sulla rata 1, l'identificativo A-Cube e' uno per documento.
--
-- GUARDIE: si ferma se la nota non e' una rata unica libera (nessun movimento
-- bancario, nessuna chiusura a mano, fuori da ogni riga di distinta), se non vale
-- -348,31, se le tre parti non sommano alla nota o se il debito verso MIAN cambia.
--
-- DOPO: l'effetto si compone con `rpc_confirm_riba_distinta_line` sulla riga 5
-- della distinta 139611727, con le sedici rate, la rata della nota 151 che scade
-- il 30/11 e la rata 1 di questa nota.
--
-- Rollback: NZ_ONLY_20261202_513_mian_nota_171_in_tre_ROLLBACK.sql
-- =============================================================================

BEGIN;

CREATE TABLE public._bkp_mian_nc171_20261202 AS
SELECT p.* FROM public.payables p
 WHERE p.supplier_vat = '09215381212';
ALTER TABLE public._bkp_mian_nc171_20261202 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_mian_nc171_20261202 FROM anon, authenticated;

DO $$
DECLARE
  v_id     uuid;
  v_g      numeric;  v_n numeric;  v_v numeric;
  v_g23    numeric;  v_n23 numeric;  v_v23 numeric;
  v_g1     numeric;  v_n1 numeric;  v_v1 numeric;
  v_prima  numeric;  v_dopo numeric;
  v_cols   text;     v_vals text;   v_new uuid;
  r        record;
BEGIN
  SELECT round(sum(p.gross_amount), 2) INTO v_prima
    FROM public.payables p
   WHERE p.supplier_vat = '09215381212' AND COALESCE(p.status::text, '') <> 'annullato';

  SELECT p.id, p.gross_amount, p.net_amount, p.vat_amount
    INTO v_id, v_g, v_n, v_v
    FROM public.payables p
   WHERE p.supplier_vat = '09215381212'
     AND p.invoice_number = '171'
     AND COALESCE(p.status::text, '') <> 'annullato'
     AND p.installment_total = 1 AND p.installment_number = 1
     AND p.bank_transaction_id IS NULL
     AND COALESCE(p.closed_manually, false) = false
     AND NOT EXISTS (SELECT 1 FROM public.riba_distinta_lines rl
                      WHERE p.id = ANY (rl.matched_payable_ids));
  IF v_id IS NULL THEN
    RAISE EXCEPTION '513: la nota 171 di MIAN non e'' una rata unica libera, fermarsi e guardarla';
  END IF;
  IF round(v_g, 2) <> -348.31 THEN
    RAISE EXCEPTION '513: la nota 171 vale % invece di -348,31, fermarsi', v_g;
  END IF;

  -- le rate 2 e 3 prendono il terzo arrotondato, la rata 1 quello che resta
  v_g23 := round(v_g / 3, 2);
  v_n23 := round(v_n / 3, 2);
  v_v23 := v_g23 - v_n23;
  v_g1  := v_g - 2 * v_g23;
  v_n1  := v_n - 2 * v_n23;
  v_v1  := v_g1 - v_n1;
  IF v_g1 <> -116.11 OR v_g23 <> -116.10 THEN
    RAISE EXCEPTION '513: le tre parti sono % e %, attese -116,11 e -116,10, fermarsi', v_g1, v_g23;
  END IF;
  IF v_g1 + 2 * v_g23 <> v_g OR v_n1 + 2 * v_n23 <> v_n OR v_v1 + 2 * v_v23 <> v_v THEN
    RAISE EXCEPTION '513: le tre parti non sommano alla nota, fermarsi';
  END IF;

  UPDATE public.payables
     SET gross_amount = v_g1, net_amount = v_n1, vat_amount = v_v1,
         installment_number = 1, installment_total = 3,
         due_date = DATE '2026-11-30', original_due_date = DATE '2026-11-30',
         notes = COALESCE(notes || ' | ', '')
                 || '02/12/2026: nota divisa in tre, perche'' MIAN ne scala un terzo per effetto '
                 || '(scadenzario del fornitore del 26/11, risposta a Sabrina).',
         updated_at = now()
   WHERE id = v_id;

  FOR r IN SELECT * FROM (VALUES (2, DATE '2026-12-31'), (3, DATE '2027-01-31')) AS t(rata, scad)
  LOOP
    SELECT string_agg(quote_ident(c.column_name), ', ' ORDER BY c.ordinal_position),
           string_agg(CASE c.column_name
               WHEN 'installment_number' THEN r.rata::text
               WHEN 'installment_total'  THEN '3'
               WHEN 'gross_amount'       THEN quote_literal(v_g23)
               WHEN 'net_amount'         THEN quote_literal(v_n23)
               WHEN 'vat_amount'         THEN quote_literal(v_v23)
               WHEN 'due_date'           THEN quote_literal(r.scad)
               WHEN 'original_due_date'  THEN quote_literal(r.scad)
               WHEN 'acube_uuid'         THEN 'NULL'
               WHEN 'amount_paid'        THEN '0'
               WHEN 'payment_date'       THEN 'NULL'
               WHEN 'bank_transaction_id' THEN 'NULL'
               WHEN 'is_provisional_paid' THEN 'false'
               WHEN 'provisional_paid_at' THEN 'NULL'
               WHEN 'notes'              THEN quote_literal(
                     '02/12/2026: rata ' || r.rata || ' di 3 della nota 171, da scalare su un effetto successivo.')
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
      RAISE EXCEPTION '513: la rata % non e'' stata creata, annullo', r.rata;
    END IF;
  END LOOP;

  SELECT round(sum(p.gross_amount), 2) INTO v_dopo
    FROM public.payables p
   WHERE p.supplier_vat = '09215381212' AND COALESCE(p.status::text, '') <> 'annullato';
  IF v_prima <> v_dopo THEN
    RAISE EXCEPTION '513: il debito verso MIAN e'' passato da % a %, annullo tutto', v_prima, v_dopo;
  END IF;

  RAISE NOTICE '513: nota 171 divisa in % + % + %, debito invariato a %', v_g1, v_g23, v_g23, v_dopo;
END $$;

COMMIT;

-- =============================================================================
-- VERIFICA
--   SELECT invoice_number, installment_number, installment_total, due_date, gross_amount
--     FROM public.payables
--    WHERE supplier_vat = '09215381212' AND invoice_number = '171'
--      AND COALESCE(status::text,'') <> 'annullato' ORDER BY installment_number;
--   Tre righe: -116,11 al 30/11/2026, -116,10 al 31/12/2026, -116,10 al 31/01/2027.
--
--   L'effetto del 30/11: 48.664,58 - 173,24 - 116,11 = 48.375,23.
-- =============================================================================

-- =============================================================================
-- NZ_ONLY — SHINE: sei fatture di settembre tornano a tre rate, come le incassa
-- il fornitore. Applicata su NZ il 02/12/2026 via MCP. Non si replica.
-- Solo UPDATE, nessun DELETE e nessun INSERT: le righe sono quelle di sempre.
-- Backup gia' esistente: public._bkp_shine_rata_unica_20261201 (migration 500).
-- =============================================================================
--
-- IL CASO. Il 02/12/2026 SHINE ha mandato (via Sabrina) lo scadenzario del 26/11
-- dell'effetto da 12.263,44 € del 30/11. Dice che quell'effetto contiene:
--
--   1574/26  6.017,65   (la fattura intera)
--   1579/26  2.074,00   (la fattura intera)
--   1587/26    533,14   \
--   1597/26  1.647,21    |
--   1783/26    610,00    |  la PRIMA di TRE rate di ciascuna
--   1804/26    393,85    |
--   1873/26    401,78    |
--   1874/26    727,94   /
--   151/26     -89,06   e 152/26  -53,07  (due note di credito)
--   ------------------
--           12.263,44
--
-- Le sei prime rate fanno esattamente 4.313,92 €, cioe' la differenza che il
-- motore segnalava su quell'effetto.
--
-- PERCHE' NON TORNAVANO. Il 05/11 la scheda SHINE e' stata messa a «90 giorni fine
-- mese in un'unica scadenza» e le tre rate di queste sei fatture sono state tutte
-- portate al 31/12/2026; il 01/12 la migration 500 le ha accorpate in una rata
-- sola. Per 1574/26 e 1579/26 lo scadenzario conferma che l'accorpamento e'
-- giusto (il fornitore incassa la fattura intera il 30/11), per queste sei no: il
-- piano vero resta a tre rate, 30/11/2026, 31/12/2026 e 31/01/2027, che sono le
-- scadenze che quelle rate avevano in origine (`original_due_date`).
--
-- COSA FA. Per le sei fatture rimette importi, numero di rata e stato come stavano
-- prima della 500 (li rilegge dal backup della 500, riga per riga, per id) e porta
-- ogni rata alla sua `original_due_date`. Il debito verso SHINE non cambia: la
-- rata 1 restituisce alle rate 2 e 3 quello che aveva preso.
--
-- NON TOCCA: 1574/26 e 1579/26 e tutte le altre fatture SHINE, che restano come la
-- 500 le ha lasciate.
--
-- GUARDIE: si ferma se una delle diciotto rate ha un movimento bancario, una
-- chiusura a mano o e' dentro una riga di distinta; se nel backup non ci sono
-- esattamente diciotto righe; se il debito verso SHINE cambia di un centesimo.
--
-- DOPO: l'effetto si compone con `rpc_confirm_riba_distinta_line` sulla riga 17
-- della distinta 139611727, con le otto rate e le due note qui sopra.
--
-- Rollback: NZ_ONLY_20261202_514_shine_sei_fatture_a_tre_rate_ROLLBACK.sql
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_vat    CONSTANT text := '05363951210';
  v_fatture CONSTANT text[] := ARRAY['1587/26','1597/26','1783/26','1804/26','1873/26','1874/26'];
  v_prima  numeric;  v_dopo numeric;  v_righe int;  v_tocche int;
BEGIN
  SELECT round(sum(p.gross_amount), 2) INTO v_prima
    FROM public.payables p
   WHERE p.supplier_vat = v_vat AND COALESCE(p.status::text, '') <> 'annullato';

  SELECT count(*) INTO v_righe
    FROM public._bkp_shine_rata_unica_20261201 b
   WHERE b.invoice_number = ANY (v_fatture);
  IF v_righe <> 18 THEN
    RAISE EXCEPTION '514: nel backup della 500 ci sono % righe invece di 18, fermarsi', v_righe;
  END IF;

  IF EXISTS (SELECT 1
               FROM public.payables p
               JOIN public._bkp_shine_rata_unica_20261201 b ON b.id = p.id
              WHERE b.invoice_number = ANY (v_fatture)
                AND (p.bank_transaction_id IS NOT NULL
                     OR COALESCE(p.closed_manually, false)
                     OR EXISTS (SELECT 1 FROM public.riba_distinta_lines rl
                                 WHERE p.id = ANY (rl.matched_payable_ids)))) THEN
    RAISE EXCEPTION '514: una delle rate ha gia'' un impegno (movimento, chiusura a mano o distinta), fermarsi';
  END IF;

  UPDATE public.payables p
     SET gross_amount = b.gross_amount,
         net_amount   = b.net_amount,
         vat_amount   = b.vat_amount,
         amount_paid  = b.amount_paid,
         amount_remaining = b.amount_remaining,
         installment_number = b.installment_number,
         installment_total  = b.installment_total,
         status = b.status,
         due_date = b.original_due_date,
         notes = COALESCE(p.notes || ' | ', '')
                 || '02/12/2026: rata ' || b.installment_number || ' di ' || b.installment_total
                 || ' rimessa al ' || to_char(b.original_due_date, 'DD/MM/YYYY')
                 || ', perche'' SHINE incassa questa fattura in tre rate '
                 || '(scadenzario del fornitore del 26/11, risposta a Sabrina).',
         updated_at = now()
    FROM public._bkp_shine_rata_unica_20261201 b
   WHERE b.id = p.id
     AND b.invoice_number = ANY (v_fatture);
  GET DIAGNOSTICS v_tocche = ROW_COUNT;
  IF v_tocche <> 18 THEN
    RAISE EXCEPTION '514: aggiornate % rate invece di 18, annullo', v_tocche;
  END IF;

  SELECT round(sum(p.gross_amount), 2) INTO v_dopo
    FROM public.payables p
   WHERE p.supplier_vat = v_vat AND COALESCE(p.status::text, '') <> 'annullato';
  IF v_prima <> v_dopo THEN
    RAISE EXCEPTION '514: il debito verso SHINE e'' passato da % a %, annullo tutto', v_prima, v_dopo;
  END IF;

  RAISE NOTICE '514: sei fatture rimesse a tre rate, debito invariato a %', v_dopo;
END $$;

COMMIT;

-- =============================================================================
-- VERIFICA
--   SELECT invoice_number, installment_number, due_date, gross_amount, status
--     FROM public.payables
--    WHERE supplier_vat = '05363951210'
--      AND invoice_number IN ('1587/26','1597/26','1783/26','1804/26','1873/26','1874/26')
--    ORDER BY invoice_number, installment_number;
--   Diciotto righe vive: tre per fattura, al 30/11/2026, 31/12/2026 e 31/01/2027.
--
--   Le sei prime rate devono fare 4.313,92 e l'effetto:
--   6.017,65 + 2.074,00 + 4.313,92 - 89,06 - 53,07 = 12.263,44.
-- =============================================================================

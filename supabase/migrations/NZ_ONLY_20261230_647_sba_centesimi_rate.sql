-- NZ_ONLY_20261230_647_sba_centesimi_rate.sql — solo NZ. Dati, 30/12/2026.
-- Autorizzata da Patrizio il 30/12/2026 («Allinea i centesimi»).
-- S.B.A. divide in due e mette il centesimo dell'arrotondamento sull'altra rata. L'aggancio
-- dell'addebito (try_match_riba_effetti_da_distinta) non accetta scarti, quindi il centesimo
-- si scambia fra la rata 1 e la rata 2 della stessa fattura. Il totale fattura non cambia.
--   effetto  8.767,71 = 1092 r1 6.323,75 + 1095 r1 2.443,96 (era 2.443,97)
--   effetto  2.621,35 = 1111 r1 2.621,35 (era 2.621,36)
--   effetto 11.083,95 = 983 r2 6.996,03 + 965 r2 4.087,92 (era 4.087,91)
-- La 965 r1 e' gia' pagata: a novembre la banca ha preso 11.083,94 e noi avevamo chiuso
-- 11.083,95. Passa da 4.087,92 a 4.087,91 anche nel pagato; resta pagata e collegata.
-- Solo UPDATE. Rollback: NZ_ONLY_20261230_647_sba_centesimi_rate_ROLLBACK.sql

BEGIN;

CREATE TABLE public._bkp_647_rate AS
SELECT p.* FROM public.payables p
 WHERE public.riba_id_norm(p.supplier_vat) = '03507621211' AND p.status::text <> 'annullato'
   AND p.invoice_number IN ('965FV2026', '1095FV2026', '1111FV2026');
REVOKE ALL ON public._bkp_647_rate FROM PUBLIC, anon, authenticated;
ALTER TABLE public._bkp_647_rate ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE v_n int;
BEGIN
  SELECT count(*) INTO v_n FROM public._bkp_647_rate;
  IF v_n <> 6 THEN RAISE EXCEPTION '647: attese 6 rate, trovate %', v_n; END IF;
  UPDATE public.payables p
     SET vat_amount = p.vat_amount + f.d, gross_amount = p.gross_amount + f.d,
         amount_paid = CASE WHEN f.pagata THEN p.amount_paid + f.d ELSE p.amount_paid END,
         notes = concat_ws(E'\n', NULLIF(btrim(p.notes), ''),
           '30/12/2026: 1 centesimo spostato fra le due rate, come lo divide S.B.A. nelle RiBa (Patrizio, 647).')
    FROM (VALUES ('965FV2026', 1, 4087.92, -0.01, true), ('965FV2026', 2, 4087.91, 0.01, false),
                 ('1095FV2026', 1, 2443.97, -0.01, false), ('1095FV2026', 2, 2443.96, 0.01, false),
                 ('1111FV2026', 1, 2621.36, -0.01, false), ('1111FV2026', 2, 2621.35, 0.01, false)) AS f(n, rata, era, d, pagata)
   WHERE p.id IN (SELECT id FROM public._bkp_647_rate) AND p.invoice_number = f.n AND p.installment_number = f.rata
     AND p.installment_total = 2 AND p.gross_amount = f.era AND NOT COALESCE(p.closed_manually, false)
     AND ((f.pagata AND p.status::text = 'pagato' AND p.amount_paid = f.era AND p.bank_transaction_id IS NOT NULL)
       OR (NOT f.pagata AND COALESCE(p.amount_paid, 0) = 0 AND p.bank_transaction_id IS NULL));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 6 THEN RAISE EXCEPTION '647: aggiornate % rate invece di 6', v_n; END IF;

  IF EXISTS (SELECT 1 FROM public.payables p JOIN public._bkp_647_rate b ON b.id = p.id
              WHERE p.net_amount + p.vat_amount <> p.gross_amount OR p.net_amount <> b.net_amount
                 OR p.bank_transaction_id IS DISTINCT FROM b.bank_transaction_id OR p.payment_date IS DISTINCT FROM b.payment_date
                 OR p.amount_remaining <> p.gross_amount - p.amount_paid
                 OR (b.status::text = 'pagato' AND p.status::text <> 'pagato'))
     OR EXISTS (SELECT 1 FROM public.payables p JOIN public._bkp_647_rate b ON b.id = p.id
                 GROUP BY p.invoice_number HAVING sum(p.gross_amount) <> sum(b.gross_amount))
  THEN RAISE EXCEPTION '647: una rata o il totale di una fattura non torna'; END IF;
  -- Tutti gli effetti della distinta di dicembre devono tornare al centesimo.
  SELECT count(*) INTO v_n FROM public.riba_distinta_lines l JOIN public.riba_distinte d ON d.id = l.distinta_id
   WHERE d.content_hash = 'b9a33bd48071df26d939c4bc4a98cc60b5c9b3c113b3dba55b4a0d5753562682' AND l.match_status = 'matched'
     AND l.raw_amount = (SELECT sum(p.gross_amount) FROM public.payables p WHERE p.id = ANY (l.matched_payable_ids));
  IF v_n <> 27 THEN RAISE EXCEPTION '647: effetti esatti % su 27', v_n; END IF;
END $$;

COMMIT;

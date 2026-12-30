-- NZ_ONLY_20261230_646_shine_effetto_composto.sql — solo NZ. Dati, 30/12/2026.
-- Prova: scadenzario SHINE del 30/12/2026 mandato da Patrizio («capisci cosa manca»).
-- L'effetto da 34.114,25 contiene, oltre alle 14 rate gia' al 31/12 (30.991,05), la PRIMA
-- DI TRE RATE della 1942/26 (311,10) e della 2075/26 (2.812,10): i 3.123,20 che mancavano.
-- Da noi le due fatture erano state accorpate in una rata al 31/01/2027 (05/11 e NZ_ONLY 500),
-- lo stesso errore corretto dalla 514 su altre sei. Qui si rileggono importi e stato dal
-- backup della 500, ogni rata torna alla sua original_due_date, e la riga si compone.
-- Solo UPDATE. Nessuna fattura diventa pagata: la riga resta `matched` fino all'addebito.
-- Rollback: NZ_ONLY_20261230_646_shine_effetto_composto_ROLLBACK.sql

BEGIN;

CREATE TABLE public._bkp_646_rate AS
SELECT p.* FROM public.payables p JOIN public._bkp_shine_rata_unica_20261201 b ON b.id = p.id
 WHERE b.invoice_number IN ('1942/26', '2075/26');
CREATE TABLE public._bkp_646_riga AS
SELECT l.* FROM public.riba_distinta_lines l JOIN public.riba_distinte d ON d.id = l.distinta_id
 WHERE d.content_hash = 'b9a33bd48071df26d939c4bc4a98cc60b5c9b3c113b3dba55b4a0d5753562682' AND d.status = 'confermata' AND l.row_no = 19;
REVOKE ALL ON public._bkp_646_rate, public._bkp_646_riga FROM PUBLIC, anon, authenticated;
ALTER TABLE public._bkp_646_rate ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._bkp_646_riga ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE r record; v_n int; v_sum numeric; v_prima numeric; v_dopo numeric; v_ids uuid[];
BEGIN
  SELECT * INTO STRICT r FROM public._bkp_646_riga;
  IF r.match_status <> 'unmatched' OR r.raw_amount <> 34114.25 OR r.raw_vat IS DISTINCT FROM '05363951210'
  THEN RAISE EXCEPTION '646: la riga SHINE non e'' quella attesa'; END IF;
  SELECT count(*) INTO v_n FROM public._bkp_646_rate p
   WHERE p.bank_transaction_id IS NULL AND NOT COALESCE(p.closed_manually, false) AND COALESCE(p.amount_paid, 0) = 0
     AND NOT COALESCE(p.is_provisional_paid, false)
     AND ((p.installment_number = 1 AND p.installment_total = 1 AND p.status::text = 'da_pagare')
       OR (p.installment_number IN (2, 3) AND p.status::text = 'annullato'))
     AND NOT EXISTS (SELECT 1 FROM public.riba_distinta_lines l WHERE p.id = ANY (l.matched_payable_ids))
     AND NOT EXISTS (SELECT 1 FROM public.payable_credit_note_links k WHERE k.payable_id = p.id AND k.status::text <> 'cancelled');
  IF v_n <> 6 THEN RAISE EXCEPTION '646: attese 6 rate libere, trovate %', v_n; END IF;
  SELECT sum(gross_amount) INTO v_prima FROM public.payables
   WHERE company_id = r.company_id AND public.riba_id_norm(supplier_vat) = '05363951210' AND status::text <> 'annullato';

  UPDATE public.payables p
     SET gross_amount = b.gross_amount, net_amount = b.net_amount, vat_amount = b.vat_amount,
         installment_total = 3, status = 'da_pagare', due_date = b.original_due_date,
         notes = concat_ws(' | ', NULLIF(btrim(p.notes), ''), '30/12/2026: rata ' || p.installment_number || ' di 3 rimessa al '
              || to_char(b.original_due_date, 'DD/MM/YYYY') || ', SHINE incassa questa fattura in tre rate (suo scadenzario del 30/12, 646).')
    FROM public._bkp_shine_rata_unica_20261201 b
   WHERE b.id = p.id AND p.id IN (SELECT id FROM public._bkp_646_rate);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 6 THEN RAISE EXCEPTION '646: aggiornate % rate invece di 6', v_n; END IF;
  SELECT sum(gross_amount) INTO v_dopo FROM public.payables
   WHERE company_id = r.company_id AND public.riba_id_norm(supplier_vat) = '05363951210' AND status::text <> 'annullato';
  IF v_prima IS DISTINCT FROM v_dopo THEN RAISE EXCEPTION '646: il debito passa da % a %', v_prima, v_dopo; END IF;

  -- Le sedici fatture del prospetto, ciascuna con l'importo scritto dal fornitore.
  SELECT array_agg(p.id ORDER BY p.gross_amount DESC, p.id), count(*), sum(p.gross_amount) INTO v_ids, v_n, v_sum
    FROM (VALUES ('1587/26', 533.14), ('1597/26', 1647.20), ('1605/26', 4054.06), ('1642/26', 2708.40), ('1647/26', 6749.04),
                 ('1648/26', 4660.40), ('1691/26', 3128.69), ('1704/26', 2032.52), ('1753/26', 2022.15), ('1783/26', 610.00),
                 ('1788/26', 1321.87), ('1804/26', 393.86), ('1873/26', 401.79), ('1874/26', 727.93), ('1942/26', 311.10),
                 ('2075/26', 2812.10)) AS f(n, imp)
    JOIN public.payables p ON p.company_id = r.company_id AND public.riba_id_norm(p.supplier_vat) = '05363951210'
     AND p.invoice_number = f.n AND p.gross_amount = f.imp AND p.due_date = DATE '2026-12-31'
     AND p.status::text IN ('da_pagare', 'in_scadenza') AND p.bank_transaction_id IS NULL AND COALESCE(p.amount_paid, 0) = 0
     AND NOT EXISTS (SELECT 1 FROM public.riba_distinta_lines l WHERE p.id = ANY (l.matched_payable_ids));
  IF v_n <> 16 OR v_sum <> r.raw_amount THEN RAISE EXCEPTION '646: % rate per %, effetto %', v_n, v_sum, r.raw_amount; END IF;

  UPDATE public.riba_distinta_lines SET match_status = 'matched', matched_payable_ids = v_ids, matched_payable_id = v_ids[1],
         matched_supplier_id = (SELECT supplier_id FROM public.payables WHERE id = v_ids[1]),
         note = 'composta il 30/12/2026 dallo scadenzario SHINE (646), in attesa dell''addebito della banca'
   WHERE id = r.id;
  UPDATE public.riba_distinte SET matched_count = (SELECT count(*) FROM public.riba_distinta_lines
     WHERE distinta_id = r.distinta_id AND match_status = 'matched') WHERE id = r.distinta_id;
END $$;

COMMIT;

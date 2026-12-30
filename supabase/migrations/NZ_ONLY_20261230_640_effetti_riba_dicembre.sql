-- NZ_ONLY_20261230_640_effetti_riba_dicembre.sql — solo NZ. Dati, 30/12/2026.
-- Autorizzata da Patrizio il 30/12/2026 («Procedi e correggi»), compresa la
-- cancellazione dei 27 movimenti.
--
-- IL CASO. L'Excel MPS «Effetti - Disposizioni» del 29/12 (27 effetti RiBa da pagare,
-- 230.900,41) e' stato letto come estratto conto: 27 entrate finte sul conto MPS e
-- nessuna fattura ne' nota di credito abbinata.
--
-- COSA FA
--  1. Copia e toglie i 27 movimenti; l'estratto che li ha creati va in errore, con il motivo.
--  2. Nota 1/250 di DISTRIBUZIONE 93: 369,99 -> 369,66, come la fattura elettronica
--     (imponibile 303,00 + IVA 66,66). Con 369,66 l'effetto torna: 43.340,74 - 369,66 = 42.971,08.
--  3. Registra il file come distinta: 27 righe, 22 legate alle loro rate, 5 da comporre.
--     Le righe restano `matched`: nessuna fattura diventa pagata qui, la chiude l'addebito.
--     La 1/470 e la 890FV restano «parziale» (residuo = effetto) finche' arriva l'addebito:
--     la chiusura provvisoria del 31/12 non le prende.
--  4. Scala le due note che tornano al centesimo: 1/250 sulla 1/470 e 142NC sulla 890FV.
-- La funzione dell'app (apply_riba_distinta) vuole un utente vero: non si impersona nessuno.
-- Rollback: NZ_ONLY_20261230_640_effetti_riba_dicembre_ROLLBACK.sql

BEGIN;

CREATE TABLE public._bkp_640_movimenti AS
SELECT b.* FROM public.bank_transactions b
  JOIN public.bank_statements s ON s.id = b.statement_id
 WHERE s.content_hash = 'b9a33bd48071df26d939c4bc4a98cc60b5c9b3c113b3dba55b4a0d5753562682'
   AND b.source = 'estratto_conto' AND b.amount > 0 AND b.description LIKE 'Ricevuta Banca %';
CREATE TABLE public._bkp_640_righe AS
SELECT l.* FROM public.bank_statement_lines l
  JOIN public.bank_statements s ON s.id = l.statement_id WHERE s.content_hash = 'b9a33bd48071df26d939c4bc4a98cc60b5c9b3c113b3dba55b4a0d5753562682';
CREATE TABLE public._bkp_640_estratto AS
SELECT s.* FROM public.bank_statements s WHERE s.content_hash = 'b9a33bd48071df26d939c4bc4a98cc60b5c9b3c113b3dba55b4a0d5753562682';
CREATE TABLE public._bkp_640_archivio AS
SELECT i.* FROM public.import_documents i WHERE i.id IN (SELECT import_document_id FROM public._bkp_640_estratto);
CREATE TABLE public._bkp_640_rate AS
SELECT p.* FROM public.payables p
 WHERE COALESCE(p.status::text, '') <> 'annullato'
   AND ((public.riba_id_norm(p.supplier_vat) = '01822790471' AND p.invoice_number IN ('1/470', '1/250'))
     OR (public.riba_id_norm(p.supplier_vat) = '03507621211' AND p.invoice_number = '890FV2026' AND p.due_date = DATE '2026-12-31')
     OR (public.riba_id_norm(p.supplier_vat) = '03507621211' AND p.invoice_number = '142NC2026' AND NOT COALESCE(p.closed_manually, false)));

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['_bkp_640_movimenti','_bkp_640_righe','_bkp_640_estratto','_bkp_640_archivio','_bkp_640_rate'] LOOP
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

CREATE TEMP TABLE _eff (row_no int, benef text, vat text, amt numeric, due date, causale text, fatt text[], nc text[]) ON COMMIT DROP;
INSERT INTO _eff VALUES
  (1, 'REALCART S.R.L. UNIPERSO01715000343', '01715000343', 318.13, DATE '2026-12-31', 'DOC. 999-2026 DEL 30-09-2026', ARRAY['999/2026']::text[], ARRAY[]::text[]),
  (2, 'GRUPPO F.B. S.R.L.', '03612621213', 15921.06, DATE '2026-12-31', 'ACC FATT N.5828 MENO NC4731-4767-5068-5525-5542-5661-5564 + DIFF 30', ARRAY['5828']::text[], ARRAY[]::text[]),
  (3, 'GRUPPO F.B. S.R.L.', '03612621213', 27324.99, DATE '2026-12-31', 'ACC FATT 6431 MENO NC 6191', ARRAY[]::text[], ARRAY[]::text[]),
  (4, 'MIAN SRL POGGIOMARINO80040NA', '09215381212', 62112.75, DATE '2026-12-29', 'SALDO FT DA 948 1235-NC 151 A 194', ARRAY[]::text[], ARRAY[]::text[]),
  (5, 'FALIERO GRAFICA DI BARTO', '00892860511', 32.21, DATE '2026-12-29', 'FATTURA N 309-2026 DEL 30 11 2026*', ARRAY['309/2026']::text[], ARRAY[]::text[]),
  (6, 'DISTRIBUZIONE 93 S.R.L.', '01822790471', 42971.08, DATE '2026-12-31', 'FATTURA 470 NC. 250*', ARRAY['1/470']::text[], ARRAY['1/250']::text[]),
  (7, 'TANESINI SRL', '02206840395', 3907.05, DATE '2026-12-31', 'RIF 8 2787 8 2839 8 2945 8 2971', ARRAY['8/2787','8/2839','8/2945','8/2971']::text[], ARRAY[]::text[]),
  (8, 'TANESINI SRL .', '02206840395', 4707.37, DATE '2026-12-31', 'Rif- 8.2122 8.2123 8.2124 8.2125 8.2126 8.2127 8.2128 8.2236 8.2237 8.2238. . .', ARRAY[]::text[], ARRAY[]::text[]),
  (9, 'AXET FACILITY SRL - UNIPVIA PRIVATA VENEZIA GIUL', '02778460127', 290.83, DATE '2027-01-10', 'PER LA FATTURA 010497 -19-11-26 .', ARRAY['010497']::text[], ARRAY[]::text[]),
  (10, 'BRT S P A BOLOGNA', '04507990150', 80.19, DATE '2026-12-31', '201 RB20260010977287 DOC.N.000670061 DEL 30- 11-26', ARRAY['670061 (996)']::text[], ARRAY[]::text[]),
  (11, 'BRT S P A BOLOGNA', '04507990150', 59.40, DATE '2026-12-31', '201 RB20260010994201 DOC.N.000693132 DEL 30- 11-26', ARRAY['693132 (996)']::text[], ARRAY[]::text[]),
  (12, 'BRT S P A BOLOGNA', '04507990150', 83.81, DATE '2026-12-31', '201 RB20260010997010 DOC.N.000697102 DEL 30- 11-26', ARRAY['697102 (996)']::text[], ARRAY[]::text[]),
  (13, 'BRT S P A BOLOGNA', '04507990150', 95.36, DATE '2026-12-31', '201 RB20260010982185 DOC.N.000676555 DEL 30- 11-26', ARRAY['676555 (996)']::text[], ARRAY[]::text[]),
  (14, 'DHL EXPRESS ITALY S.R.L.', '04209680158', 654.35, DATE '2026-12-31', '. REF.INVOICE MILR002127641 30.11.2026', ARRAY['MILR002127641']::text[], ARRAY[]::text[]),
  (15, 'BRT S P A BOLOGNA', '04507990150', 123.15, DATE '2026-12-31', '201 RB20260010972324 DOC.N.000663052 DEL 30- 11-26', ARRAY['663052 (996)']::text[], ARRAY[]::text[]),
  (16, 'BRT S P A BOLOGNA', '04507990150', 105.91, DATE '2026-12-31', '201 RB20260010964194 DOC.N.000652365 DEL 30- 11-26', ARRAY['652365 (996)']::text[], ARRAY[]::text[]),
  (17, 'BRT S P A BOLOGNA', '04507990150', 148.28, DATE '2026-12-31', '201 RB20260010960580 DOC.N.000647021 DEL 30- 11-26', ARRAY['647021 (996)']::text[], ARRAY[]::text[]),
  (18, 'BRT S P A BOLOGNA', '04507990150', 1255.90, DATE '2026-12-31', '201 RB20260010988397 DOC.N.000685020 DEL 30-11-26', ARRAY['685020 (996)']::text[], ARRAY[]::text[]),
  (19, 'SHINE SRL POGGIOMARINO80040NA', '05363951210', 34114.25, DATE '2026-12-31', 'SALDO FT SETTEMBRE', ARRAY[]::text[], ARRAY[]::text[]),
  (20, 'S.B.A. SRL', '03507621211', 1495.87, DATE '2026-12-31', '1067FV-157NC', ARRAY[]::text[], ARRAY[]::text[]),
  (21, 'S.B.A. SRL', '03507621211', 8767.71, DATE '2026-12-31', '1092FV-1095FV', ARRAY['1092FV2026','1095FV2026']::text[], ARRAY[]::text[]),
  (22, 'S.B.A. SRL', '03507621211', 2621.35, DATE '2026-12-31', '1111FV', ARRAY['1111FV2026']::text[], ARRAY[]::text[]),
  (23, 'S.B.A. SRL', '03507621211', 6087.80, DATE '2026-12-31', '890FV-142NC', ARRAY['890FV2026']::text[], ARRAY['142NC2026']::text[]),
  (24, 'S.B.A. SRL SAN GIUSEPPE VESUVIANO80', '03507621211', 11083.95, DATE '2026-12-31', '965FV-983FV', ARRAY['965FV2026','983FV2026']::text[], ARRAY[]::text[]),
  (25, 'HUMATICS SRL', '03268520230', 1963.88, DATE '2027-01-10', 'FATTURE26103688 - 1, 26103495 - 1*', ARRAY['26103688','26103495']::text[], ARRAY[]::text[]),
  (26, 'GLADIOTEX - IDEAZIONI SR', '02403030360', 3921.08, DATE '2026-12-29', 'RIFERIM. FATT. N. 696 DEL 31 10 26', ARRAY['696']::text[], ARRAY[]::text[]),
  (27, 'CERBINO S.R.L.', '02002730287', 652.70, DATE '2027-01-10', 'Per la fattura- 001018 -19-10-26', ARRAY['001018']::text[], ARRAY[]::text[]);

DO $$
DECLARE
  s record; r record; v_n int; v_sum numeric; v_dist uuid; v_ids uuid[]; v_inv uuid; v_nc uuid; v_used uuid[] := ARRAY[]::uuid[];
BEGIN
  -- Guardie: si procede solo se i dati sono ancora quelli controllati.
  SELECT count(*), sum(amount) INTO v_n, v_sum FROM public._bkp_640_movimenti;
  IF v_n <> 27 OR v_sum <> 230900.41 THEN RAISE EXCEPTION '640: movimenti attesi 27 per 230900.41, trovati % per %', v_n, v_sum; END IF;
  IF EXISTS (SELECT 1 FROM public._bkp_640_movimenti WHERE COALESCE(is_reconciled, false))
     OR EXISTS (SELECT 1 FROM public.reconciliation_log WHERE bank_transaction_id IN (SELECT id FROM public._bkp_640_movimenti))
     OR EXISTS (SELECT 1 FROM public.payables WHERE bank_transaction_id IN (SELECT id FROM public._bkp_640_movimenti))
     OR EXISTS (SELECT 1 FROM public.closing_bank_matches WHERE bank_transaction_id IN (SELECT id FROM public._bkp_640_movimenti))
     OR EXISTS (SELECT 1 FROM public.cash_movement_ai WHERE bank_transaction_id IN (SELECT id FROM public._bkp_640_movimenti))
     OR EXISTS (SELECT 1 FROM public.bank_document_questions WHERE bank_transaction_id IN (SELECT id FROM public._bkp_640_movimenti))
  THEN RAISE EXCEPTION '640: qualcuno dei movimenti e'' gia'' abbinato, mi fermo'; END IF;
  SELECT count(*) INTO v_n FROM public._bkp_640_rate;
  IF v_n <> 4 THEN RAISE EXCEPTION '640: attese 4 rate da toccare, trovate %', v_n; END IF;
  SELECT count(*), sum(amt) INTO v_n, v_sum FROM _eff;
  IF v_n <> 27 OR v_sum <> 230900.41 THEN RAISE EXCEPTION '640: effetti % per %', v_n, v_sum; END IF;
  SELECT * INTO STRICT s FROM public._bkp_640_estratto;
  IF EXISTS (SELECT 1 FROM public.riba_distinte d WHERE d.company_id = s.company_id AND d.content_hash = s.content_hash)
     OR EXISTS (SELECT 1 FROM public.riba_distinta_lines l WHERE l.company_id = s.company_id AND l.raw_due_date BETWEEN DATE '2026-12-24' AND DATE '2027-01-15')
  THEN RAISE EXCEPTION '640: ci sono gia'' effetti registrati in queste date'; END IF;

  -- 1) I movimenti finti.
  DELETE FROM public.bank_transactions WHERE id IN (SELECT id FROM public._bkp_640_movimenti);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 27 THEN RAISE EXCEPTION '640: cancellati % movimenti invece di 27', v_n; END IF;
  UPDATE public.bank_statements SET status = 'error',
    error_message = 'Non era un estratto conto ma l''elenco degli effetti RiBa: registrato come distinta il 30/12/2026 (640).'
   WHERE id = s.id;

  -- 2) La nota 1/250 come la fattura elettronica.
  UPDATE public.payables p SET net_amount = -e.net_amount, vat_amount = -e.vat_amount, gross_amount = -e.gross_amount,
         notes = concat_ws(E'\n', NULLIF(btrim(p.notes), ''), '30/12/2026: importo corretto da 369,99 a 369,66 come la fattura elettronica (640).')
    FROM public.electronic_invoices e
   WHERE e.id = p.electronic_invoice_id AND p.id IN (SELECT id FROM public._bkp_640_rate)
     AND p.invoice_number = '1/250' AND p.gross_amount = -369.99 AND e.gross_amount = 369.66;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 1 THEN RAISE EXCEPTION '640: nota 1/250 non corretta'; END IF;

  -- 3) La distinta.
  INSERT INTO public.riba_distinte (company_id, file_name, file_path, source_kind, status, content_hash, supporto, doc_date,
         bank_stato, conto_testo, bank_account_id, declared_total, line_count, import_document_id, confirmed_at, note)
  VALUES (s.company_id, s.filename, s.file_url, 'xlsx', 'confermata', s.content_hash, NULL, DATE '2026-12-29',
         'Ricevuta Banca', '0103038020000000621460', s.bank_account_id, 230900.41, 27, s.import_document_id, now(),
         'Distinte MPS: 140550649, 140550862, 140551533, 140553110, 140554005, 140554232, 140554844, 140556988, 140557812, 140568821, 140572371, 140572665, 140576648')
  RETURNING id INTO v_dist;
  UPDATE public.import_documents SET reference_table = 'riba_distinte', reference_id = v_dist,
         funzione = 'Distinta RiBa · ' || s.filename, source = 'Distinta RiBa · ' || s.filename
   WHERE id = s.import_document_id;

  FOR r IN SELECT * FROM _eff ORDER BY row_no LOOP
    v_ids := NULL;
    IF cardinality(r.fatt) > 0 THEN
      SELECT array_agg(p.id ORDER BY p.gross_amount DESC), sum(p.gross_amount), count(*) INTO v_ids, v_sum, v_n
        FROM public.payables p
       WHERE p.company_id = s.company_id AND public.riba_id_norm(p.supplier_vat) = r.vat
         AND COALESCE(p.status::text, '') <> 'annullato' AND NOT COALESCE(p.is_placeholder, false)
         AND p.bank_transaction_id IS NULL AND NOT (p.id = ANY (v_used))
         AND ((p.gross_amount > 0 AND p.invoice_number = ANY (r.fatt) AND p.due_date BETWEEN r.due - 12 AND r.due + 12 AND public.fn_payable_is_riba(p.id))
           OR (p.gross_amount < 0 AND p.invoice_number = ANY (r.nc) AND NOT COALESCE(p.closed_manually, false)));
      IF v_n IS DISTINCT FROM cardinality(r.fatt) + cardinality(r.nc) OR abs(v_sum - r.amt) > 0.01 THEN
        RAISE EXCEPTION '640: riga % (%): % rate per %, effetto %', r.row_no, r.benef, v_n, v_sum, r.amt;
      END IF;
      v_used := v_used || v_ids;
    END IF;
    INSERT INTO public.riba_distinta_lines (distinta_id, company_id, row_no, raw_supplier, raw_vat, raw_invoice, raw_causale, raw_amount, raw_due_date,
           match_status, matched_payable_ids, matched_payable_id, matched_supplier_id, note)
    VALUES (v_dist, s.company_id, r.row_no, r.benef, r.vat, r.causale, r.causale, r.amt, r.due,
           CASE WHEN v_ids IS NULL THEN 'unmatched' ELSE 'matched' END, v_ids, v_ids[1],
           (SELECT supplier_id FROM public.payables WHERE id = v_ids[1]),
           CASE WHEN v_ids IS NULL THEN 'da comporre: le rate non tornano al centesimo' ELSE 'in attesa dell''addebito della banca' END);

    -- 4) Le note di credito dell'effetto.
    IF cardinality(r.nc) > 0 THEN
      SELECT id INTO STRICT v_inv FROM public.payables WHERE id = ANY (v_ids) AND gross_amount > 0;
      SELECT id INTO STRICT v_nc  FROM public.payables WHERE id = ANY (v_ids) AND gross_amount < 0;
      PERFORM public.compensate_payable_with_credit_note(v_inv, v_nc, NULL, r.due,
        'Compensata nella RiBa del ' || to_char(r.due, 'DD/MM/YYYY') || ' («' || r.causale || '»)', 'Correzione 640');
    END IF;
  END LOOP;

  UPDATE public.riba_distinte SET
    matched_count = (SELECT count(*) FROM public.riba_distinta_lines WHERE distinta_id = v_dist AND match_status = 'matched'),
    matched_total = 0 WHERE id = v_dist;
END $$;

COMMIT;

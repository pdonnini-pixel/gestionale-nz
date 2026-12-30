-- NZ_ONLY_20261230_641_quattro_effetti_composti.sql — solo NZ. Dati, 30/12/2026.
-- Autorizzata da Patrizio il 30/12/2026 («Abbina i quattro effetti»).
--
-- Compone quattro dei cinque effetti rimasti aperti nella distinta dell'Excel di dicembre
-- (NZ_ONLY_20261230_640). SHINE resta fuori: mancano 3.123,20 non spiegati.
--   MIAN        62.112,75 = 16 rate 63.466,02 - 151 r.3 (173,24) - 171 r.2 (116,10) - 194 r.1 (1.063,93)
--   GRUPPO FB   27.324,99 = 6431 r.1 (29.225,35) - 6191 r.1 (1.900,36)
--   TANESINI     4.707,37 = 14 rate 4.729,33 - 5/326 r.2 (21,96)
--   S.B.A.       1.495,87 = 1067 r.1 (1.697,63) - 157 r.1 (201,76)
-- Le note 194 e 6191 si dividono in tre, la 157 in due, come gia' fatto per 151, 171, 142 e 326.
-- Il centesimo dell'arrotondamento sta dove lo ha messo il fornitore, cosi' l'effetto torna
-- esatto: l'aggancio dell'addebito (try_match_riba_effetti_da_distinta) non accetta scarti.
-- Nessuna fattura diventa pagata qui: le righe restano `matched` fino all'addebito.
-- Rollback: NZ_ONLY_20261230_641_quattro_effetti_composti_ROLLBACK.sql

BEGIN;

CREATE TABLE public._bkp_641_rate AS
SELECT p.* FROM public.payables p WHERE p.id IN (
  '98d96bb2-1a8b-45bd-8044-534cd92b3962','5209d663-03e0-47e6-b9ee-da89eb02d143','41cc50c5-660c-4c52-86d1-33449e56c657',
  '7120656a-ae68-4034-a7af-a624b536c143','93a96175-4ae8-45df-96cc-8c77b42d3331','8e5d0a6c-5fda-4292-8f26-d6826b5b7438',
  'c3d29b6f-c6c9-413e-9194-b6caaf771761','274c7aef-8723-4198-9064-afed7df5bc0e',
  'cbcb0b8d-97d8-426f-867d-3a7761a103ce','86974ca0-d288-4f2d-8bb2-c0dc33a93d0d');
CREATE TABLE public._bkp_641_righe AS
SELECT l.* FROM public.riba_distinta_lines l JOIN public.riba_distinte d ON d.id = l.distinta_id
 WHERE d.content_hash = 'b9a33bd48071df26d939c4bc4a98cc60b5c9b3c113b3dba55b4a0d5753562682' AND l.row_no IN (3, 4, 8, 20);
CREATE TABLE public._bkp_641_nuove (id uuid PRIMARY KEY, madre uuid NOT NULL);
REVOKE ALL ON public._bkp_641_rate, public._bkp_641_righe, public._bkp_641_nuove FROM PUBLIC, anon, authenticated;
ALTER TABLE public._bkp_641_rate ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._bkp_641_righe ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._bkp_641_nuove ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  r record; q record; v_n int; v_sum numeric; v_dist uuid; v_co uuid; v_ids uuid[]; v_cols text; v_vals text; v_new uuid; v_nc uuid;
  v_prima numeric; v_dopo numeric; v_vats text[] := ARRAY['09215381212','03612621213','02206840395','03507621211'];
BEGIN
  SELECT id, company_id INTO STRICT v_dist, v_co FROM public.riba_distinte
   WHERE content_hash = 'b9a33bd48071df26d939c4bc4a98cc60b5c9b3c113b3dba55b4a0d5753562682' AND status = 'confermata';
  SELECT count(*), sum(raw_amount) INTO v_n, v_sum FROM public._bkp_641_righe WHERE match_status = 'unmatched';
  IF v_n <> 4 OR v_sum <> 95640.98 THEN RAISE EXCEPTION '641: attese 4 righe aperte per 95640.98, trovate % per %', v_n, v_sum; END IF;
  SELECT count(*) INTO v_n FROM public._bkp_641_rate
   WHERE company_id = v_co AND COALESCE(amount_paid, 0) = 0 AND bank_transaction_id IS NULL AND NOT COALESCE(closed_manually, false)
     AND status::text IN ('da_pagare', 'in_scadenza', 'nota_credito');
  IF v_n <> 10 THEN RAISE EXCEPTION '641: attese 10 rate libere, trovate %', v_n; END IF;
  SELECT sum(gross_amount) INTO v_prima FROM public.payables
   WHERE company_id = v_co AND public.riba_id_norm(supplier_vat) = ANY (v_vats) AND status::text <> 'annullato';

  -- 1) Le tre note divise in rate. Le rate 2 e 3 nascono come copia della nota.
  FOR r IN SELECT * FROM (VALUES
      ('98d96bb2-1a8b-45bd-8044-534cd92b3962'::uuid, -3191.83, 3),
      ('5209d663-03e0-47e6-b9ee-da89eb02d143'::uuid, -5701.06, 3),
      ('41cc50c5-660c-4c52-86d1-33449e56c657'::uuid,  -403.52, 2)) AS t(id, tot, parti) LOOP
    UPDATE public.payables SET installment_total = r.parti
     WHERE id = r.id AND gross_amount = r.tot AND installment_number = 1 AND installment_total = 1;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n <> 1 THEN RAISE EXCEPTION '641: la nota % non e'' una rata unica da %', r.id, r.tot; END IF;
    FOR q IN SELECT * FROM (VALUES
        ('98d96bb2-1a8b-45bd-8044-534cd92b3962'::uuid, 1,  -872.08, -191.85, DATE '2026-12-31'),
        ('98d96bb2-1a8b-45bd-8044-534cd92b3962'::uuid, 2,  -872.08, -191.87, DATE '2027-01-31'),
        ('98d96bb2-1a8b-45bd-8044-534cd92b3962'::uuid, 3,  -872.09, -191.86, DATE '2027-02-28'),
        ('5209d663-03e0-47e6-b9ee-da89eb02d143'::uuid, 1, -1557.67, -342.69, DATE '2026-12-31'),
        ('5209d663-03e0-47e6-b9ee-da89eb02d143'::uuid, 2, -1557.67, -342.68, DATE '2027-01-31'),
        ('5209d663-03e0-47e6-b9ee-da89eb02d143'::uuid, 3, -1557.66, -342.69, DATE '2027-02-28'),
        ('41cc50c5-660c-4c52-86d1-33449e56c657'::uuid, 1,  -165.38,  -36.38, DATE '2026-12-31'),
        ('41cc50c5-660c-4c52-86d1-33449e56c657'::uuid, 2,  -165.37,  -36.39, DATE '2027-01-31')) AS x(id, rata, net, vat, due)
      WHERE x.id = r.id ORDER BY x.rata DESC LOOP
      IF q.rata = 1 THEN
        UPDATE public.payables SET net_amount = q.net, vat_amount = q.vat, gross_amount = q.net + q.vat, due_date = q.due,
               notes = concat_ws(E'\n', NULLIF(btrim(notes), ''), '30/12/2026: nota divisa in ' || r.parti
                 || ' rate, il fornitore la scala su piu'' effetti (Patrizio, 641).')
         WHERE id = r.id;
      ELSE
        SELECT string_agg(quote_ident(c.column_name), ', ' ORDER BY c.ordinal_position),
               string_agg(CASE c.column_name
                 WHEN 'installment_number' THEN q.rata::text
                 WHEN 'net_amount' THEN quote_literal(q.net)
                 WHEN 'vat_amount' THEN quote_literal(q.vat)
                 WHEN 'gross_amount' THEN quote_literal(q.net + q.vat)
                 WHEN 'due_date' THEN quote_literal(q.due) || '::date'
                 WHEN 'acube_uuid' THEN 'NULL'
                 WHEN 'notes' THEN quote_literal('30/12/2026: rata ' || q.rata || ' di ' || r.parti
                      || ' della nota, da scalare su un effetto successivo (641).')
                 WHEN 'created_at' THEN 'now()' WHEN 'updated_at' THEN 'now()'
                 ELSE quote_ident(c.column_name) END, ', ' ORDER BY c.ordinal_position)
          INTO v_cols, v_vals
          FROM information_schema.columns c
         WHERE c.table_schema = 'public' AND c.table_name = 'payables' AND c.is_generated = 'NEVER'
           AND c.column_name NOT IN ('id', 'cash_movement_id');
        v_new := NULL;
        EXECUTE format('INSERT INTO public.payables (%s) SELECT %s FROM public.payables WHERE id = $1 RETURNING id', v_cols, v_vals)
           INTO v_new USING r.id;
        IF v_new IS NULL THEN RAISE EXCEPTION '641: rata % della nota % non creata', q.rata, r.id; END IF;
        INSERT INTO public._bkp_641_nuove VALUES (v_new, r.id);
      END IF;
    END LOOP;
  END LOOP;
  SELECT sum(gross_amount) INTO v_dopo FROM public.payables
   WHERE company_id = v_co AND public.riba_id_norm(supplier_vat) = ANY (v_vats) AND status::text <> 'annullato';
  IF v_prima IS DISTINCT FROM v_dopo THEN RAISE EXCEPTION '641: il debito passa da % a %', v_prima, v_dopo; END IF;

  -- 2) Ogni effetto: le fatture citate, le sue note, il conto esatto; poi le note si scalano su una fattura.
  FOR r IN SELECT * FROM (VALUES
      (3,  '03612621213', ARRAY['6431'], ARRAY['5209d663-03e0-47e6-b9ee-da89eb02d143']::uuid[], '274c7aef-8723-4198-9064-afed7df5bc0e'::uuid, 1),
      (4,  '09215381212', ARRAY['948','979','998','1024','1025','1039','1077','1097','1100','1112','1130','1131','1193','1229','1233','1235'],
           ARRAY['7120656a-ae68-4034-a7af-a624b536c143','93a96175-4ae8-45df-96cc-8c77b42d3331','98d96bb2-1a8b-45bd-8044-534cd92b3962']::uuid[],
           'c3d29b6f-c6c9-413e-9194-b6caaf771761'::uuid, 16),
      (8,  '02206840395', ARRAY['8/2122','8/2123','8/2124','8/2125','8/2126','8/2127','8/2128','8/2236','8/2237','8/2238','8/2239','8/2240','8/2241','8/2242'],
           ARRAY['8e5d0a6c-5fda-4292-8f26-d6826b5b7438']::uuid[], 'cbcb0b8d-97d8-426f-867d-3a7761a103ce'::uuid, 14),
      (20, '03507621211', ARRAY['1067FV2026'], ARRAY['41cc50c5-660c-4c52-86d1-33449e56c657']::uuid[], '86974ca0-d288-4f2d-8bb2-c0dc33a93d0d'::uuid, 1)
    ) AS t(row_no, vat, fatt, nc, su, quante)
    JOIN public._bkp_641_righe b USING (row_no) ORDER BY row_no LOOP
    SELECT array_agg(p.id ORDER BY p.gross_amount DESC, p.id), count(*), sum(p.gross_amount) INTO v_ids, v_n, v_sum
      FROM public.payables p
     WHERE p.company_id = v_co AND public.riba_id_norm(p.supplier_vat) = r.vat AND p.bank_transaction_id IS NULL
       AND COALESCE(p.amount_paid, 0) = 0 AND NOT COALESCE(p.is_placeholder, false)
       AND p.status::text IN ('da_pagare', 'in_scadenza', 'nota_credito')
       AND (p.id = ANY (r.nc) OR (p.gross_amount > 0 AND p.invoice_number = ANY (r.fatt) AND p.due_date = DATE '2026-12-31'));
    IF r.raw_vat IS DISTINCT FROM r.vat OR v_n <> r.quante + cardinality(r.nc) OR v_sum <> r.raw_amount OR NOT (r.su = ANY (v_ids)) THEN
      RAISE EXCEPTION '641: riga %: % rate per %, effetto %', r.row_no, v_n, v_sum, r.raw_amount;
    END IF;
    IF EXISTS (SELECT 1 FROM public.riba_distinta_lines l WHERE l.matched_payable_ids && v_ids AND l.id <> r.id)
      THEN RAISE EXCEPTION '641: riga %: una rata e'' gia'' in un altro effetto', r.row_no; END IF;

    UPDATE public.riba_distinta_lines SET match_status = 'matched', matched_payable_ids = v_ids, matched_payable_id = v_ids[1],
           matched_supplier_id = (SELECT supplier_id FROM public.payables WHERE id = v_ids[1]),
           note = 'composta il 30/12/2026 (Patrizio, 641), in attesa dell''addebito della banca'
     WHERE id = r.id;
    FOREACH v_nc IN ARRAY r.nc LOOP
      PERFORM public.compensate_payable_with_credit_note(r.su, v_nc, NULL, r.raw_due_date,
        'Compensata nella RiBa del ' || to_char(r.raw_due_date, 'DD/MM/YYYY') || ' («' || r.raw_causale || '»)', 'Correzione 641');
    END LOOP;
    SELECT sum(amount_remaining) INTO v_sum FROM public.payables WHERE id = ANY (v_ids);
    IF v_sum <> r.raw_amount THEN RAISE EXCEPTION '641: riga %: residuo % invece di %', r.row_no, v_sum, r.raw_amount; END IF;
  END LOOP;

  UPDATE public.riba_distinte SET matched_count = (SELECT count(*) FROM public.riba_distinta_lines
     WHERE distinta_id = v_dist AND match_status = 'matched') WHERE id = v_dist;
  -- PROVA
END $$;

COMMIT;

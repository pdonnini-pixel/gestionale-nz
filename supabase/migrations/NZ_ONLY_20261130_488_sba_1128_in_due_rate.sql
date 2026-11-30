-- =============================================================================
-- NZ_ONLY — S.B.A. 1128FV2026: la fattura nata a rata unica torna in due rate
-- Applicata su NZ il 30/11/2026 via MCP. Dati NZ-specifici: non si replica.
-- Nessun DELETE: si aggiunge la seconda rata e si dimezza la prima.
-- Backup in public._bkp_sba_1128_20261130.
-- =============================================================================
--
-- PERCHE'. Con la scheda a rata unica (05/11 - 30/11/2026) una sola fattura S.B.A.
-- e' nata con una rata sola: la 1128FV2026 del 07/11/2026, 5.228,55 al 31/01/2027.
-- Tornati all'accordo vero (2 rate a meta', migration 487), anche questa va divisa,
-- altrimenti la prossima distinta non la ritrova.
--
-- DATE E IMPORTI. Non sono scritti a mano: li da' fn_supplier_installment_schedule,
-- la stessa funzione che usa il resto del gestionale, con emissione 07/11/2026,
-- base fine mese, prima rata a 60 giorni, 2 rate:
--   rata 1  2.614,28  31/01/2027      rata 2  2.614,27  28/02/2027
--
-- LA RATA NUOVA. E' la copia della prima (centro di costo, negozio, categoria,
-- metodo di pagamento e tutto il resto restano gli stessi). Si copiano tutte le
-- colonne tranne:
--   * id                 → nuovo (DEFAULT)
--   * cash_movement_id   → GENERATED, non si scrive mai
--   * acube_uuid         → NULL, perche' e' unico e appartiene alla rata 1
--                          (e' il pattern delle rate 2 che genera il sistema)
-- e tranne quelle che cambiano per forza (numero e totale rata, importi, scadenza,
-- stato del pagamento, note, date di creazione). I valori giusti si mettono
-- NELL'INSERT, non dopo: due indici unici
-- (payables_company_supplier_invoice_installment_key e
-- payables_company_einvoice_installment_uniq) rifiuterebbero una copia con lo
-- stesso numero di rata.
--
-- GUARDIE. Si ferma se la fattura non e' piu' a rata unica, se e' stata pagata o
-- agganciata a un movimento, o se le due rate non sommano all'importo di prima.
--
-- DA SAPERE, SE SI RIUSA QUESTO SCHEMA (rilievo del revisore-codice). La rata nuova
-- eredita per copia anche `withholding_amount` (intero, NON diviso), `postponed_to`,
-- `postpone_count`, `verified`, `closed_manually`, `manual_close_reason` e `priority`.
-- Sulla 1128FV2026 sono tutti neutri, verificato sui dati il 30/11/2026 (ritenuta 0,
-- nessun rinvio, non verificata, non chiusa a mano, priorita' 0), quindi qui non
-- cambia niente. Su un'altra fattura andrebbero azzerati o divisi: chi copia questo
-- blocco li aggiunga all'elenco dei campi da mettere a posto nell'INSERT.
--
-- Rollback: NZ_ONLY_20261130_488_sba_1128_in_due_rate_ROLLBACK.sql
-- =============================================================================

BEGIN;

CREATE TABLE public._bkp_sba_1128_20261130 AS
SELECT p.* FROM public.payables p
WHERE p.supplier_id = 'd1e4ac7b-507e-45d0-85f9-23391ab5e414'
  AND p.invoice_number = '1128FV2026';
ALTER TABLE public._bkp_sba_1128_20261130 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_sba_1128_20261130 FROM anon, authenticated;

DO $$
DECLARE
  v_id    uuid;
  v_gross numeric;
  v_net   numeric;
  v_vat   numeric;
  v_emiss date;
  v_cols  text;
  v_vals  text;
  v_new   uuid;
  r1      record;
  r2      record;
  v_somma numeric;
  v_nota  text := '30/11/2026: seconda rata creata dividendo in due la 1128FV2026'
                  || ' (accordo S.B.A. a 2 rate, Patrizio).';
BEGIN
  SELECT p.id, p.gross_amount, p.net_amount, p.vat_amount, p.invoice_date
    INTO v_id, v_gross, v_net, v_vat, v_emiss
    FROM public.payables p
   WHERE p.supplier_id = 'd1e4ac7b-507e-45d0-85f9-23391ab5e414'
     AND p.invoice_number = '1128FV2026'
     AND COALESCE(p.installment_total, 1) = 1
     AND COALESCE(p.amount_paid, 0) = 0
     AND p.bank_transaction_id IS NULL
     AND COALESCE(p.status::text, '') IN ('da_pagare', 'in_scadenza', 'scaduto');
  IF v_id IS NULL THEN
    RAISE EXCEPTION 'S.B.A. 1128FV2026: non e'' piu'' una rata unica da dividere (pagata, agganciata o gia'' divisa)';
  END IF;

  SELECT * INTO r1 FROM public.fn_supplier_installment_schedule(v_emiss, 'fine_mese', 60, 2, v_gross) WHERE rata = 1;
  SELECT * INTO r2 FROM public.fn_supplier_installment_schedule(v_emiss, 'fine_mese', 60, 2, v_gross) WHERE rata = 2;
  IF r1.importo IS NULL OR r2.importo IS NULL THEN
    RAISE EXCEPTION 'S.B.A. 1128FV2026: il piano a 2 rate non e'' stato calcolato';
  END IF;
  IF round(r1.importo + r2.importo, 2) <> round(v_gross, 2) THEN
    RAISE EXCEPTION 'S.B.A. 1128FV2026: le due rate (% + %) non tornano a %', r1.importo, r2.importo, v_gross;
  END IF;

  SELECT string_agg(quote_ident(c.column_name), ', ' ORDER BY c.ordinal_position),
         string_agg(
           CASE c.column_name
             WHEN 'installment_number'   THEN '2'
             WHEN 'installment_total'    THEN '2'
             WHEN 'gross_amount'         THEN quote_literal(r2.importo)
             WHEN 'net_amount'           THEN quote_literal(round(v_net * r2.importo / v_gross, 2))
             WHEN 'vat_amount'           THEN quote_literal(round(v_vat * r2.importo / v_gross, 2))
             WHEN 'due_date'             THEN quote_literal(r2.due_date)
             WHEN 'original_due_date'    THEN quote_literal(r2.due_date)
             WHEN 'amount_paid'          THEN '0'
             WHEN 'payment_date'         THEN 'NULL'
             WHEN 'is_provisional_paid'  THEN 'false'
             WHEN 'provisional_paid_at'  THEN 'NULL'
             WHEN 'bank_transaction_id'  THEN 'NULL'
             WHEN 'acube_uuid'           THEN 'NULL'
             WHEN 'notes'                THEN quote_literal(v_nota)
             WHEN 'created_at'           THEN 'now()'
             WHEN 'updated_at'           THEN 'now()'
             ELSE quote_ident(c.column_name)
           END, ', ' ORDER BY c.ordinal_position)
    INTO v_cols, v_vals
    FROM information_schema.columns c
   WHERE c.table_schema = 'public' AND c.table_name = 'payables'
     AND c.column_name NOT IN ('id', 'cash_movement_id');

  EXECUTE format('INSERT INTO public.payables (%s) SELECT %s FROM public.payables WHERE id = $1 RETURNING id',
                 v_cols, v_vals)
     INTO v_new USING v_id;
  IF v_new IS NULL THEN
    RAISE EXCEPTION 'S.B.A. 1128FV2026: la seconda rata non e'' stata creata';
  END IF;

  UPDATE public.payables
     SET gross_amount = r1.importo,
         net_amount = round(v_net * r1.importo / v_gross, 2),
         vat_amount = round(v_vat * r1.importo / v_gross, 2),
         due_date = r1.due_date, original_due_date = r1.due_date,
         installment_number = 1, installment_total = 2,
         notes = COALESCE(notes || ' | ', '')
                 || '30/11/2026: divisa in 2 rate a meta'' (accordo S.B.A. a 2 rate, Patrizio).',
         updated_at = now()
   WHERE id = v_id;

  SELECT round(sum(gross_amount), 2) INTO v_somma FROM public.payables
   WHERE supplier_id = 'd1e4ac7b-507e-45d0-85f9-23391ab5e414' AND invoice_number = '1128FV2026'
     AND COALESCE(status::text, '') <> 'annullato';
  IF v_somma <> round(v_gross, 2) THEN
    RAISE EXCEPTION 'S.B.A. 1128FV2026: dopo la divisione la somma e'' % invece di %', v_somma, v_gross;
  END IF;

  INSERT INTO public.payable_actions (payable_id, action_type, old_due_date, new_due_date, amount, note, performed_at)
  VALUES (v_id, 'ricalcolo_piano', r1.due_date, r1.due_date, r1.importo,
          'S.B.A. 1128FV2026 rata 1/2: divisa in due rate a meta'' (Patrizio 30/11/2026)', now()),
         (v_new, 'ricalcolo_piano', NULL, r2.due_date, r2.importo,
          'S.B.A. 1128FV2026 rata 2/2: creata dividendo la rata unica (Patrizio 30/11/2026)', now());

  RAISE NOTICE 'S.B.A. 1128FV2026: % al % e % al %', r1.importo, r1.due_date, r2.importo, r2.due_date;
END $$;

COMMIT;

-- =============================================================================
-- VERIFICA
--   SELECT invoice_number, installment_number, installment_total, gross_amount, due_date, status
--     FROM public.payables
--    WHERE supplier_id = 'd1e4ac7b-507e-45d0-85f9-23391ab5e414' AND invoice_number = '1128FV2026'
--    ORDER BY installment_number;
-- Atteso: 2.614,28 al 31/01/2027 (rata 1/2) e 2.614,27 al 28/02/2027 (rata 2/2).
-- =============================================================================

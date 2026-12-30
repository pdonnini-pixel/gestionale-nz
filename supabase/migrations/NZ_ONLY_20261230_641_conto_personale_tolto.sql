-- NZ_ONLY 641 - Fuori il conto BCC che finisce 6980: e' personale, non di New Zago.
--
-- L'intestatario lo dichiara la banca (acube_accounts.extra) ed e' una persona. Deciso da
-- Patrizio il 30/12/2026: «Togli conto e correggi». Si tolgono i 142 movimenti scaricati
-- dalla banca dal 28/12, con copia.
--
-- La riga di bank_accounts RESTA, spenta e scollegata: sotto ci sono 1.066 movimenti
-- storici caricati da file, che sono dell'azienda e non si toccano.
--
-- La fattura DA YONG 433 era gia' chiusa a mano il 04/12 come rimborso: resta pagata, si
-- sgancia solo dal movimento personale.
--
-- Solo NZ. Va PRIMA della 642, che si ferma se un conto attivo non e' riconosciuto. Rollback: NZ_ONLY_20261230_641_conto_personale_tolto_ROLLBACK.sql

BEGIN;

CREATE TABLE public._bkp_641_conto AS SELECT * FROM public.bank_accounts WHERE iban LIKE 'IT%016980';
CREATE TABLE public._bkp_641_acube AS SELECT * FROM public.acube_accounts WHERE iban LIKE 'IT%016980';
CREATE TABLE public._bkp_641_movimenti AS
SELECT t.* FROM public.bank_transactions t
 WHERE t.bank_account_id IN (SELECT id FROM public._bkp_641_conto)
   -- anche gli storici da file hanno source 'acube_ob': li distinguono origine e data
   AND t.created_at >= '2026-12-28' AND t.raw_data->>'origin' IS DISTINCT FROM 'storico_ec';
CREATE TABLE public._bkp_641_log AS
SELECT x.* FROM public.reconciliation_log x WHERE x.bank_transaction_id IN (SELECT id FROM public._bkp_641_movimenti);
CREATE TABLE public._bkp_641_scadenze AS
SELECT x.* FROM public.payables x
 WHERE x.bank_transaction_id IN (SELECT id FROM public._bkp_641_movimenti) OR x.cash_movement_id IN (SELECT id FROM public._bkp_641_movimenti);

REVOKE ALL ON public._bkp_641_conto, public._bkp_641_acube, public._bkp_641_movimenti,
              public._bkp_641_log, public._bkp_641_scadenze FROM PUBLIC, anon, authenticated;
ALTER TABLE public._bkp_641_conto     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._bkp_641_acube     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._bkp_641_movimenti ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._bkp_641_log       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._bkp_641_scadenze  ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE v int;
BEGIN
  SELECT count(*) INTO v FROM public._bkp_641_conto;      IF v <> 1   THEN RAISE EXCEPTION 'conti %', v; END IF;
  SELECT count(*) INTO v FROM public._bkp_641_acube;      IF v <> 1   THEN RAISE EXCEPTION 'righe A-Cube %', v; END IF;
  SELECT count(*) INTO v FROM public._bkp_641_movimenti;  IF v <> 142 THEN RAISE EXCEPTION 'movimenti % invece di 142', v; END IF;
  SELECT count(*) INTO v FROM public._bkp_641_log;        IF v <> 12  THEN RAISE EXCEPTION 'righe di riconciliazione % invece di 12', v; END IF;
  SELECT count(*) INTO v FROM public._bkp_641_scadenze WHERE closed_manually AND status = 'pagato';
  IF v <> 1 THEN RAISE EXCEPTION 'scadenze chiuse a mano % invece di 1', v; END IF;
  SELECT count(*) INTO v FROM public._bkp_641_scadenze;   IF v <> 1   THEN RAISE EXCEPTION 'scadenze % invece di 1', v; END IF;
  -- niente altro deve dipendere da questi movimenti (alcune FK cancellano a cascata)
  SELECT (SELECT count(*) FROM public.acube_transactions WHERE acube_account_uuid IN (SELECT uuid FROM public._bkp_641_acube))
       + (SELECT count(*) FROM public.payroll_payment_links WHERE bank_transaction_id IN (SELECT id FROM public._bkp_641_movimenti))
       + (SELECT count(*) FROM public.closing_bank_matches WHERE bank_transaction_id IN (SELECT id FROM public._bkp_641_movimenti))
       + (SELECT count(*) FROM public.cash_movement_ai WHERE bank_transaction_id IN (SELECT id FROM public._bkp_641_movimenti))
       + (SELECT count(*) FROM public.reconciliation_coppie_escluse WHERE bank_transaction_id IN (SELECT id FROM public._bkp_641_movimenti))
       + (SELECT count(*) FROM public.electronic_invoices WHERE bank_transaction_id IN (SELECT id FROM public._bkp_641_movimenti) OR cash_movement_id IN (SELECT id FROM public._bkp_641_movimenti))
       + (SELECT count(*) FROM public.fiscal_deadlines WHERE bank_transaction_id IN (SELECT id FROM public._bkp_641_movimenti))
       + (SELECT count(*) FROM public.bank_document_questions WHERE bank_transaction_id IN (SELECT id FROM public._bkp_641_movimenti))
       + (SELECT count(*) FROM public.bank_statement_lines WHERE bank_transaction_id IN (SELECT id FROM public._bkp_641_movimenti))
       + (SELECT count(*) FROM public.bank_statements WHERE settled_bank_transaction_id IN (SELECT id FROM public._bkp_641_movimenti))
       + (SELECT count(*) FROM public.acquirer_fees WHERE bank_transaction_id IN (SELECT id FROM public._bkp_641_movimenti))
       + (SELECT count(*) FROM public.outlet_daily_closings WHERE deposit_bank_transaction_id IN (SELECT id FROM public._bkp_641_movimenti))
       + (SELECT count(*) FROM public.outlet_daily_closing_deposits WHERE bank_transaction_id IN (SELECT id FROM public._bkp_641_movimenti))
    INTO v;
  IF v <> 0 THEN RAISE EXCEPTION 'Altre % righe dipendono da questi movimenti: fermarsi', v; END IF;
END $$;

INSERT INTO public.bank_conti_esclusi (company_id, iban, motivo)
SELECT company_id, iban, 'Conto personale, non di New Zago (intestatario dichiarato dalla banca). '
       'Entrato con il consenso BCC, tolto il 30/12/2026 con la migration 641 su decisione di Patrizio.'
  FROM public._bkp_641_conto
ON CONFLICT (company_id, iban) DO NOTHING;

UPDATE public.payables SET bank_transaction_id = NULL -- cash_movement_id e' calcolata da questa (034)
 WHERE id IN (SELECT id FROM public._bkp_641_scadenze);
DELETE FROM public.reconciliation_log WHERE id IN (SELECT id FROM public._bkp_641_log);
DELETE FROM public.bank_transactions WHERE id IN (SELECT id FROM public._bkp_641_movimenti);
DELETE FROM public.acube_accounts WHERE uuid IN (SELECT uuid FROM public._bkp_641_acube);
UPDATE public.bank_accounts
   SET is_active = false, acube_account_uuid = NULL, current_balance = 0, updated_at = now()
 WHERE id IN (SELECT id FROM public._bkp_641_conto);

DO $$
DECLARE v int;
BEGIN
  SELECT count(*) INTO v FROM public.bank_transactions WHERE bank_account_id IN (SELECT id FROM public._bkp_641_conto);
  IF v <> 1066 THEN RAISE EXCEPTION 'storici rimasti % invece di 1066', v; END IF;
  SELECT count(*) INTO v FROM public.payables p JOIN public._bkp_641_scadenze b USING (id)
   WHERE p.status = b.status AND p.amount_paid = b.amount_paid AND p.closed_manually;
  IF v <> 1 THEN RAISE EXCEPTION 'la fattura 433 ha cambiato stato'; END IF;
END $$;

COMMIT;

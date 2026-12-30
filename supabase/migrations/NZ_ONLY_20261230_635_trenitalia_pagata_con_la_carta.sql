-- NZ_ONLY_20261230_635 — la fattura Trenitalia 13,20 e' pagata con la carta, non col bonifico
--
-- Patrizio, 30/12/2026: «se l'estratto della carta dice che e' stata pagata con la carta,
-- non c'e' da fare domande. E' certo, vuol dire che il gestionale per qualche motivo ha
-- sbagliato.»
--
-- I FATTI. L'estratto «Carta credito BCC *3145» di settembre 2026 porta la riga
-- «TRENITALIA - LEFRECCE ROMA ITA» del 15/09/2026 per 13,20 €, ed e' la fattura
-- 2026/9002366825. Quell'estratto e' saldato dall'addebito del 26/10/2026. La fattura
-- pero' nel gestionale e' agganciata al bonifico del 29/09/2026 da 88,50 €, che paga
-- altre quattro fatture Trenitalia (24,80 + 23,40 + 3,20 + 23,40 = 74,80).
-- Il documento della banca comanda: la fattura e' pagata con la carta.
--
-- COSA FA, solo su questa fattura:
--   - la aggancia all'addebito della carta del 26/10/2026, come tutte le altre spese di
--     quell'estratto (regola R27), e mette la data della spesa, 15/09/2026;
--   - archivia la riga di riconciliazione che la legava al bonifico, scrivendo perche';
--   - chiude la domanda «pagata due volte» con la spiegazione.
-- Non tocca le altre quattro fatture del bonifico ne' il bonifico stesso.
--
-- NOTA DA GUARDARE A PARTE (non la tocca questa migration): tolta la 13,20, il bonifico
-- del 29/09 resta con 74,80 di fatture su 88,50, cioe' 13,70 non spiegati. Non e' la
-- stessa cifra, quindi non e' la fattura di qui: e' un'altra fattura che manca.
--
-- Rollback: NZ_ONLY_20261230_635_trenitalia_pagata_con_la_carta_ROLLBACK.sql

BEGIN;

CREATE TABLE IF NOT EXISTS public._bkp_635_payable AS
SELECT * FROM public.payables WHERE invoice_number = '2026/9002366825';

CREATE TABLE IF NOT EXISTS public._bkp_635_log AS
SELECT * FROM public.reconciliation_log
 WHERE payable_id IN (SELECT id FROM public._bkp_635_payable);

CREATE TABLE IF NOT EXISTS public._bkp_635_domande AS
SELECT * FROM public.bank_document_questions
 WHERE kind = 'carta_fattura_gia_pagata' AND status = 'aperta'
   AND (context->>'payable_id')::uuid IN (SELECT id FROM public._bkp_635_payable);

REVOKE ALL ON public._bkp_635_payable, public._bkp_635_log, public._bkp_635_domande
  FROM PUBLIC, anon, authenticated;
ALTER TABLE public._bkp_635_payable  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._bkp_635_log      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._bkp_635_domande  ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  v_pay uuid;
  v_addebito uuid;
  v_bonifico uuid;
  v_n int;
BEGIN
  SELECT id, bank_transaction_id INTO v_pay, v_bonifico FROM public._bkp_635_payable;
  IF v_pay IS NULL THEN RAISE EXCEPTION 'La fattura 2026/9002366825 non c''e'': mi fermo'; END IF;

  -- L'addebito che salda l'estratto carta dove sta la spesa.
  SELECT s.settled_bank_transaction_id INTO v_addebito
    FROM public.card_transactions c JOIN public.bank_statements s ON s.id = c.statement_id
   WHERE c.payable_id = v_pay OR v_pay = ANY (COALESCE(c.extra_payable_ids, '{}'::uuid[]))
   LIMIT 1;
  IF v_addebito IS NULL THEN
    RAISE EXCEPTION 'Non trovo l''addebito della carta per questa fattura: mi fermo';
  END IF;
  IF v_addebito = v_bonifico THEN
    RAISE NOTICE 'La fattura e'' gia'' sull''addebito della carta: non tocco niente';
    RETURN;
  END IF;

  UPDATE public.payables
     SET bank_transaction_id = v_addebito,
         payment_date = DATE '2026-09-15',
         payment_method = 'carta_credito'
   WHERE id = v_pay;

  INSERT INTO public.document_corrections
    (company_id, statement_id, document_label, target_table, target_id, field, old_value, new_value, reason)
  SELECT p.company_id, NULL, 'Estratto Carta credito BCC *3145 09/2026', 'payables', v_pay,
         'bank_transaction_id', v_bonifico::text, v_addebito::text,
         'migration 635: l''estratto della carta dice che la fattura e'' pagata con la carta il 15/09/2026'
    FROM public._bkp_635_payable p;

  UPDATE public.reconciliation_log
     SET status = 'rejected',
         notes = COALESCE(notes, '') || ' | 30/12/2026 (migration 635): la fattura e'' pagata con la carta '
                 || '(estratto Carta credito BCC *3145 09/2026, spesa del 15/09), non con questo bonifico.'
   WHERE payable_id = v_pay AND bank_transaction_id = v_bonifico AND status <> 'rejected';

  UPDATE public.bank_document_questions
     SET status = 'risolta', resolved_at = now(),
         resolution = 'Chiusa il 30/12/2026 (migration 635): l''estratto della carta comanda. La fattura '
                      || 'e'' pagata con la carta il 15/09/2026 ed e'' stata agganciata all''addebito del '
                      || '26/10/2026; l''aggancio al bonifico del 29/09 era sbagliato ed e'' stato archiviato.'
   WHERE id IN (SELECT id FROM public._bkp_635_domande) AND status = 'aperta';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RAISE NOTICE 'Domande chiuse: %', v_n;
END $$;

COMMIT;

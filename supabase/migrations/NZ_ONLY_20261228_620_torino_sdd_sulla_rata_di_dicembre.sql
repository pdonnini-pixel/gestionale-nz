-- NZ_ONLY_20261228_620_torino_sdd_sulla_rata_di_dicembre.sql — solo NZ.
-- Correzione di dati vivi di questa azienda, autorizzata da Patrizio il 28/12/2026
-- («sposta l'aggancio»).
--
-- IL CASO. L'addebito SDD del 21/12/2026 da 452,82 (451,82 + 1,00 di commissione,
-- movimento fcfbe906-948f-41da-b240-5ac90a5409c4) paga la seconda rata della fattura
-- 2084 di TORINO FASHION VILLAGE, quella del 20/12/2026. Il motore l'ha invece
-- agganciato alla terza rata, del 20/01/2027, stesso importo: le tre rate hanno la
-- stessa data fattura (04/11/2026) e lo stesso numero, quindi niente le distingueva e
-- ha deciso l'ordine del giro. La rata del 20/12 era rimasta «pagata provvisoria»
-- (is_provisional_paid, il segno dei RID arrivati a scadenza senza movimento), mentre
-- quella di gennaio risultava pagata con un mese di anticipo.
-- La causa nel motore l'hanno corretta la 617 (a parita' di data fattura decide la
-- scadenza) e la 618 con la 619 (il numero citato non salta il confronto fra rate).
-- La citazione, qui, e' verissima: la causale dice «FATT. EMESSE 9/2084 DEL 04-11-2026
-- SCADENZA 20-12-2026». Proprio per questo non bastava: il numero dice quale FATTURA,
-- non quale rata, e le tre rate portano lo stesso numero. (La scadenza scritta in
-- causale sarebbe la prova diretta, ma oggi il motore non la legge: vedi la nota.)
-- Questa migration sposta l'aggancio dove va.
--
-- COSA FA:
--   1. backup delle tre rate, del movimento e delle tre righe di log (fuori dall'API);
--   2. la rata del 20/01/2027 torna aperta: era chiusa SOLO da questo aggancio, quindi
--      qui la regola «un aggancio tolto non riapre la scadenza» non vale, perche' non
--      era chiusa altrove. Niente movimento, niente importo pagato, niente data;
--   3. la riga di log di quell'aggancio (da9a31f8) passa a 'rejected' con il motivo;
--   4. la rata del 20/12/2026 risulta pagata davvero con quel movimento, 451,82, il
--      21/12, e non e' piu' «provvisoria»;
--   5. la riga di log che il motore aveva gia' proposto per la coppia giusta
--      (176fc201, messa a 'superseded' perche' il movimento risultava gia' abbinato)
--      torna 'applied' con il suo importo: non se ne crea una nuova;
--   6. il movimento resta riconciliato e punta alla rata del 20/12.
-- La prima rata (20/11/2026, 451,81, pagata con il suo SDD) non si tocca.
--
-- Rollback: NZ_ONLY_20261228_620_torino_sdd_sulla_rata_di_dicembre_ROLLBACK.sql

BEGIN;

-- 1. BACKUP. Un CREATE TABLE AS in public eredita i SELECT di default e non accende
--    la RLS: qui sotto si chiude subito, nella stessa migration (lezione della 573).
CREATE TABLE IF NOT EXISTS public._bkp_torino_620_20261228 AS
SELECT * FROM public.payables
 WHERE id IN ('4da9c312-7ff2-49a5-a2cb-945d838dccfd',
              '98fe5b54-b317-4b4c-93ed-6224054dfdc4',
              'de3af084-f04f-4f1f-a670-83a09329ad70');

-- Tre righe di log: quella dell'aggancio sbagliato (da9a31f8), quella della coppia
-- giusta messa da parte (176fc201) e, per completezza del quadro, una vecchia proposta
-- fuzzy sulla rata di dicembre nata da un F24 del 16/12 (af29aec5, gia' 'superseded'):
-- questa la 620 non la tocca, sta nel backup solo perche' chi guardera' domani trovi
-- tutto il log di quelle righe in un posto solo.
CREATE TABLE IF NOT EXISTS public._bkp_torino_620_log_20261228 AS
SELECT * FROM public.reconciliation_log
 WHERE id IN ('da9a31f8-8f7e-4400-8cd6-de61db4667e0',
              '176fc201-86fa-48b7-b0e4-d6f968adbabd',
              'af29aec5-6f87-4bf2-8262-af987c3ed6e4');

CREATE TABLE IF NOT EXISTS public._bkp_torino_620_mov_20261228 AS
SELECT * FROM public.bank_transactions
 WHERE id = 'fcfbe906-948f-41da-b240-5ac90a5409c4';

REVOKE ALL ON public._bkp_torino_620_20261228     FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public._bkp_torino_620_log_20261228 FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public._bkp_torino_620_mov_20261228 FROM PUBLIC, anon, authenticated;
ALTER TABLE public._bkp_torino_620_20261228     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._bkp_torino_620_log_20261228 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._bkp_torino_620_mov_20261228 ENABLE ROW LEVEL SECURITY;

-- 2. GUARDIE: se lo stato di partenza non e' quello descritto, non si tocca niente
DO $$
DECLARE
  v_n integer;
BEGIN
  SELECT count(*) INTO v_n FROM public._bkp_torino_620_20261228;
  IF v_n <> 3 THEN
    RAISE EXCEPTION 'Attese 3 rate nel backup, trovate %', v_n;
  END IF;
  SELECT count(*) INTO v_n FROM public._bkp_torino_620_log_20261228;
  IF v_n <> 3 THEN
    RAISE EXCEPTION 'Attese 3 righe di log nel backup, trovate %', v_n;
  END IF;
  SELECT count(*) INTO v_n FROM public._bkp_torino_620_mov_20261228;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'Atteso 1 movimento nel backup, trovati %', v_n;
  END IF;

  SELECT count(*) INTO v_n FROM public.payables
   WHERE id = 'de3af084-f04f-4f1f-a670-83a09329ad70'
     AND invoice_number = '2084' AND due_date = DATE '2027-01-20'
     AND gross_amount = 451.82
     AND bank_transaction_id = 'fcfbe906-948f-41da-b240-5ac90a5409c4'
     AND status = 'pagato'
     AND COALESCE(closed_manually, false) = false;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'La rata del 20/01/2027 non e'' nello stato atteso (pagata da quel movimento, non chiusa a mano)';
  END IF;

  SELECT count(*) INTO v_n FROM public.payables
   WHERE id = '98fe5b54-b317-4b4c-93ed-6224054dfdc4'
     AND invoice_number = '2084' AND due_date = DATE '2026-12-20'
     AND gross_amount = 451.82
     AND bank_transaction_id IS NULL
     AND COALESCE(is_provisional_paid, false) = true
     AND COALESCE(closed_manually, false) = false;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'La rata del 20/12/2026 non e'' pagata provvisoria senza movimento';
  END IF;

  SELECT count(*) INTO v_n FROM public.bank_transactions
   WHERE id = 'fcfbe906-948f-41da-b240-5ac90a5409c4'
     AND transaction_date = DATE '2026-12-21' AND amount = -452.82
     AND reconciled_invoice_id = 'de3af084-f04f-4f1f-a670-83a09329ad70';
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'Il movimento del 21/12 da 452,82 non e'' nello stato atteso';
  END IF;

  SELECT count(*) INTO v_n FROM public.reconciliation_log
   WHERE id = 'da9a31f8-8f7e-4400-8cd6-de61db4667e0' AND status = 'applied'
     AND payable_id = 'de3af084-f04f-4f1f-a670-83a09329ad70';
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'La riga di log dell''aggancio sbagliato non e'' piu'' applied';
  END IF;

  SELECT count(*) INTO v_n FROM public.reconciliation_log
   WHERE id = '176fc201-86fa-48b7-b0e4-d6f968adbabd' AND status = 'superseded'
     AND payable_id = '98fe5b54-b317-4b4c-93ed-6224054dfdc4'
     AND bank_transaction_id = 'fcfbe906-948f-41da-b240-5ac90a5409c4';
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'La riga di log della coppia giusta non e'' piu'' superseded';
  END IF;
END $$;

-- 3. La rata di gennaio torna aperta: era chiusa solo da questo aggancio
UPDATE public.payables
   SET bank_transaction_id = NULL,
       status              = 'da_pagare'::public.payable_status,
       amount_paid         = 0,
       payment_date        = NULL,
       is_provisional_paid = false,
       notes = COALESCE(notes || E'\n', '') ||
               '28/12/2026 (migration 620): tolto l''aggancio all''SDD del 21/12/2026 da 452,82, '
               'che paga la rata del 20/12. Questa rata torna aperta e aspetta il suo addebito del '
               '20/01/2027. L''errore nasceva dalle rate con la stessa data fattura e lo stesso '
               'numero (corretto da 617, 618 e 619).'
 WHERE id = 'de3af084-f04f-4f1f-a670-83a09329ad70';

-- 4. La riga di log di quell'aggancio passa a rejected
UPDATE public.reconciliation_log
   SET status = 'rejected',
       notes  = COALESCE(notes, '') ||
                ' | 28/12/2026 (migration 620): aggancio spostato sulla rata del 20/12/2026, '
                'che e'' quella che questo SDD paga; la causa nel motore l''hanno corretta la 617, '
                'la 618 e la 619'
 WHERE id = 'da9a31f8-8f7e-4400-8cd6-de61db4667e0';

-- 5. La rata di dicembre risulta pagata davvero da quel movimento
UPDATE public.payables
   SET bank_transaction_id = 'fcfbe906-948f-41da-b240-5ac90a5409c4',
       status              = 'pagato'::public.payable_status,
       amount_paid         = 451.82,
       payment_date        = DATE '2026-12-21',
       is_provisional_paid = false,
       notes = COALESCE(notes || E'\n', '') ||
               '28/12/2026 (migration 620): pagata con l''SDD del 21/12/2026 da 452,82 '
               '(451,82 piu'' 1,00 di commissione, mandato E10.07362100484). Non e'' piu'' una '
               'chiusura provvisoria: l''aggancio era finito per errore sulla rata del 20/01/2027.'
 WHERE id = '98fe5b54-b317-4b4c-93ed-6224054dfdc4';

-- 6. La riga di log della coppia giusta, che il motore aveva gia' proposto, torna applied
UPDATE public.reconciliation_log
   SET status          = 'applied',
       applied_amount  = 451.82,
       confirmed_at    = now(),
       notes           = COALESCE(notes, '') ||
                ' | 28/12/2026 (migration 620): riportata ad applied, e'' la coppia giusta. '
                'Era stata messa da parte perche'' il movimento risultava gia'' abbinato alla rata '
                'del 20/01/2027.'
 WHERE id = '176fc201-86fa-48b7-b0e4-d6f968adbabd';

-- 7. Il movimento resta riconciliato e punta alla rata giusta
UPDATE public.bank_transactions
   SET is_reconciled = true,
       reconciled_invoice_id = '98fe5b54-b317-4b4c-93ed-6224054dfdc4'
 WHERE id = 'fcfbe906-948f-41da-b240-5ac90a5409c4';

COMMIT;

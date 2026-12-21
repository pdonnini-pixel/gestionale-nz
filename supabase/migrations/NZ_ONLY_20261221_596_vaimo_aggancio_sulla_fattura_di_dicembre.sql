-- NZ_ONLY_20261221_596_vaimo_aggancio_sulla_fattura_di_dicembre.sql — solo NZ.
-- Correzione di dati vivi di questa azienda, autorizzata da Patrizio il 21/12/2026.
--
-- IL CASO. Il pagamento POS del 09/12/2026 da 12,20 a VAIMO Valmontone
-- (movimento 1f447771-002f-45d5-9fba-3d1fd0b3110c, causale «Operazione POS Eurozona
-- Del 09.12.26 14:47 Carta *453 VAIMO S.P.A-VALMONTON. VALMONTONE IT») era stato
-- agganciato dal motore alla fattura 71c43 del 27/03/2026, gia' chiusa dal go-live
-- il 17/06/2026, mentre la 71c217 del 09/12/2026, stesso importo, restava aperta.
-- La causa nel motore e' stata corretta dalle migration 594 e 595; questa sposta
-- l'aggancio dove va.
--
-- COSA FA:
--   1. backup delle due scadenze, della riga di log e del movimento (fuori dall'API);
--   2. la 71c43 perde l'aggancio e NIENTE ALTRO: resta pagata il 17/06/2026 dal
--      go-live, con il suo importo pagato e il suo stato (regola: un aggancio tolto
--      da una scadenza chiusa altrove non la riapre);
--   3. la riga di log di quell'aggancio passa a 'rejected' con il motivo;
--   4. la 71c217 risulta pagata il 09/12/2026 con quel movimento, 12,20, e ne resta
--      traccia in reconciliation_log;
--   5. il movimento resta riconciliato e punta alla 71c217.
-- La scadenza della 71c217 (20/01/2027) non si tocca: viene dalla regola delle
-- fatture pagate con carta (MP08) e non e' questione di questa correzione.
--
-- Rollback: NZ_ONLY_20261221_596_vaimo_aggancio_sulla_fattura_di_dicembre_ROLLBACK.sql

BEGIN;

-- 1. BACKUP. Un CREATE TABLE AS in public eredita i SELECT di default e non accende
--    la RLS: qui sotto si chiude subito, nella stessa migration (lezione della 573).
CREATE TABLE IF NOT EXISTS public._bkp_vaimo_596_20261221 AS
SELECT * FROM public.payables
 WHERE id IN ('24c7175b-d7b2-4171-bdb6-04a6d44baf22',
              '9a2651d2-c146-4fb2-8a42-c313f94ef25c');

CREATE TABLE IF NOT EXISTS public._bkp_vaimo_596_log_20261221 AS
SELECT * FROM public.reconciliation_log
 WHERE id = '400c6a7b-910c-49fe-855a-0fb399a058c9';

CREATE TABLE IF NOT EXISTS public._bkp_vaimo_596_mov_20261221 AS
SELECT * FROM public.bank_transactions
 WHERE id = '1f447771-002f-45d5-9fba-3d1fd0b3110c';

REVOKE ALL ON public._bkp_vaimo_596_20261221     FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public._bkp_vaimo_596_log_20261221 FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public._bkp_vaimo_596_mov_20261221 FROM PUBLIC, anon, authenticated;
ALTER TABLE public._bkp_vaimo_596_20261221     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._bkp_vaimo_596_log_20261221 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._bkp_vaimo_596_mov_20261221 ENABLE ROW LEVEL SECURITY;

-- 2. GUARDIE: se lo stato di partenza non e' quello descritto, non si tocca niente
DO $$
DECLARE
  v_n integer;
BEGIN
  SELECT count(*) INTO v_n FROM public._bkp_vaimo_596_20261221;
  IF v_n <> 2 THEN
    RAISE EXCEPTION 'Attese 2 scadenze nel backup, trovate %', v_n;
  END IF;
  SELECT count(*) INTO v_n FROM public._bkp_vaimo_596_log_20261221;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'Attesa 1 riga di log nel backup, trovate %', v_n;
  END IF;
  SELECT count(*) INTO v_n FROM public._bkp_vaimo_596_mov_20261221;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'Atteso 1 movimento nel backup, trovati %', v_n;
  END IF;

  SELECT count(*) INTO v_n FROM public.payables
   WHERE id = '24c7175b-d7b2-4171-bdb6-04a6d44baf22'
     AND invoice_number = '71c43' AND gross_amount = 12.20
     AND bank_transaction_id = '1f447771-002f-45d5-9fba-3d1fd0b3110c'
     AND status = 'pagato' AND payment_date = DATE '2026-06-17';
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'La 71c43 non e'' nello stato atteso (pagata dal go-live e agganciata a quel movimento)';
  END IF;

  SELECT count(*) INTO v_n FROM public.payables
   WHERE id = '9a2651d2-c146-4fb2-8a42-c313f94ef25c'
     AND invoice_number = '71c217' AND gross_amount = 12.20
     AND invoice_date = DATE '2026-12-09'
     AND bank_transaction_id IS NULL
     AND COALESCE(amount_paid, 0) = 0;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'La 71c217 non e'' una scadenza aperta senza movimento';
  END IF;

  SELECT count(*) INTO v_n FROM public.bank_transactions
   WHERE id = '1f447771-002f-45d5-9fba-3d1fd0b3110c'
     AND transaction_date = DATE '2026-12-09' AND amount = -12.20;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'Il movimento del 09/12 da 12,20 non si trova come atteso';
  END IF;

  SELECT count(*) INTO v_n FROM public.reconciliation_log
   WHERE id = '400c6a7b-910c-49fe-855a-0fb399a058c9' AND status = 'applied';
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'La riga di log dell''aggancio non e'' piu'' applied';
  END IF;
END $$;

-- 3. La 71c43 perde solo l'aggancio: resta pagata dal go-live
UPDATE public.payables
   SET bank_transaction_id = NULL,
       notes = COALESCE(notes || E'\n', '') ||
               '21/12/2026 (migration 596): tolto l''aggancio al POS del 09/12/2026 da 12,20, '
               'che paga la 71c217 del 09/12. Questa resta pagata dal go-live il 17/06/2026.'
 WHERE id = '24c7175b-d7b2-4171-bdb6-04a6d44baf22';

-- 4. La riga di log di quell'aggancio passa a rejected
UPDATE public.reconciliation_log
   SET status = 'rejected',
       notes  = COALESCE(notes, '') ||
                ' | 21/12/2026 (migration 596): aggancio spostato sulla 71c217 del 09/12/2026, '
                'che e'' la fattura di quel POS; la causa nel motore l''hanno corretta la 594 e la 595'
 WHERE id = '400c6a7b-910c-49fe-855a-0fb399a058c9';

-- 5. La 71c217 risulta pagata da quel POS
UPDATE public.payables
   SET bank_transaction_id = '1f447771-002f-45d5-9fba-3d1fd0b3110c',
       amount_paid         = 12.20,
       payment_date        = DATE '2026-12-09',
       notes = COALESCE(notes || E'\n', '') ||
               '21/12/2026 (migration 596): pagata con il POS del 09/12/2026 da 12,20 '
               '(carta *453, VAIMO Valmontone). L''aggancio era finito per errore sulla 71c43 del 27/03.'
 WHERE id = '9a2651d2-c146-4fb2-8a42-c313f94ef25c';

INSERT INTO public.reconciliation_log
  (company_id, bank_transaction_id, payable_id, match_type, confidence,
   status, notes, applied_amount, linked_only, performed_at)
SELECT p.company_id,
       '1f447771-002f-45d5-9fba-3d1fd0b3110c',
       p.id,
       'manual',
       100.00,
       'applied',
       'migration 596: aggancio spostato qui dalla 71c43 del 27/03. Il POS del 09/12/2026 '
       'da 12,20 e'' il pagamento di questa fattura, emessa lo stesso giorno.',
       12.20,
       false,
       now()
  FROM public.payables p
 WHERE p.id = '9a2651d2-c146-4fb2-8a42-c313f94ef25c';

-- 6. Il movimento resta riconciliato e punta alla fattura giusta
UPDATE public.bank_transactions
   SET is_reconciled = true,
       reconciled_invoice_id = '9a2651d2-c146-4fb2-8a42-c313f94ef25c'
 WHERE id = '1f447771-002f-45d5-9fba-3d1fd0b3110c';

COMMIT;

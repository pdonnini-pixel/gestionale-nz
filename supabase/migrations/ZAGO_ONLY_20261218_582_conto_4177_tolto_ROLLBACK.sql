-- ROLLBACK 582 (solo Zago) — rimette conto, collegamento, movimenti, abbinamenti
-- e domande dalle copie di sicurezza _bkp_20261218_conto4177_*, e toglie il conto
-- dagli esclusi (prima, altrimenti il trigger della 581 scarta il conto).
BEGIN;
DELETE FROM public.bank_conti_esclusi WHERE iban IN (SELECT iban FROM public._bkp_20261218_conto4177_bank_accounts);
INSERT INTO public.bank_accounts           SELECT * FROM public._bkp_20261218_conto4177_bank_accounts      ON CONFLICT DO NOTHING;
INSERT INTO public.acube_accounts          SELECT * FROM public._bkp_20261218_conto4177_acube_accounts     ON CONFLICT DO NOTHING;
INSERT INTO public.bank_transactions       SELECT * FROM public._bkp_20261218_conto4177_bank_transactions  ON CONFLICT DO NOTHING;
INSERT INTO public.reconciliation_log      SELECT * FROM public._bkp_20261218_conto4177_reconciliation_log ON CONFLICT DO NOTHING;
INSERT INTO public.bank_document_questions SELECT * FROM public._bkp_20261218_conto4177_questions          ON CONFLICT DO NOTHING;
INSERT INTO public.bank_document_messages  SELECT * FROM public._bkp_20261218_conto4177_messages           ON CONFLICT DO NOTHING;
COMMIT;

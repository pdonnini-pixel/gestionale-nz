-- ROLLBACK della NZ_ONLY 641. Solo su richiesta di Patrizio: rimette dati personali.
-- Reinserire i movimenti fa ripartire la riconciliazione automatica: ricontrollare dopo.
BEGIN;
DELETE FROM public.bank_conti_esclusi e USING public._bkp_641_conto b
 WHERE e.company_id = b.company_id AND e.iban = b.iban;
INSERT INTO public.bank_conti_da_riconoscere (company_id, iban, acube_uuid, provider_name, account_name, stato, deciso_il)
SELECT company_id, iban, acube_account_uuid, bank_name, account_name, 'riconosciuto', now() FROM public._bkp_641_conto
ON CONFLICT (company_id, iban) DO UPDATE SET stato = 'riconosciuto', deciso_il = now();
UPDATE public.bank_accounts ba SET is_active = b.is_active, acube_account_uuid = b.acube_account_uuid,
       current_balance = b.current_balance, balance_updated_at = b.balance_updated_at
  FROM public._bkp_641_conto b WHERE ba.id = b.id;
INSERT INTO public.acube_accounts SELECT * FROM public._bkp_641_acube ON CONFLICT (uuid) DO NOTHING;
INSERT INTO public.bank_transactions SELECT * FROM public._bkp_641_movimenti ON CONFLICT (id) DO NOTHING;
INSERT INTO public.reconciliation_log SELECT * FROM public._bkp_641_log ON CONFLICT (id) DO NOTHING;
UPDATE public.payables p SET bank_transaction_id = b.bank_transaction_id
  FROM public._bkp_641_scadenze b WHERE p.id = b.id;
DO $$
DECLARE v int;
BEGIN
  SELECT count(*) INTO v FROM public.bank_transactions t JOIN public._bkp_641_movimenti b ON b.id = t.id;
  IF v <> 142 THEN RAISE EXCEPTION 'Movimenti tornati: % invece di 142', v; END IF;
END $$;
COMMIT;

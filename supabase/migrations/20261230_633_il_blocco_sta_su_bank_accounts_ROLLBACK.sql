-- ROLLBACK della 20261230_633 — toglie il blocco da bank_accounts.
--
-- ATTENZIONE: senza questo blocco un conto che arriva dalla banca torna a entrare da
-- solo per due strade (il cron `acube_ob_sync_all_production` e la Edge Function
-- `acube-ob-accounts-sync`), ed e' il comportamento che ha gia' fatto danni due volte.
-- Eseguirlo solo se il trigger ferma un conto vero e `conto_in_attesa_decidi` non
-- riesce a farlo entrare.
--
-- Cosa NON fa: non cancella `bank_conti_da_riconoscere` (dentro c'e' la traccia dei
-- conti visti e delle decisioni) e non tocca l'indice unico sull'uuid.
--
-- Tenant: NZ + Zago.

BEGIN;

DROP TRIGGER IF EXISTS trg_bank_accounts_non_riconosciuto ON public.bank_accounts;
DROP FUNCTION IF EXISTS public.fn_conto_non_riconosciuto_ferma();
DROP FUNCTION IF EXISTS public.conto_in_attesa_decidi(uuid, boolean, text);
DROP FUNCTION IF EXISTS public.conto_in_attesa_registra(uuid, text, uuid, text, text, text, numeric);
DROP FUNCTION IF EXISTS public.conto_riconosci(text);
DROP FUNCTION IF EXISTS public.conto_non_e_nostro(text, text);

COMMIT;

-- Nota: il trigger `sync_acube_account_to_bank_account` resta nella forma della 633
-- (quella semplice di prima della 630), che e' giusta: la logica della quarantena
-- stava tutta nel trigger di bank_accounts, qui tolto. Se si vuole tornare anche
-- all'avviso dentro quel trigger, riapplicare la 631 dopo questo rollback.

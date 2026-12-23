-- Estratti della banca: l'azienda si legge dal profilo, come nelle altre tabelle.
--
-- `bank_statements_company` leggeva l'azienda solo dal token (app_metadata.company_id).
-- Chi viene invitato dalle Impostazioni quel dato non ce l'ha (admin-manage-user scrive
-- solo il ruolo): vedeva movimenti e spese della carta ma nessun estratto, e non poteva
-- caricarne. `get_my_company_id()` e' la funzione gia' usata da bank_transactions,
-- card_transactions e import_documents. I blocchi per ruolo (RESTRICTIVE) non cambiano.
-- Applicare su NZ e Zago (mai su Made).
BEGIN;
ALTER POLICY "bank_statements_company" ON public.bank_statements
  USING (company_id = (SELECT get_my_company_id()));
COMMIT;

-- ROLLBACK 583 — non si torna alla versione della 581: quella rompeva lo scarico
-- dei conti A-Cube. Per togliere il blocco usare il ROLLBACK della 581.
-- Qui si rimette solo la lettura dell'elenco per gli utenti dell'azienda.
BEGIN;
GRANT SELECT ON public.bank_conti_esclusi TO authenticated;
DROP POLICY IF EXISTS bank_conti_esclusi_select ON public.bank_conti_esclusi;
CREATE POLICY bank_conti_esclusi_select ON public.bank_conti_esclusi
  FOR SELECT TO authenticated
  USING (company_id = (SELECT public.get_my_company_id()));
COMMIT;

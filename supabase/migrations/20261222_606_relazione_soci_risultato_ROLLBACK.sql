-- Rollback 606. Toglie policy e accesso, non i dati: la tabella resta (regola «no data loss») e il
-- frontend, che non la legge più, torna a nascondere la sezione.
BEGIN;
DROP POLICY IF EXISTS relazione_soci_risultato_select ON public.relazione_soci_risultato;
DROP POLICY IF EXISTS relazione_soci_risultato_insert ON public.relazione_soci_risultato;
DROP POLICY IF EXISTS relazione_soci_risultato_update ON public.relazione_soci_risultato;
REVOKE ALL ON public.relazione_soci_risultato FROM authenticated;
COMMIT;

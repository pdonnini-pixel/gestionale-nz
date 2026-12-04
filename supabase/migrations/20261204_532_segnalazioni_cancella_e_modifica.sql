-- 532 · Segnalazioni: chi può cancellare e chi può cambiare il contenuto
-- (debito trovato nella revisione delle pagine, Patrizio 04/12/2026: «fai da 3 a 6»).
--
-- Fino a oggi la policy tickets_authenticated_all (USING true) lasciava a ogni profilo con accesso
-- (tolti cassa, dipendente, responsabile, chi non ha profilo; il viewer non cancella) la possibilità
-- di cancellare o riscrivere qualsiasi segnalazione chiamando l'API. Dalla pagina:
--   * cancellare è solo del Super Advisor (pulsante e azioni in blocco);
--   * stato e commenti li cambiano tutti (Prendi in carico, Risolvi, Chiudi, Riapri, commenti);
--   * titolo, descrizione, allegati li scrive solo chi apre la segnalazione.
-- Ora il database dice lo stesso:
--   1. DELETE solo al super_advisor (policy RESTRICTIVE, si somma alle altre);
--   2. un trigger impedisce di cambiare il contenuto di una segnalazione altrui (titolo, descrizione,
--      tipo, modulo, priorità, autore, data, allegati, screenshot) a chi non è l'autore né super_advisor.
--      Stato, commenti, risoluzione e campi dell'AutoFix restano liberi come oggi.
--   Service role (Edge Function ticket-resolve-now, cron) e trigger interni: auth.uid() nullo, esenti.
-- Nessun dato toccato.

DROP POLICY IF EXISTS tickets_delete_solo_super_advisor ON public.tickets;
CREATE POLICY tickets_delete_solo_super_advisor ON public.tickets
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING ((SELECT public.get_my_role())::text = 'super_advisor');

CREATE OR REPLACE FUNCTION public.trg_tickets_contenuto_solo_autore()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF COALESCE(public.get_my_role()::text, '') = 'super_advisor' THEN RETURN NEW; END IF;
  IF OLD.autore_id IS NOT DISTINCT FROM auth.uid() THEN RETURN NEW; END IF;
  IF NEW.titolo IS DISTINCT FROM OLD.titolo
     OR NEW.descrizione IS DISTINCT FROM OLD.descrizione
     OR NEW.tipo IS DISTINCT FROM OLD.tipo
     OR NEW.modulo IS DISTINCT FROM OLD.modulo
     OR NEW.priorita IS DISTINCT FROM OLD.priorita
     OR NEW.autore IS DISTINCT FROM OLD.autore
     OR NEW.autore_id IS DISTINCT FROM OLD.autore_id
     OR NEW.creato_il IS DISTINCT FROM OLD.creato_il
     OR NEW.allegati IS DISTINCT FROM OLD.allegati
     OR NEW.screenshot_url IS DISTINCT FROM OLD.screenshot_url THEN
    RAISE EXCEPTION 'Il contenuto di una segnalazione lo cambia solo chi l''ha aperta o il Super Advisor'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.trg_tickets_contenuto_solo_autore() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_tickets_contenuto_solo_autore ON public.tickets;
CREATE TRIGGER trg_tickets_contenuto_solo_autore
  BEFORE UPDATE ON public.tickets
  FOR EACH ROW EXECUTE FUNCTION public.trg_tickets_contenuto_solo_autore();

-- 532 — Segnalazioni: chi cancella, chi cambia cosa, chi apre a nome di chi.
--
-- Prima: la policy PERMISSIVE tickets_authenticated_all (ALL, USING true) lasciava a
-- ogni profilo con accesso cancellare o riscrivere via API qualsiasi segnalazione.
-- Dopo:
--  * cancella solo il Super Advisor (come gia' fa l'interfaccia);
--  * una segnalazione si apre solo a proprio nome (autore_id = chi la apre);
--  * stato, risolto_il, commenti restano di tutti (Prendi in carico, Risolvi, Riapri,
--    commenti via append_ticket_comment); titolo, descrizione, tipo, modulo, priorita,
--    allegati e screenshot li cambia solo l'autore; autore, data, note di correzione e
--    campi dell'AutoFix solo il Super Advisor. Il service role (AutoFix, cron) e' esente.
-- Il trigger e' una lista di campi PERMESSI: una colonna nuova nasce protetta.
-- Nessun dato toccato. Rollback: _ROLLBACK.sql.

DROP POLICY IF EXISTS tickets_delete_solo_super_advisor ON public.tickets;
CREATE POLICY tickets_delete_solo_super_advisor ON public.tickets
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING ((SELECT public.get_my_role())::text = 'super_advisor');

DROP POLICY IF EXISTS tickets_insert_a_proprio_nome ON public.tickets;
CREATE POLICY tickets_insert_a_proprio_nome ON public.tickets
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (
    autore_id = (SELECT auth.uid())
    OR (SELECT public.get_my_role())::text = 'super_advisor'
  );

CREATE OR REPLACE FUNCTION public.trg_tickets_contenuto_solo_autore()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  -- campi che chiunque abbia accesso puo' cambiare
  v_di_tutti text[] := ARRAY['stato', 'risolto_il', 'commenti', 'aggiornato_il', 'last_seen_by_author_at'];
  -- campi che in piu' puo' cambiare chi ha aperto la segnalazione
  v_dell_autore text[] := ARRAY['titolo', 'descrizione', 'tipo', 'modulo', 'priorita', 'allegati', 'screenshot_url'];
  v_liberi text[];
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;                       -- service role, cron
  IF COALESCE(public.get_my_role()::text, '') = 'super_advisor' THEN RETURN NEW; END IF;

  v_liberi := v_di_tutti;
  IF OLD.autore_id IS NOT DISTINCT FROM auth.uid() THEN
    v_liberi := v_di_tutti || v_dell_autore;
  END IF;

  IF (to_jsonb(NEW) - v_liberi) IS DISTINCT FROM (to_jsonb(OLD) - v_liberi) THEN
    RAISE EXCEPTION 'Questa parte della segnalazione la cambia solo chi l''ha aperta o il Super Advisor'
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

-- Rollback della 533: rimette la funzione del trigger com'era nella 532 (nessun dato toccato).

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


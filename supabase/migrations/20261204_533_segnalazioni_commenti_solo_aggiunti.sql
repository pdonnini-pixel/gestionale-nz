-- 533 — Segnalazioni: i commenti si aggiungono, non si riscrivono.
--
-- Dopo la 532 la colonna commenti restava modificabile per intero da chiunque avesse
-- accesso: un UPDATE diretto via API poteva togliere o cambiare i commenti altrui.
-- L'interfaccia e l'AutoFix scrivono i commenti solo con append_ticket_comment, che
-- accoda in fondo alla lista: questa regola impone lo stesso al database.
-- Chi non e' Super Advisor puo' solo allungare la lista; i commenti gia' presenti
-- restano identici e nello stesso ordine. Service role e cron esenti come nella 532.
-- Nessun dato toccato. Rollback: _ROLLBACK.sql (rimette la funzione della 532).

CREATE OR REPLACE FUNCTION public.trg_tickets_contenuto_solo_autore()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  -- campi che chiunque abbia accesso puo' cambiare (commenti: solo aggiungendo, vedi sotto)
  v_di_tutti text[] := ARRAY['stato', 'risolto_il', 'commenti', 'aggiornato_il', 'last_seen_by_author_at'];
  -- campi che in piu' puo' cambiare chi ha aperto la segnalazione
  v_dell_autore text[] := ARRAY['titolo', 'descrizione', 'tipo', 'modulo', 'priorita', 'allegati', 'screenshot_url'];
  v_liberi text[];
  v_vecchi jsonb;
  v_n int;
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

  -- commenti: i vecchi restano identici e in testa, i nuovi si accodano
  IF NEW.commenti IS DISTINCT FROM OLD.commenti THEN
    v_vecchi := CASE WHEN jsonb_typeof(OLD.commenti) = 'array' THEN OLD.commenti ELSE '[]'::jsonb END;
    v_n := jsonb_array_length(v_vecchi);
    IF NEW.commenti IS NULL OR jsonb_typeof(NEW.commenti) <> 'array'
       OR jsonb_array_length(NEW.commenti) < v_n
       OR (v_n > 0 AND (
             SELECT jsonb_agg(e ORDER BY o)
             FROM jsonb_array_elements(NEW.commenti) WITH ORDINALITY AS t(e, o)
             WHERE o <= v_n
           ) IS DISTINCT FROM v_vecchi)
    THEN
      RAISE EXCEPTION 'I commenti di una segnalazione si possono solo aggiungere, non cambiare o togliere'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.trg_tickets_contenuto_solo_autore() FROM PUBLIC, anon, authenticated;

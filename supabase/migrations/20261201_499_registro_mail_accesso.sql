-- 499: registro delle mail di accesso scritte dal Super Advisor
-- (Impostazioni → Utenti, azione send_access_custom di admin-manage-user).
--
-- Perché (revisore sicurezza, 30/11/2026, rilievi lasciati aperti nella PR 951):
--  1. ogni invio resta scritto: chi l'ha mandato, a quale account, in copia a
--     chi, con link o con password (mai il testo, mai la password);
--  2. lo stesso registro fa da limite: al massimo una mail al minuto per
--     account, anche nella modalità con la password. La riga si riserva PRIMA
--     dell'invio con access_mail_riserva(), che prende un lock per account:
--     due clic nello stesso istante non fanno partire due mail.
-- Scrive solo la funzione (service role). Legge solo il Super Advisor della
-- stessa azienda. Additiva: nessun dato esistente cambia. Vale per NZ e Zago.

BEGIN;

CREATE TABLE IF NOT EXISTS public.access_mail_log (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id     uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  sent_by        uuid,                 -- NULL quando parte col segreto x-autofix-cron
  target_user_id uuid NOT NULL,
  mode           text NOT NULL CHECK (mode IN ('link', 'password')),
  to_email       text NOT NULL,
  cc             text[] NOT NULL DEFAULT '{}',
  sent_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS access_mail_log_target_sent_idx
  ON public.access_mail_log (target_user_id, sent_at DESC);

ALTER TABLE public.access_mail_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS access_mail_log_select ON public.access_mail_log;
CREATE POLICY access_mail_log_select ON public.access_mail_log FOR SELECT TO authenticated
  USING (
    company_id = (SELECT public.get_my_company_id())
    AND COALESCE((SELECT public.get_my_role())::text, '') = 'super_advisor'
  );
-- Nessuna policy di scrittura: da API non si aggiunge, non si cambia e non si
-- cancella niente. Scrive solo la Edge Function con il service role.

GRANT SELECT ON public.access_mail_log TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.access_mail_log TO service_role;
-- I permessi predefiniti del database danno ad anon e authenticated anche la
-- scrittura sulle tabelle nuove: si tolgono (applicato su NZ e Zago come
-- 20261201_499b il 01/12/2026). Resta solo la lettura, filtrata dalla policy.
REVOKE ALL ON public.access_mail_log FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.access_mail_log FROM authenticated;

-- Riserva l'invio: un lock per account (finisce con la transazione), poi se
-- c'e' gia' un invio nell'ultimo minuto restituisce NULL, altrimenti scrive la
-- riga e ne restituisce l'id. Se poi la mail non parte, la funzione Edge
-- cancella la riga (service role), cosi' si puo' riprovare subito.
CREATE OR REPLACE FUNCTION public.access_mail_riserva(
  p_company uuid, p_sent_by uuid, p_target uuid, p_mode text, p_to text, p_cc text[]
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('access_mail_log:' || p_target::text, 0));
  IF EXISTS (
    SELECT 1 FROM public.access_mail_log
    WHERE target_user_id = p_target AND sent_at > now() - interval '60 seconds'
  ) THEN
    RETURN NULL;
  END IF;
  INSERT INTO public.access_mail_log (company_id, sent_by, target_user_id, mode, to_email, cc)
  VALUES (p_company, p_sent_by, p_target, p_mode, p_to, COALESCE(p_cc, '{}'))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

-- Solo la funzione Edge (service role): da API nessun altro la chiama.
REVOKE ALL ON FUNCTION public.access_mail_riserva(uuid, uuid, uuid, text, text, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.access_mail_riserva(uuid, uuid, uuid, text, text, text[]) TO service_role;

COMMIT;

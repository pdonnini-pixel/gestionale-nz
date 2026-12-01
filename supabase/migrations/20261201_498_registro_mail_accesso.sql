-- 498: registro delle mail di accesso scritte dal Super Advisor
-- (Impostazioni → Utenti, azione send_access_custom di admin-manage-user).
--
-- Perché (revisore sicurezza, 30/11/2026, rilievi lasciati aperti nella PR 951):
--  1. ogni invio resta scritto: chi l'ha mandato, a quale account, in copia a
--     chi, con link o con password (mai il testo, mai la password);
--  2. lo stesso registro fa da limite: al massimo una mail al minuto per
--     account, anche nella modalità con la password.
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

COMMIT;

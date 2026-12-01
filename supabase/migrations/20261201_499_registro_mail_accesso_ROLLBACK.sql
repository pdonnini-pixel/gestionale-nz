-- Rollback della 499. Toglie il registro delle mail di accesso: si perde lo
-- storico degli invii. Eseguire solo con il via libera di Patrizio.
BEGIN;
DROP TABLE IF EXISTS public.access_mail_log;
COMMIT;

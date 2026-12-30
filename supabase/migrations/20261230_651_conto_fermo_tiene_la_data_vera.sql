-- Migration 651 - Un conto spento sulla banca tiene la data del suo ultimo dato vero.
--
-- PERCHE' (30/12/2026). «Aggiorna conti e movimenti» chiama la Edge `acube-ob-tx-sync`, che
-- alla fine scrive l'ora di adesso in `balance_updated_at` di TUTTI i conti collegati. Il
-- conto BCC di New Zago, spento sulla banca dal 28/12, risultava «aggiornato ora» con un
-- saldo di due giorni prima.
--
-- COSA FA: se scrive una Edge Function (service_role) e la banca ha il conto spento
-- (o non lo manda da piu' di 26 ore, come nella 642), la data resta quella di prima. Un saldo messo a mano da una persona passa come sempre.
-- NON e' SECURITY DEFINER apposta: serve vedere chi scrive davvero (current_user).
--
-- Applicata il 30/12/2026 col nome 649, numero preso intanto da un'altra migration.
-- Tenant: NZ + Zago. Rollback: 20261230_651_conto_fermo_tiene_la_data_vera_ROLLBACK.sql

BEGIN;

CREATE OR REPLACE FUNCTION public.fn_conto_fermo_tiene_la_data()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF current_user = 'service_role' AND NEW.acube_account_uuid IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.acube_accounts a
                  WHERE a.uuid = NEW.acube_account_uuid
                    AND (NOT a.enabled OR a.updated_at < now() - interval '26 hours')) THEN
    NEW.balance_updated_at := OLD.balance_updated_at;
  END IF;
  RETURN NEW;
END; $function$;

REVOKE ALL ON FUNCTION public.fn_conto_fermo_tiene_la_data() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_conto_fermo_tiene_la_data ON public.bank_accounts;
CREATE TRIGGER trg_conto_fermo_tiene_la_data
  BEFORE UPDATE OF balance_updated_at ON public.bank_accounts
  FOR EACH ROW EXECUTE FUNCTION public.fn_conto_fermo_tiene_la_data();

COMMIT;

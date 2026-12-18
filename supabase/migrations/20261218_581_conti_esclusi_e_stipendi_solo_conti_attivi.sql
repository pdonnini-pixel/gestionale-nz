-- 581 — Conti esclusi dallo scarico e controllo stipendi solo sui conti attivi
-- (Patrizio, 18/12/2026)
--
-- Il 01/12/2026 il collegamento A-Cube BCC di Zago ha portato anche un conto che
-- non è di Zago (IBAN finale 4177, di un'altra società del gruppo). Patrizio:
-- «quel conto non esiste, è solo un errore nello scarico»; i suoi numeri non devono
-- comparire da nessuna parte. Il conto e i suoi movimenti sono stati tolti con la
-- ZAGO_ONLY 582; questa migration impedisce che tornino e che i conti spenti
-- facciano domande.
--
-- 1) public.bank_conti_esclusi: elenco dei conti che non entrano nel gestionale.
--    Un trigger BEFORE INSERT su bank_accounts e acube_accounts scarta la riga se
--    l'IBAN è nell'elenco. Vale per ogni strada di scarico (cron SQL
--    acube_ob_sync_all_production, edge acube-ob-accounts-sync, acube-ob-tx-sync):
--    senza riga in bank_accounts nessun movimento può essere scritto, senza riga
--    in acube_accounts la copia acube_transactions salta il conto.
-- 2) fn_payroll_sync: disposizioni per emolumenti e deleghe F24 si cercano solo
--    sui movimenti dei conti attivi (i movimenti senza conto restano come prima).
--    La funzione è identica su NZ e Zago: si ritocca con replace sulla
--    definizione viva, e se il punto da toccare non c'è la migration si ferma.

BEGIN;

CREATE TABLE IF NOT EXISTS public.bank_conti_esclusi (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  iban        text NOT NULL,
  motivo      text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid DEFAULT auth.uid(),
  UNIQUE (company_id, iban)
);

ALTER TABLE public.bank_conti_esclusi ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bank_conti_esclusi_select ON public.bank_conti_esclusi;
CREATE POLICY bank_conti_esclusi_select ON public.bank_conti_esclusi
  FOR SELECT TO authenticated
  USING (company_id = (SELECT public.get_my_company_id()));

-- Solo lettura dall'API: l'elenco si scrive con una migration.
GRANT SELECT ON public.bank_conti_esclusi TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bank_conti_esclusi TO service_role;

CREATE OR REPLACE FUNCTION public.fn_conto_escluso_scarta()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF NEW.iban IS NOT NULL AND EXISTS (
       SELECT 1 FROM public.bank_conti_esclusi e
       WHERE upper(replace(e.iban, ' ', '')) = upper(replace(NEW.iban, ' ', ''))
         AND (TG_TABLE_NAME <> 'bank_accounts' OR e.company_id = NEW.company_id)
     ) THEN
    RETURN NULL;  -- la riga non entra, senza errore per chi scarica
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_conto_escluso_scarta() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_bank_accounts_conto_escluso ON public.bank_accounts;
CREATE TRIGGER trg_bank_accounts_conto_escluso
  BEFORE INSERT ON public.bank_accounts
  FOR EACH ROW EXECUTE FUNCTION public.fn_conto_escluso_scarta();

DROP TRIGGER IF EXISTS trg_acube_accounts_conto_escluso ON public.acube_accounts;
CREATE TRIGGER trg_acube_accounts_conto_escluso
  BEFORE INSERT ON public.acube_accounts
  FOR EACH ROW EXECUTE FUNCTION public.fn_conto_escluso_scarta();

-- 2) Controllo stipendi e F24 solo sui conti attivi.
DO $mig$
DECLARE
  d text := pg_get_functiondef('public.fn_payroll_sync(uuid)'::regprocedure);
  a1 text := E'      AND b.transaction_date >= current_date - 185\n';
  a2 text := E'      AND b.transaction_date BETWEEN v_scad - 3 AND v_scad + 7\n';
  conto text := E'      AND NOT EXISTS (SELECT 1 FROM public.bank_accounts ba WHERE ba.id = b.bank_account_id AND ba.is_active = false) -- migration 581\n';
BEGIN
  IF position('-- migration 581' IN d) > 0 THEN
    RAISE NOTICE 'fn_payroll_sync già aggiornata';
    RETURN;
  END IF;
  IF (length(d) - length(replace(d, a1, ''))) / length(a1) <> 1
     OR (length(d) - length(replace(d, a2, ''))) / length(a2) <> 1 THEN
    RAISE EXCEPTION 'fn_payroll_sync non è quella attesa: punti da ritoccare non trovati una volta sola';
  END IF;
  d := replace(d, a1, a1 || conto);
  d := replace(d, a2, a2 || conto);
  EXECUTE d;
END
$mig$;

COMMIT;

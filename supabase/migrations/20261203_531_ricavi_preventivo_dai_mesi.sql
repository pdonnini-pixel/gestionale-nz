-- 531 · Ricavi del preventivo in budget_entries = somma dei mesi di Budget & Controllo
-- (Patrizio, 03/12/2026: «Sì ai ricavi»).
--
-- Il preventivo dei ricavi di un negozio stava in due posti: i mesi scritti in Budget & Controllo
-- (budget_confronto, entry_type 'rev_monthly') e le righe mensili di budget_entries, ferme a valori
-- vecchi divisi a /12 (Barberino 354.565 contro 536.259 dei mesi, Torino 0 contro 482.445).
-- Margini outlet, Produttività, Scenari e il ricavo previsto di Dipendenti leggono budget_entries;
-- Conto economico, Cash flow, Confronto outlet e il bilancio leggono i mesi.
-- Da ora budget_entries segue i mesi, mese per mese:
--   * un trigger su budget_confronto (solo 'rev_monthly', conti 5%) riscrive budget_amount dei 12 mesi
--     di quel negozio, conto e anno; un mese senza valore vale 0 dove la riga esiste;
--   * una riga mancante si crea solo per un mese che ha un valore;
--   * una riga approvata (is_approved) non si tocca: il preventivo approvato resta fermo;
--   * actual_amount e le altre colonne non si toccano.
-- Riallineamento iniziale di tutto quello che c'è; i valori di prima restano in
-- _bkp_531_ricavi_preventivo per il rollback, con il segno «provvisorio» (is_placeholder): cambiando
-- budget_amount il trigger trg_budget_entries_unflag_placeholder rende definitive le righe provvisorie.

BEGIN;

CREATE TABLE IF NOT EXISTS public._bkp_531_ricavi_preventivo (
  company_id uuid NOT NULL,
  account_code text NOT NULL,
  cost_center text NOT NULL,
  year integer NOT NULL,
  month integer NOT NULL,
  riga_esisteva boolean NOT NULL,
  budget_amount_prima numeric,
  is_placeholder_prima boolean,
  salvato_il timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, account_code, cost_center, year, month)
);
ALTER TABLE public._bkp_531_ricavi_preventivo ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_531_ricavi_preventivo FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.ricavi_preventivo_dai_mesi(
  p_company uuid, p_cost_center text, p_account text, p_year integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  m integer; v numeric; n integer := 0; r record;
BEGIN
  IF p_account IS NULL OR p_account NOT LIKE '5%' THEN RETURN 0; END IF;
  FOR m IN 1..12 LOOP
    SELECT sum(c.amount) INTO v FROM public.budget_confronto c
     WHERE c.company_id = p_company AND c.cost_center = p_cost_center AND c.account_code = p_account
       AND c.year = p_year AND c.month = m AND c.entry_type = 'rev_monthly';
    SELECT id, budget_amount, COALESCE(is_approved, false) AS appr INTO r FROM public.budget_entries b
     WHERE b.company_id = p_company AND b.cost_center = p_cost_center AND b.account_code = p_account
       AND b.year = p_year AND b.month = m
     FOR UPDATE;
    IF FOUND THEN
      IF r.appr THEN CONTINUE; END IF;
      IF r.budget_amount IS DISTINCT FROM COALESCE(v, 0) THEN
        UPDATE public.budget_entries SET budget_amount = COALESCE(v, 0), updated_at = now() WHERE id = r.id;
        n := n + 1;
      END IF;
    ELSIF v IS NOT NULL THEN
      -- nome del conto da una riga esistente dello stesso conto, se c'è
      INSERT INTO public.budget_entries (company_id, account_code, account_name, macro_group, cost_center, year, month, budget_amount, is_approved)
      VALUES (p_company, p_account,
              COALESCE((SELECT x.account_name FROM public.budget_entries x WHERE x.company_id = p_company AND x.account_code = p_account LIMIT 1), p_account),
              'CE', p_cost_center, p_year, m, v, false)
      -- due salvataggi quasi insieme: il secondo aggiorna invece di fallire; mai una riga approvata
      ON CONFLICT (company_id, account_code, cost_center, year, month) DO UPDATE
        SET budget_amount = EXCLUDED.budget_amount, updated_at = now()
        WHERE NOT COALESCE(public.budget_entries.is_approved, false);
      n := n + 1;
    END IF;
  END LOOP;
  RETURN n;
END;
$function$;
REVOKE ALL ON FUNCTION public.ricavi_preventivo_dai_mesi(uuid, text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ricavi_preventivo_dai_mesi(uuid, text, text, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.trg_ricavi_preventivo_dai_mesi()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.entry_type = 'rev_monthly' THEN
    PERFORM public.ricavi_preventivo_dai_mesi(OLD.company_id, OLD.cost_center, OLD.account_code, OLD.year);
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') AND NEW.entry_type = 'rev_monthly' THEN
    PERFORM public.ricavi_preventivo_dai_mesi(NEW.company_id, NEW.cost_center, NEW.account_code, NEW.year);
  END IF;
  RETURN NULL;
END;
$function$;
REVOKE ALL ON FUNCTION public.trg_ricavi_preventivo_dai_mesi() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_budget_confronto_ricavi_preventivo ON public.budget_confronto;
CREATE TRIGGER trg_budget_confronto_ricavi_preventivo
  AFTER INSERT OR UPDATE OR DELETE ON public.budget_confronto
  FOR EACH ROW EXECUTE FUNCTION public.trg_ricavi_preventivo_dai_mesi();

-- Copia dei valori di prima, per ogni chiave che ha dei mesi
WITH chiavi AS (
  SELECT DISTINCT company_id, cost_center, account_code, year FROM public.budget_confronto
  WHERE entry_type = 'rev_monthly' AND account_code LIKE '5%'
)
INSERT INTO public._bkp_531_ricavi_preventivo (company_id, account_code, cost_center, year, month, riga_esisteva, budget_amount_prima, is_placeholder_prima)
SELECT k.company_id, k.account_code, k.cost_center, k.year, m.m, b.id IS NOT NULL, b.budget_amount, b.is_placeholder
FROM chiavi k CROSS JOIN generate_series(1, 12) AS m(m)
LEFT JOIN public.budget_entries b ON b.company_id = k.company_id AND b.cost_center = k.cost_center
  AND b.account_code = k.account_code AND b.year = k.year AND b.month = m.m
ON CONFLICT DO NOTHING;

-- Riallineamento
SELECT public.ricavi_preventivo_dai_mesi(k.company_id, k.cost_center, k.account_code, k.year)
FROM (SELECT DISTINCT company_id, cost_center, account_code, year FROM public.budget_confronto
      WHERE entry_type = 'rev_monthly' AND account_code LIKE '5%') k;

COMMIT;

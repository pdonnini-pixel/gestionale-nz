-- 495 — Alta e bassa stagione di ogni negozio, per le ferie proposte dal sistema (Patrizio, 30/11/2026)
--
-- «le ferie quelle non proposte dal dipendente devono essere ripianificate nei mesi in cui c'è meno
--  lavoro all'interno dell'outlet [...] è necessario andare a creare all'interno di ogni singolo
--  outlet la possibilità di scegliere i mesi o frazioni di mesi, periodi dove si specifica
--  possibilità di consumare ferie [...] alta stagione o bassa stagione».
--
-- Una riga per periodo (dal, al) e negozio, di tipo 'bassa' (qui il sistema propone le ferie per
-- smaltire il residuo e il maturato) o 'alta' (qui non le propone). Dove un negozio non ha periodi
-- di bassa stagione le proposte restano «in linea con il mese» come prima.
-- Nuova tabella con RLS, policy e GRANT. Vale per NZ e Zago.

BEGIN;

CREATE TABLE IF NOT EXISTS public.outlet_ferie_stagioni (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES public.companies(id),
  outlet_id   uuid NOT NULL REFERENCES public.outlets(id),
  dal         date NOT NULL,
  al          date NOT NULL,
  tipo        text NOT NULL,
  nota        text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid DEFAULT auth.uid(),
  CONSTRAINT outlet_ferie_stagioni_tipo CHECK (tipo IN ('bassa', 'alta')),
  CONSTRAINT outlet_ferie_stagioni_date CHECK (al >= dal)
);
COMMENT ON TABLE public.outlet_ferie_stagioni IS
  'Alta e bassa stagione del negozio per le ferie proposte dal piano (Patrizio, 30/11/2026): nella bassa il sistema propone le ferie per smaltire residuo e maturato, nell''alta no. Senza periodi di bassa le proposte restano in linea con il mese.';
CREATE INDEX IF NOT EXISTS outlet_ferie_stagioni_outlet_idx ON public.outlet_ferie_stagioni (outlet_id, dal);

ALTER TABLE public.outlet_ferie_stagioni ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS outlet_ferie_stagioni_select ON public.outlet_ferie_stagioni;
CREATE POLICY outlet_ferie_stagioni_select ON public.outlet_ferie_stagioni FOR SELECT TO authenticated
  USING (company_id = (SELECT public.get_my_company_id()));
DROP POLICY IF EXISTS outlet_ferie_stagioni_write ON public.outlet_ferie_stagioni;
CREATE POLICY outlet_ferie_stagioni_write ON public.outlet_ferie_stagioni FOR ALL TO authenticated
  USING (company_id = (SELECT public.get_my_company_id()) AND (SELECT public.organico_puo_scrivere()))
  WITH CHECK (company_id = (SELECT public.get_my_company_id()) AND (SELECT public.organico_puo_scrivere()));
DROP POLICY IF EXISTS cash_operator_block ON public.outlet_ferie_stagioni;
CREATE POLICY cash_operator_block ON public.outlet_ferie_stagioni AS RESTRICTIVE FOR ALL TO authenticated
  USING (COALESCE((SELECT public.get_my_role())::text, '') <> 'operatore_cassa')
  WITH CHECK (COALESCE((SELECT public.get_my_role())::text, '') <> 'operatore_cassa');
DROP POLICY IF EXISTS dipendente_block ON public.outlet_ferie_stagioni;
CREATE POLICY dipendente_block ON public.outlet_ferie_stagioni AS RESTRICTIVE FOR ALL TO authenticated
  USING (COALESCE((SELECT public.get_my_role())::text, '') <> 'dipendente')
  WITH CHECK (COALESCE((SELECT public.get_my_role())::text, '') <> 'dipendente');

GRANT SELECT, INSERT, UPDATE, DELETE ON public.outlet_ferie_stagioni TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.outlet_ferie_stagioni TO service_role;

COMMIT;

-- Verifica:
-- SELECT has_table_privilege('authenticated','public.outlet_ferie_stagioni','select') AS auth,
--        has_table_privilege('service_role','public.outlet_ferie_stagioni','insert') AS srv;

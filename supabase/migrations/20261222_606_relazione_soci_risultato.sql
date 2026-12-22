-- 606 — Relazione ai soci: il risultato previsto dalla contabilità e le voci straordinarie (Patrizio, 22/12/2026)
--
-- Serve alla sezione «Perché il risultato è questo» (src/lib/risultatoSpiegato.ts). Il gestionale non può
-- ricavare questi numeri: la previsione della contabilità comprende magazzino e rettifiche che non sono
-- nelle fatture, e quali costi siano straordinari lo decide la direzione. Una riga per azienda e anno.
-- Se la riga manca, o il risultato è vuoto, la sezione del risultato non si vede e niente cambia.
--
-- Legge: super_advisor, ceo, contabile (gli stessi della pagina, 580). Scrive: super_advisor e contabile.
-- Nessuna policy e nessun GRANT di cancellazione: si svuota il campo.
-- Parità tenant: NZ + Zago. Solo aggiunte. Rollback: 20261222_606_relazione_soci_risultato_ROLLBACK.sql

BEGIN;

CREATE TABLE IF NOT EXISTS public.relazione_soci_risultato (
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  anno integer NOT NULL CHECK (anno BETWEEN 2000 AND 2100),
  risultato_previsto numeric(14,2),               -- negativo = perdita
  ricavi_previsti numeric(14,2) CHECK (ricavi_previsti IS NULL OR ricavi_previsti > 0),
  voci jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(voci) = 'array'), -- [{nome, importo}], importo positivo = costo straordinario
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  PRIMARY KEY (company_id, anno)
);

COMMENT ON TABLE public.relazione_soci_risultato IS
  'Relazione ai soci: risultato previsto dalla contabilità e voci straordinarie dell''anno, scritti a mano (606).';

CREATE OR REPLACE FUNCTION public.relazione_soci_risultato_firma()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.relazione_soci_risultato_firma() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_relazione_soci_risultato_firma ON public.relazione_soci_risultato;
CREATE TRIGGER trg_relazione_soci_risultato_firma BEFORE INSERT OR UPDATE ON public.relazione_soci_risultato
  FOR EACH ROW EXECUTE FUNCTION public.relazione_soci_risultato_firma();

ALTER TABLE public.relazione_soci_risultato ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS relazione_soci_risultato_select ON public.relazione_soci_risultato;
CREATE POLICY relazione_soci_risultato_select ON public.relazione_soci_risultato
  FOR SELECT TO authenticated
  USING (company_id = (SELECT public.get_my_company_id())
    AND (SELECT public.get_my_role())::text IN ('super_advisor', 'ceo', 'contabile'));

DROP POLICY IF EXISTS relazione_soci_risultato_insert ON public.relazione_soci_risultato;
CREATE POLICY relazione_soci_risultato_insert ON public.relazione_soci_risultato
  FOR INSERT TO authenticated
  WITH CHECK (company_id = (SELECT public.get_my_company_id())
    AND (SELECT public.get_my_role())::text IN ('super_advisor', 'contabile'));

DROP POLICY IF EXISTS relazione_soci_risultato_update ON public.relazione_soci_risultato;
CREATE POLICY relazione_soci_risultato_update ON public.relazione_soci_risultato
  FOR UPDATE TO authenticated
  USING (company_id = (SELECT public.get_my_company_id())
    AND (SELECT public.get_my_role())::text IN ('super_advisor', 'contabile'))
  WITH CHECK (company_id = (SELECT public.get_my_company_id())
    AND (SELECT public.get_my_role())::text IN ('super_advisor', 'contabile'));

REVOKE ALL ON public.relazione_soci_risultato FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.relazione_soci_risultato TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.relazione_soci_risultato TO service_role;

COMMIT;

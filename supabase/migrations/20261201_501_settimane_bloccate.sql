-- 501 · Settimane bloccate che sopravvivono al piano (Patrizio, 01/12/2026).
--
-- Fino ad ora il blocco di una settimana stava nel riepilogo del piano del mese
-- (shift_plans.riepilogo.settimaneBloccate): togliendo il piano spariva insieme ai suoi
-- turni, e il piano rifatto non ripresentava la settimana. Brugnato, 01/12/2026: settimana
-- 30/11-6/12 bloccata, piano tolto e ricreato, settimana diversa da quella decisa.
--
-- Qui il blocco vive per negozio, mese e lunedì, con la fotografia dei turni della
-- settimana (solo i giorni del mese del piano) e delle proposte di ferie ancora da decidere. La fotografia si scrive quando si blocca
-- e si riscrive prima di togliere il piano; il piano nuovo dello stesso mese la rimette
-- uguale e la tiene bloccata. Sbloccare toglie la riga.
-- Solo NZ e Zago (Regola #0). Migration additiva: nessun dato esistente cambia.

BEGIN;

CREATE TABLE IF NOT EXISTS public.shift_settimane_bloccate (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  outlet_id uuid NOT NULL REFERENCES public.outlets(id) ON DELETE CASCADE,
  mese date NOT NULL,
  lunedi date NOT NULL,
  -- [{employee_id, data, inizio, fine, pausa_minuti, origine, straordinario, ore_straordinario, straordinario_motivo, straordinario_a_mano}]
  turni jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- proposte di ferie del sistema ancora da decidere nella settimana: [{employeeId, data, voce, tipo, ore}]
  ferie jsonb NOT NULL DEFAULT '[]'::jsonb,
  bloccata_da uuid,
  bloccata_il timestamptz NOT NULL DEFAULT now(),
  aggiornata_il timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT shift_settimane_bloccate_mese_primo CHECK (extract(day FROM mese) = 1),
  CONSTRAINT shift_settimane_bloccate_lunedi CHECK (extract(isodow FROM lunedi) = 1),
  CONSTRAINT shift_settimane_bloccate_turni_array CHECK (jsonb_typeof(turni) = 'array'),
  CONSTRAINT shift_settimane_bloccate_ferie_array CHECK (jsonb_typeof(ferie) = 'array'),
  CONSTRAINT shift_settimane_bloccate_unica UNIQUE (outlet_id, mese, lunedi)
);

CREATE INDEX IF NOT EXISTS shift_settimane_bloccate_company_idx ON public.shift_settimane_bloccate (company_id);

ALTER TABLE public.shift_settimane_bloccate ENABLE ROW LEVEL SECURITY;

-- Come shift_plans: legge l'azienda, scrive chi scrive l'organico; fuori dipendenti, cassa, responsabili e chi non ha un profilo.
CREATE POLICY shift_settimane_bloccate_select ON public.shift_settimane_bloccate FOR SELECT
  USING (company_id = (SELECT public.get_my_company_id()));
CREATE POLICY shift_settimane_bloccate_write ON public.shift_settimane_bloccate FOR ALL
  USING (company_id = (SELECT public.get_my_company_id()) AND (SELECT public.organico_puo_scrivere()))
  WITH CHECK (company_id = (SELECT public.get_my_company_id()) AND (SELECT public.organico_puo_scrivere()));
CREATE POLICY cash_operator_block ON public.shift_settimane_bloccate AS RESTRICTIVE FOR ALL TO authenticated
  USING (COALESCE((SELECT public.get_my_role())::text, '') <> 'operatore_cassa')
  WITH CHECK (COALESCE((SELECT public.get_my_role())::text, '') <> 'operatore_cassa');
CREATE POLICY dipendente_block ON public.shift_settimane_bloccate AS RESTRICTIVE FOR ALL TO authenticated
  USING (COALESCE((SELECT public.get_my_role())::text, '') <> 'dipendente')
  WITH CHECK (COALESCE((SELECT public.get_my_role())::text, '') <> 'dipendente');
CREATE POLICY responsabile_block ON public.shift_settimane_bloccate AS RESTRICTIVE FOR ALL TO authenticated
  USING (COALESCE((SELECT public.get_my_role())::text, '') <> 'responsabile')
  WITH CHECK (COALESCE((SELECT public.get_my_role())::text, '') <> 'responsabile');
CREATE POLICY solo_con_profilo ON public.shift_settimane_bloccate AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.get_my_role()) IS NOT NULL)
  WITH CHECK ((SELECT public.get_my_role()) IS NOT NULL);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.shift_settimane_bloccate TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shift_settimane_bloccate TO service_role;
-- anon riceve i privilegi di default dello schema: si tolgono (come 468b e 496)
REVOKE ALL ON public.shift_settimane_bloccate FROM anon;

COMMENT ON TABLE public.shift_settimane_bloccate IS
  'Settimane bloccate del piano del mese, per negozio, mese e lunedì, con la fotografia dei turni: sopravvivono a «Togli il piano» e il piano nuovo le ripresenta uguali (501, 01/12/2026).';

COMMIT;

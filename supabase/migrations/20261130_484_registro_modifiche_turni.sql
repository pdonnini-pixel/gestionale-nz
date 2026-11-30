-- 484: registro di tutte le modifiche ai turni (Patrizio, 30/11/2026: «dobbiamo creare un log delle
-- attività in modo tale da comprendere chi ha fatto la modifica e quando»).
--
-- Nato da Roma Soratte: venerdì 27/11/2026 alle 18:29 un turno in bozza del 9/12 è stato tolto a mano,
-- il negozio restava vuoto dalle 18 alle 20 e del turno non restava traccia (la 424 registra solo i
-- turni pubblicati). Da qui ogni turno inserito, cambiato o tolto, in bozza o pubblicato, lascia una
-- riga: il turno prima e dopo, quali campi sono cambiati, chi (utente e nome) e quando.
--
-- Le bozze si registrano, anche quelle del calcolo automatico: il caso di Roma Soratte era una bozza
-- proposta tolta a mano, e una giornata sparita con un ricalcolo è proprio quello che si deve poter
-- ritrovare (Patrizio, 30/11/2026, allarga per questo registro il «solo i pubblicati» della 424).
-- Una creazione o un ricalcolo del piano scrive una riga per turno (circa 100 per negozio): la pagina
-- le mostra come una riga sola.
--
-- Cosa NON si registra, per non riempire il registro di rumore: i turni delle simulazioni (321, non
-- valgono niente), i cambi che toccano solo i campi tecnici (updated_at, pubblicato_il, pausa pagata,
-- origine, nota) e lo straordinario riscritto dal ricalcolo del sistema (straordinario_a_mano diverso
-- da true). Lo straordinario scritto da una persona si registra.
--
-- Il registro non si modifica e non si cancella. Lo legge chi vede i turni (stessi recinti di shifts).
-- Scrive solo il trigger. Additiva: nessun dato esistente cambia. Solo NZ e Zago.

CREATE TABLE IF NOT EXISTS public.turni_registro (
  id           bigserial PRIMARY KEY,
  company_id   uuid NOT NULL REFERENCES public.companies(id),
  shift_id     uuid NOT NULL,
  outlet_id    uuid,
  employee_id  uuid,
  data         date NOT NULL,
  plan_id      uuid,
  azione       text NOT NULL CHECK (azione IN ('inserito', 'cambiato', 'tolto')),
  campi        text[] NOT NULL DEFAULT '{}',
  prima        jsonb,
  dopo         jsonb,
  utente_id    uuid,
  utente_nome  text,
  creato_il    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS turni_registro_negozio_idx ON public.turni_registro (outlet_id, data);
CREATE INDEX IF NOT EXISTS turni_registro_company_idx ON public.turni_registro (company_id, creato_il DESC);

COMMENT ON TABLE public.turni_registro IS
  'Ogni turno inserito, cambiato o tolto (bozze e pubblicati): prima, dopo, chi e quando. Non si modifica e non si cancella (migration 484).';

-- Il registro è fermo
CREATE OR REPLACE FUNCTION public.turni_registro_fermo() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'Il registro delle modifiche ai turni non si modifica e non si cancella.' USING ERRCODE = '42501';
END $$;
REVOKE ALL ON FUNCTION public.turni_registro_fermo() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_turni_registro_fermo ON public.turni_registro;
CREATE TRIGGER trg_turni_registro_fermo BEFORE UPDATE OR DELETE ON public.turni_registro
  FOR EACH ROW EXECUTE FUNCTION public.turni_registro_fermo();

-- Scrive il registro a ogni modifica di un turno
CREATE OR REPLACE FUNCTION public.shifts_registra_modifica() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_campi  text[] := '{}';
  v_nome   text;
  v_uid    uuid := (SELECT auth.uid());
  v_riga   public.shifts;
  v_azione text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.data        IS DISTINCT FROM NEW.data        THEN v_campi := v_campi || 'data'; END IF;
    IF OLD.employee_id IS DISTINCT FROM NEW.employee_id THEN v_campi := v_campi || 'persona'; END IF;
    IF OLD.outlet_id   IS DISTINCT FROM NEW.outlet_id   THEN v_campi := v_campi || 'negozio'; END IF;
    IF OLD.inizio      IS DISTINCT FROM NEW.inizio      THEN v_campi := v_campi || 'inizio'; END IF;
    IF OLD.fine        IS DISTINCT FROM NEW.fine        THEN v_campi := v_campi || 'fine'; END IF;
    IF OLD.pausa_minuti IS DISTINCT FROM NEW.pausa_minuti THEN v_campi := v_campi || 'pausa'; END IF;
    IF OLD.stato       IS DISTINCT FROM NEW.stato       THEN v_campi := v_campi || 'stato'; END IF;
    IF OLD.plan_id     IS DISTINCT FROM NEW.plan_id     THEN v_campi := v_campi || 'piano'; END IF;
    -- lo straordinario solo quando lo scrive una persona: il ricalcolo del sistema mette false o NULL
    IF NEW.straordinario_a_mano IS TRUE AND (OLD.ore_straordinario IS DISTINCT FROM NEW.ore_straordinario
        OR OLD.straordinario_motivo IS DISTINCT FROM NEW.straordinario_motivo
        OR OLD.straordinario_a_mano IS DISTINCT FROM NEW.straordinario_a_mano) THEN
      v_campi := v_campi || 'straordinario';
    END IF;
    IF cardinality(v_campi) = 0 THEN
      RETURN NULL;
    END IF;
    v_azione := 'cambiato';
    v_riga := NEW;
  ELSIF TG_OP = 'INSERT' THEN
    v_azione := 'inserito';
    v_riga := NEW;
  ELSE
    v_azione := 'tolto';
    v_riga := OLD;
  END IF;

  -- i turni delle simulazioni non contano
  IF v_riga.plan_id IS NOT NULL AND EXISTS (
       SELECT 1 FROM public.shift_plans p WHERE p.id = v_riga.plan_id AND p.simulazione IS TRUE) THEN
    RETURN NULL;
  END IF;

  IF v_uid IS NOT NULL THEN
    SELECT NULLIF(btrim(COALESCE(u.first_name, '') || ' ' || COALESCE(u.last_name, '')), '') INTO v_nome
      FROM public.user_profiles u WHERE u.id = v_uid;
  END IF;

  INSERT INTO public.turni_registro
    (company_id, shift_id, outlet_id, employee_id, data, plan_id, azione, campi, prima, dopo, utente_id, utente_nome)
  VALUES (v_riga.company_id, v_riga.id, v_riga.outlet_id, v_riga.employee_id, v_riga.data, v_riga.plan_id, v_azione, v_campi,
          CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) END,
          CASE WHEN TG_OP IN ('UPDATE', 'INSERT') THEN to_jsonb(NEW) END,
          v_uid, v_nome);
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.shifts_registra_modifica() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_shifts_registra_modifica ON public.shifts;
CREATE TRIGGER trg_shifts_registra_modifica AFTER INSERT OR UPDATE OR DELETE ON public.shifts
  FOR EACH ROW EXECUTE FUNCTION public.shifts_registra_modifica();

-- RLS: stessi recinti di shifts
ALTER TABLE public.turni_registro ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cash_operator_block ON public.turni_registro;
CREATE POLICY cash_operator_block ON public.turni_registro AS RESTRICTIVE FOR ALL TO authenticated
  USING (COALESCE((SELECT public.get_my_role())::text, '') <> 'operatore_cassa')
  WITH CHECK (COALESCE((SELECT public.get_my_role())::text, '') <> 'operatore_cassa');

DROP POLICY IF EXISTS dipendente_block ON public.turni_registro;
CREATE POLICY dipendente_block ON public.turni_registro AS RESTRICTIVE FOR ALL TO authenticated
  USING (COALESCE((SELECT public.get_my_role())::text, '') <> 'dipendente')
  WITH CHECK (COALESCE((SELECT public.get_my_role())::text, '') <> 'dipendente');

DROP POLICY IF EXISTS responsabile_block ON public.turni_registro;
CREATE POLICY responsabile_block ON public.turni_registro AS RESTRICTIVE FOR ALL TO authenticated
  USING (COALESCE((SELECT public.get_my_role())::text, '') <> 'responsabile')
  WITH CHECK (COALESCE((SELECT public.get_my_role())::text, '') <> 'responsabile');

DROP POLICY IF EXISTS solo_con_profilo ON public.turni_registro;
CREATE POLICY solo_con_profilo ON public.turni_registro AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.get_my_role()) IS NOT NULL)
  WITH CHECK ((SELECT public.get_my_role()) IS NOT NULL);

-- il dipendente di prova resta nascosto come in shifts (migration 368)
DROP POLICY IF EXISTS demo_nascosto ON public.turni_registro;
CREATE POLICY demo_nascosto ON public.turni_registro AS RESTRICTIVE FOR ALL TO authenticated
  USING (employee_id IS NULL OR employee_id <> ALL ((SELECT public.dipendenti_demo_ids())::uuid[]))
  WITH CHECK (employee_id IS NULL OR employee_id <> ALL ((SELECT public.dipendenti_demo_ids())::uuid[]));

DROP POLICY IF EXISTS turni_registro_select ON public.turni_registro;
CREATE POLICY turni_registro_select ON public.turni_registro FOR SELECT TO authenticated
  USING (company_id = (SELECT public.get_my_company_id()));

-- Si legge soltanto: scrive solo il trigger
REVOKE ALL ON public.turni_registro FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.turni_registro TO authenticated;
GRANT SELECT, INSERT ON public.turni_registro TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.turni_registro_id_seq TO service_role;

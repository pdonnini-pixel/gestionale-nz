-- =====================================================================
-- Migrazione 531 — Il giro del piano turni fra l'azienda e la referente
-- =====================================================================
-- Richiesta di Patrizio del 03/12/2026 (anteprime approvate lo stesso giorno,
-- «vai, parti con il codice»):
--   1. L'azienda (le persone dell'elenco HR: Denise, Veronica, Patrizio,
--      Lilian) prepara il piano del mese e lo manda al negozio: arriva una
--      mail all'account del negozio.
--   2. La referente (o la vice) entra con l'account del negozio, mette il suo
--      PIN personale e cambia i turni su una COPIA: i turni veri non si
--      toccano. Premendo «Rinvia all'azienda» vede le regole non rispettate
--      e puo' inviare lo stesso (solo avvisi, nessun blocco).
--   3. L'azienda vede ogni modifica (prima e dopo, perche', avvisi) e la
--      approva o la rifiuta. Le approvate si scrivono sui turni veri del
--      piano; le rifiutate restano come le aveva fatte l'azienda.
--   4. La referente pubblica, tutto il mese o una settimana alla volta, e ogni
--      dipendente riceve i suoi turni nell'app (l'avviso parte dal trigger
--      della 466, come per ogni pubblicazione).
--   Chi e' in cassa senza PIN vede e non tocca. Sede / Magazzino resta fuori:
--   il giro parte solo per un negozio con referente o vice.
--   Una ferie approvata durante il giro entra subito nella copia (il turno di
--   quel giorno si toglie) e resta segnalata.
--
-- COSA INTRODUCE (tutto nuovo, niente di esistente cambia):
--   * shift_giri: un giro per piano scelto, con la fotografia dei turni
--     dell'azienda (turni_azienda), la copia della referente (copia), il
--     contesto per gli avvisi (giorni, fabbisogno MODA, persone, regole,
--     calcolato dal piano del mese al momento dell'invio) e gli avvisi
--     visti dalla referente.
--   * shift_giro_modifiche: le modifiche della referente, una per persona e
--     giorno, con la decisione dell'azienda.
--   * shift_giro_registro: chi ha fatto cosa e quando; non si modifica.
--   * Funzioni per l'azienda: turni_giro_invia, turni_giro_ritira,
--     turni_giro_decidi, turni_giro_pin_guida.
--   * Funzioni per il telefono del negozio (account operatore_cassa del
--     negozio + PIN della referente o della vice): turni_giro_negozio_dati,
--     turni_giro_negozio_pin, turni_giro_negozio_salva,
--     turni_giro_negozio_rinvia, turni_giro_negozio_pubblica.
--   Le tabelle si leggono dall'API solo dall'azienda; nessuno ci scrive
--   direttamente: si passa dalle funzioni.
--
-- NO DATA LOSS: solo tabelle e funzioni nuove. Le modifiche approvate
--   cambiano i turni del piano come una modifica a mano (origine manuale);
--   un turno tolto si annulla (stato annullato), non si cancella.
-- Tenant: NZ e Zago. Rollback: 20261203_530_giro_turni_referenti_ROLLBACK.sql
-- =====================================================================

BEGIN;

-- 1. Tabelle --------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.shift_giri (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id       uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  outlet_id        uuid NOT NULL REFERENCES public.outlets(id) ON DELETE RESTRICT,
  plan_id          uuid NOT NULL REFERENCES public.shift_plans(id) ON DELETE CASCADE,
  mese             date NOT NULL,
  stato            text NOT NULL DEFAULT 'alla_referente'
                   CHECK (stato IN ('alla_referente', 'all_azienda', 'da_pubblicare', 'chiuso', 'ritirato')),
  contesto         jsonb NOT NULL,
  turni_azienda    jsonb NOT NULL DEFAULT '[]'::jsonb,
  copia            jsonb NOT NULL DEFAULT '[]'::jsonb,
  avvisi           jsonb NOT NULL DEFAULT '[]'::jsonb,
  nota_azienda     text,
  nota_referente   text,
  nota_decisione   text,
  inviato_il       timestamptz NOT NULL DEFAULT now(),
  inviato_da       uuid,
  inviato_da_nome  text,
  rinviato_il      timestamptz,
  rinviato_da      uuid,   -- employees.id della referente o della vice
  rinviato_da_nome text,
  deciso_il        timestamptz,
  deciso_da        uuid,
  deciso_da_nome   text,
  pubblicato_il    timestamptz,
  pubblicato_da    uuid,   -- employees.id
  pubblicato_da_nome text,
  chiuso_il        timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
-- un solo giro aperto per piano
CREATE UNIQUE INDEX IF NOT EXISTS shift_giri_un_aperto_per_piano
  ON public.shift_giri (plan_id) WHERE stato IN ('alla_referente', 'all_azienda', 'da_pubblicare');
CREATE INDEX IF NOT EXISTS shift_giri_outlet_mese ON public.shift_giri (outlet_id, mese);
CREATE INDEX IF NOT EXISTS shift_giri_plan ON public.shift_giri (plan_id);
CREATE INDEX IF NOT EXISTS shift_giri_company ON public.shift_giri (company_id);

CREATE TABLE IF NOT EXISTS public.shift_giro_modifiche (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  giro_id      uuid NOT NULL REFERENCES public.shift_giri(id) ON DELETE CASCADE,
  company_id   uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id  uuid NOT NULL,
  data         date NOT NULL,
  prima        jsonb,   -- {inizio, fine, pausa_minuti} o NULL = riposo
  dopo         jsonb,   -- idem
  motivo       text,
  decisione    text CHECK (decisione IN ('approvata', 'rifiutata')),
  deciso_il    timestamptz,
  deciso_da    uuid,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (giro_id, employee_id, data)
);
CREATE INDEX IF NOT EXISTS shift_giro_modifiche_company ON public.shift_giro_modifiche (company_id);

CREATE TABLE IF NOT EXISTS public.shift_giro_registro (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  giro_id      uuid NOT NULL REFERENCES public.shift_giri(id) ON DELETE CASCADE,
  company_id   uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  quando       timestamptz NOT NULL DEFAULT now(),
  utente_id    uuid DEFAULT auth.uid(),
  employee_id  uuid,
  azione       text NOT NULL,
  dettagli     jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS shift_giro_registro_giro ON public.shift_giro_registro (giro_id, quando);
CREATE INDEX IF NOT EXISTS shift_giro_registro_company ON public.shift_giro_registro (company_id);

-- il registro non si ritocca
-- Unica eccezione: la DELETE che arriva a cascata da un piano tolto (profondita' dei trigger > 1):
-- il piano non c'e' piu' e il suo giro con lui. Un piano con un giro aperto non si toglie (sotto).
CREATE OR REPLACE FUNCTION public.shift_giro_registro_fermo()
RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'Il registro del giro dei turni non si modifica e non si cancella.';
END;
$fn$;
DROP TRIGGER IF EXISTS trg_shift_giro_registro_fermo ON public.shift_giro_registro;
CREATE TRIGGER trg_shift_giro_registro_fermo BEFORE UPDATE OR DELETE ON public.shift_giro_registro
  FOR EACH ROW EXECUTE FUNCTION public.shift_giro_registro_fermo();

-- Un piano con un giro aperto non si toglie e non smette di essere quello scelto: prima si ritira il giro.
CREATE OR REPLACE FUNCTION public.shift_plans_giro_aperto()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $fn$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.stato IS NOT DISTINCT FROM OLD.stato OR OLD.stato <> 'scelto') THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM public.shift_giri g WHERE g.plan_id = OLD.id AND g.stato IN ('alla_referente', 'all_azienda', 'da_pubblicare')) THEN
    RAISE EXCEPTION 'Il piano è nel giro con la referente: ritira il giro prima di %.',
      CASE WHEN TG_OP = 'DELETE' THEN 'toglierlo' ELSE 'sceglierne un altro' END;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$fn$;
DROP TRIGGER IF EXISTS trg_shift_plans_giro_aperto ON public.shift_plans;
CREATE TRIGGER trg_shift_plans_giro_aperto BEFORE DELETE OR UPDATE OF stato ON public.shift_plans
  FOR EACH ROW EXECUTE FUNCTION public.shift_plans_giro_aperto();

-- Mentre il piano e' dalla referente o aspetta la decisione i suoi turni non si scrivono (gestionale,
-- piano settimanale, ricalcoli): la copia della referente parte da quei turni. L'unica eccezione
-- e' turni_giro_decidi, che scrive le modifiche approvate (segnale locale alla transazione).
CREATE OR REPLACE FUNCTION public.shifts_giro_fermo()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $fn$
DECLARE v_giro uuid;
BEGIN
  SELECT g.id INTO v_giro FROM public.shift_giri g
   WHERE g.plan_id IN (CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE NEW.plan_id END, CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.plan_id END)
     AND g.stato IN ('alla_referente', 'all_azienda')
   LIMIT 1;
  IF v_giro IS NOT NULL AND COALESCE(current_setting('turni.giro_decide', true), '') <> v_giro::text THEN
    RAISE EXCEPTION 'Questo piano è nel giro con la referente: i turni non si cambiano finché non torna deciso (oppure ritira il giro).';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$fn$;
DROP TRIGGER IF EXISTS trg_shifts_giro_fermo ON public.shifts;
CREATE TRIGGER trg_shifts_giro_fermo BEFORE INSERT OR UPDATE OR DELETE ON public.shifts
  FOR EACH ROW EXECUTE FUNCTION public.shifts_giro_fermo();
REVOKE ALL ON FUNCTION public.shifts_giro_fermo() FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.shift_plans_giro_aperto() FROM public, anon, authenticated;

-- 2. RLS: si legge solo dall'azienda; nessuna scrittura diretta -------------
ALTER TABLE public.shift_giri ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shift_giro_modifiche ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shift_giro_registro ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS shift_giri_leggi ON public.shift_giri;
CREATE POLICY shift_giri_leggi ON public.shift_giri FOR SELECT TO authenticated
  USING (company_id = (SELECT public.get_my_company_id()) AND (SELECT public.organico_puo_scrivere()));
DROP POLICY IF EXISTS shift_giro_modifiche_leggi ON public.shift_giro_modifiche;
CREATE POLICY shift_giro_modifiche_leggi ON public.shift_giro_modifiche FOR SELECT TO authenticated
  USING (company_id = (SELECT public.get_my_company_id()) AND (SELECT public.organico_puo_scrivere()));
DROP POLICY IF EXISTS shift_giro_registro_leggi ON public.shift_giro_registro;
CREATE POLICY shift_giro_registro_leggi ON public.shift_giro_registro FOR SELECT TO authenticated
  USING (company_id = (SELECT public.get_my_company_id()) AND (SELECT public.organico_puo_scrivere()));

-- lo schema da' tutto ad authenticated e anon per default: qui si legge soltanto, si scrive dalle funzioni
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.shift_giri, public.shift_giro_modifiche, public.shift_giro_registro FROM authenticated, anon;
REVOKE ALL ON public.shift_giri, public.shift_giro_modifiche, public.shift_giro_registro FROM anon;
GRANT SELECT ON public.shift_giri, public.shift_giro_modifiche, public.shift_giro_registro TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shift_giri, public.shift_giro_modifiche, public.shift_giro_registro TO service_role;

-- 3. Aiuti interni ----------------------------------------------------------
-- Nome di una persona della scheda, «Cognome Nome» come nel resto dei turni.
CREATE OR REPLACE FUNCTION public.turni_giro_nome(p_emp uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT NULLIF(btrim(COALESCE(e.cognome, e.last_name, '') || ' ' || COALESCE(e.nome, e.first_name, '')), '')
    FROM public.employees e WHERE e.id = p_emp;
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_nome(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.turni_giro_nome(uuid) TO service_role;

-- Chi e' dell'azienda per il giro: nell'elenco HR e con il permesso di scrivere i turni.
CREATE OR REPLACE FUNCTION public.turni_giro_azienda()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT public.organico_puo_scrivere() AND public.organico_e_hr();
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_azienda() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.turni_giro_azienda() TO authenticated, service_role;

-- Il telefono del negozio: l'account di cassa legato a quel negozio.
CREATE OR REPLACE FUNCTION public.turni_giro_mio_negozio(p_outlet uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT COALESCE((SELECT public.get_my_role())::text, '') = 'operatore_cassa'
     AND EXISTS (SELECT 1 FROM public.user_outlet_access a WHERE a.user_id = auth.uid() AND a.outlet_id = p_outlet)
     AND EXISTS (SELECT 1 FROM public.outlets o WHERE o.id = p_outlet AND o.company_id = (SELECT public.get_my_company_id()));
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_mio_negozio(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.turni_giro_mio_negozio(uuid) TO authenticated, service_role;

-- Referente o vice del negozio, e il suo PIN. Gli errori di permesso fermano tutto; il PIN
-- sbagliato no: la funzione torna il motivo, cosi' il conto dei tentativi (5 e il PIN si
-- blocca, migration 384) resta salvato. Chi chiama torna {"errore": ...} senza eccezione.
CREATE OR REPLACE FUNCTION public.turni_giro_negozio_controllo(p_giro uuid, p_employee uuid, p_pin text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $fn$
DECLARE
  v_outlet uuid;
  v_esito text;
BEGIN
  SELECT outlet_id INTO v_outlet FROM public.shift_giri WHERE id = p_giro;
  IF v_outlet IS NULL OR NOT public.turni_giro_mio_negozio(v_outlet) THEN
    RAISE EXCEPTION 'Questo piano non è del tuo negozio.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.outlets o WHERE o.id = v_outlet
                   AND p_employee IN (o.referente_employee_id, o.vice_referente_employee_id)) THEN
    RAISE EXCEPTION 'Solo la referente o la vice referente del negozio possono cambiare il piano.' USING ERRCODE = '42501';
  END IF;
  v_esito := public.timbrature_pin_controlla(p_employee, p_pin);
  RETURN CASE v_esito
    WHEN 'ok' THEN NULL
    WHEN 'pin_non_attivo' THEN 'Non hai ancora il PIN: lo crea l''HR in Dipendenti, Presenze, App del dipendente.'
    WHEN 'pin_bloccato' THEN 'PIN bloccato dopo 5 tentativi sbagliati: chiedi all''HR un PIN nuovo.'
    ELSE 'PIN sbagliato.' END;
END;
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_negozio_controllo(uuid, uuid, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.turni_giro_negozio_controllo(uuid, uuid, text) TO service_role;

-- I turni del piano come li vede il giro: persona, giorno, orari, pausa, stato.
CREATE OR REPLACE FUNCTION public.turni_giro_turni_del_piano(p_plan uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'employee_id', s.employee_id, 'data', s.data,
           'inizio', to_char(s.inizio, 'HH24:MI'), 'fine', to_char(s.fine, 'HH24:MI'),
           'pausa_minuti', s.pausa_minuti, 'stato', s.stato)
         ORDER BY s.data, s.employee_id, s.inizio), '[]'::jsonb)
    FROM public.shifts s WHERE s.plan_id = p_plan AND s.stato <> 'annullato';
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_turni_del_piano(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.turni_giro_turni_del_piano(uuid) TO service_role;

-- 4. Azienda ---------------------------------------------------------------
-- Manda il piano scelto alla referente del negozio.
CREATE OR REPLACE FUNCTION public.turni_giro_invia(p_plan_id uuid, p_contesto jsonb, p_nota text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $fn$
DECLARE
  p public.shift_plans%ROWTYPE;
  v_id uuid;
  v_nome text;
  v_turni jsonb;
BEGIN
  IF NOT public.turni_giro_azienda() THEN
    RAISE EXCEPTION 'Il piano alla referente lo manda chi è nell''elenco HR.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO p FROM public.shift_plans WHERE id = p_plan_id AND company_id = (SELECT public.get_my_company_id()) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Piano non trovato.'; END IF;
  IF p.stato <> 'scelto' OR COALESCE(p.simulazione, false) THEN
    RAISE EXCEPTION 'Si manda alla referente solo il piano che vale per il mese (scegli prima il piano).';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.outlets o WHERE o.id = p.outlet_id
                   AND (o.referente_employee_id IS NOT NULL OR o.vice_referente_employee_id IS NOT NULL)) THEN
    RAISE EXCEPTION 'Il negozio non ha né una referente né una vice: scegline una in «Persone».';
  END IF;
  IF public.turni_mese_chiuso(p.company_id, p.mese) THEN
    RAISE EXCEPTION 'Il mese è chiuso: i turni non si cambiano più.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.shift_giri g WHERE g.plan_id = p.id AND g.stato IN ('alla_referente', 'all_azienda', 'da_pubblicare')) THEN
    RAISE EXCEPTION 'Questo piano è già nel giro con la referente.';
  END IF;
  IF p_contesto IS NULL OR jsonb_typeof(p_contesto) <> 'object' OR jsonb_typeof(p_contesto->'giorni') <> 'array'
     OR jsonb_typeof(p_contesto->'persone') <> 'array' THEN
    RAISE EXCEPTION 'Mancano i dati del mese per gli avvisi: ricarica la pagina e riprova.';
  END IF;
  v_turni := public.turni_giro_turni_del_piano(p.id);
  SELECT NULLIF(btrim(COALESCE(first_name, '') || ' ' || COALESCE(last_name, '')), '') INTO v_nome
    FROM public.user_profiles WHERE id = auth.uid();
  INSERT INTO public.shift_giri (company_id, outlet_id, plan_id, mese, contesto, turni_azienda, copia, nota_azienda, inviato_da, inviato_da_nome)
  VALUES (p.company_id, p.outlet_id, p.id, p.mese, p_contesto, v_turni, v_turni, NULLIF(btrim(left(COALESCE(p_nota, ''), 1000)), ''), auth.uid(), v_nome)
  RETURNING id INTO v_id;
  INSERT INTO public.shift_giro_registro (giro_id, company_id, azione, dettagli)
  VALUES (v_id, p.company_id, 'inviato', jsonb_build_object('turni', jsonb_array_length(v_turni), 'da', v_nome));
  RETURN v_id;
END;
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_invia(uuid, jsonb, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.turni_giro_invia(uuid, jsonb, text) TO authenticated, service_role;

-- Riprende il piano: il giro si ferma (la copia della referente resta nel registro del giro).
CREATE OR REPLACE FUNCTION public.turni_giro_ritira(p_giro uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $fn$
DECLARE g public.shift_giri%ROWTYPE;
BEGIN
  IF NOT public.turni_giro_azienda() THEN
    RAISE EXCEPTION 'Il piano lo riprende chi è nell''elenco HR.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO g FROM public.shift_giri WHERE id = p_giro AND company_id = (SELECT public.get_my_company_id()) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Giro non trovato.'; END IF;
  IF g.stato NOT IN ('alla_referente', 'all_azienda', 'da_pubblicare') THEN
    RAISE EXCEPTION 'Questo giro è già chiuso.';
  END IF;
  UPDATE public.shift_giri SET stato = 'ritirato', chiuso_il = now(), updated_at = now() WHERE id = g.id;
  INSERT INTO public.shift_giro_registro (giro_id, company_id, azione, dettagli)
  VALUES (g.id, g.company_id, 'ritirato', jsonb_build_object('era', g.stato));
END;
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_ritira(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.turni_giro_ritira(uuid) TO authenticated, service_role;

-- Decide le modifiche della referente: le approvate vanno sui turni veri del piano.
-- p_decisioni: [{"id": "<modifica>", "decisione": "approvata"|"rifiutata"}], una per ogni modifica.
CREATE OR REPLACE FUNCTION public.turni_giro_decidi(p_giro uuid, p_decisioni jsonb, p_nota text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $fn$
DECLARE
  g public.shift_giri%ROWTYPE;
  m public.shift_giro_modifiche%ROWTYPE;
  v_dec text;
  v_nome text;
  v_primo uuid;
  v_vivo jsonb;
  v_app int := 0;
  v_rif int := 0;
BEGIN
  IF NOT public.turni_giro_azienda() THEN
    RAISE EXCEPTION 'Le modifiche della referente le decide chi è nell''elenco HR.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO g FROM public.shift_giri WHERE id = p_giro AND company_id = (SELECT public.get_my_company_id()) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Giro non trovato.'; END IF;
  IF g.stato <> 'all_azienda' THEN
    RAISE EXCEPTION 'Il piano non è in attesa della tua decisione.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.shift_plans p WHERE p.id = g.plan_id AND p.stato = 'scelto') THEN
    RAISE EXCEPTION 'Il piano non è più quello che vale per il mese: ritira il giro e rimandalo.';
  END IF;
  SELECT NULLIF(btrim(COALESCE(first_name, '') || ' ' || COALESCE(last_name, '')), '') INTO v_nome
    FROM public.user_profiles WHERE id = auth.uid();
  -- solo questa transazione puo' scrivere i turni del piano mentre il giro e' all'azienda
  PERFORM set_config('turni.giro_decide', g.id::text, true);

  FOR m IN SELECT * FROM public.shift_giro_modifiche WHERE giro_id = g.id ORDER BY data, employee_id LOOP
    SELECT x->>'decisione' INTO v_dec FROM jsonb_array_elements(COALESCE(p_decisioni, '[]'::jsonb)) x
     WHERE x->>'id' = m.id::text LIMIT 1;
    IF v_dec IS NULL OR v_dec NOT IN ('approvata', 'rifiutata') THEN
      RAISE EXCEPTION 'Manca la decisione su una modifica (% del %).', public.turni_giro_nome(m.employee_id), to_char(m.data, 'DD/MM');
    END IF;
    UPDATE public.shift_giro_modifiche SET decisione = v_dec, deciso_il = now(), deciso_da = auth.uid() WHERE id = m.id;
    IF v_dec = 'rifiutata' THEN v_rif := v_rif + 1; CONTINUE; END IF;
    -- il turno vivo deve essere ancora quello che la referente ha visto: altrimenti si ferma tutto
    SELECT jsonb_build_object('inizio', to_char(s.inizio, 'HH24:MI'), 'fine', to_char(s.fine, 'HH24:MI'), 'pausa_minuti', COALESCE(s.pausa_minuti, 0))
      INTO v_vivo FROM public.shifts s
     WHERE s.plan_id = g.plan_id AND s.employee_id = m.employee_id AND s.data = m.data AND s.stato <> 'annullato'
     ORDER BY s.inizio LIMIT 1;
    IF v_vivo IS DISTINCT FROM (CASE WHEN m.prima IS NULL THEN NULL ELSE jsonb_build_object(
         'inizio', left(m.prima->>'inizio', 5), 'fine', left(m.prima->>'fine', 5), 'pausa_minuti', COALESCE((m.prima->>'pausa_minuti')::int, 0)) END) THEN
      RAISE EXCEPTION 'Il turno di % del % è cambiato nel piano dopo l''invio alla referente: rifiuta questa modifica oppure ritira il giro e rimandalo.',
        public.turni_giro_nome(m.employee_id), to_char(m.data, 'DD/MM');
    END IF;
    v_app := v_app + 1;
    -- il turno che c'e' oggi nel piano per quella persona e quel giorno (di norma uno)
    SELECT s.id INTO v_primo FROM public.shifts s
     WHERE s.plan_id = g.plan_id AND s.employee_id = m.employee_id AND s.data = m.data AND s.stato <> 'annullato'
     ORDER BY s.inizio LIMIT 1;
    IF m.dopo IS NULL THEN
      UPDATE public.shifts SET stato = 'annullato',
             annullato_motivo = 'Tolto dalla referente, approvato da ' || COALESCE(v_nome, 'HR')
       WHERE plan_id = g.plan_id AND employee_id = m.employee_id AND data = m.data AND stato <> 'annullato';
    ELSIF v_primo IS NOT NULL THEN
      UPDATE public.shifts SET inizio = (m.dopo->>'inizio')::time, fine = (m.dopo->>'fine')::time,
             pausa_minuti = COALESCE((m.dopo->>'pausa_minuti')::smallint, 0), origine = 'manuale'
       WHERE id = v_primo;
      UPDATE public.shifts SET stato = 'annullato',
             annullato_motivo = 'Sostituito dal turno della referente, approvato da ' || COALESCE(v_nome, 'HR')
       WHERE plan_id = g.plan_id AND employee_id = m.employee_id AND data = m.data AND stato <> 'annullato' AND id <> v_primo;
    ELSE
      INSERT INTO public.shifts (company_id, outlet_id, employee_id, data, inizio, fine, pausa_minuti, origine, stato, plan_id, created_by)
      VALUES (g.company_id, g.outlet_id, m.employee_id, m.data, (m.dopo->>'inizio')::time, (m.dopo->>'fine')::time,
              COALESCE((m.dopo->>'pausa_minuti')::smallint, 0), 'manuale', 'bozza', g.plan_id, auth.uid());
    END IF;
  END LOOP;

  UPDATE public.shift_giri SET stato = 'da_pubblicare', deciso_il = now(), deciso_da = auth.uid(), deciso_da_nome = v_nome,
         nota_decisione = NULLIF(btrim(left(COALESCE(p_nota, ''), 1000)), ''), updated_at = now()
   WHERE id = g.id;
  INSERT INTO public.shift_giro_registro (giro_id, company_id, azione, dettagli)
  VALUES (g.id, g.company_id, 'deciso', jsonb_build_object('approvate', v_app, 'rifiutate', v_rif, 'da', v_nome));
  RETURN jsonb_build_object('approvate', v_app, 'rifiutate', v_rif);
END;
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_decidi(uuid, jsonb, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.turni_giro_decidi(uuid, jsonb, text) TO authenticated, service_role;

-- Se referente e vice hanno il PIN (l'azienda lo vede prima di mandare il piano).
CREATE OR REPLACE FUNCTION public.turni_giro_pin_guida(p_outlet uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $fn$
DECLARE o public.outlets%ROWTYPE;
BEGIN
  IF NOT public.turni_giro_azienda() THEN
    RAISE EXCEPTION 'Non autorizzato' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO o FROM public.outlets WHERE id = p_outlet AND company_id = (SELECT public.get_my_company_id());
  IF NOT FOUND THEN RAISE EXCEPTION 'Negozio non trovato.'; END IF;
  RETURN jsonb_build_object(
    'referente', CASE WHEN o.referente_employee_id IS NULL THEN NULL ELSE jsonb_build_object(
      'id', o.referente_employee_id, 'nome', public.turni_giro_nome(o.referente_employee_id),
      'pin', EXISTS (SELECT 1 FROM public.employee_app_access a WHERE a.employee_id = o.referente_employee_id AND a.pin_hash IS NOT NULL AND a.pin_tentativi < 5)) END,
    'vice', CASE WHEN o.vice_referente_employee_id IS NULL THEN NULL ELSE jsonb_build_object(
      'id', o.vice_referente_employee_id, 'nome', public.turni_giro_nome(o.vice_referente_employee_id),
      'pin', EXISTS (SELECT 1 FROM public.employee_app_access a WHERE a.employee_id = o.vice_referente_employee_id AND a.pin_hash IS NOT NULL AND a.pin_tentativi < 5)) END,
    'telefono', EXISTS (SELECT 1 FROM public.user_outlet_access a JOIN public.user_profiles u ON u.id = a.user_id
                         WHERE a.outlet_id = o.id AND u.role = 'operatore_cassa'));
END;
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_pin_guida(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.turni_giro_pin_guida(uuid) TO authenticated, service_role;

-- 5. Telefono del negozio --------------------------------------------------
-- Le ferie e i permessi approvati del mese per le persone del giro.
CREATE OR REPLACE FUNCTION public.turni_giro_ferie(p_giro uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('employee_id', r.employee_id, 'data', d.data, 'tipo', d.tipo, 'ore', d.ore) ORDER BY d.data), '[]'::jsonb)
    FROM public.shift_giri g
    JOIN public.leave_requests r ON r.company_id = g.company_id
     AND r.employee_id IN (SELECT (p->>'id')::uuid FROM jsonb_array_elements(g.contesto->'persone') p)
    JOIN public.leave_request_days d ON d.request_id = r.id
   WHERE g.id = p_giro
     AND r.stato IN ('approvata', 'approvata_parziale', 'chiusa') AND d.stato = 'approvato'
     AND d.data >= g.mese AND d.data < (g.mese + interval '1 month')::date;
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_ferie(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.turni_giro_ferie(uuid) TO service_role;

-- Tutto quello che serve alla pagina «Turni del negozio»: il giro piu' recente di ogni negozio
-- dell'account (aperto prima), le modifiche, le ferie approvate del mese. Se il giro e' dalla
-- referente, una ferie approvata nel frattempo entra subito nella copia.
CREATE OR REPLACE FUNCTION public.turni_giro_negozio_dati()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $fn$
DECLARE
  v_out jsonb := '[]'::jsonb;
  o record;
  g public.shift_giri%ROWTYPE;
  v_ferie jsonb;
  v_tolti jsonb;
  v_copia jsonb;
BEGIN
  IF COALESCE((SELECT public.get_my_role())::text, '') <> 'operatore_cassa' THEN
    RAISE EXCEPTION 'Questa pagina è del telefono del negozio.' USING ERRCODE = '42501';
  END IF;
  FOR o IN SELECT ou.* FROM public.outlets ou
            JOIN public.user_outlet_access a ON a.outlet_id = ou.id AND a.user_id = auth.uid()
           WHERE ou.company_id = (SELECT public.get_my_company_id())
           ORDER BY ou.name LOOP
    g := NULL;
    SELECT * INTO g FROM public.shift_giri x
     WHERE x.outlet_id = o.id AND x.stato <> 'ritirato'
     ORDER BY (x.stato IN ('alla_referente', 'all_azienda', 'da_pubblicare')) DESC, x.inviato_il DESC
     LIMIT 1;
    v_ferie := '[]'::jsonb;
    v_tolti := '[]'::jsonb;
    IF g.id IS NOT NULL THEN
      v_ferie := public.turni_giro_ferie(g.id);
      IF g.stato = 'alla_referente' THEN
        -- i turni della copia che cadono in un giorno di ferie a giornata approvata
        SELECT COALESCE(jsonb_agg(t), '[]'::jsonb) INTO v_tolti
          FROM jsonb_array_elements(g.copia) t
         WHERE EXISTS (SELECT 1 FROM jsonb_array_elements(v_ferie) f
                        WHERE f->>'employee_id' = t->>'employee_id' AND f->>'data' = t->>'data' AND f->>'tipo' = 'giornata');
        IF jsonb_array_length(v_tolti) > 0 THEN
          -- si toglie sulla copia di adesso (la riga si blocca solo qui, non a ogni lettura)
          UPDATE public.shift_giri x SET updated_at = now(),
                 copia = (SELECT COALESCE(jsonb_agg(t), '[]'::jsonb) FROM jsonb_array_elements(x.copia) t
                           WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_ferie) f
                                              WHERE f->>'employee_id' = t->>'employee_id' AND f->>'data' = t->>'data' AND f->>'tipo' = 'giornata'))
           WHERE x.id = g.id AND x.stato = 'alla_referente' RETURNING x.copia INTO v_copia;
          IF FOUND THEN
            g.copia := v_copia;
            INSERT INTO public.shift_giro_registro (giro_id, company_id, azione, dettagli)
            VALUES (g.id, g.company_id, 'ferie_nella_copia', jsonb_build_object('turni_tolti', v_tolti));
          ELSE
            v_tolti := '[]'::jsonb;
          END IF;
        END IF;
      END IF;
    END IF;
    v_out := v_out || jsonb_build_object(
      'outlet', jsonb_build_object('id', o.id, 'nome', o.name),
      'referente', CASE WHEN o.referente_employee_id IS NULL THEN NULL ELSE jsonb_build_object('id', o.referente_employee_id, 'nome', public.turni_giro_nome(o.referente_employee_id)) END,
      'vice', CASE WHEN o.vice_referente_employee_id IS NULL THEN NULL ELSE jsonb_build_object('id', o.vice_referente_employee_id, 'nome', public.turni_giro_nome(o.vice_referente_employee_id)) END,
      -- senza PIN: del contesto solo giorni, regole e nomi; ore di contratto, ferie, riposi e
      -- disponibilita' arrivano con il PIN (turni_giro_negozio_pin)
      'giro', CASE WHEN g.id IS NULL THEN NULL ELSE to_jsonb(g) || jsonb_build_object('contesto',
                 (g.contesto - 'riposi' - 'giornoLibero' - 'chiavi' - 'lunediPrima') || jsonb_build_object('ridotto', true, 'persone',
                   (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', p->'id', 'nome', p->'nome')), '[]'::jsonb)
                      FROM jsonb_array_elements(g.contesto->'persone') p))) END,
      'modifiche', CASE WHEN g.id IS NULL THEN '[]'::jsonb ELSE (SELECT COALESCE(jsonb_agg(to_jsonb(m) ORDER BY m.data, m.employee_id), '[]'::jsonb)
                      FROM public.shift_giro_modifiche m WHERE m.giro_id = g.id) END,
      'ferie', (SELECT COALESCE(jsonb_agg(f - 'ore'), '[]'::jsonb) FROM jsonb_array_elements(v_ferie) f WHERE f->>'tipo' = 'giornata'),
      'ferie_entrate', v_tolti,
      -- turni ancora in bozza nel piano: servono per sapere cosa resta da pubblicare
      'bozze', CASE WHEN g.id IS NULL THEN '[]'::jsonb ELSE (SELECT COALESCE(jsonb_agg(DISTINCT s.data ORDER BY s.data), '[]'::jsonb)
                  FROM public.shifts s WHERE s.plan_id = g.plan_id AND s.stato = 'bozza') END,
      'turni_piano', CASE WHEN g.id IS NULL OR g.stato IN ('alla_referente', 'all_azienda') THEN NULL ELSE public.turni_giro_turni_del_piano(g.plan_id) END
    );
  END LOOP;
  RETURN v_out;
END;
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_negozio_dati() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.turni_giro_negozio_dati() TO authenticated, service_role;

-- Controlla il PIN (per sbloccare le modifiche sulla pagina).
CREATE OR REPLACE FUNCTION public.turni_giro_negozio_pin(p_giro uuid, p_employee uuid, p_pin text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $fn$
DECLARE v_errore text;
BEGIN
  v_errore := public.turni_giro_negozio_controllo(p_giro, p_employee, p_pin);
  IF v_errore IS NOT NULL THEN RETURN jsonb_build_object('errore', v_errore); END IF;
  -- con il PIN giusto: il contesto intero (ore di contratto, ferie, riposi) e le ferie con le ore
  RETURN jsonb_build_object('ok', true,
    'contesto', (SELECT contesto FROM public.shift_giri WHERE id = p_giro),
    'ferie', public.turni_giro_ferie(p_giro));
END;
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_negozio_pin(uuid, uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.turni_giro_negozio_pin(uuid, uuid, text) TO authenticated, service_role;

-- Cambia un giorno di una persona nella copia: orari nuovi, o NULL = riposo.
CREATE OR REPLACE FUNCTION public.turni_giro_negozio_salva(p_giro uuid, p_employee uuid, p_pin text,
  p_persona uuid, p_data date, p_inizio text, p_fine text, p_pausa integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $fn$
DECLARE
  g public.shift_giri%ROWTYPE;
  v_nuovo jsonb;
  v_errore text;
BEGIN
  v_errore := public.turni_giro_negozio_controllo(p_giro, p_employee, p_pin);
  IF v_errore IS NOT NULL THEN RETURN jsonb_build_object('errore', v_errore); END IF;
  SELECT * INTO g FROM public.shift_giri WHERE id = p_giro FOR UPDATE;
  IF g.stato <> 'alla_referente' THEN
    RAISE EXCEPTION 'Il piano è già tornato all''azienda: non si cambia più da qui.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(g.contesto->'persone') p WHERE p->>'id' = p_persona::text) THEN
    RAISE EXCEPTION 'Questa persona non è nel piano del negozio.';
  END IF;
  IF p_data < g.mese OR p_data >= (g.mese + interval '1 month')::date THEN
    RAISE EXCEPTION 'Il giorno non è nel mese del piano.';
  END IF;
  IF p_inizio IS NOT NULL OR p_fine IS NOT NULL THEN
    IF COALESCE(p_inizio, '') !~ '^([01][0-9]|2[0-3]):(00|30)$' OR COALESCE(p_fine, '') !~ '^([01][0-9]|2[0-3]):(00|30)$' THEN
      RAISE EXCEPTION 'Gli orari vanno sulle mezz''ore (per esempio 10:00 o 10:30).';
    END IF;
    IF p_fine::time <= p_inizio::time THEN
      RAISE EXCEPTION 'L''uscita deve essere dopo l''entrata.';
    END IF;
    IF COALESCE(p_pausa, 0) < 0 OR COALESCE(p_pausa, 0) > 120 THEN
      RAISE EXCEPTION 'Pausa non valida.';
    END IF;
    v_nuovo := jsonb_build_object('employee_id', p_persona, 'data', p_data, 'inizio', p_inizio, 'fine', p_fine,
                                  'pausa_minuti', COALESCE(p_pausa, 0), 'stato', 'bozza');
  END IF;
  UPDATE public.shift_giri SET updated_at = now(),
         copia = (SELECT COALESCE(jsonb_agg(t), '[]'::jsonb) FROM jsonb_array_elements(g.copia) t
                   WHERE NOT (t->>'employee_id' = p_persona::text AND t->>'data' = p_data::text))
                 || CASE WHEN v_nuovo IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(v_nuovo) END
   WHERE id = g.id RETURNING * INTO g;
  INSERT INTO public.shift_giro_registro (giro_id, company_id, employee_id, azione, dettagli)
  VALUES (g.id, g.company_id, p_employee, 'cambio_nella_copia',
          jsonb_build_object('persona', p_persona, 'data', p_data, 'inizio', p_inizio, 'fine', p_fine));
  RETURN jsonb_build_object('copia', g.copia);
END;
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_negozio_salva(uuid, uuid, text, uuid, date, text, text, integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.turni_giro_negozio_salva(uuid, uuid, text, uuid, date, text, text, integer) TO authenticated, service_role;

-- Rinvia all'azienda: le differenze fra la copia e i turni dell'azienda diventano modifiche.
-- p_motivi: {"<employee_id>|<data>": "perche'"}; p_avvisi: gli avvisi che la referente ha visto.
CREATE OR REPLACE FUNCTION public.turni_giro_negozio_rinvia(p_giro uuid, p_employee uuid, p_pin text,
  p_motivi jsonb DEFAULT '{}'::jsonb, p_avvisi jsonb DEFAULT '[]'::jsonb, p_nota text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $fn$
DECLARE
  g public.shift_giri%ROWTYPE;
  v_n integer;
  v_errore text;
BEGIN
  v_errore := public.turni_giro_negozio_controllo(p_giro, p_employee, p_pin);
  IF v_errore IS NOT NULL THEN RETURN jsonb_build_object('errore', v_errore); END IF;
  SELECT * INTO g FROM public.shift_giri WHERE id = p_giro FOR UPDATE;
  IF g.stato <> 'alla_referente' THEN
    RAISE EXCEPTION 'Il piano è già tornato all''azienda.';
  END IF;
  WITH az AS (
    SELECT t->>'employee_id' AS emp, t->>'data' AS dt,
           jsonb_build_object('inizio', t->>'inizio', 'fine', t->>'fine', 'pausa_minuti', COALESCE((t->>'pausa_minuti')::int, 0)) AS turno,
           row_number() OVER (PARTITION BY t->>'employee_id', t->>'data' ORDER BY t->>'inizio') AS n
      FROM jsonb_array_elements(g.turni_azienda) t
  ), co AS (
    SELECT t->>'employee_id' AS emp, t->>'data' AS dt,
           jsonb_build_object('inizio', t->>'inizio', 'fine', t->>'fine', 'pausa_minuti', COALESCE((t->>'pausa_minuti')::int, 0)) AS turno,
           row_number() OVER (PARTITION BY t->>'employee_id', t->>'data' ORDER BY t->>'inizio') AS n
      FROM jsonb_array_elements(g.copia) t
  ), chiavi AS (
    SELECT emp, dt FROM az UNION SELECT emp, dt FROM co
  ), diff AS (
    SELECT k.emp, k.dt,
           (SELECT a.turno FROM az a WHERE a.emp = k.emp AND a.dt = k.dt AND a.n = 1) AS prima,
           (SELECT c.turno FROM co c WHERE c.emp = k.emp AND c.dt = k.dt AND c.n = 1) AS dopo,
           (SELECT count(*) FROM az a WHERE a.emp = k.emp AND a.dt = k.dt) AS n_az,
           (SELECT count(*) FROM co c WHERE c.emp = k.emp AND c.dt = k.dt) AS n_co
      FROM chiavi k
  )
  INSERT INTO public.shift_giro_modifiche (giro_id, company_id, employee_id, data, prima, dopo, motivo)
  SELECT g.id, g.company_id, d.emp::uuid, d.dt::date, d.prima, d.dopo,
         NULLIF(btrim(left(COALESCE(p_motivi->>(d.emp || '|' || d.dt), ''), 300)), '')
    FROM diff d
   WHERE d.prima IS DISTINCT FROM d.dopo OR d.n_az <> d.n_co;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  UPDATE public.shift_giri SET stato = 'all_azienda', rinviato_il = now(), rinviato_da = p_employee,
         rinviato_da_nome = public.turni_giro_nome(p_employee),
         avvisi = CASE WHEN jsonb_typeof(p_avvisi) = 'array' AND jsonb_array_length(p_avvisi) <= 500 AND length(p_avvisi::text) <= 200000 THEN p_avvisi ELSE '[]'::jsonb END,
         nota_referente = NULLIF(btrim(left(COALESCE(p_nota, ''), 1000)), ''), updated_at = now()
   WHERE id = g.id;
  INSERT INTO public.shift_giro_registro (giro_id, company_id, employee_id, azione, dettagli)
  VALUES (g.id, g.company_id, p_employee, 'rinviato',
          jsonb_build_object('modifiche', v_n, 'avvisi', CASE WHEN jsonb_typeof(p_avvisi) = 'array' THEN jsonb_array_length(p_avvisi) ELSE 0 END));
  RETURN jsonb_build_object('modifiche', v_n);
END;
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_negozio_rinvia(uuid, uuid, text, jsonb, jsonb, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.turni_giro_negozio_rinvia(uuid, uuid, text, jsonb, jsonb, text) TO authenticated, service_role;

-- Pubblica i turni del piano dal p_dal al p_al (tutto il mese o una settimana): ogni
-- dipendente riceve i suoi turni (trigger della 466). Finito il mese il giro si chiude.
CREATE OR REPLACE FUNCTION public.turni_giro_negozio_pubblica(p_giro uuid, p_employee uuid, p_pin text, p_dal date, p_al date)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $fn$
DECLARE
  g public.shift_giri%ROWTYPE;
  v_n integer;
  v_restano integer;
  v_nome text;
  v_errore text;
BEGIN
  v_errore := public.turni_giro_negozio_controllo(p_giro, p_employee, p_pin);
  IF v_errore IS NOT NULL THEN RETURN jsonb_build_object('errore', v_errore); END IF;
  SELECT * INTO g FROM public.shift_giri WHERE id = p_giro FOR UPDATE;
  IF g.stato <> 'da_pubblicare' THEN
    RAISE EXCEPTION 'Il piano non è ancora pronto da pubblicare: aspetta la decisione dell''azienda.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.shift_plans p WHERE p.id = g.plan_id AND p.stato = 'scelto') THEN
    RAISE EXCEPTION 'Il piano non è più quello che vale per il mese: chiedi all''azienda.';
  END IF;
  IF p_dal IS NULL OR p_al IS NULL OR p_al < p_dal OR p_dal < g.mese OR p_al >= (g.mese + interval '1 month')::date THEN
    RAISE EXCEPTION 'I giorni da pubblicare devono essere nel mese del piano.';
  END IF;
  UPDATE public.shifts SET stato = 'pubblicato'
   WHERE plan_id = g.plan_id AND stato = 'bozza' AND data BETWEEN p_dal AND p_al;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  SELECT count(*) INTO v_restano FROM public.shifts WHERE plan_id = g.plan_id AND stato = 'bozza';
  v_nome := public.turni_giro_nome(p_employee);
  UPDATE public.shift_giri SET pubblicato_il = now(), pubblicato_da = p_employee, pubblicato_da_nome = v_nome,
         stato = CASE WHEN v_restano = 0 THEN 'chiuso' ELSE stato END,
         chiuso_il = CASE WHEN v_restano = 0 THEN now() ELSE chiuso_il END, updated_at = now()
   WHERE id = g.id;
  INSERT INTO public.shift_giro_registro (giro_id, company_id, employee_id, azione, dettagli)
  VALUES (g.id, g.company_id, p_employee, 'pubblicato',
          jsonb_build_object('dal', p_dal, 'al', p_al, 'turni', v_n, 'restano', v_restano));
  RETURN jsonb_build_object('pubblicati', v_n, 'restano', v_restano);
END;
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_negozio_pubblica(uuid, uuid, text, date, date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.turni_giro_negozio_pubblica(uuid, uuid, text, date, date) TO authenticated, service_role;

COMMIT;

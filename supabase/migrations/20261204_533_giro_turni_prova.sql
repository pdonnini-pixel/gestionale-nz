-- =====================================================================
-- Migrazione 533 — Il giro di prova del piano turni
-- =====================================================================
-- Richiesta di Patrizio del 04/12/2026: prima di dare il via alle ragazze si prova tutto il giro
-- (migration 531) sul piano vero di un negozio, senza che niente di vero cambi e senza che nessuno
-- al di fuori di chi prova riceva qualcosa.
--
-- Un giro di prova (shift_giri.prova = true) e' identico al giro normale, con queste differenze:
--   - lo vede solo l'account di cassa scelto da chi lo manda (shift_giri.prova_cassa): il telefono
--     vero del negozio non se ne accorge;
--   - i turni del piano NON si bloccano e il piano si puo' cambiare e scegliere come sempre;
--   - «Conferma e rimanda» registra le decisioni ma non scrive niente nei turni;
--   - «Pubblica» conta i turni che uscirebbero ma non pubblica niente (nessuna notifica);
--   - la mail di ogni passaggio va solo a chi ha mandato il giro (Edge Function turni-giro-mail).
-- Un giro di prova e uno vero non stanno mai aperti insieme nello stesso negozio (lo controlla turni_giro_invia).
--
-- Solo aggiunte: una colonna con DEFAULT false (tutti i giri di oggi restano veri), un indice
-- ricreato con lo stesso significato per i giri veri, funzioni riscritte. Nessun dato toccato.
-- turni_giro_invia cambia firma (quarto e quinto argomento): la vecchia a tre argomenti si toglie,
-- e' solo codice.
-- NZ + Zago, mai Made.
-- =====================================================================

BEGIN;

ALTER TABLE public.shift_giri ADD COLUMN IF NOT EXISTS prova boolean NOT NULL DEFAULT false;
ALTER TABLE public.shift_giri ADD COLUMN IF NOT EXISTS prova_cassa uuid;
COMMENT ON COLUMN public.shift_giri.prova IS 'Giro di prova (migration 533): niente si scrive nei turni, mail solo a chi lo manda.';
COMMENT ON COLUMN public.shift_giri.prova_cassa IS 'Giro di prova: l''unico account di cassa che lo vede (user_profiles.id).';

-- un giro aperto per piano fra quelli veri, e uno fra quelli di prova
DROP INDEX IF EXISTS public.shift_giri_un_aperto_per_piano;
CREATE UNIQUE INDEX IF NOT EXISTS shift_giri_un_aperto_per_piano
  ON public.shift_giri (plan_id, prova) WHERE stato IN ('alla_referente', 'all_azienda', 'da_pubblicare');

-- ── I blocchi valgono solo per i giri veri ─────────────────────────────

CREATE OR REPLACE FUNCTION public.shift_plans_giro_aperto()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $fn$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.stato IS NOT DISTINCT FROM OLD.stato OR OLD.stato <> 'scelto') THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM public.shift_giri g WHERE g.plan_id = OLD.id AND NOT g.prova
               AND g.stato IN ('alla_referente', 'all_azienda', 'da_pubblicare')) THEN
    RAISE EXCEPTION 'Il piano è nel giro con la referente: ritira il giro prima di %.',
      CASE WHEN TG_OP = 'DELETE' THEN 'toglierlo' ELSE 'sceglierne un altro' END;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$fn$;
REVOKE ALL ON FUNCTION public.shift_plans_giro_aperto() FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.shifts_giro_fermo()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $fn$
DECLARE v_giro uuid;
BEGIN
  SELECT g.id INTO v_giro FROM public.shift_giri g
   WHERE g.plan_id IN (CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE NEW.plan_id END, CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.plan_id END)
     AND g.stato IN ('alla_referente', 'all_azienda') AND NOT g.prova
   LIMIT 1;
  IF v_giro IS NOT NULL AND COALESCE(current_setting('turni.giro_decide', true), '') <> v_giro::text THEN
    RAISE EXCEPTION 'Questo piano è nel giro con la referente: i turni non si cambiano finché non torna deciso (oppure ritira il giro).';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$fn$;
REVOKE ALL ON FUNCTION public.shifts_giro_fermo() FROM public, anon, authenticated;

-- ── Il negozio: un giro di prova lo vede solo il suo account di cassa ───

CREATE OR REPLACE FUNCTION public.turni_giro_negozio_controllo(p_giro uuid, p_employee uuid, p_pin text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $fn$
DECLARE
  v_outlet uuid;
  v_prova boolean;
  v_cassa uuid;
  v_esito text;
BEGIN
  SELECT outlet_id, prova, prova_cassa INTO v_outlet, v_prova, v_cassa FROM public.shift_giri WHERE id = p_giro;
  IF v_outlet IS NULL OR NOT public.turni_giro_mio_negozio(v_outlet)
     OR (v_prova AND v_cassa IS DISTINCT FROM auth.uid()) THEN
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

-- I giorni con turni in bozza ancora da pubblicare. In un giro di prova si tolgono quelli gia'
-- «pubblicati per prova» (registro), perche' nei turni non cambia niente.
CREATE OR REPLACE FUNCTION public.turni_giro_bozze(p_giro uuid)
RETURNS date[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT COALESCE(array_agg(DISTINCT s.data ORDER BY s.data), '{}'::date[])
    FROM public.shift_giri g
    JOIN public.shifts s ON s.plan_id = g.plan_id AND s.stato = 'bozza'
   WHERE g.id = p_giro
     AND (NOT g.prova OR NOT EXISTS (
       SELECT 1 FROM public.shift_giro_registro r
        WHERE r.giro_id = g.id AND r.azione = 'pubblicato'
          AND s.data BETWEEN (r.dettagli->>'dal')::date AND (r.dettagli->>'al')::date));
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_bozze(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.turni_giro_bozze(uuid) TO service_role;

-- ── Azienda ─────────────────────────────────────────────────────────────

DROP FUNCTION IF EXISTS public.turni_giro_invia(uuid, jsonb, text);
CREATE OR REPLACE FUNCTION public.turni_giro_invia(p_plan_id uuid, p_contesto jsonb, p_nota text DEFAULT NULL,
  p_prova boolean DEFAULT false, p_prova_cassa uuid DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $fn$
DECLARE
  p public.shift_plans%ROWTYPE;
  v_id uuid;
  v_nome text;
  v_turni jsonb;
  v_prova boolean := COALESCE(p_prova, false);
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
  IF v_prova AND NOT EXISTS (SELECT 1 FROM public.user_outlet_access a JOIN public.user_profiles u ON u.id = a.user_id
                              WHERE a.outlet_id = p.outlet_id AND a.user_id = p_prova_cassa AND u.role = 'operatore_cassa'
                                AND u.company_id = p.company_id AND u.is_active IS DISTINCT FROM false) THEN
    RAISE EXCEPTION 'Per la prova scegli l''account di cassa del negozio con cui la fai.';
  END IF;
  -- una prova e un giro vero non stanno mai aperti insieme nello stesso negozio: la prova
  -- nasconderebbe il giro vero al telefono scelto, e il giro vero nasconderebbe la prova all'azienda
  IF EXISTS (SELECT 1 FROM public.shift_giri g WHERE g.outlet_id = p.outlet_id AND g.prova <> v_prova
               AND g.stato IN ('alla_referente', 'all_azienda', 'da_pubblicare')) THEN
    RAISE EXCEPTION '%', CASE WHEN v_prova THEN 'In questo negozio c''è un giro vero aperto: la prova si fa quando è chiuso o ritirato.'
                              ELSE 'In questo negozio c''è una prova aperta: ritirala prima di mandare il giro vero.' END;
  END IF;
  IF EXISTS (SELECT 1 FROM public.shift_giri g WHERE g.plan_id = p.id AND g.prova = v_prova
               AND g.stato IN ('alla_referente', 'all_azienda', 'da_pubblicare')) THEN
    RAISE EXCEPTION '%', CASE WHEN v_prova THEN 'C''è già una prova aperta su questo piano: chiudila o ritirala prima.'
                              ELSE 'Questo piano è già nel giro con la referente.' END;
  END IF;
  IF p_contesto IS NULL OR jsonb_typeof(p_contesto) <> 'object' OR jsonb_typeof(p_contesto->'giorni') <> 'array'
     OR jsonb_typeof(p_contesto->'persone') <> 'array' THEN
    RAISE EXCEPTION 'Mancano i dati del mese per gli avvisi: ricarica la pagina e riprova.';
  END IF;
  v_turni := public.turni_giro_turni_del_piano(p.id);
  SELECT NULLIF(btrim(COALESCE(first_name, '') || ' ' || COALESCE(last_name, '')), '') INTO v_nome
    FROM public.user_profiles WHERE id = auth.uid();
  INSERT INTO public.shift_giri (company_id, outlet_id, plan_id, mese, contesto, turni_azienda, copia, nota_azienda,
                                 inviato_da, inviato_da_nome, prova, prova_cassa)
  VALUES (p.company_id, p.outlet_id, p.id, p.mese, p_contesto, v_turni, v_turni, NULLIF(btrim(left(COALESCE(p_nota, ''), 1000)), ''),
          auth.uid(), v_nome, v_prova, CASE WHEN v_prova THEN p_prova_cassa END)
  RETURNING id INTO v_id;
  INSERT INTO public.shift_giro_registro (giro_id, company_id, azione, dettagli)
  VALUES (v_id, p.company_id, 'inviato', jsonb_build_object('turni', jsonb_array_length(v_turni), 'da', v_nome, 'prova', v_prova));
  RETURN v_id;
END;
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_invia(uuid, jsonb, text, boolean, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.turni_giro_invia(uuid, jsonb, text, boolean, uuid) TO authenticated, service_role;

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
  IF NOT g.prova AND NOT EXISTS (SELECT 1 FROM public.shift_plans p WHERE p.id = g.plan_id AND p.stato = 'scelto') THEN
    RAISE EXCEPTION 'Il piano non è più quello che vale per il mese: ritira il giro e rimandalo.';
  END IF;
  SELECT NULLIF(btrim(COALESCE(first_name, '') || ' ' || COALESCE(last_name, '')), '') INTO v_nome
    FROM public.user_profiles WHERE id = auth.uid();
  IF NOT g.prova THEN
    -- solo questa transazione puo' scrivere i turni del piano mentre il giro e' all'azienda
    PERFORM set_config('turni.giro_decide', g.id::text, true);
  END IF;

  FOR m IN SELECT * FROM public.shift_giro_modifiche WHERE giro_id = g.id ORDER BY data, employee_id LOOP
    SELECT x->>'decisione' INTO v_dec FROM jsonb_array_elements(COALESCE(p_decisioni, '[]'::jsonb)) x
     WHERE x->>'id' = m.id::text LIMIT 1;
    IF v_dec IS NULL OR v_dec NOT IN ('approvata', 'rifiutata') THEN
      RAISE EXCEPTION 'Manca la decisione su una modifica (% del %).', public.turni_giro_nome(m.employee_id), to_char(m.data, 'DD/MM');
    END IF;
    UPDATE public.shift_giro_modifiche SET decisione = v_dec, deciso_il = now(), deciso_da = auth.uid() WHERE id = m.id;
    IF v_dec = 'rifiutata' THEN v_rif := v_rif + 1; CONTINUE; END IF;
    v_app := v_app + 1;
    -- in prova le decisioni restano scritte nel giro e i turni non si toccano
    IF g.prova THEN CONTINUE; END IF;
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
  VALUES (g.id, g.company_id, 'deciso', jsonb_build_object('approvate', v_app, 'rifiutate', v_rif, 'da', v_nome, 'prova', g.prova));
  RETURN jsonb_build_object('approvate', v_app, 'rifiutate', v_rif);
END;
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_decidi(uuid, jsonb, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.turni_giro_decidi(uuid, jsonb, text) TO authenticated, service_role;

-- Chi fra referente e vice ha il PIN, e gli account di cassa del negozio (per scegliere quello della prova)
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
                         WHERE a.outlet_id = o.id AND u.role = 'operatore_cassa'),
    'telefoni', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', u.id, 'email', u.email) ORDER BY u.email), '[]'::jsonb)
                   FROM public.user_outlet_access a JOIN public.user_profiles u ON u.id = a.user_id
                  WHERE a.outlet_id = o.id AND u.role = 'operatore_cassa' AND u.company_id = o.company_id));
END;
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_pin_guida(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.turni_giro_pin_guida(uuid) TO authenticated, service_role;

-- ── Telefono del negozio ────────────────────────────────────────────────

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
    -- i giri veri, piu' quelli di prova fatti con questo account (la prova aperta prima di tutto)
    SELECT * INTO g FROM public.shift_giri x
     WHERE x.outlet_id = o.id AND x.stato <> 'ritirato'
       AND (NOT x.prova OR x.prova_cassa = auth.uid())
     ORDER BY (x.stato IN ('alla_referente', 'all_azienda', 'da_pubblicare')) DESC, x.prova DESC, x.inviato_il DESC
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
      -- senza PIN: del contesto solo giorni, regole e nomi
      'giro', CASE WHEN g.id IS NULL THEN NULL ELSE (to_jsonb(g) - 'prova_cassa') || jsonb_build_object('contesto',
                 (g.contesto - 'riposi' - 'giornoLibero' - 'chiavi' - 'lunediPrima') || jsonb_build_object('ridotto', true, 'persone',
                   (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', p->'id', 'nome', p->'nome')), '[]'::jsonb)
                      FROM jsonb_array_elements(g.contesto->'persone') p))) END,
      'modifiche', CASE WHEN g.id IS NULL THEN '[]'::jsonb ELSE (SELECT COALESCE(jsonb_agg(to_jsonb(m) ORDER BY m.data, m.employee_id), '[]'::jsonb)
                      FROM public.shift_giro_modifiche m WHERE m.giro_id = g.id) END,
      'ferie', (SELECT COALESCE(jsonb_agg(f - 'ore'), '[]'::jsonb) FROM jsonb_array_elements(v_ferie) f WHERE f->>'tipo' = 'giornata'),
      'ferie_entrate', v_tolti,
      -- i giorni ancora da pubblicare (in prova: tolti quelli gia' pubblicati per prova)
      'bozze', CASE WHEN g.id IS NULL THEN '[]'::jsonb ELSE to_jsonb(public.turni_giro_bozze(g.id)) END,
      'turni_piano', CASE WHEN g.id IS NULL OR g.stato IN ('alla_referente', 'all_azienda') THEN NULL ELSE public.turni_giro_turni_del_piano(g.plan_id) END
    );
  END LOOP;
  RETURN v_out;
END;
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_negozio_dati() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.turni_giro_negozio_dati() TO authenticated, service_role;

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
  IF NOT g.prova AND NOT EXISTS (SELECT 1 FROM public.shift_plans p WHERE p.id = g.plan_id AND p.stato = 'scelto') THEN
    RAISE EXCEPTION 'Il piano non è più quello che vale per il mese: chiedi all''azienda.';
  END IF;
  IF p_dal IS NULL OR p_al IS NULL OR p_al < p_dal OR p_dal < g.mese OR p_al >= (g.mese + interval '1 month')::date THEN
    RAISE EXCEPTION 'I giorni da pubblicare devono essere nel mese del piano.';
  END IF;
  IF g.prova THEN
    -- in prova si contano i turni che uscirebbero, senza toccarli
    SELECT count(*) INTO v_n FROM public.shifts s
     WHERE s.plan_id = g.plan_id AND s.stato = 'bozza' AND s.data BETWEEN p_dal AND p_al
       AND s.data = ANY (public.turni_giro_bozze(g.id));
  ELSE
    UPDATE public.shifts SET stato = 'pubblicato'
     WHERE plan_id = g.plan_id AND stato = 'bozza' AND data BETWEEN p_dal AND p_al;
    GET DIAGNOSTICS v_n = ROW_COUNT;
  END IF;
  v_nome := public.turni_giro_nome(p_employee);
  INSERT INTO public.shift_giro_registro (giro_id, company_id, employee_id, azione, dettagli)
  VALUES (g.id, g.company_id, p_employee, 'pubblicato',
          jsonb_build_object('dal', p_dal, 'al', p_al, 'turni', v_n, 'prova', g.prova));
  SELECT count(*) INTO v_restano FROM public.shifts s
   WHERE s.plan_id = g.plan_id AND s.stato = 'bozza' AND s.data = ANY (public.turni_giro_bozze(g.id));
  UPDATE public.shift_giri SET pubblicato_il = now(), pubblicato_da = p_employee, pubblicato_da_nome = v_nome,
         stato = CASE WHEN v_restano = 0 THEN 'chiuso' ELSE stato END,
         chiuso_il = CASE WHEN v_restano = 0 THEN now() ELSE chiuso_il END, updated_at = now()
   WHERE id = g.id;
  RETURN jsonb_build_object('pubblicati', v_n, 'restano', v_restano, 'prova', g.prova);
END;
$fn$;
REVOKE ALL ON FUNCTION public.turni_giro_negozio_pubblica(uuid, uuid, text, date, date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.turni_giro_negozio_pubblica(uuid, uuid, text, date, date) TO authenticated, service_role;

COMMIT;

-- Verifica (NZ e Zago):
-- SELECT column_name FROM information_schema.columns WHERE table_name = 'shift_giri' AND column_name IN ('prova','prova_cassa');
-- SELECT pg_get_function_identity_arguments('public.turni_giro_invia'::regproc);
-- SELECT has_function_privilege('anon','public.turni_giro_bozze(uuid)','execute');  -- false

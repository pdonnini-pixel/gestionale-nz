-- =============================================================================
-- Migrazione 525 — Calendari promozionali dei village caricati dalla circolare
-- =============================================================================
-- Patrizio, 02/12/2026. I village (Valdichiana, Franciacorta, …) mandano una
-- circolare con le promozioni del semestre e le scadenze di allestimento. Si
-- carica il PDF e il gestionale crea da solo gli eventi dei turni.
--
-- Decisioni di Patrizio (02/12/2026):
--  1. Ogni promozione nasce «come un sabato», con ferie e permessi liberi; se il
--     controllo MODA dell'anno prima supera di almeno il 30% gli stessi giorni
--     delle settimane vicine, blocca ferie e permessi e ammette straordinari.
--  2. Il giorno prima di una scadenza di allestimento una persona in più per
--     4 ore la mattina (costanti nel codice, serviziNegozio.ts: non si
--     scrivono qui, così nessuno cambia il fabbisogno da una tabella).
--  3. Una circolare nuova dello stesso village, con stesso nome e date vicine,
--     aggiorna l'evento invece di duplicarlo, ma solo se nessuno l'ha toccato.
--  4. Le ferie già approvate restano (Approvazioni le segnala già oggi).
--  5. Fusione con gli eventi già presenti: NON si sovrascrive niente. Una
--     circolare vale solo per il suo negozio; i giorni già coperti da un
--     evento restano a quell'evento e la promozione prende solo gli altri;
--     se li copre tutti non nasce nessuna riga, si registra solo il riscontro.
--
-- Tabelle nuove:
--   village_circolari   una riga per circolare caricata (negozio, village, numero)
--   village_promozioni  ogni promozione letta, con l'esito (creata, unita, già
--                       presente, aggiornata, proposta) e gli eventi collegati:
--                       è anche lo storico per misurare con MODA quali
--                       promozioni portano gente
--   outlet_allestimenti le scadenze di allestimento e il giorno della persona in più
-- Colonne nuove su outlet_events: circolare_id, promozione_id, modificato_a_mano.
--
-- La scrittura passa da circolare_village_carica() (SECURITY DEFINER), che
-- controlla chi scrive e rifiuta qualunque sovrapposizione: non modifica mai un
-- evento che non sia nato da una circolare, né uno toccato a mano.
--
-- NO DATA LOSS: solo CREATE TABLE, ADD COLUMN senza default, funzioni e trigger
-- nuovi. Nessuna riga esistente cambia. Rollback: _ROLLBACK.sql.
-- Tenant: NZ e Zago (Made fuori dal 03/11/2026).
-- =============================================================================

BEGIN;

-- ── Circolari ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.village_circolari (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id      uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  outlet_id       uuid NOT NULL REFERENCES public.outlets(id) ON DELETE CASCADE,
  village         text NOT NULL CHECK (length(village) BETWEEN 1 AND 120),
  numero          text NOT NULL CHECK (length(numero) BETWEEN 1 AND 30),
  data_circolare  date,
  oggetto         text CHECK (oggetto IS NULL OR length(oggetto) <= 300),
  nome_file       text CHECK (nome_file IS NULL OR length(nome_file) <= 200),
  created_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid DEFAULT auth.uid(),
  CONSTRAINT village_circolari_unica UNIQUE (outlet_id, numero)
);
COMMENT ON TABLE public.village_circolari IS
  'Circolari dei village caricate (migration 525, Patrizio 02/12/2026): una per negozio e numero. La stessa circolare non si carica due volte.';

-- ── Promozioni lette ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.village_promozioni (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id          uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  circolare_id        uuid NOT NULL REFERENCES public.village_circolari(id) ON DELETE CASCADE,
  outlet_id           uuid NOT NULL REFERENCES public.outlets(id) ON DELETE CASCADE,
  nome                text NOT NULL CHECK (length(nome) BETWEEN 1 AND 120),
  descrizione         text CHECK (descrizione IS NULL OR length(descrizione) <= 300),
  data_dal            date NOT NULL,
  data_al             date NOT NULL,
  esito               text NOT NULL CHECK (esito IN ('creata', 'unita', 'gia_presente', 'invariata', 'aggiornata', 'proposta')),
  -- gli eventi nati da questa promozione, o quelli che la coprono già
  event_ids           uuid[] NOT NULL DEFAULT '{}',
  -- l'evento già presente con cui si è unita (o che la copre tutta)
  evento_esistente_id uuid REFERENCES public.outlet_events(id) ON DELETE SET NULL,
  -- la promozione di una circolare precedente che questa aggiorna o propone di cambiare
  aggiorna_promozione_id uuid REFERENCES public.village_promozioni(id) ON DELETE SET NULL,
  forte               boolean,
  controllo_moda      jsonb,
  nota                text CHECK (nota IS NULL OR length(nota) <= 500),
  created_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT village_promozioni_date CHECK (data_al >= data_dal)
);
COMMENT ON TABLE public.village_promozioni IS
  'Promozioni lette dalle circolari dei village (migration 525). esito: creata (evento nuovo), unita (evento nuovo sui soli giorni non coperti), gia_presente (un evento esistente copre tutti i giorni: nessuna riga nuova), invariata (circolare nuova, stesse date), aggiornata (date cambiate su un evento nato da circolare e mai toccato), proposta (il cambio non si applica da solo: evento toccato a mano o tolto). Storico per misurare con MODA le promozioni.';
CREATE INDEX IF NOT EXISTS village_promozioni_negozio ON public.village_promozioni (outlet_id, data_dal);
CREATE INDEX IF NOT EXISTS village_promozioni_circolare ON public.village_promozioni (circolare_id);

-- ── Allestimenti ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.outlet_allestimenti (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  outlet_id         uuid NOT NULL REFERENCES public.outlets(id) ON DELETE CASCADE,
  descrizione       text NOT NULL CHECK (length(descrizione) BETWEEN 1 AND 200),
  scadenza          date NOT NULL,
  -- il giorno della persona in più: di norma il giorno prima della scadenza, si può spostare
  giorno            date NOT NULL,
  annullato         boolean NOT NULL DEFAULT false,
  circolare_id      uuid REFERENCES public.village_circolari(id) ON DELETE SET NULL,
  modificato_a_mano boolean,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  updated_by        uuid DEFAULT auth.uid(),
  CONSTRAINT outlet_allestimenti_giorno CHECK (giorno <= scadenza AND giorno >= scadenza - 14)
);
COMMENT ON TABLE public.outlet_allestimenti IS
  'Scadenze di allestimento dei village (migration 525, Patrizio 02/12/2026): nel «giorno» (di norma quello prima della scadenza) i turni mettono una persona in più per 4 ore la mattina. annullato = nessuna persona in più.';
CREATE INDEX IF NOT EXISTS outlet_allestimenti_negozio_giorno ON public.outlet_allestimenti (outlet_id, giorno);

-- ── Eventi: da quale circolare vengono, e se qualcuno li ha toccati ─────────
ALTER TABLE public.outlet_events
  ADD COLUMN IF NOT EXISTS circolare_id uuid REFERENCES public.village_circolari(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS promozione_id uuid REFERENCES public.village_promozioni(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS modificato_a_mano boolean;
COMMENT ON COLUMN public.outlet_events.promozione_id IS
  'Promozione della circolare da cui è nato l''evento (migration 525). NULL = evento messo a mano.';
COMMENT ON COLUMN public.outlet_events.modificato_a_mano IS
  'true quando una persona cambia un evento nato da una circolare: da lì una circolare nuova non lo aggiorna più da sola (migration 525).';

-- Una persona che cambia un evento o un allestimento nato da una circolare lo
-- rende «suo»: la funzione di caricamento scrive con app.da_circolare = '1'.
CREATE OR REPLACE FUNCTION public.circolare_segna_a_mano()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF COALESCE(current_setting('app.da_circolare', true), '') <> '1' THEN
    IF TG_TABLE_NAME = 'outlet_events' THEN
      IF OLD.promozione_id IS NOT NULL THEN NEW.modificato_a_mano := true; END IF;
    ELSIF OLD.circolare_id IS NOT NULL THEN
      NEW.modificato_a_mano := true;
    END IF;
  END IF;
  IF TG_TABLE_NAME = 'outlet_allestimenti' THEN NEW.updated_at := now(); END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_outlet_events_a_mano ON public.outlet_events;
CREATE TRIGGER trg_outlet_events_a_mano BEFORE UPDATE ON public.outlet_events
  FOR EACH ROW EXECUTE FUNCTION public.circolare_segna_a_mano();
DROP TRIGGER IF EXISTS trg_outlet_allestimenti_a_mano ON public.outlet_allestimenti;
CREATE TRIGGER trg_outlet_allestimenti_a_mano BEFORE UPDATE ON public.outlet_allestimenti
  FOR EACH ROW EXECUTE FUNCTION public.circolare_segna_a_mano();

-- ── RLS: come le altre tabelle dell'organico ────────────────────────────────
-- Circolari e promozioni: si leggono, si scrivono solo dalla funzione qui sotto.
-- Allestimenti: chi tiene l'organico può spostare il giorno o annullarli.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['village_circolari', 'village_promozioni', 'outlet_allestimenti'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_select', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (company_id = (SELECT public.get_my_company_id()))', t || '_select', t);
    EXECUTE format('DROP POLICY IF EXISTS cash_operator_block ON public.%I', t);
    EXECUTE format('CREATE POLICY cash_operator_block ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (COALESCE((SELECT public.get_my_role())::text, '''') <> ''operatore_cassa'') WITH CHECK (COALESCE((SELECT public.get_my_role())::text, '''') <> ''operatore_cassa'')', t);
    EXECUTE format('DROP POLICY IF EXISTS dipendente_block ON public.%I', t);
    EXECUTE format('CREATE POLICY dipendente_block ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (COALESCE((SELECT public.get_my_role())::text, '''') <> ''dipendente'') WITH CHECK (COALESCE((SELECT public.get_my_role())::text, '''') <> ''dipendente'')', t);
    EXECUTE format('DROP POLICY IF EXISTS responsabile_block ON public.%I', t);
    EXECUTE format('CREATE POLICY responsabile_block ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (COALESCE((SELECT public.get_my_role())::text, '''') <> ''responsabile'') WITH CHECK (COALESCE((SELECT public.get_my_role())::text, '''') <> ''responsabile'')', t);
    EXECUTE format('DROP POLICY IF EXISTS solo_con_profilo ON public.%I', t);
    EXECUTE format('CREATE POLICY solo_con_profilo ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.get_my_role()) IS NOT NULL) WITH CHECK ((SELECT public.get_my_role()) IS NOT NULL)', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO service_role', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
  END LOOP;
END $$;

-- I permessi di default del progetto danno tutto anche ad authenticated: si tolgono, così la
-- scrittura passa solo dalla funzione di caricamento (la RLS lo bloccherebbe comunque).
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.village_circolari, public.village_promozioni FROM authenticated;
REVOKE INSERT, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.outlet_allestimenti FROM authenticated;
GRANT SELECT ON public.village_circolari TO authenticated;
GRANT SELECT ON public.village_promozioni TO authenticated;
GRANT SELECT, UPDATE ON public.outlet_allestimenti TO authenticated;

DROP POLICY IF EXISTS outlet_allestimenti_update ON public.outlet_allestimenti;
CREATE POLICY outlet_allestimenti_update ON public.outlet_allestimenti FOR UPDATE TO authenticated
  USING (company_id = (SELECT public.get_my_company_id()) AND (SELECT public.organico_puo_scrivere()))
  WITH CHECK (company_id = (SELECT public.get_my_company_id()) AND (SELECT public.organico_puo_scrivere()));

-- ── Il caricamento ──────────────────────────────────────────────────────────
-- p = {
--   outlet_id, village, numero, data_circolare, oggetto, nome_file,
--   promozioni: [{ nome, descrizione, dal, al, esito, forte, controllo_moda, nota,
--                  evento_esistente_id, aggiorna_promozione_id, collegati: [uuid],
--                  nuovi: [evento], aggiorna: [evento con id] }],
--   allestimenti: [{ descrizione, scadenza, giorno, aggiorna_id }]
-- }
-- evento = { nome, data_dal, data_al, tipo, regole, regole_origine, blocca_ferie, straordinari, nota, controllo_moda }
-- Il piano lo calcola il gestionale (src/lib/circolariVillage.ts, funzioni pure con test);
-- qui si ricontrolla tutto quello che proteggerebbe un evento esistente.
CREATE OR REPLACE FUNCTION public.circolare_village_carica(p jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_company   uuid := public.get_my_company_id();
  v_outlet    uuid := NULLIF(p ->> 'outlet_id', '')::uuid;
  v_numero    text := btrim(COALESCE(p ->> 'numero', ''));
  v_circ      uuid;
  v_gia       timestamptz;
  v_promo     jsonb;
  v_ev        jsonb;
  v_all       jsonb;
  v_promo_id  uuid;
  v_ev_id     uuid;
  v_ids       uuid[];
  v_dal       date;
  v_al        date;
  v_regole    jsonb;
  v_tipo      text;
  v_creati    int := 0;
  v_aggiornati int := 0;
  v_allest    int := 0;
  -- finestra ragionevole per le date lette da un PDF (anche contro un PDF ostile): da un mese fa a due anni
  v_min       date := (now() AT TIME ZONE 'Europe/Rome')::date - 31;
  v_max       date := (now() AT TIME ZONE 'Europe/Rome')::date + 730;
BEGIN
  IF v_company IS NULL OR NOT public.organico_puo_scrivere() THEN
    RAISE EXCEPTION 'Le circolari le carica chi tiene l''organico' USING ERRCODE = '42501';
  END IF;
  IF v_outlet IS NULL OR NOT EXISTS (SELECT 1 FROM public.outlets o WHERE o.id = v_outlet AND o.company_id = v_company) THEN
    RAISE EXCEPTION 'Negozio non trovato' USING ERRCODE = '22023';
  END IF;
  IF v_numero = '' OR length(v_numero) > 30 THEN
    RAISE EXCEPTION 'Numero della circolare mancante' USING ERRCODE = '22023';
  END IF;

  -- Un caricamento alla volta per negozio: due circolari lanciate insieme non devono passare
  -- tutte e due il controllo delle sovrapposizioni e creare eventi sugli stessi giorni (revisore, 02/12/2026).
  PERFORM pg_advisory_xact_lock(hashtextextended('circolare_village:' || v_outlet::text, 0));

  -- La stessa circolare non si carica due volte: si dice quando era arrivata.
  SELECT c.created_at INTO v_gia FROM public.village_circolari c WHERE c.outlet_id = v_outlet AND c.numero = v_numero;
  IF FOUND THEN
    RETURN jsonb_build_object('gia_caricata', true, 'il', v_gia);
  END IF;

  PERFORM set_config('app.da_circolare', '1', true);

  INSERT INTO public.village_circolari (company_id, outlet_id, village, numero, data_circolare, oggetto, nome_file)
  VALUES (v_company, v_outlet, left(btrim(COALESCE(p ->> 'village', '')), 120), v_numero,
          NULLIF(p ->> 'data_circolare', '')::date, left(p ->> 'oggetto', 300), left(p ->> 'nome_file', 200))
  RETURNING id INTO v_circ;

  FOR v_promo IN SELECT * FROM jsonb_array_elements(COALESCE(p -> 'promozioni', '[]'::jsonb)) LOOP
    v_dal := (v_promo ->> 'dal')::date;
    v_al := (v_promo ->> 'al')::date;
    IF v_dal IS NULL OR v_al IS NULL OR v_al < v_dal OR v_al - v_dal > 62 OR v_dal < v_min OR v_al > v_max THEN
      RAISE EXCEPTION 'Date non valide per «%»', v_promo ->> 'nome' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.village_promozioni (company_id, circolare_id, outlet_id, nome, descrizione, data_dal, data_al, esito,
                                           evento_esistente_id, aggiorna_promozione_id, forte, controllo_moda, nota)
    VALUES (v_company, v_circ, v_outlet, left(btrim(v_promo ->> 'nome'), 120), left(v_promo ->> 'descrizione', 300), v_dal, v_al,
            v_promo ->> 'esito',
            (SELECT e.id FROM public.outlet_events e WHERE e.id = NULLIF(v_promo ->> 'evento_esistente_id', '')::uuid AND e.company_id = v_company),
            (SELECT x.id FROM public.village_promozioni x WHERE x.id = NULLIF(v_promo ->> 'aggiorna_promozione_id', '')::uuid AND x.outlet_id = v_outlet),
            (v_promo ->> 'forte')::boolean, v_promo -> 'controllo_moda', left(v_promo ->> 'nota', 500))
    RETURNING id INTO v_promo_id;

    -- eventi già presenti collegati (solo lettura: nessuno cambia)
    SELECT COALESCE(array_agg(e.id), '{}') INTO v_ids
      FROM public.outlet_events e
     WHERE e.company_id = v_company
       AND e.id IN (SELECT value::uuid FROM jsonb_array_elements_text(COALESCE(v_promo -> 'collegati', '[]'::jsonb)));

    -- eventi nuovi: sempre e solo per questo negozio, mai sopra un evento che c'è
    FOR v_ev IN SELECT * FROM jsonb_array_elements(COALESCE(v_promo -> 'nuovi', '[]'::jsonb)) LOOP
      v_dal := (v_ev ->> 'data_dal')::date;
      v_al := (v_ev ->> 'data_al')::date;
      v_tipo := CASE WHEN v_dal = v_al THEN 'giorno' ELSE 'periodo' END;
      IF v_dal IS NULL OR v_al IS NULL OR v_al < v_dal OR v_al - v_dal > 62 OR v_dal < v_min OR v_al > v_max THEN
        RAISE EXCEPTION 'Date non valide per un evento di «%»', v_promo ->> 'nome' USING ERRCODE = '22023';
      END IF;
      IF EXISTS (SELECT 1 FROM public.outlet_events e
                  WHERE e.company_id = v_company
                    AND (e.outlet_ids IS NULL OR cardinality(e.outlet_ids) = 0 OR v_outlet = ANY (e.outlet_ids))
                    AND e.data_dal <= v_al AND e.data_al >= v_dal) THEN
        RAISE EXCEPTION 'Nel frattempo è cambiato un evento fra il % e il %: ricarica la pagina e riprova', v_dal, v_al USING ERRCODE = '40001';
      END IF;
      -- le persone per fascia sono fabbisogno: dalla circolare non arrivano mai
      v_regole := CASE WHEN v_tipo = 'periodo' AND jsonb_typeof(v_ev -> 'regole') = 'object' THEN (v_ev -> 'regole') - 'fasce' ELSE NULL END;
      INSERT INTO public.outlet_events (company_id, nome, data_dal, data_al, outlet_ids, persone_extra, blocca_ferie, straordinari, nota,
                                        tipo, regole, regole_origine, controllo_moda, circolare_id, promozione_id)
      VALUES (v_company, left(btrim(v_ev ->> 'nome'), 120), v_dal, v_al, ARRAY[v_outlet], 0,
              COALESCE((v_ev ->> 'blocca_ferie')::boolean, false), COALESCE((v_ev ->> 'straordinari')::boolean, false),
              left(v_ev ->> 'nota', 500), v_tipo, v_regole, 'sabato', v_ev -> 'controllo_moda', v_circ, v_promo_id)
      RETURNING id INTO v_ev_id;
      v_ids := v_ids || v_ev_id;
      v_creati := v_creati + 1;
    END LOOP;

    -- eventi aggiornati: solo quelli nati da una circolare di questo negozio e mai toccati a mano
    FOR v_ev IN SELECT * FROM jsonb_array_elements(COALESCE(v_promo -> 'aggiorna', '[]'::jsonb)) LOOP
      v_ev_id := NULLIF(v_ev ->> 'id', '')::uuid;
      v_dal := (v_ev ->> 'data_dal')::date;
      v_al := (v_ev ->> 'data_al')::date;
      v_tipo := CASE WHEN v_dal = v_al THEN 'giorno' ELSE 'periodo' END;
      IF NOT EXISTS (SELECT 1 FROM public.outlet_events e
                      WHERE e.id = v_ev_id AND e.company_id = v_company AND e.promozione_id IS NOT NULL
                        AND e.modificato_a_mano IS NOT TRUE AND e.outlet_ids = ARRAY[v_outlet]) THEN
        RAISE EXCEPTION 'Un evento da aggiornare è stato cambiato a mano nel frattempo: ricarica la pagina e riprova' USING ERRCODE = '40001';
      END IF;
      IF v_dal IS NULL OR v_al IS NULL OR v_al < v_dal OR v_al - v_dal > 62 OR v_dal < v_min OR v_al > v_max THEN
        RAISE EXCEPTION 'Date non valide per un evento di «%»', v_promo ->> 'nome' USING ERRCODE = '22023';
      END IF;
      -- i pezzi della stessa promozione che si stanno spostando insieme non contano come sovrapposizione
      IF EXISTS (SELECT 1 FROM public.outlet_events e
                  WHERE e.company_id = v_company AND e.id <> v_ev_id
                    AND e.id NOT IN (SELECT NULLIF(x ->> 'id', '')::uuid FROM jsonb_array_elements(COALESCE(v_promo -> 'aggiorna', '[]'::jsonb)) x WHERE NULLIF(x ->> 'id', '') IS NOT NULL)
                    AND (e.outlet_ids IS NULL OR cardinality(e.outlet_ids) = 0 OR v_outlet = ANY (e.outlet_ids))
                    AND e.data_dal <= v_al AND e.data_al >= v_dal) THEN
        RAISE EXCEPTION 'Nel frattempo è cambiato un evento fra il % e il %: ricarica la pagina e riprova', v_dal, v_al USING ERRCODE = '40001';
      END IF;
      v_regole := CASE WHEN v_tipo = 'periodo' AND jsonb_typeof(v_ev -> 'regole') = 'object' THEN (v_ev -> 'regole') - 'fasce' ELSE NULL END;
      UPDATE public.outlet_events SET
        nome = left(btrim(v_ev ->> 'nome'), 120), data_dal = v_dal, data_al = v_al, tipo = v_tipo, regole = v_regole,
        regole_origine = 'sabato', blocca_ferie = COALESCE((v_ev ->> 'blocca_ferie')::boolean, false),
        straordinari = COALESCE((v_ev ->> 'straordinari')::boolean, false), nota = left(v_ev ->> 'nota', 500),
        controllo_moda = v_ev -> 'controllo_moda', circolare_id = v_circ, updated_by = auth.uid()
      WHERE id = v_ev_id;
      v_ids := v_ids || v_ev_id;
      v_aggiornati := v_aggiornati + 1;
    END LOOP;

    UPDATE public.village_promozioni SET event_ids = v_ids WHERE id = v_promo_id;
  END LOOP;

  FOR v_all IN SELECT * FROM jsonb_array_elements(COALESCE(p -> 'allestimenti', '[]'::jsonb)) LOOP
    IF (v_all ->> 'scadenza')::date IS NULL OR (v_all ->> 'scadenza')::date < v_min OR (v_all ->> 'scadenza')::date > v_max THEN
      RAISE EXCEPTION 'Data non valida per l''allestimento «%»', v_all ->> 'descrizione' USING ERRCODE = '22023';
    END IF;
    IF NULLIF(v_all ->> 'aggiorna_id', '') IS NOT NULL THEN
      UPDATE public.outlet_allestimenti SET scadenza = (v_all ->> 'scadenza')::date, giorno = (v_all ->> 'giorno')::date,
             circolare_id = v_circ, updated_by = auth.uid()
       WHERE id = (v_all ->> 'aggiorna_id')::uuid AND company_id = v_company AND outlet_id = v_outlet
         AND circolare_id IS NOT NULL AND modificato_a_mano IS NOT TRUE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Un allestimento da aggiornare è stato cambiato a mano nel frattempo: ricarica la pagina e riprova' USING ERRCODE = '40001';
      END IF;
    ELSE
      INSERT INTO public.outlet_allestimenti (company_id, outlet_id, descrizione, scadenza, giorno, circolare_id)
      VALUES (v_company, v_outlet, left(btrim(v_all ->> 'descrizione'), 200), (v_all ->> 'scadenza')::date, (v_all ->> 'giorno')::date, v_circ);
    END IF;
    v_allest := v_allest + 1;
  END LOOP;

  RETURN jsonb_build_object('gia_caricata', false, 'circolare_id', v_circ, 'eventi_creati', v_creati,
                            'eventi_aggiornati', v_aggiornati, 'allestimenti', v_allest);
END $$;

REVOKE ALL ON FUNCTION public.circolare_village_carica(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.circolare_village_carica(jsonb) TO authenticated, service_role;

COMMIT;

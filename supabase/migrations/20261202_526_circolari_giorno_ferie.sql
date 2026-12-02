-- =============================================================================
-- Migrazione 526 — Circolari dei village: ferie e permessi scritti anche sui giorni singoli
-- =============================================================================
-- Patrizio, 02/12/2026. Decisione 1 della 525: ogni promozione nasce con ferie e permessi
-- liberi (bloccati solo se MODA dell'anno prima supera il +30%). Sui giorni singoli
-- (es. Flash Day 08/05/2027 a Valdichiana) la 525 non scriveva le due voci: il database
-- (ferie_blocco_giorno) li trattava come giorni speciali e seguiva la scelta del negozio
-- sui festivi, quindi con «festivi chiusi» il Flash Day avrebbe bloccato le ferie.
--
-- 1. circolare_village_carica: per un giorno singolo scrive regole = {ferie, permessi}.
-- 2. Le righe già caricate: i giorni singoli nati da una circolare, mai toccati a mano e
--    senza voci, prendono ferie = permessi = NOT blocca_ferie (oggi una sola: Flash Day a
--    Valdichiana su NZ). La scrittura passa con app.da_circolare = '1', così non risultano
--    «modificati a mano». Nessun altro evento cambia.
-- Rollback: _ROLLBACK.sql (ripristina la funzione della 525 e toglie le due voci).
-- Tenant: NZ e Zago.
-- =============================================================================

BEGIN;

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
      v_regole := CASE
        WHEN v_tipo = 'periodo' AND jsonb_typeof(v_ev -> 'regole') = 'object' THEN (v_ev -> 'regole') - 'fasce'
        -- giorno singolo: solo ferie e permessi, se scritti (migration 526)
        WHEN v_tipo = 'giorno' THEN NULLIF(jsonb_strip_nulls(jsonb_build_object(
          'ferie', CASE WHEN jsonb_typeof(v_ev -> 'regole' -> 'ferie') = 'boolean' THEN v_ev -> 'regole' -> 'ferie' END,
          'permessi', CASE WHEN jsonb_typeof(v_ev -> 'regole' -> 'permessi') = 'boolean' THEN v_ev -> 'regole' -> 'permessi' END)), '{}'::jsonb)
        ELSE NULL END;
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
      v_regole := CASE
        WHEN v_tipo = 'periodo' AND jsonb_typeof(v_ev -> 'regole') = 'object' THEN (v_ev -> 'regole') - 'fasce'
        -- giorno singolo: solo ferie e permessi, se scritti (migration 526)
        WHEN v_tipo = 'giorno' THEN NULLIF(jsonb_strip_nulls(jsonb_build_object(
          'ferie', CASE WHEN jsonb_typeof(v_ev -> 'regole' -> 'ferie') = 'boolean' THEN v_ev -> 'regole' -> 'ferie' END,
          'permessi', CASE WHEN jsonb_typeof(v_ev -> 'regole' -> 'permessi') = 'boolean' THEN v_ev -> 'regole' -> 'permessi' END)), '{}'::jsonb)
        ELSE NULL END;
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

SELECT set_config('app.da_circolare', '1', true);
UPDATE public.outlet_events
   SET regole = jsonb_build_object('ferie', NOT blocca_ferie, 'permessi', NOT blocca_ferie)
 WHERE tipo = 'giorno' AND promozione_id IS NOT NULL AND modificato_a_mano IS NOT TRUE AND regole IS NULL;

COMMIT;

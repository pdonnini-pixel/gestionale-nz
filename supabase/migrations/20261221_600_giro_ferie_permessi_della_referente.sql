-- 600: nel giro del piano turni la referente propone ferie e permessi (Patrizio, 21/12/2026).
--
-- «La referente deve essere in grado di mettere 2 ore di permesso, che ovviamente devono essere
-- scalate dal monte ore permessi. Questo poi ritorna all'HR, che vede le modifiche, vede i permessi
-- e approva sia modifiche sia permessi.» Scelte di Patrizio:
--   - il permesso consuma prima le ex festivita' (F02), poi i ROL (F03); le ferie sono F01;
--   - se il saldo non basta la proposta passa lo stesso, con l'avviso rosso: decide l'HR;
--   - il turno non si accorcia da solo: se serve lo accorcia la referente come modifica normale.
--     Il permesso da solo puo' anche coprire ore di contratto che mancano nella settimana.
--     Solo la ferie a giornata toglie il turno del giorno, quando l'HR la approva; finche'
--     e' proposta la copia resta com'e' e la pagina non conta quel turno.
--
-- Cosa aggiunge:
--   shift_giro_assenze            una riga per proposta (persona, giorno, giornata / mezza / ore),
--                                 con la decisione dell'HR e la richiesta di ferie che ne nasce.
--                                 Si legge dall'API solo dall'azienda (come shift_giro_modifiche);
--                                 si scrive solo dalle funzioni.
--   turni_giro_negozio_assenze    il negozio (PIN o profilo) legge proposte e saldi delle colleghe.
--   turni_giro_negozio_assenza    il negozio mette, cambia o toglie una proposta (solo alla_referente).
--   turni_giro_decidi             vuole la decisione anche su ogni proposta; quelle approvate
--                                 diventano richieste di ferie approvate con leave_decidi (stessa
--                                 scala di approvazione, il saldo si scala). In un giro di prova la
--                                 decisione si registra e basta: nessuna ferie vera nasce.
--   leave_requests.origine        nuovo valore 'giro_turni'.
--
-- Nessun dato esistente cambia. Rollback: 20261221_600_..._ROLLBACK.sql.

-- ── Origine delle richieste ──────────────────────────────────────────────
ALTER TABLE public.leave_requests DROP CONSTRAINT leave_requests_origine_check;
ALTER TABLE public.leave_requests ADD CONSTRAINT leave_requests_origine_check
  CHECK (origine = ANY (ARRAY['gestionale', 'modulo_cartaceo', 'mail', 'piano_mese', 'giro_turni']));

-- ── Proposte della referente ─────────────────────────────────────────────
CREATE TABLE public.shift_giro_assenze (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  giro_id uuid NOT NULL REFERENCES public.shift_giri(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES public.companies(id),
  employee_id uuid NOT NULL REFERENCES public.employees(id),
  data date NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('giornata', 'mezza_giornata', 'ore')),
  ore numeric(5,2) NOT NULL CHECK (ore > 0 AND ore <= 12),
  motivo text,
  proposta_da uuid REFERENCES public.employees(id),
  decisione text CHECK (decisione IN ('approvata', 'rifiutata')),
  deciso_il timestamptz,
  deciso_da uuid,
  leave_request_id uuid REFERENCES public.leave_requests(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (giro_id, employee_id, data)
);
CREATE INDEX shift_giro_assenze_giro ON public.shift_giro_assenze (giro_id);

ALTER TABLE public.shift_giro_assenze ENABLE ROW LEVEL SECURITY;
CREATE POLICY shift_giro_assenze_leggi ON public.shift_giro_assenze FOR SELECT TO authenticated
  USING (company_id = (SELECT public.get_my_company_id()) AND (SELECT public.organico_puo_scrivere()));
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.shift_giro_assenze FROM authenticated, anon;
REVOKE ALL ON public.shift_giro_assenze FROM anon;
GRANT SELECT ON public.shift_giro_assenze TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shift_giro_assenze TO service_role;

-- ── Saldi e proposte, per il negozio ─────────────────────────────────────
-- Il saldo e' quello di v_leave_disponibilita (tabulato delle paghe meno quanto gia' chiesto o
-- approvato): ferie = F01, permessi = F02 + F03. null = la persona non e' nel tabulato.
CREATE OR REPLACE FUNCTION public.turni_giro_assenze_e_saldi(p_giro uuid)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT jsonb_build_object(
    'assenze', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
                  'id', a.id, 'employee_id', a.employee_id, 'data', a.data, 'tipo', a.tipo, 'ore', a.ore,
                  'motivo', a.motivo, 'decisione', a.decisione) ORDER BY a.data, a.employee_id), '[]'::jsonb)
                  FROM public.shift_giro_assenze a WHERE a.giro_id = g.id),
    'saldi', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
                'employee_id', p.id,
                'ferie', (SELECT round(v.residuo_disponibile, 2) FROM public.v_leave_disponibilita v
                           WHERE v.company_id = g.company_id AND v.employee_id = p.id AND v.voce = 'F01'),
                'permessi', (SELECT round(sum(v.residuo_disponibile), 2) FROM public.v_leave_disponibilita v
                              WHERE v.company_id = g.company_id AND v.employee_id = p.id AND v.voce IN ('F02', 'F03')))), '[]'::jsonb)
                FROM (SELECT (x->>'id')::uuid AS id FROM jsonb_array_elements(g.contesto->'persone') x) p))
    FROM public.shift_giri g WHERE g.id = p_giro;
$$;
REVOKE ALL ON FUNCTION public.turni_giro_assenze_e_saldi(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.turni_giro_assenze_e_saldi(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.turni_giro_negozio_assenze(p_giro uuid, p_employee uuid, p_pin text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_errore text;
BEGIN
  v_errore := public.turni_giro_negozio_controllo(p_giro, p_employee, p_pin);
  IF v_errore IS NOT NULL THEN RETURN jsonb_build_object('errore', v_errore); END IF;
  RETURN public.turni_giro_assenze_e_saldi(p_giro);
END;
$$;
REVOKE ALL ON FUNCTION public.turni_giro_negozio_assenze(uuid, uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.turni_giro_negozio_assenze(uuid, uuid, text) TO authenticated, service_role;

-- p_tipo NULL toglie la proposta del giorno. Le ore della giornata sono le ore settimanali diviso
-- i giorni di lavoro della settimana (come nel piano del mese), la mezza giornata la meta';
-- il permesso e' a mezz'ore. La copia non si tocca: la ferie a giornata toglie il turno del giorno
-- solo quando l'HR la approva (turni_giro_decidi); fino ad allora la pagina non lo conta.
CREATE OR REPLACE FUNCTION public.turni_giro_negozio_assenza(p_giro uuid, p_employee uuid, p_pin text,
  p_persona uuid, p_data date, p_tipo text, p_ore numeric DEFAULT NULL, p_motivo text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  g public.shift_giri%ROWTYPE;
  v_errore text;
  v_sett numeric;
  v_giorni numeric;
  v_ore numeric;
BEGIN
  v_errore := public.turni_giro_negozio_controllo(p_giro, p_employee, p_pin);
  IF v_errore IS NOT NULL THEN RETURN jsonb_build_object('errore', v_errore); END IF;
  SELECT * INTO g FROM public.shift_giri WHERE id = p_giro FOR UPDATE;
  IF g.stato <> 'alla_referente' THEN
    RAISE EXCEPTION 'Il piano è già tornato all''azienda: non si cambia più da qui.';
  END IF;
  SELECT NULLIF(p->>'oreSett', '')::numeric INTO v_sett
    FROM jsonb_array_elements(g.contesto->'persone') p WHERE p->>'id' = p_persona::text;
  IF NOT FOUND THEN RAISE EXCEPTION 'Questa persona non è nel piano del negozio.'; END IF;
  IF p_data < g.mese OR p_data >= (g.mese + interval '1 month')::date THEN
    RAISE EXCEPTION 'Il giorno non è nel mese del piano.';
  END IF;

  IF p_tipo IS NULL THEN
    DELETE FROM public.shift_giro_assenze WHERE giro_id = g.id AND employee_id = p_persona AND data = p_data;
  ELSE
    IF p_tipo NOT IN ('giornata', 'mezza_giornata', 'ore') THEN RAISE EXCEPTION 'Tipo non valido.'; END IF;
    IF p_tipo = 'ore' THEN
      v_ore := round(COALESCE(p_ore, 0) * 2) / 2;
      IF v_ore < 0.5 OR v_ore > 12 THEN RAISE EXCEPTION 'Il permesso va da mezz''ora a 12 ore, a mezz''ore.'; END IF;
    ELSE
      IF v_sett IS NULL OR v_sett <= 0 THEN
        RAISE EXCEPTION 'Per chi non ha ore di contratto fisse la ferie si chiede all''azienda: qui si propone solo il permesso a ore.';
      END IF;
      v_giorni := COALESCE(NULLIF(g.contesto->'regole'->>'giorniLavoroMax', '')::numeric, 6);
      v_ore := round(v_sett / v_giorni * CASE WHEN p_tipo = 'mezza_giornata' THEN 0.5 ELSE 1 END, 2);
    END IF;
    INSERT INTO public.shift_giro_assenze (giro_id, company_id, employee_id, data, tipo, ore, motivo, proposta_da)
    VALUES (g.id, g.company_id, p_persona, p_data, p_tipo, v_ore, NULLIF(btrim(left(COALESCE(p_motivo, ''), 300)), ''), p_employee)
    ON CONFLICT (giro_id, employee_id, data) DO UPDATE
      SET tipo = EXCLUDED.tipo, ore = EXCLUDED.ore, motivo = EXCLUDED.motivo,
          proposta_da = EXCLUDED.proposta_da, updated_at = now();
  END IF;
  INSERT INTO public.shift_giro_registro (giro_id, company_id, employee_id, azione, dettagli)
  VALUES (g.id, g.company_id, p_employee, 'proposta_assenza',
          jsonb_build_object('persona', p_persona, 'data', p_data, 'tipo', p_tipo, 'ore', v_ore));
  RETURN public.turni_giro_assenze_e_saldi(g.id)
      || jsonb_build_object('copia', (SELECT copia FROM public.shift_giri WHERE id = g.id));
END;
$$;
REVOKE ALL ON FUNCTION public.turni_giro_negozio_assenza(uuid, uuid, text, uuid, date, text, numeric, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.turni_giro_negozio_assenza(uuid, uuid, text, uuid, date, text, numeric, text) TO authenticated, service_role;

-- ── Decisione dell'HR: modifiche e proposte ──────────────────────────────
CREATE OR REPLACE FUNCTION public.turni_giro_decidi(p_giro uuid, p_decisioni jsonb, p_nota text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  g public.shift_giri%ROWTYPE;
  m public.shift_giro_modifiche%ROWTYPE;
  a public.shift_giro_assenze%ROWTYPE;
  v_dec text;
  v_nome text;
  v_primo uuid;
  v_vivo jsonb;
  v_app int := 0;
  v_rif int := 0;
  v_fapp int := 0;
  v_frif int := 0;
  v_req uuid;
  v_giorni uuid[];
  v_g uuid;
  v_f02 numeric;
  v_testo text;
  v_stato text;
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
    IF g.prova THEN CONTINUE; END IF;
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

  -- 600: le ferie e i permessi proposti dalla referente. Approvati diventano una richiesta di
  -- ferie approvata, con la stessa funzione di Approvazioni (leave_decidi): stessa scala di chi
  -- approva, il saldo si scala, resta il registro. Rifiutati non lasciano niente.
  FOR a IN SELECT * FROM public.shift_giro_assenze WHERE giro_id = g.id ORDER BY data, employee_id LOOP
    SELECT x->>'decisione' INTO v_dec FROM jsonb_array_elements(COALESCE(p_decisioni, '[]'::jsonb)) x
     WHERE x->>'id' = a.id::text LIMIT 1;
    IF v_dec IS NULL OR v_dec NOT IN ('approvata', 'rifiutata') THEN
      RAISE EXCEPTION 'Manca la decisione su una ferie o un permesso proposto (% del %).', public.turni_giro_nome(a.employee_id), to_char(a.data, 'DD/MM');
    END IF;
    IF v_dec = 'rifiutata' THEN
      UPDATE public.shift_giro_assenze SET decisione = v_dec, deciso_il = now(), deciso_da = auth.uid(), updated_at = now() WHERE id = a.id;
      v_frif := v_frif + 1; CONTINUE;
    END IF;
    v_fapp := v_fapp + 1;
    IF g.prova THEN
      UPDATE public.shift_giro_assenze SET decisione = v_dec, deciso_il = now(), deciso_da = auth.uid(), updated_at = now() WHERE id = a.id;
      CONTINUE;
    END IF;
    v_testo := CASE a.tipo WHEN 'giornata' THEN 'Giornata di ferie' WHEN 'mezza_giornata' THEN 'Mezza giornata di ferie'
                           ELSE 'Permesso di ' || trim(to_char(a.ore, 'FM990D99')) || ' h' END;
    -- niente doppio conteggio: se quel giorno ha gia' una ferie o un permesso chiesto o approvato, ci si ferma
    IF EXISTS (SELECT 1 FROM public.leave_request_days d JOIN public.leave_requests q ON q.id = d.request_id
                WHERE q.company_id = g.company_id AND q.employee_id = a.employee_id AND d.data = a.data
                  AND d.stato <> 'respinto' AND q.stato NOT IN ('ritirata', 'respinta', 'bozza')) THEN
      RAISE EXCEPTION '% di % del %: quel giorno ha già una ferie o un permesso in Approvazioni ferie. Rifiuta questa proposta oppure sistema prima la richiesta che c''è.',
        v_testo, public.turni_giro_nome(a.employee_id), to_char(a.data, 'DD/MM');
    END IF;
    BEGIN
      INSERT INTO public.leave_requests (company_id, employee_id, outlet_code, stato, origine, titolo, note_dipendente,
                                         compilata_da, compilata_da_nome, inviata_il)
      VALUES (g.company_id, a.employee_id, (SELECT o.code FROM public.outlets o WHERE o.id = g.outlet_id), 'inviata', 'giro_turni',
              'Proposta dalla referente nel giro dei turni',
              v_testo || ' il ' || to_char(a.data, 'DD/MM/YYYY') || ', proposta da ' || COALESCE(public.turni_giro_nome(a.proposta_da), 'la referente')
                || ' nel giro dei turni' || COALESCE(': ' || a.motivo, '') || '.',
              auth.uid(), v_nome, now())
      RETURNING id INTO v_req;
      v_giorni := '{}';
      IF a.tipo = 'ore' THEN
        -- prima le ex festivita' (F02), poi i ROL (F03)
        SELECT GREATEST(0, floor(COALESCE(v.residuo_disponibile, 0) * 2) / 2) INTO v_f02
          FROM public.v_leave_disponibilita v WHERE v.company_id = g.company_id AND v.employee_id = a.employee_id AND v.voce = 'F02';
        v_f02 := LEAST(COALESCE(v_f02, 0), a.ore);
        IF v_f02 > 0 THEN
          INSERT INTO public.leave_request_days (company_id, request_id, data, voce, tipo, ore, stato, nota)
          VALUES (g.company_id, v_req, a.data, 'F02', 'ore', v_f02, 'richiesto', 'Proposta nel giro dei turni') RETURNING id INTO v_g;
          v_giorni := v_giorni || v_g;
        END IF;
        IF a.ore - v_f02 > 0 THEN
          INSERT INTO public.leave_request_days (company_id, request_id, data, voce, tipo, ore, stato, nota)
          VALUES (g.company_id, v_req, a.data, 'F03', 'ore', a.ore - v_f02, 'richiesto', 'Proposta nel giro dei turni') RETURNING id INTO v_g;
          v_giorni := v_giorni || v_g;
        END IF;
      ELSE
        INSERT INTO public.leave_request_days (company_id, request_id, data, voce, tipo, ore, stato, nota)
        VALUES (g.company_id, v_req, a.data, 'F01', a.tipo, a.ore, 'richiesto', 'Proposta nel giro dei turni') RETURNING id INTO v_g;
        v_giorni := v_giorni || v_g;
      END IF;
      v_stato := public.leave_decidi(v_req, v_giorni, NULL);
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION '% di % del % non si può approvare: %. Rifiutala oppure sistemala prima in Approvazioni ferie.',
        v_testo, public.turni_giro_nome(a.employee_id), to_char(a.data, 'DD/MM'), SQLERRM;
    END;
    UPDATE public.shift_giro_assenze SET decisione = v_dec, deciso_il = now(), deciso_da = auth.uid(),
           leave_request_id = v_req, updated_at = now() WHERE id = a.id;
    -- la ferie a giornata toglie il turno del giorno dal piano
    IF a.tipo = 'giornata' THEN
      UPDATE public.shifts SET stato = 'annullato',
             annullato_motivo = 'Ferie proposte dalla referente, approvate da ' || COALESCE(v_nome, 'HR')
       WHERE plan_id = g.plan_id AND employee_id = a.employee_id AND data = a.data AND stato <> 'annullato';
    END IF;
  END LOOP;

  UPDATE public.shift_giri SET stato = 'da_pubblicare', deciso_il = now(), deciso_da = auth.uid(), deciso_da_nome = v_nome,
         nota_decisione = NULLIF(btrim(left(COALESCE(p_nota, ''), 1000)), ''), updated_at = now()
   WHERE id = g.id;
  INSERT INTO public.shift_giro_registro (giro_id, company_id, azione, dettagli)
  VALUES (g.id, g.company_id, 'deciso', jsonb_build_object('approvate', v_app, 'rifiutate', v_rif,
          'ferie_approvate', v_fapp, 'ferie_rifiutate', v_frif, 'da', v_nome, 'prova', g.prova));
  RETURN jsonb_build_object('approvate', v_app, 'rifiutate', v_rif, 'ferie_approvate', v_fapp, 'ferie_rifiutate', v_frif);
END;
$function$;

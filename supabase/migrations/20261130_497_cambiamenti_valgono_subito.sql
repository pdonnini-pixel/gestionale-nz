-- =====================================================================
-- Migrazione 497 — Un cambiamento segnato da un operatore vale subito
-- =====================================================================
-- Patrizio, 30/11/2026, sulla scheda di Francesca Cafferata (40 → 30 ore):
-- «se un operatore cambia si salva chi ha cambiato e quando ma si fa
-- subito». Fino a oggi «Segna un cambiamento» lasciava la scheda com'era e
-- il cambiamento restava «da confermare» finche' un documento dello studio
-- non diceva la stessa cosa (315/316).
--
-- Da qui:
--   1. employee_events.scheda_prima (jsonb): i valori della scheda prima del
--      cambiamento. Servono perche' l'organico di una data e' «scheda piu'
--      cambiamenti fino a quella data»: con la scheda gia' aggiornata, i
--      giorni PRIMA del cambiamento devono ripartire dai valori di prima
--      (personaAllaData in src/lib/organico.ts e turni_persona_in_servizio
--      qui sotto). Senza, le settimane gia' passate conterebbero 30 ore.
--   2. organico_applica_cambiamento(evento): cambio d'orario, cambio di
--      negozio, proroga e passaggio a indeterminato si scrivono subito sulla
--      scheda, con nota datata (chi ha segnato e quando) e il cambiamento
--      passa a «confermato». Le altre voci (assenze, rientri, uscite,
--      assunzioni, altro) non cambiano: non hanno campi da scrivere o hanno
--      gia' il loro percorso («Cessa», primo cedolino).
--   3. turni_persona_in_servizio riparte dai valori di prima per le date
--      precedenti un cambiamento applicato (copia SQL di personaAllaData).
--
-- NO DATA LOSS: ADD COLUMN con default NULL, funzioni nuove, CREATE OR
-- REPLACE di turni_persona_in_servizio con lo stesso risultato quando
-- scheda_prima e' vuota (tutti i cambiamenti di prima). Nessun dato toccato.
-- REGOLA #0: NZ → Zago. Made fuori. Rollback: _ROLLBACK.sql
-- APPLICATA il 30/11/2026 via connettore su NZ e Zago (funzioni identiche, md5 verificati).
-- =====================================================================

ALTER TABLE public.employee_events
  ADD COLUMN IF NOT EXISTS scheda_prima jsonb;
COMMENT ON COLUMN public.employee_events.scheda_prima IS
  'Valori della scheda (ore_settimanali, part_time_pct, outlet_id, contratto_tipo, scadenza_td) prima che il cambiamento fosse scritto sulla scheda (migration 497). NULL = cambiamento non applicato alla scheda.';

-- ─────────────────────────────────────────────────────────────────────
-- Applica un cambiamento alla scheda. Interna: nessun controllo di ruolo,
-- non esposta all'API (la chiamano la versione pubblica e le migration).
-- ─────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.organico_applica_cambiamento_interno(p_event_id uuid, p_autore uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  ev        public.employee_events%ROWTYPE;
  e         public.employees%ROWTYPE;
  v_ore     numeric := NULL;
  v_outlet  uuid;
  v_contr   text;
  v_scad    date;
  v_diff    text[] := ARRAY[]::text[];
  v_testo   text;
  v_old_out text;
  v_new_out text;
  v_quando  text;
  v_etich   text;
BEGIN
  SELECT * INTO ev FROM public.employee_events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cambiamento non trovato.';
  END IF;
  IF ev.stato <> 'da_confermare' OR ev.scheda_prima IS NOT NULL
     OR ev.tipo NOT IN ('cambio_orario', 'cambio_negozio', 'proroga', 'trasformazione_indeterminato') THEN
    RETURN '';
  END IF;

  SELECT * INTO e FROM public.employees
   WHERE id = ev.employee_id AND company_id = ev.company_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Persona non trovata.';
  END IF;

  -- Un cambiamento con data precedente a uno gia' scritto sulla scheda non la
  -- riscrive (la scheda tornerebbe a un valore vecchio e i «prima» si
  -- confonderebbero): resta segnato come prima, «da confermare».
  IF EXISTS (
    SELECT 1 FROM public.employee_events x
     WHERE x.employee_id = ev.employee_id AND x.id <> ev.id
       AND x.stato <> 'annullato' AND x.scheda_prima IS NOT NULL
       AND x.data_dal > ev.data_dal
  ) THEN
    RETURN 'non_applicato: c''e'' gia'' un cambiamento con una data successiva';
  END IF;

  v_outlet := e.outlet_id;
  v_contr  := e.contratto_tipo;
  v_scad   := e.scadenza_td;

  IF ev.tipo = 'cambio_orario' THEN
    v_ore := ev.ore_settimanali;
  ELSIF ev.tipo = 'cambio_negozio' THEN
    v_outlet := COALESCE(ev.outlet_id, e.outlet_id);
  ELSIF ev.tipo = 'proroga' THEN
    v_scad := COALESCE(ev.data_al, e.scadenza_td);
    v_ore := ev.ore_settimanali;
    IF ev.contratto_tipo IS NOT NULL THEN v_contr := ev.contratto_tipo; END IF;
  ELSIF ev.tipo = 'trasformazione_indeterminato' THEN
    v_contr := 'indeterminato';
    v_scad := NULL;
    v_ore := ev.ore_settimanali;
  END IF;

  IF v_ore IS NOT NULL AND v_ore IS DISTINCT FROM e.ore_settimanali THEN
    v_diff := v_diff || ('ore ' || COALESCE(trim(to_char(e.ore_settimanali, 'FM990D0')), '—') || ' → ' || trim(to_char(v_ore, 'FM990D0')));
  ELSE
    v_ore := NULL;
  END IF;
  IF v_outlet IS DISTINCT FROM e.outlet_id THEN
    SELECT name INTO v_old_out FROM public.outlets WHERE id = e.outlet_id;
    SELECT name INTO v_new_out FROM public.outlets WHERE id = v_outlet;
    v_diff := v_diff || ('negozio ' || COALESCE(v_old_out, '—') || ' → ' || COALESCE(v_new_out, '—'));
  END IF;
  IF v_contr IS DISTINCT FROM e.contratto_tipo THEN
    v_diff := v_diff || ('contratto ' || COALESCE(e.contratto_tipo, '—') || ' → ' || COALESCE(v_contr, '—'));
  END IF;
  IF v_scad IS DISTINCT FROM e.scadenza_td THEN
    v_diff := v_diff || ('scadenza ' || COALESCE(to_char(e.scadenza_td, 'DD/MM/YYYY'), '—') || ' → ' || COALESCE(to_char(v_scad, 'DD/MM/YYYY'), '—'));
  END IF;

  v_etich := CASE ev.tipo
    WHEN 'cambio_orario' THEN 'Cambio d''orario'
    WHEN 'cambio_negozio' THEN 'Cambio di negozio'
    WHEN 'proroga' THEN 'Proroga o rinnovo'
    ELSE 'Passaggio a indeterminato' END;
  v_quando := to_char(ev.created_at AT TIME ZONE 'Europe/Rome', 'DD/MM/YYYY "alle" HH24:MI');

  IF array_length(v_diff, 1) IS NOT NULL THEN
    v_testo := '[' || to_char((now() AT TIME ZONE 'Europe/Rome')::date, 'DD/MM/YYYY') || '] '
               || v_etich || ' dal ' || to_char(ev.data_dal, 'DD/MM/YYYY')
               || ', segnato' || COALESCE(' da ' || NULLIF(trim(ev.created_by_nome), ''), '')
               || ' il ' || v_quando || ': ' || array_to_string(v_diff, '; ') || '.';

    UPDATE public.employees SET
      ore_settimanali = COALESCE(v_ore, ore_settimanali),
      part_time_pct   = CASE WHEN v_ore IS NOT NULL THEN round(v_ore / 40 * 100, 1) ELSE part_time_pct END,
      outlet_id       = v_outlet,
      contratto_tipo  = v_contr,
      scadenza_td     = v_scad,
      note = CASE WHEN COALESCE(trim(note), '') = '' THEN v_testo ELSE note || ' ' || v_testo END
    WHERE id = e.id;
  END IF;

  UPDATE public.employee_events SET
    stato = 'confermato',
    scheda_prima = jsonb_build_object(
      'ore_settimanali', e.ore_settimanali,
      'part_time_pct', e.part_time_pct,
      'outlet_id', e.outlet_id,
      'contratto_tipo', e.contratto_tipo,
      'scadenza_td', e.scadenza_td),
    esito_nota = 'Vale subito: scritto sulla scheda'
                 || CASE WHEN array_length(v_diff, 1) IS NOT NULL THEN ' (' || array_to_string(v_diff, '; ') || ')' ELSE ' (la scheda diceva gia'' lo stesso)' END
                 || '. Segnato' || COALESCE(' da ' || NULLIF(trim(ev.created_by_nome), ''), '') || ' il ' || v_quando || '.',
    esito_il = now(),
    esito_da = COALESCE(p_autore, ev.created_by)
  WHERE id = ev.id;

  RETURN COALESCE(v_testo, '');
END;
$$;

REVOKE ALL ON FUNCTION public.organico_applica_cambiamento_interno(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.organico_applica_cambiamento_interno(uuid, uuid) TO service_role;

-- ─────────────────────────────────────────────────────────────────────
-- Versione per la pagina: chi tiene l'organico, solo nella sua azienda.
-- ─────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.organico_applica_cambiamento(p_event_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_company uuid := public.get_my_company_id();
BEGIN
  IF NOT public.organico_puo_scrivere() THEN
    RAISE EXCEPTION 'Solo chi ha il profilo contabilita'' o superiore puo'' cambiare la scheda di una persona.';
  END IF;
  IF v_company IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.employee_events WHERE id = p_event_id AND company_id = v_company
  ) THEN
    RAISE EXCEPTION 'Cambiamento non trovato.';
  END IF;
  RETURN public.organico_applica_cambiamento_interno(p_event_id, auth.uid());
END;
$$;

COMMENT ON FUNCTION public.organico_applica_cambiamento(uuid) IS
  'Scrive subito sulla scheda un cambio d''orario, di negozio, una proroga o un passaggio a indeterminato (Patrizio 30/11/2026). Nota datata con chi ha segnato e quando, valori di prima in scheda_prima, cambiamento confermato.';

REVOKE ALL ON FUNCTION public.organico_applica_cambiamento(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.organico_applica_cambiamento(uuid) TO authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────
-- Copia SQL di personaAllaData: per una data prima di un cambiamento gia'
-- scritto sulla scheda si riparte dai valori di prima.
-- ─────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.turni_persona_in_servizio(p_employee uuid, p_outlet uuid, p_data date)
RETURNS boolean
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  s           public.employees%ROWTYPE;
  ev          record;
  pr          record;
  v_outlet    uuid;
  v_contratto text;
  v_scadenza  date;
  v_inizio    date;
  v_ultimo    date;
  v_assente   boolean := false;
  v_da_evento boolean := false;
  v_vale      boolean;
BEGIN
  IF p_employee IS NULL OR p_outlet IS NULL OR p_data IS NULL THEN RETURN false; END IF;
  SELECT * INTO s FROM public.employees WHERE id = p_employee;
  IF NOT FOUND THEN RETURN false; END IF;
  v_outlet := s.outlet_id;
  v_contratto := s.contratto_tipo;
  v_scadenza := s.scadenza_td::date;
  -- Cambiamenti gia' scritti sulla scheda (497) che a questa data non valevano
  -- ancora: dal piu' recente al piu' vecchio, vince il «prima» piu' vecchio.
  FOR pr IN
    SELECT e.scheda_prima AS p
      FROM public.employee_events e
     WHERE e.employee_id = p_employee AND e.stato <> 'annullato'
       AND e.scheda_prima IS NOT NULL AND p_data < e.data_dal
     ORDER BY e.data_dal DESC, e.created_at DESC
  LOOP
    v_outlet := (pr.p ->> 'outlet_id')::uuid;
    v_contratto := pr.p ->> 'contratto_tipo';
    v_scadenza := (pr.p ->> 'scadenza_td')::date;
  END LOOP;
  v_scadenza := CASE WHEN v_contratto = 'indeterminato' THEN NULL ELSE v_scadenza END;
  v_inizio := COALESCE(s.data_assunzione::date, s.hire_date::date);
  v_ultimo := COALESCE(s.data_cessazione::date, s.termination_date::date);
  FOR ev IN
    SELECT e.tipo, e.data_dal, e.data_al, e.outlet_id, e.contratto_tipo
      FROM public.employee_events e
     WHERE e.employee_id = p_employee AND e.stato <> 'annullato'
     ORDER BY e.data_dal, e.created_at
  LOOP
    v_vale := ev.data_dal <= p_data;
    IF ev.tipo = 'proroga' THEN
      IF ev.data_al IS NOT NULL THEN
        v_scadenza := ev.data_al;
        IF v_ultimo IS NOT NULL AND v_ultimo < ev.data_al THEN v_ultimo := NULL; END IF;
      END IF;
      IF v_vale AND ev.contratto_tipo IS NOT NULL THEN v_contratto := ev.contratto_tipo; END IF;
    ELSIF ev.tipo IN ('cessazione', 'non_rinnovo') THEN
      v_ultimo := ev.data_dal;
    ELSIF ev.tipo = 'assunzione' THEN
      v_da_evento := true;
      v_inizio := ev.data_dal;
      IF ev.outlet_id IS NOT NULL THEN v_outlet := ev.outlet_id; END IF;
      IF ev.contratto_tipo IS NOT NULL THEN v_contratto := ev.contratto_tipo; END IF;
      IF ev.data_al IS NOT NULL THEN v_scadenza := ev.data_al; END IF;
    ELSIF ev.tipo = 'cambio_negozio' THEN
      IF v_vale AND ev.outlet_id IS NOT NULL THEN v_outlet := ev.outlet_id; END IF;
    ELSIF ev.tipo = 'trasformazione_indeterminato' THEN
      IF v_vale THEN v_contratto := 'indeterminato'; v_scadenza := NULL; END IF;
    ELSIF ev.tipo = 'assenza_lunga' THEN
      IF v_vale AND (ev.data_al IS NULL OR p_data < ev.data_al) THEN v_assente := true;
      ELSIF v_vale AND ev.data_al IS NOT NULL AND p_data >= ev.data_al THEN v_assente := false;
      END IF;
    ELSIF ev.tipo = 'rientro' THEN
      IF v_vale THEN v_assente := false; END IF;
    END IF;
  END LOOP;
  IF v_contratto = 'amministratore' OR COALESCE(s.qualifica, '') ~* 'amministrat' OR COALESCE(s.role_description, '') ~* 'amministrat' THEN RETURN false; END IF;
  IF v_inizio IS NOT NULL AND v_inizio > p_data THEN RETURN false; END IF;
  IF v_ultimo IS NOT NULL AND v_ultimo < p_data THEN RETURN false; END IF;
  IF s.is_active IS FALSE AND v_ultimo IS NULL AND NOT v_da_evento THEN RETURN false; END IF;
  IF v_contratto IS DISTINCT FROM 'indeterminato' AND v_scadenza IS NOT NULL AND v_scadenza < p_data THEN RETURN false; END IF;
  IF v_assente THEN RETURN false; END IF;
  RETURN v_outlet IS NOT DISTINCT FROM p_outlet;
END
$function$;

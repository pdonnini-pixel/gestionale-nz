-- Rollback della 497. La colonna scheda_prima resta (ADD COLUMN additiva):
-- toglierla perderebbe i valori di prima dei cambiamenti gia' applicati, serve
-- conferma di Patrizio (NO DATA LOSS):
--   ALTER TABLE public.employee_events DROP COLUMN scheda_prima;
-- Le schede gia' aggiornate NON tornano indietro: i valori di prima sono in
-- employee_events.scheda_prima, cambiamento per cambiamento.

DROP FUNCTION IF EXISTS public.organico_applica_cambiamento(uuid);
DROP FUNCTION IF EXISTS public.organico_applica_cambiamento_interno(uuid, uuid);

-- turni_persona_in_servizio com'era prima della 497 (senza scheda_prima).
CREATE OR REPLACE FUNCTION public.turni_persona_in_servizio(p_employee uuid, p_outlet uuid, p_data date)
RETURNS boolean
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  s           public.employees%ROWTYPE;
  ev          record;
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
  v_scadenza := CASE WHEN v_contratto = 'indeterminato' THEN NULL ELSE s.scadenza_td::date END;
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

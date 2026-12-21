-- Rollback della 600. Prima di lanciarlo:
--   SELECT count(*) FROM public.shift_giro_assenze;                          -- le proposte che si perdono
--   SELECT count(*) FROM public.leave_requests WHERE origine = 'giro_turni'; -- deve essere 0, altrimenti
--     il vincolo di origine non torna: quelle richieste sono ferie vere, non si cancellano.
-- turni_giro_decidi torna quella della 533 (senza le proposte), prima di togliere la tabella:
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

DROP FUNCTION IF EXISTS public.turni_giro_negozio_assenza(uuid, uuid, text, uuid, date, text, numeric, text);
DROP FUNCTION IF EXISTS public.turni_giro_negozio_assenze(uuid, uuid, text);
DROP FUNCTION IF EXISTS public.turni_giro_assenze_e_saldi(uuid);
DROP TABLE IF EXISTS public.shift_giro_assenze;
ALTER TABLE public.leave_requests DROP CONSTRAINT leave_requests_origine_check;
ALTER TABLE public.leave_requests ADD CONSTRAINT leave_requests_origine_check
  CHECK (origine = ANY (ARRAY['gestionale', 'modulo_cartaceo', 'mail', 'piano_mese']));

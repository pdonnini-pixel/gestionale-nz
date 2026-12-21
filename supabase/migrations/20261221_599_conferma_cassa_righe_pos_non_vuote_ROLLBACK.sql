-- ROLLBACK della 599: confirm_cash_closing torna com'era (senza il controllo delle righe POS).

BEGIN;

CREATE OR REPLACE FUNCTION public.confirm_cash_closing(p_closing_id uuid, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  c        public.outlet_daily_closings%ROWTYPE;
  v_note   text;
BEGIN
  SELECT * INTO c FROM public.outlet_daily_closings WHERE id = p_closing_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Chiusura non trovata' USING ERRCODE = 'P0002'; END IF;
  IF c.company_id <> public.get_my_company_id() OR NOT public.can_write_cash_closing(c.outlet_id) THEN
    RAISE EXCEPTION 'Non autorizzato a confermare questa chiusura' USING ERRCODE = '42501';
  END IF;
  IF c.status <> 'bozza' THEN
    RAISE EXCEPTION 'La chiusura e'' gia'' confermata' USING ERRCODE = 'P0001';
  END IF;

  IF NOT c.is_closed_day THEN
    IF NOT EXISTS (SELECT 1 FROM public.outlet_daily_closing_attachments a
                   WHERE a.closing_id = c.id AND a.target = 'totale') THEN
      RAISE EXCEPTION 'Manca la foto dello scontrino di chiusura (totale corrispettivi)' USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (SELECT 1 FROM public.outlet_daily_closing_expenses e
               WHERE e.closing_id = c.id AND e.kind = 'rimborso_cliente'
                 AND NULLIF(btrim(COALESCE(e.description, '')), '') IS NULL) THEN
      RAISE EXCEPTION 'Ogni rimborso a cliente deve avere una nota di spiegazione' USING ERRCODE = 'P0001';
    END IF;

  END IF;

  v_note := NULLIF(btrim(COALESCE(p_note, c.notes, '')), '');
  IF c.receipts_difference <> 0 AND v_note IS NULL THEN
    RAISE EXCEPTION 'Il totale non quadra con i mezzi di pagamento: serve una nota per confermare' USING ERRCODE = 'P0001';
  END IF;
  IF c.cash_difference IS NOT NULL AND c.cash_difference <> 0 AND v_note IS NULL THEN
    RAISE EXCEPTION 'Il fondo cassa contato non coincide con l''atteso: serve una nota per confermare' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.outlet_daily_closings
     SET status = 'confermata', notes = v_note, confirmed_at = now(), confirmed_by = auth.uid()
   WHERE id = c.id;

  UPDATE public.outlet_daily_closings
     SET updated_at = now()
   WHERE outlet_id = c.outlet_id AND closing_date > c.closing_date AND status = 'bozza';

  PERFORM public.project_cash_closing_to_daily_revenue(c.id);

  SELECT * INTO c FROM public.outlet_daily_closings WHERE id = p_closing_id;
  RETURN jsonb_build_object(
    'id', c.id, 'status', c.status, 'total_receipts', c.total_receipts,
    'channels_total', c.channels_total, 'receipts_difference', c.receipts_difference,
    'cash_float_expected', c.cash_float_expected, 'cash_difference', c.cash_difference);
END;
$function$;


COMMIT;

-- 599: la chiusura non si conferma con le righe POS vuote se la foto ha le chiusure dei POS.
--
-- Valmontone, 20/12/2026: la foto dello scontrino di chiusura, letta con sicurezza,
-- aveva la chiusura del POS (4.390,04 €); le righe POS erano tutte a zero e
-- l'importo stava solo nella nota. Patrizio, 21/12/2026: «Se c'è uno scontrino di
-- un POS, non devi permettere di non scrivere l'importo».
--
-- Il confronto al centesimo riga per riga lo fa la pagina (posRowsVsPhoto in
-- src/lib/posScontrini.ts). Qui solo il caso certo, che vale anche per una pagina
-- vecchia rimasta aperta sul tablet del negozio:
--   ultima foto «totale» letta con sicurezza (extraction_status = 'letta'),
--   chiusure POS con importo > 0, e tutte le righe POS (pos, pos_amex, senza
--   pay by link) a zero  →  la conferma è rifiutata.
-- Super advisor e contabile non hanno il controllo.
-- Misura del 21/12/2026 su NZ: 706 chiusure con il POS nella foto, una sola con le
-- righe POS a zero (Valmontone 20/12, poi corretta).
-- Il resto della funzione è identico alla versione di prima (stesso md5 su NZ e Zago).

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
  v_foto_stato text;
  v_foto_pos   numeric(14,2);
  v_righe_pos  numeric(14,2);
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

    -- 599: righe POS vuote con le chiusure dei POS nella foto (vedi testata).
    IF COALESCE(public.get_my_role()::text, '') NOT IN ('super_advisor', 'contabile') THEN
      SELECT a.extraction_status,
             (SELECT COALESCE(SUM(CASE WHEN jsonb_typeof(p->'amount') = 'number' THEN (p->>'amount')::numeric ELSE 0 END), 0)
                FROM jsonb_array_elements(CASE WHEN jsonb_typeof(a.extracted->'pos_closures') = 'array'
                                               THEN a.extracted->'pos_closures' ELSE '[]'::jsonb END) p)
        INTO v_foto_stato, v_foto_pos
        FROM public.outlet_daily_closing_attachments a
       WHERE a.closing_id = c.id AND a.target = 'totale'
       ORDER BY a.uploaded_at DESC
       LIMIT 1;

      IF v_foto_stato = 'letta' AND COALESCE(v_foto_pos, 0) > 0 THEN
        SELECT COALESCE(SUM(l.amount), 0) INTO v_righe_pos
          FROM public.outlet_daily_closing_lines l
          JOIN public.outlet_payment_channels ch ON ch.id = l.channel_id
         WHERE l.closing_id = c.id
           AND ch.kind IN ('pos', 'pos_amex')
           AND ch.label !~* 'link';
        IF v_righe_pos = 0 THEN
          RAISE EXCEPTION 'Nella foto ci sono le chiusure dei POS (% euro) ma le righe POS sono vuote: scrivi gli importi nelle righe POS, la nota non basta',
            to_char(v_foto_pos, 'FM999G999G990D00') USING ERRCODE = 'P0001';
        END IF;
      END IF;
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

GRANT EXECUTE ON FUNCTION public.confirm_cash_closing(uuid, text) TO authenticated, service_role;

COMMIT;

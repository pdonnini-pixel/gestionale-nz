-- ROLLBACK di NZ_ONLY 568: riporta la riga POS MPS del 09/12 a 343,00 e
-- toglie la nota aggiunta. Poi rilanciare il riscontro.
BEGIN;

UPDATE public.outlet_daily_closing_lines l
   SET amount = 343.00, updated_at = now()
  FROM public.outlet_daily_closings c, public.outlets o, public.outlet_payment_channels ch
 WHERE l.closing_id = c.id AND c.outlet_id = o.id AND ch.id = l.channel_id
   AND o.code = 'RSO' AND c.closing_date = DATE '2026-12-09'
   AND ch.label = 'POS MPS' AND l.amount = 359.90;

UPDATE public.outlet_daily_closings c
   SET notes = NULLIF(regexp_replace(c.notes, '( \| )?11/12/2026: riga POS MPS da 343,00.*?Richiesta di Patrizio\.', ''), '')
  FROM public.outlets o
 WHERE c.outlet_id = o.id AND o.code = 'RSO' AND c.closing_date = DATE '2026-12-09'
   AND c.notes LIKE '%riga POS MPS da 343,00%';

SELECT public.project_cash_closing_to_daily_revenue(c.id)
  FROM public.outlet_daily_closings c, public.outlets o
 WHERE c.outlet_id = o.id AND o.code = 'RSO' AND c.closing_date = DATE '2026-12-09';

COMMIT;

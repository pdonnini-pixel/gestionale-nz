-- 529 · Scadenze fiscali pagate legate all'addebito di banca (Patrizio, 03/12/2026, priorità 3 della
-- revisione delle pagine: «un solo Pagato, sempre con il movimento di banca»).
--
-- 1. La chiusura notturna (close_paid_fiscal_deadlines, 109) trovava l'addebito ma non lo legava: il
--    movimento restava «da riconciliare» (PAYMENT_PLAN_NOTES, 03/09/2026). Ora, quando l'addebito è
--    uno solo, libero (non riconciliato e non già legato a un'altra scadenza) e torna al centesimo
--    (0,02), lo lega come fa reconcile_fiscal_deadline. Negli altri casi chiude come prima.
-- 2. Le scadenze già pagate senza legame: si lega solo dove c'è un unico addebito libero al centesimo,
--    entro 10 giorni dalla data di pagamento (o dalla scadenza), e quell'addebito non va bene per
--    nessun'altra scadenza. Si riempiono solo campi vuoti; i legami messi restano scritti in
--    _bkp_529_legami_aggiunti per il rollback.

BEGIN;

CREATE OR REPLACE FUNCTION public.close_paid_fiscal_deadlines()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
DECLARE
  fd RECORD; v_date DATE; v_grp RECORD; v_closed INT := 0; v_is_payroll BOOLEAN;
  v_bt_id uuid; v_liberi INT;
BEGIN
  PERFORM public.ruoli_operativi_non_qui(); -- migration 380
  PERFORM public.richiedi_profilo_gestionale(); -- migration 364
  FOR fd IN
    SELECT * FROM public.fiscal_deadlines
    WHERE status = 'pending' AND COALESCE(amount,0) > 0 AND due_date IS NOT NULL AND due_date <= current_date
  LOOP
    -- 529: un solo addebito libero al centesimo -> si chiude E si lega
    SELECT count(*), (array_agg(bt.id ORDER BY abs(bt.transaction_date - fd.due_date)))[1],
           (array_agg(bt.transaction_date ORDER BY abs(bt.transaction_date - fd.due_date)))[1]
      INTO v_liberi, v_bt_id, v_date
    FROM public.bank_transactions bt
    WHERE bt.company_id = fd.company_id AND bt.amount < 0
      AND NOT COALESCE(bt.is_reconciled, false)
      AND abs(abs(bt.amount) - fd.amount) <= 0.02
      AND bt.transaction_date BETWEEN fd.due_date - 10 AND fd.due_date + 10
      AND NOT EXISTS (SELECT 1 FROM public.fiscal_deadlines x WHERE x.bank_transaction_id = bt.id);
    IF v_liberi = 1 THEN
      UPDATE public.fiscal_deadlines
      SET status = 'paid', amount_paid = amount, paid_date = v_date, bank_transaction_id = v_bt_id,
          notes = COALESCE(notes || ' | ', '') || 'chiusa auto: legata all''addebito in banca', updated_at = now()
      WHERE id = fd.id;
      UPDATE public.bank_transactions SET is_reconciled = true, reconciled_at = now() WHERE id = v_bt_id;
      v_closed := v_closed + 1; CONTINUE;
    END IF;

    SELECT bt.transaction_date INTO v_date
    FROM public.bank_transactions bt
    WHERE bt.company_id = fd.company_id AND bt.amount < 0
      AND abs(abs(bt.amount) - fd.amount) <= GREATEST(0.02, fd.amount * 0.005)
      AND bt.transaction_date BETWEEN fd.due_date - 10 AND fd.due_date + 10
    ORDER BY abs(bt.transaction_date - fd.due_date) LIMIT 1;
    IF FOUND THEN
      UPDATE public.fiscal_deadlines
      SET status = 'paid', amount_paid = amount, paid_date = v_date,
          notes = COALESCE(notes || ' | ', '') || 'chiusa auto: pagamento singolo riscontrato in banca', updated_at = now()
      WHERE id = fd.id;
      v_closed := v_closed + 1; CONTINUE;
    END IF;
    v_is_payroll := lower(coalesce(fd.title, '') || ' ' || coalesce(fd.deadline_type, ''))
                    ~ '(mensilit|stipend|emolument|tredic|quattordic|retribuz|\y13\y|\y14\y|altro)';
    IF v_is_payroll THEN
      SELECT t.d AS d, t.s AS s INTO v_grp
      FROM (
        SELECT bt.transaction_date AS d, sum(abs(bt.amount)) AS s
        FROM public.bank_transactions bt
        WHERE bt.company_id = fd.company_id AND bt.amount < 0
          AND upper(coalesce(bt.description, '')) ~ '(EMOLUMENTI|STIPEND)'
          AND bt.transaction_date BETWEEN fd.due_date - 3 AND fd.due_date + 3
        GROUP BY bt.transaction_date
      ) t
      WHERE abs(t.s - fd.amount) <= GREATEST(1, fd.amount * 0.01)
      ORDER BY abs(t.s - fd.amount) LIMIT 1;
      IF FOUND THEN
        UPDATE public.fiscal_deadlines
        SET status = 'paid', amount_paid = amount, paid_date = v_grp.d,
            notes = COALESCE(notes || ' | ', '') || 'chiusa auto: pagata ai singoli dipendenti (somma EMOLUMENTI ' || round(v_grp.s, 2) || ')', updated_at = now()
        WHERE id = fd.id;
        v_closed := v_closed + 1;
      END IF;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('scadenze_chiuse', v_closed);
END;
$function$;

-- 2. Legami delle scadenze già pagate: solo coppie univoche da tutte e due le parti
CREATE TABLE IF NOT EXISTS public._bkp_529_legami_aggiunti (
  fiscal_deadline_id  uuid PRIMARY KEY,
  bank_transaction_id uuid NOT NULL,
  aggiunto_il timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public._bkp_529_legami_aggiunti ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_529_legami_aggiunti FROM PUBLIC, anon, authenticated;

WITH fd AS (
  SELECT id, company_id, COALESCE(amount_paid, amount) AS imp, COALESCE(paid_date, due_date) AS d
  FROM public.fiscal_deadlines
  WHERE status = 'paid' AND bank_transaction_id IS NULL AND COALESCE(amount, 0) > 0
    AND COALESCE(paid_date, due_date) IS NOT NULL
),
c AS (
  SELECT fd.id AS fid, bt.id AS btid
  FROM fd
  JOIN public.bank_transactions bt
    ON bt.company_id = fd.company_id AND bt.amount < 0
   AND NOT COALESCE(bt.is_reconciled, false)
   AND abs(abs(bt.amount) - fd.imp) <= 0.02
   AND bt.transaction_date BETWEEN fd.d - 10 AND fd.d + 10
  WHERE NOT EXISTS (SELECT 1 FROM public.fiscal_deadlines x WHERE x.bank_transaction_id = bt.id)
),
coppie AS (
  SELECT c.fid, c.btid FROM c
  WHERE (SELECT count(*) FROM c c2 WHERE c2.fid = c.fid) = 1
    AND (SELECT count(*) FROM c c3 WHERE c3.btid = c.btid) = 1
),
legate AS (
  UPDATE public.fiscal_deadlines f
  SET bank_transaction_id = coppie.btid, updated_at = now()
  FROM coppie
  WHERE f.id = coppie.fid AND f.bank_transaction_id IS NULL
  RETURNING f.id, coppie.btid
),
segnati AS (
  UPDATE public.bank_transactions bt
  SET is_reconciled = true, reconciled_at = now()
  FROM legate
  WHERE bt.id = legate.btid AND NOT COALESCE(bt.is_reconciled, false)
  RETURNING bt.id
)
INSERT INTO public._bkp_529_legami_aggiunti (fiscal_deadline_id, bank_transaction_id)
SELECT id, btid FROM legate
ON CONFLICT DO NOTHING;

COMMIT;

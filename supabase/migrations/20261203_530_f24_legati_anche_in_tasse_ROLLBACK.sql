-- Rollback della 530: torna la chiusura notturna della 529 e si tolgono solo i legami messi dalla 530,
-- se la scadenza è ancora legata allo stesso movimento. Un movimento si rimette «da riconciliare» solo
-- se lo era prima della 530.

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

UPDATE public.bank_transactions bt SET is_reconciled = false, reconciled_at = NULL
FROM public._bkp_530_legami_aggiunti b
JOIN public.fiscal_deadlines f ON f.id = b.fiscal_deadline_id AND f.bank_transaction_id = b.bank_transaction_id
WHERE bt.id = b.bank_transaction_id AND NOT b.movimento_era_riconciliato
  -- non riaprire un movimento che nel frattempo è stato usato per altro
  AND bt.reconciled_invoice_id IS NULL
  AND NOT EXISTS (SELECT 1 FROM public.payables x WHERE x.bank_transaction_id = bt.id)
  AND NOT EXISTS (SELECT 1 FROM public.electronic_invoices x WHERE x.bank_transaction_id = bt.id)
  AND NOT EXISTS (SELECT 1 FROM public.payroll_payment_links x WHERE x.bank_transaction_id = bt.id)
  AND NOT EXISTS (SELECT 1 FROM public.outlet_daily_closing_deposits x WHERE x.bank_transaction_id = bt.id)
  AND NOT EXISTS (SELECT 1 FROM public.acquirer_fees x WHERE x.bank_transaction_id = bt.id)
  AND NOT EXISTS (SELECT 1 FROM public.closing_bank_matches x WHERE x.bank_transaction_id = bt.id)
  AND NOT EXISTS (SELECT 1 FROM public.bank_statements x WHERE x.settled_bank_transaction_id = bt.id);
UPDATE public.fiscal_deadlines f SET bank_transaction_id = NULL, updated_at = now()
FROM public._bkp_530_legami_aggiunti b WHERE f.id = b.fiscal_deadline_id AND f.bank_transaction_id = b.bank_transaction_id;
DROP TABLE IF EXISTS public._bkp_530_legami_aggiunti;
COMMIT;

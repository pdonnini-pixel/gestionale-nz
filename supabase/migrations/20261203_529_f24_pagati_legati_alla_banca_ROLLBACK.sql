-- Rollback 529: chiusura notturna come prima e via i legami aggiunti dalla 529.
BEGIN;
CREATE OR REPLACE FUNCTION public.close_paid_fiscal_deadlines()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
DECLARE
  fd RECORD; v_date DATE; v_grp RECORD; v_closed INT := 0; v_is_payroll BOOLEAN;
BEGIN
  PERFORM public.ruoli_operativi_non_qui(); -- migration 380
  PERFORM public.richiedi_profilo_gestionale(); -- migration 364
  FOR fd IN
    SELECT * FROM public.fiscal_deadlines
    WHERE status = 'pending' AND COALESCE(amount,0) > 0 AND due_date IS NOT NULL AND due_date <= current_date
  LOOP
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

-- Si libera il movimento solo se è ancora legato alla stessa scadenza: se nel frattempo
-- il legame è stato sciolto e il movimento riconciliato con altro, non si tocca.
UPDATE public.bank_transactions bt SET is_reconciled = false, reconciled_at = NULL
FROM public._bkp_529_legami_aggiunti b
JOIN public.fiscal_deadlines f ON f.id = b.fiscal_deadline_id AND f.bank_transaction_id = b.bank_transaction_id
WHERE bt.id = b.bank_transaction_id;
UPDATE public.fiscal_deadlines f SET bank_transaction_id = NULL, updated_at = now()
FROM public._bkp_529_legami_aggiunti b WHERE f.id = b.fiscal_deadline_id AND f.bank_transaction_id = b.bank_transaction_id;
DROP TABLE IF EXISTS public._bkp_529_legami_aggiunti;
COMMIT;

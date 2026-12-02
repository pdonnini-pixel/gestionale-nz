-- =============================================================================
-- NZ_ONLY — GRUPPO FB: le sette note chiuse come le chiude il gestionale
-- Applicata su NZ il 02/12/2026 via MCP. Dati NZ-specifici: non si replica.
-- Solo UPDATE e INSERT di collegamento. Backup gia' fatto dalla 516
-- (public._bkp_fb_5828_20261202).
-- =============================================================================
--
-- IL CASO, rilievo dei revisori sulla 516. Quella migration aveva chiuso le sette
-- note di credito assorbite dalla fattura 5828 mettendole a `status = 'pagato'`
-- con `amount_paid` negativo. Funziona, ma **non e' come il gestionale chiude una
-- nota compensata**: `rpc_confirm_riba_distinta_line` (e quindi la 518) la lascia
-- in `nota_credito`, la segna `closed_manually` con il motivo, e scrive il
-- collegamento alla fattura che l'ha assorbita in `payable_credit_note_links`.
-- Due conseguenze della scorciatoia: nessuna traccia di quale fattura ha assorbito
-- quale nota, e sette righe «pagate» con importo negativo in novembre.
--
-- (La Prima Nota non le avrebbe scambiate per pagamenti: `fonteOf` in
-- `src/lib/primaNotaPagamenti.ts` guarda anche il segno, e una riga negativa resta
-- «Nota di credito». Ma la convenzione e' l'altra, e la traccia mancava davvero.)
--
-- COSA FA. Per le sette note (4731, 4767, 5068, 5525, 5542, 5661, 5664):
--   * `status` torna `nota_credito` e `amount_paid`/`amount_remaining` tornano ai
--     valori del backup della 516;
--   * `closed_manually = true` con motivo «Compensata nella fattura 5828» e la
--     data del 30/11/2026, come fa la funzione;
--   * nasce il collegamento verso la **rata 1 della 5828** in
--     `payable_credit_note_links` con `status = 'applied'` e `created_by` NULL,
--     esattamente come nella 518.
--
-- Il debito non cambia di un centesimo: cambia solo come la chiusura e' scritta.
--
-- GUARDIE: si ferma se le note non sono sette, se non valgono -5.979,16, se la
-- rata 1 della 5828 non si trova e se il residuo verso GRUPPO FB cambia.
--
-- Rollback: NZ_ONLY_20261202_521_fb_note_come_le_chiude_il_gestionale_ROLLBACK.sql
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_vat   CONSTANT text := '03612621213';
  v_note  CONSTANT text[] := ARRAY['4731','4767','5068','5525','5542','5661','5664'];
  v_company uuid;  v_fattura uuid;
  v_quante int;  v_somma numeric;  v_res_prima numeric;  v_res_dopo numeric;  v_tocche int;
BEGIN
  SELECT round(sum(p.gross_amount) FILTER (WHERE p.status::text IN
           ('da_pagare','in_scadenza','scaduto','parziale','nota_credito')), 2)
    INTO v_res_prima
    FROM public.payables p WHERE p.supplier_vat = v_vat;

  SELECT p.id, p.company_id INTO v_fattura, v_company
    FROM public.payables p
   WHERE p.supplier_vat = v_vat AND p.invoice_number = '5828' AND p.installment_number = 1
     AND COALESCE(p.status::text, '') <> 'annullato';
  IF v_fattura IS NULL THEN
    RAISE EXCEPTION '521: non trovo la rata 1 della 5828, fermarsi';
  END IF;

  SELECT count(*), round(sum(p.gross_amount), 2) INTO v_quante, v_somma
    FROM public.payables p
   WHERE p.supplier_vat = v_vat AND p.invoice_number = ANY (v_note);
  IF v_quante <> 7 OR v_somma <> -5979.16 THEN
    RAISE EXCEPTION '521: le note sono % per % invece di 7 per -5.979,16, fermarsi', v_quante, v_somma;
  END IF;

  UPDATE public.payables p
     SET status = 'nota_credito',
         amount_paid = b.amount_paid,
         amount_remaining = b.amount_remaining,
         closed_manually = true,
         manual_close_reason = 'Compensata nella fattura 5828',
         payment_date = DATE '2026-11-30',
         updated_at = now()
    FROM public._bkp_fb_5828_20261202 b
   WHERE b.id = p.id
     AND p.supplier_vat = v_vat AND p.invoice_number = ANY (v_note);
  GET DIAGNOSTICS v_tocche = ROW_COUNT;
  IF v_tocche <> 7 THEN
    RAISE EXCEPTION '521: aggiornate % note invece di 7, annullo', v_tocche;
  END IF;

  INSERT INTO public.payable_credit_note_links
    (company_id, payable_id, credit_note_payable_id, amount, status, created_by, applied_at)
  SELECT v_company, v_fattura, p.id, abs(p.gross_amount), 'applied', NULL, now()
    FROM public.payables p
   WHERE p.supplier_vat = v_vat AND p.invoice_number = ANY (v_note)
  ON CONFLICT (payable_id, credit_note_payable_id)
    DO UPDATE SET status = 'applied', amount = EXCLUDED.amount, applied_at = now();

  INSERT INTO public.payable_actions (payable_id, action_type, amount, note, performed_at)
  SELECT p.id, 'abbinamento_nc_riba', abs(p.gross_amount),
         'Nota di credito compensata dentro la fattura 5828 (migration 521 del 02/12/2026)', now()
    FROM public.payables p
   WHERE p.supplier_vat = v_vat AND p.invoice_number = ANY (v_note);

  SELECT round(sum(p.gross_amount) FILTER (WHERE p.status::text IN
           ('da_pagare','in_scadenza','scaduto','parziale','nota_credito')), 2)
    INTO v_res_dopo
    FROM public.payables p WHERE p.supplier_vat = v_vat;
  -- Le note tornano fra gli stati aperti, ma sono chiuse a mano: il residuo
  -- «vero» lo legge chi guarda anche closed_manually, come fa la vista 182.
  IF round(v_res_dopo - v_res_prima, 2) <> -5979.16 THEN
    RAISE EXCEPTION '521: il residuo e'' cambiato di % invece di -5.979,16, annullo',
      round(v_res_dopo - v_res_prima, 2);
  END IF;

  RAISE NOTICE '521: sette note riportate a nota_credito chiusa a mano, con il collegamento alla 5828';
END $$;

COMMIT;

-- =============================================================================
-- VERIFICA
--   SELECT p.invoice_number, p.status, p.closed_manually, p.amount_paid,
--          (SELECT count(*) FROM public.payable_credit_note_links l
--            WHERE l.credit_note_payable_id = p.id AND l.status = 'applied') AS collegamenti
--     FROM public.payables p
--    WHERE p.supplier_vat = '03612621213'
--      AND p.invoice_number IN ('4731','4767','5068','5525','5542','5661','5664');
--   Sette righe `nota_credito`, chiuse a mano, ognuna con un collegamento.
-- =============================================================================

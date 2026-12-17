-- ============================================================================
-- 580 — Distinta a bonifici: ogni riga sa a quale distinta e a quale bonifico
--       appartiene, e un movimento si abbina al pacchetto intero
-- ============================================================================
-- Nata il 17/12/2026 dalla distinta MPS · FI del 16/12/2026 su Zago (Patrizio).
--
-- I FATTI
-- · Lo Storico Distinte raggruppava le righe per GIORNO: la distinta FDM delle 12:35
--   (4 scadenze) e quella FI delle 13:05 (22 fatture) comparivano come una sola.
--   Nessuna colonna diceva a quale distinta appartiene una disposizione.
-- · Le note di credito GGZ stavano dentro la riga di una fattura (15357/01 per
--   972,52 invece di 9.106,26). Patrizio vuole fatture al lordo e note in negativo,
--   uguali nella mail e nel gestionale.
-- · I bonifici a GGZ del 03/11/2026 (12 documenti ciascuno) hanno avuto la causale
--   troncata dalla banca e sono stati abbinati a mano. Patrizio (17/12/2026) approva
--   i bonifici a pacchetti: al massimo 6 documenti, i numeri citati in causale.
--
-- COSA CAMBIA
-- 1. payable_actions: distinta_id (uuid comune alle righe confermate insieme),
--    bonifico_n (numero del bonifico nella distinta), bonifico_causale (testo
--    della causale che il gestionale ha scritto nella mail). Tutte facoltative:
--    le disposizioni di prima restano NULL e lo Storico le legge come prima.
-- 2. fiscal_deadlines: disposizione_distinta_id e disposizione_bonifico_n, per
--    tenere le scadenze fiscali nella loro distinta.
-- 3. try_match_distinta_bank_transaction: se il movimento non trova UNA scadenza
--    in distinta, prova il PACCHETTO: le disposizioni con stessa distinta_id e
--    bonifico_n, sulla stessa banca, nella stessa finestra di date (−3/+20), tutte
--    ancora aperte, la cui somma fa l'importo del movimento (lordo o netto del
--    flusso CBI) entro 0,02. Applica solo se il pacchetto è UNO; a ogni scadenza
--    l'importo della sua disposizione, poi le note di credito collegate in
--    distinta (apply_credit_note_links), come per la scadenza singola.
--    Il ramo della scadenza singola resta identico e viene prima.
--
-- COSA NON FA
-- · nessun dato esistente toccato, nessun backfill: le colonne nascono vuote;
-- · non cambia il ramo singolo né le proposte di quando ci sono più candidati
--   (vengono scritte solo se nemmeno il pacchetto chiude);
-- · tiene le guardie in testa (migration 380 e 364).
--
-- Tenant: NZ e Zago (Made escluso dal 03/11/2026, vedi CLAUDE.md).
-- Rollback: 20261217_580_distinta_a_bonifici_ROLLBACK.sql
-- ============================================================================

BEGIN;

ALTER TABLE public.payable_actions ADD COLUMN IF NOT EXISTS distinta_id uuid;
ALTER TABLE public.payable_actions ADD COLUMN IF NOT EXISTS bonifico_n integer;
ALTER TABLE public.payable_actions ADD COLUMN IF NOT EXISTS bonifico_causale text;
COMMENT ON COLUMN public.payable_actions.distinta_id IS
  'Distinta di appartenenza: stesso uuid per le disposizioni confermate insieme (migration 580). NULL per quelle di prima.';
COMMENT ON COLUMN public.payable_actions.bonifico_n IS
  'Numero del bonifico nella distinta: le disposizioni con stessa distinta_id e bonifico_n si pagano con un solo bonifico (migration 580).';
COMMENT ON COLUMN public.payable_actions.bonifico_causale IS
  'Causale del bonifico scritta dal gestionale nella mail della distinta (migration 580).';

CREATE INDEX IF NOT EXISTS idx_payable_actions_distinta_bonifico
  ON public.payable_actions (distinta_id, bonifico_n)
  WHERE distinta_id IS NOT NULL;
-- Per la ricerca del pacchetto: solo le distinte nella finestra del movimento.
CREATE INDEX IF NOT EXISTS idx_payable_actions_distinta_data
  ON public.payable_actions (performed_at)
  WHERE distinta_id IS NOT NULL;

ALTER TABLE public.fiscal_deadlines ADD COLUMN IF NOT EXISTS disposizione_distinta_id uuid;
ALTER TABLE public.fiscal_deadlines ADD COLUMN IF NOT EXISTS disposizione_bonifico_n integer;
COMMENT ON COLUMN public.fiscal_deadlines.disposizione_distinta_id IS
  'Distinta di appartenenza della disposizione (migration 580).';
COMMENT ON COLUMN public.fiscal_deadlines.disposizione_bonifico_n IS
  'Numero del pagamento nella distinta (migration 580).';

CREATE OR REPLACE FUNCTION public.try_match_distinta_bank_transaction(p_bt_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
DECLARE
  v_bt RECORD; v_mov NUMERIC; v_net NUMERIC; v_n INT := 0; v_ids uuid[];
  v_only RECORD; v_applied NUMERIC; v_remaining NUMERIC; v_nc NUMERIC := 0;
  -- pacchetto (migration 580)
  v_pk_n INT := 0; v_pk_distinta uuid; v_pk_bonifico INT; v_riga RECORD;
  v_tot_applied NUMERIC := 0; v_tot_nc NUMERIC := 0; v_first uuid; v_count INT := 0;
BEGIN
  PERFORM public.ruoli_operativi_non_qui(); -- migration 380
  PERFORM public.richiedi_profilo_gestionale(); -- migration 364
  SELECT * INTO v_bt FROM public.bank_transactions WHERE id = p_bt_id;
  IF v_bt IS NULL OR v_bt.amount >= 0 THEN
    RETURN jsonb_build_object('matched', false, 'reason', 'not_negative_or_missing');
  END IF;
  IF COALESCE(v_bt.is_reconciled, false) THEN
    RETURN jsonb_build_object('matched', false, 'reason', 'already_reconciled');
  END IF;

  v_mov := abs(v_bt.amount);
  v_net := public.bank_movement_net(v_bt.description);

  SELECT count(*), array_agg(p.id) INTO v_n, v_ids
  FROM public.payables p
  WHERE p.company_id = v_bt.company_id
    AND p.bank_transaction_id IS NULL
    AND p.gross_amount > 0
    AND COALESCE(p.is_placeholder, false) = false
    AND p.status IN ('da_pagare', 'in_scadenza', 'scaduto', 'parziale', 'pagato')
    AND public.payable_in_distinta_for_movement(p.id, v_bt.bank_account_id, v_bt.transaction_date)
    AND (
      abs(p.gross_amount - v_mov) <= 0.02
      OR (v_net IS NOT NULL AND abs(p.gross_amount - v_net) <= 0.02)
      OR (v_mov > p.gross_amount
          AND (v_mov - p.gross_amount) <= LEAST(5.00, GREATEST(0.50, p.gross_amount * 0.002)))
      OR EXISTS (
        SELECT 1 FROM public.payable_actions a
        WHERE a.payable_id = p.id AND a.action_type = 'disposizione'
          AND a.amount IS NOT NULL
          AND (abs(a.amount - v_mov) <= 0.02
               OR (v_net IS NOT NULL AND abs(a.amount - v_net) <= 0.02))
      )
    );

  IF v_n <> 1 THEN
    -- ── Pacchetto di un bonifico della distinta (migration 580) ──────────────
    -- Le disposizioni di uno stesso bonifico (distinta_id + bonifico_n), sulla
    -- banca del movimento, nella finestra −3/+20 dalla distinta, tutte aperte e
    -- senza movimento: la loro somma deve fare il movimento al centesimo (0,02).
    SELECT count(*), min(pk.distinta_id::text)::uuid, min(pk.bonifico_n)
      INTO v_pk_n, v_pk_distinta, v_pk_bonifico
    FROM (
      SELECT a.distinta_id, a.bonifico_n, sum(a.amount) AS tot
      FROM public.payable_actions a
      JOIN public.payables p ON p.id = a.payable_id
      WHERE a.action_type = 'disposizione'
        AND a.distinta_id IS NOT NULL
        AND a.bonifico_n IS NOT NULL
        AND a.rimborso_group_id IS NULL
        AND p.company_id = v_bt.company_id
        -- stessa finestra dell'HAVING, prima dell'aggregazione (usa l'indice)
        AND a.performed_at >= (v_bt.transaction_date - 21)
        AND a.performed_at <  (v_bt.transaction_date + 4)
      GROUP BY a.distinta_id, a.bonifico_n
      HAVING count(*) >= 2
        AND bool_and(a.amount IS NOT NULL AND a.amount > 0)
        AND bool_and(p.bank_transaction_id IS NULL
                     AND COALESCE(p.is_placeholder, false) = false
                     AND p.status IN ('da_pagare', 'in_scadenza', 'scaduto', 'parziale'))
        AND bool_and(v_bt.bank_account_id IS NULL OR a.bank_account_id IS NULL
                     OR a.bank_account_id = v_bt.bank_account_id)
        AND v_bt.transaction_date BETWEEN (min(a.performed_at)::date - 3) AND (min(a.performed_at)::date + 20)
    ) pk
    WHERE abs(pk.tot - v_mov) <= 0.02
       OR (v_net IS NOT NULL AND abs(pk.tot - v_net) <= 0.02);

    IF v_pk_n = 1 THEN
      -- Blocca le scadenze del pacchetto e ricontrolla che nessun altro movimento
      -- le abbia prese nel frattempo (sync concorrenti).
      PERFORM 1
      FROM public.payables p
      JOIN public.payable_actions a ON a.payable_id = p.id
      WHERE a.action_type = 'disposizione'
        AND a.distinta_id = v_pk_distinta AND a.bonifico_n = v_pk_bonifico
        AND a.rimborso_group_id IS NULL
        AND p.company_id = v_bt.company_id
      FOR UPDATE OF p;
      IF EXISTS (
        SELECT 1
        FROM public.payables p
        JOIN public.payable_actions a ON a.payable_id = p.id
        WHERE a.action_type = 'disposizione'
          AND a.distinta_id = v_pk_distinta AND a.bonifico_n = v_pk_bonifico
          AND a.rimborso_group_id IS NULL
          AND p.company_id = v_bt.company_id
          AND p.bank_transaction_id IS NOT NULL
      ) THEN
        v_pk_n := 0;
      END IF;
    END IF;

    IF v_pk_n = 1 THEN
      FOR v_riga IN
        SELECT a.payable_id, a.amount
        FROM public.payable_actions a
        JOIN public.payables p ON p.id = a.payable_id
        WHERE a.action_type = 'disposizione'
          AND a.distinta_id = v_pk_distinta AND a.bonifico_n = v_pk_bonifico
          AND a.rimborso_group_id IS NULL
          AND p.company_id = v_bt.company_id
        ORDER BY a.performed_at, a.id
      LOOP
        SELECT * INTO v_only FROM public.payables WHERE id = v_riga.payable_id;
        v_applied := LEAST(v_riga.amount, COALESCE(v_only.amount_remaining,
                                           v_only.gross_amount - COALESCE(v_only.amount_paid, 0),
                                           v_only.gross_amount));
        UPDATE public.payables
        SET amount_paid = COALESCE(amount_paid, 0) + v_applied,
            payment_date = v_bt.transaction_date,
            bank_transaction_id = p_bt_id,
            updated_at = now()
        WHERE id = v_riga.payable_id AND bank_transaction_id IS NULL;

        v_nc := 0;
        SELECT amount_remaining INTO v_remaining FROM public.payables WHERE id = v_riga.payable_id;
        IF v_remaining > 0 THEN
          v_nc := public.apply_credit_note_links(v_riga.payable_id, v_bt.transaction_date);
          IF v_nc > 0 THEN
            UPDATE public.payables
            SET amount_paid = COALESCE(amount_paid, 0) + LEAST(v_nc, v_remaining),
                updated_at = now()
            WHERE id = v_riga.payable_id;
          END IF;
        END IF;

        INSERT INTO public.reconciliation_log (company_id, bank_transaction_id, payable_id,
          match_type, confidence, status, applied_amount, notes)
        VALUES (v_bt.company_id, p_bt_id, v_riga.payable_id, 'auto_exact', 95, 'applied', v_applied,
          'auto (distinta, bonifico ' || v_pk_bonifico || '): pacchetto di scadenze disposte insieme, somma uguale al movimento'
          || CASE WHEN v_nc > 0 THEN ' (+ NC compensate ' || v_nc || ')' ELSE '' END);

        v_first := COALESCE(v_first, v_riga.payable_id);
        v_tot_applied := v_tot_applied + v_applied;
        v_tot_nc := v_tot_nc + COALESCE(v_nc, 0);
        v_count := v_count + 1;
      END LOOP;

      UPDATE public.bank_transactions
      SET is_reconciled = true, reconciled_at = now(), reconciled_invoice_id = v_first
      WHERE id = p_bt_id;

      RETURN jsonb_build_object('matched', true, 'auto', true, 'bonifico', true,
                                'distinta_id', v_pk_distinta, 'bonifico_n', v_pk_bonifico,
                                'payables', v_count, 'applied_amount', v_tot_applied, 'nc_applied', v_tot_nc);
    END IF;

    IF v_n > 1 THEN
      INSERT INTO public.reconciliation_log (company_id, bank_transaction_id, payable_id, match_type, confidence, status, applied_amount, notes)
      SELECT v_bt.company_id, p_bt_id, p.id, 'auto_fuzzy', 70, 'to_confirm', p.gross_amount,
             'proposta (distinta): piu'' scadenze disposte su questa banca in queste date con importo compatibile'
      FROM public.payables p WHERE p.id = ANY(v_ids);
    END IF;
    RETURN jsonb_build_object('matched', false, 'reason',
      CASE WHEN v_n = 0 THEN 'no_candidate_in_distinta' ELSE 'ambiguous_in_distinta' END,
      'proposed', COALESCE(v_n, 0));
  END IF;

  SELECT * INTO v_only FROM public.payables WHERE id = v_ids[1];

  IF v_only.status IN ('pagato', 'parziale') THEN
    UPDATE public.payables SET bank_transaction_id = p_bt_id, updated_at = now() WHERE id = v_only.id;
    UPDATE public.bank_transactions
      SET is_reconciled = true, reconciled_at = now(), reconciled_invoice_id = v_only.id
      WHERE id = p_bt_id;
    INSERT INTO public.reconciliation_log (company_id, bank_transaction_id, payable_id,
      match_type, confidence, status, applied_amount, notes)
    VALUES (v_bt.company_id, p_bt_id, v_only.id, 'auto_exact', 95, 'applied', 0,
      'auto (distinta): scadenza disposta su questa banca in queste date — gia'' pagata, solo aggancio');
    RETURN jsonb_build_object('matched', true, 'auto', true, 'linked_only', true, 'payable_id', v_only.id);
  END IF;

  -- Le commissioni non pagano la fattura: si applica il netto del flusso CBI se c'è.
  v_applied := LEAST(COALESCE(v_net, v_mov), COALESCE(v_only.amount_remaining,
                                     v_only.gross_amount - COALESCE(v_only.amount_paid, 0),
                                     v_only.gross_amount));

  UPDATE public.payables
  SET amount_paid = COALESCE(amount_paid, 0) + v_applied,
      payment_date = v_bt.transaction_date,
      bank_transaction_id = p_bt_id,
      updated_at = now()
  WHERE id = v_only.id;

  -- Residuo dopo il bonifico: le NC collegate in distinta lo chiudono.
  SELECT amount_remaining INTO v_remaining FROM public.payables WHERE id = v_only.id;
  IF v_remaining > 0 THEN
    v_nc := public.apply_credit_note_links(v_only.id, v_bt.transaction_date);
    IF v_nc > 0 THEN
      UPDATE public.payables
      SET amount_paid = COALESCE(amount_paid, 0) + LEAST(v_nc, v_remaining),
          updated_at = now()
      WHERE id = v_only.id;
    END IF;
  END IF;

  UPDATE public.bank_transactions
  SET is_reconciled = true, reconciled_at = now(), reconciled_invoice_id = v_only.id
  WHERE id = p_bt_id;

  INSERT INTO public.reconciliation_log (company_id, bank_transaction_id, payable_id,
    match_type, confidence, status, applied_amount, notes)
  VALUES (v_bt.company_id, p_bt_id, v_only.id, 'auto_exact', 95, 'applied', v_applied,
    'auto (distinta): scadenza disposta su questa banca in queste date, importo compatibile'
    || CASE WHEN v_nc > 0 THEN ' (+ NC compensate ' || v_nc || ')' ELSE '' END);

  RETURN jsonb_build_object('matched', true, 'auto', true, 'payable_id', v_only.id,
                            'applied_amount', v_applied, 'nc_applied', v_nc);
END;
$function$;

COMMIT;

-- =============================================================================
-- NZ_ONLY — GRUPPO FB: i 30,00 aperti sulla 4340 rata 2 sono stati recuperati
-- nell'effetto della 5828 («+ DIFF 30»). Applicata su NZ il 04/12/2026 via MCP.
-- Dati NZ-specifici: non si replica. Solo UPDATE e un INSERT nel registro
-- delle azioni; nessun DELETE. Backup in public._bkp_fb_4340_r2_20261204.
-- =============================================================================
--
-- IL CASO.
--   * 30/09/2026, distinta MPS 137839341: effetto 522,95 «ACC FATT N 4340 MENO NC
--     4336 E 4307». Il conto giusto era 866,57 - 157,66 - 155,96 = 552,95: 30,00 in
--     meno. La rata 2 della 4340 e' rimasta «parziale» con 30,00 aperti.
--   * 12/10/2026, Sabrina (mail «R: RI.BA del 30/09: quattro chiarimenti»): GRUPPO
--     FB si e' accorto di aver addebitato 30,00 in meno e li mette su una RiBa
--     successiva.
--   * 30/11/2026, distinta 139611727 riga 14: effetto 15.921,06 «ACC FATT N.5828
--     MENO NC4731-...-5664 + DIFF 30». La NZ_ONLY_20261202_516 ha riscritto le tre
--     rate della 5828 con i 30,00 dentro (47.763,17 diviso tre).
--
-- Quindi i 30,00 stavano due volte nel debito verso GRUPPO FB: aperti sulla 4340
-- e dentro le rate della 5828. Decisione di Patrizio del 04/12/2026: chiudere la
-- 4340 rata 2.
--
-- COSA FA. La 4340 rata 2 passa a pagata intera (amount_paid 866,57, residuo 0);
-- il trigger porta lo stato a «pagato». Il movimento bancario agganciato resta
-- quello del 30/09. Una riga in payable_actions con il motivo.
--
-- GUARDIE: si ferma se la rata non e' esattamente 866,57 con 836,57 pagati e
-- 30,00 aperti, se la 5828 non ha le tre rate con i 30,00 dentro, e se il residuo
-- verso GRUPPO FB non scende esattamente di 30,00.
--
-- Rollback: NZ_ONLY_20261204_536_fb_4340_trenta_recuperati_nella_5828_ROLLBACK.sql
-- =============================================================================

BEGIN;

CREATE TABLE public._bkp_fb_4340_r2_20261204 AS
SELECT p.* FROM public.payables p
 WHERE p.id = '571d2046-4073-4700-8821-794677692b9a';
ALTER TABLE public._bkp_fb_4340_r2_20261204 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_fb_4340_r2_20261204 FROM anon, authenticated;

DO $$
DECLARE
  v_vat CONSTANT text := '03612621213';
  v_id  CONSTANT uuid := '571d2046-4073-4700-8821-794677692b9a';
  v_ok int;  v_res_prima numeric;  v_res_dopo numeric;  v_5828 numeric;
BEGIN
  SELECT count(*) INTO v_ok FROM public.payables p
   WHERE p.id = v_id AND p.supplier_vat = v_vat AND p.invoice_number = '4340'
     AND p.installment_number = 2 AND round(p.gross_amount, 2) = 866.57
     AND round(p.amount_paid, 2) = 836.57 AND round(p.amount_remaining, 2) = 30.00
     AND p.status::text = 'parziale';
  IF v_ok <> 1 THEN
    RAISE EXCEPTION '536: la 4340 rata 2 non e'' piu'' 866,57 con 30,00 aperti, fermarsi';
  END IF;

  SELECT round(sum(p.gross_amount), 2) INTO v_5828 FROM public.payables p
   WHERE p.supplier_vat = v_vat AND p.invoice_number = '5828'
     AND COALESCE(p.status::text, '') <> 'annullato';
  IF v_5828 <> 47763.17 THEN
    RAISE EXCEPTION '536: la 5828 vale % invece di 47.763,17 (con i 30,00 dentro), fermarsi', v_5828;
  END IF;

  SELECT round(sum(p.amount_remaining), 2) INTO v_res_prima FROM public.payables p
   WHERE p.supplier_vat = v_vat
     AND p.status::text IN ('da_pagare','in_scadenza','scaduto','parziale','nota_credito');

  UPDATE public.payables p
     SET amount_paid = p.gross_amount,
         amount_remaining = 0,
         notes = COALESCE(p.notes || ' | ', '')
                 || '04/12/2026: i 30,00 rimasti aperti sono stati recuperati da GRUPPO FB '
                 || 'nell''effetto RiBa del 30/11/2026 della fattura 5828 («+ DIFF 30», distinta '
                 || '139611727), come annunciato da Sabrina il 12/10/2026. Rata chiusa '
                 || '(decisione di Patrizio del 04/12/2026).',
         updated_at = now()
   WHERE p.id = v_id;

  INSERT INTO public.payable_actions
    (payable_id, action_type, old_status, new_status, amount, note, operator_name, performed_at)
  VALUES
    (v_id, 'chiusura_differenza', 'parziale', 'pagato', 30.00,
     '30,00 recuperati nell''effetto del 30/11/2026 della fattura 5828 («+ DIFF 30»), '
     || 'migration NZ_ONLY_20261204_536', 'Claude Code', now());

  SELECT round(sum(p.amount_remaining), 2) INTO v_res_dopo FROM public.payables p
   WHERE p.supplier_vat = v_vat
     AND p.status::text IN ('da_pagare','in_scadenza','scaduto','parziale','nota_credito');
  IF round(v_res_prima - v_res_dopo, 2) <> 30.00 THEN
    RAISE EXCEPTION '536: il residuo e'' sceso di % invece di 30,00, annullo',
      round(v_res_prima - v_res_dopo, 2);
  END IF;

  RAISE NOTICE '536: 4340 rata 2 chiusa; residuo GRUPPO FB da % a %', v_res_prima, v_res_dopo;
END $$;

COMMIT;

-- =============================================================================
-- VERIFICA
--   SELECT invoice_number, installment_number, gross_amount, amount_paid,
--          amount_remaining, status
--     FROM public.payables WHERE id = '571d2046-4073-4700-8821-794677692b9a';
--   Atteso: 866,57 / 866,57 / 0,00 / pagato.
-- =============================================================================

-- =============================================================================
-- NZ_ONLY — GRUPPO FB: la fattura 5828 in tre rate gia' al netto delle note
-- Applicata su NZ il 02/12/2026 via MCP. Dati NZ-specifici: non si replica.
-- Solo UPDATE, nessun DELETE e nessun INSERT. Backup in
-- public._bkp_fb_5828_20261202.
-- =============================================================================
--
-- IL CASO. Il prospetto GRUPPO FB del 02/12/2026 (via Sabrina) spiega l'effetto da
-- 15.921,06 € del 30/11 della distinta 139611727 («ACC FATT N.5828 MENO
-- NC4731-4767-5068-5525-5542-5661-5664 + DIFF 30»):
--
--   fattura 5828 del 30/09/2026        53.712,33
--   meno sette note di credito         -5.979,16   (4731, 4767, 5068, 5525,
--                                                   5542, 5661, 5664)
--   piu' differenza                        30,00
--   ---------------------------------------------
--   da pagare                          47.763,17   in tre rate:
--                                      15.921,06 al 30/11/2026
--                                      15.921,06 al 31/12/2026
--                                      15.921,05 al 31/01/2027
--
-- Da noi la 5828 e' in tre rate da 17.904,11 € (la fattura piena diviso tre) e le
-- sette note stanno fuori, ancora da compensare. Per rata la differenza e'
-- 1.983,05 €, cioe' un terzo delle note meno un terzo dei 30. Per questo il motore
-- diceva «mancano 3.805,79» sull'effetto: leggeva una rata intera meno le note
-- intere.
--
-- La nota che il prospetto chiama «4734» da noi e' la **4731**: stessa data
-- (30/07/2026) e stesso importo (473,97 €). E' la stessa, il numero e' un refuso.
--
-- COSA FA.
--   * le tre rate della 5828 passano a 15.921,06 / 15.921,06 / 15.921,05 € (netto
--     13.051,85 ciascuna, IVA 2.869,21 / 2.869,21 / 2.869,20), cioe' la fattura
--     gia' al netto delle sette note e con i 30,00 dentro;
--   * le sette note passano a «pagato» con data 30/11/2026: sono compensate dentro
--     la 5828 e non devono essere scalate una seconda volta;
--   * la rata 1, che il cron aveva chiuso in via provvisoria con 17.904,11 €, resta
--     chiusa in via provvisoria con il nuovo importo.
--
-- QUANTO CAMBIA, e perche'. Il totale delle righe vive scende di 5.949,16 € (le
-- note entrano nella fattura, meno i 30,00 di differenza). Il residuo ancora da
-- pagare SALE di 2.013,05 €: 1.983,05 € sono il terzo di note gia' scalato sulla
-- rata di novembre, che il gestionale teneva ancora come credito nostro, e 30,00 €
-- sono la differenza che il fornitore ha aggiunto nel suo prospetto. Questa e'
-- l'unica variazione di sostanza di tutta la giornata, ed e' voluta: il documento
-- del fornitore comanda (decisione di Patrizio del 02/12/2026).
--
-- GUARDIE: si ferma se la 5828 non ha tre rate da 17.904,11 senza movimento
-- bancario e fuori da ogni distinta, se le sette note non sono sette e non valgono
-- -5.979,16, se una nota e' gia' compensata o impegnata, e se il totale o il
-- residuo non cambiano esattamente degli importi qui sopra.
--
-- DOPO: l'effetto si compone con `rpc_confirm_riba_distinta_line` sulla riga 14
-- della distinta 139611727, con la sola rata 1 della 5828.
--
-- Rollback: NZ_ONLY_20261202_516_fb_5828_al_netto_delle_note_ROLLBACK.sql
-- =============================================================================

BEGIN;

CREATE TABLE public._bkp_fb_5828_20261202 AS
SELECT p.* FROM public.payables p WHERE p.supplier_vat = '03612621213';
ALTER TABLE public._bkp_fb_5828_20261202 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_fb_5828_20261202 FROM anon, authenticated;

DO $$
DECLARE
  v_vat   CONSTANT text := '03612621213';
  v_note  CONSTANT text[] := ARRAY['4731','4767','5068','5525','5542','5661','5664'];
  v_tot_prima numeric;  v_tot_dopo numeric;
  v_res_prima numeric;  v_res_dopo numeric;
  v_rate int;  v_quante int;  v_somma_note numeric;  v_tocche int;
BEGIN
  SELECT round(sum(p.gross_amount) FILTER (WHERE COALESCE(p.status::text,'') <> 'annullato'), 2),
         round(sum(p.gross_amount) FILTER (WHERE p.status::text IN
               ('da_pagare','in_scadenza','scaduto','parziale','nota_credito')), 2)
    INTO v_tot_prima, v_res_prima
    FROM public.payables p WHERE p.supplier_vat = v_vat;

  SELECT count(*) INTO v_rate
    FROM public.payables p
   WHERE p.supplier_vat = v_vat AND p.invoice_number = '5828'
     AND COALESCE(p.status::text,'') <> 'annullato'
     AND round(p.gross_amount, 2) = 17904.11
     AND p.bank_transaction_id IS NULL
     AND COALESCE(p.closed_manually, false) = false
     AND NOT EXISTS (SELECT 1 FROM public.riba_distinta_lines rl
                      WHERE p.id = ANY (rl.matched_payable_ids));
  IF v_rate <> 3 THEN
    RAISE EXCEPTION '516: la 5828 ha % rate libere da 17.904,11 invece di 3, fermarsi', v_rate;
  END IF;

  SELECT count(*), round(sum(p.gross_amount), 2) INTO v_quante, v_somma_note
    FROM public.payables p
   WHERE p.supplier_vat = v_vat AND p.invoice_number = ANY (v_note)
     AND p.status::text = 'nota_credito'
     AND p.bank_transaction_id IS NULL
     AND COALESCE(p.closed_manually, false) = false
     AND NOT EXISTS (SELECT 1 FROM public.riba_distinta_lines rl
                      WHERE p.id = ANY (rl.matched_payable_ids));
  IF v_quante <> 7 OR v_somma_note <> -5979.16 THEN
    RAISE EXCEPTION '516: le note libere sono % per % invece di 7 per -5.979,16, fermarsi',
      v_quante, v_somma_note;
  END IF;

  -- le tre rate, gia' al netto delle note e con i 30,00 dentro
  UPDATE public.payables p
     SET gross_amount = CASE WHEN p.installment_number = 3 THEN 15921.05 ELSE 15921.06 END,
         net_amount   = 13051.85,
         vat_amount   = CASE WHEN p.installment_number = 3 THEN 2869.20 ELSE 2869.21 END,
         amount_paid  = CASE WHEN p.amount_paid > 0
                             THEN (CASE WHEN p.installment_number = 3 THEN 15921.05 ELSE 15921.06 END)
                             ELSE p.amount_paid END,
         amount_remaining = CASE WHEN p.amount_paid > 0 THEN 0
                                 ELSE (CASE WHEN p.installment_number = 3 THEN 15921.05 ELSE 15921.06 END) END,
         notes = COALESCE(p.notes || ' | ', '')
                 || '02/12/2026: rata riscritta al netto delle sette note di credito '
                 || '(4731, 4767, 5068, 5525, 5542, 5661, 5664) piu'' 30,00 di differenza, '
                 || 'come il prospetto del fornitore del 02/12 (decisione di Patrizio).',
         updated_at = now()
   WHERE p.supplier_vat = v_vat AND p.invoice_number = '5828'
     AND COALESCE(p.status::text,'') <> 'annullato';
  GET DIAGNOSTICS v_tocche = ROW_COUNT;
  IF v_tocche <> 3 THEN
    RAISE EXCEPTION '516: aggiornate % rate invece di 3, annullo', v_tocche;
  END IF;

  -- le sette note: compensate dentro la 5828
  UPDATE public.payables p
     SET status = 'pagato',
         amount_paid = p.gross_amount,
         amount_remaining = 0,
         payment_date = DATE '2026-11-30',
         notes = COALESCE(p.notes || ' | ', '')
                 || '02/12/2026: compensata dentro la fattura 5828, che il fornitore ha messo '
                 || 'in RiBa gia'' al netto (prospetto del 02/12).',
         updated_at = now()
   WHERE p.supplier_vat = v_vat AND p.invoice_number = ANY (v_note)
     AND p.status::text = 'nota_credito';
  GET DIAGNOSTICS v_tocche = ROW_COUNT;
  IF v_tocche <> 7 THEN
    RAISE EXCEPTION '516: compensate % note invece di 7, annullo', v_tocche;
  END IF;

  SELECT round(sum(p.gross_amount) FILTER (WHERE COALESCE(p.status::text,'') <> 'annullato'), 2),
         round(sum(p.gross_amount) FILTER (WHERE p.status::text IN
               ('da_pagare','in_scadenza','scaduto','parziale','nota_credito')), 2)
    INTO v_tot_dopo, v_res_dopo
    FROM public.payables p WHERE p.supplier_vat = v_vat;

  IF round(v_tot_dopo - v_tot_prima, 2) <> -5949.16 THEN
    RAISE EXCEPTION '516: il totale e'' cambiato di % invece di -5.949,16, annullo',
      round(v_tot_dopo - v_tot_prima, 2);
  END IF;
  IF round(v_res_dopo - v_res_prima, 2) <> 2013.05 THEN
    RAISE EXCEPTION '516: il residuo e'' cambiato di % invece di +2.013,05, annullo',
      round(v_res_dopo - v_res_prima, 2);
  END IF;

  RAISE NOTICE '516: 5828 a 15.921,06 per rata, sette note compensate; residuo da % a %',
    v_res_prima, v_res_dopo;
END $$;

COMMIT;

-- =============================================================================
-- VERIFICA
--   SELECT invoice_number, installment_number, due_date, gross_amount, status
--     FROM public.payables WHERE supplier_vat = '03612621213'
--      AND invoice_number IN ('5828','4731','4767','5068','5525','5542','5661','5664')
--    ORDER BY invoice_number, installment_number;
--   5828: tre rate da 15.921,06 / 15.921,06 / 15.921,05; le sette note «pagato».
--   Residuo verso GRUPPO FB: 106.704,79 prima, 108.717,84 dopo.
-- =============================================================================

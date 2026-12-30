-- NZ_ONLY_20261230_628_canali_amex_mps_sul_conto_giusto.sql — solo NZ.
-- Correzione di configurazione, 30/12/2026. Nessun movimento e nessun abbinamento
-- cambia: si corregge la scheda del canale.
--
-- IL CASO. Cercando perche' gli incassi di un'altra attivita' fossero finiti sulle
-- chiusure di Franciacorta (627) e' saltato fuori che il canale «POS MPS Amex» ha in
-- scheda il conto **BCC** in tutti i negozi che ce l'hanno, mentre gli accrediti Amex
-- di quel POS arrivano da sempre sul conto **MPS**: 1.290 abbinamenti su 1.290.
-- Tutti gli altri canali tornano con il conto della loro scheda (POS MPS 2.292, POS
-- BCC 857, Pay by link 1.382 + 80, POS BCC Amex 195).
--
-- PERCHE' CONTA. La 629 fa controllare al riscontro degli incassi che il movimento sia
-- sul conto del canale: senza questa correzione quel controllo butterebbe via 1.290
-- abbinamenti giusti.
--
-- COSA FA: mette il conto MPS nella scheda dei canali «POS MPS Amex» che hanno il
-- conto BCC, dopo averli salvati. Non tocca nessun altro canale.
--
-- Rollback: NZ_ONLY_20261230_628_canali_amex_mps_sul_conto_giusto_ROLLBACK.sql

BEGIN;

CREATE TABLE IF NOT EXISTS public._bkp_628_canali AS
SELECT c.* FROM public.outlet_payment_channels c
 WHERE c.kind = 'pos_amex' AND c.label = 'POS MPS Amex';
REVOKE ALL ON public._bkp_628_canali FROM PUBLIC, anon, authenticated;
ALTER TABLE public._bkp_628_canali ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE v_mps uuid; v_n int;
BEGIN
  SELECT id INTO v_mps FROM public.bank_accounts
   WHERE bank_name ILIKE 'MPS%' AND is_active AND iban LIKE 'IT%621460' LIMIT 1;
  IF v_mps IS NULL THEN
    RAISE EXCEPTION 'Non trovo il conto MPS attivo: non tocco niente';
  END IF;

  SELECT count(*) INTO v_n FROM public._bkp_628_canali;
  IF v_n = 0 THEN
    RAISE NOTICE '628: nessun canale POS MPS Amex, non c''e'' niente da correggere';
    RETURN;
  END IF;

  UPDATE public.outlet_payment_channels c
     SET bank_account_id = v_mps, updated_at = now()
   WHERE c.kind = 'pos_amex' AND c.label = 'POS MPS Amex'
     AND c.bank_account_id IS DISTINCT FROM v_mps;

  GET DIAGNOSTICS v_n = ROW_COUNT;
  RAISE NOTICE '628: canali POS MPS Amex messi sul conto MPS: %', v_n;
END $$;

COMMIT;

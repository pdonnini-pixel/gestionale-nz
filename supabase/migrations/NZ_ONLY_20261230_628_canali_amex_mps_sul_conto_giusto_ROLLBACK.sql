-- ROLLBACK di NZ_ONLY_20261230_628_canali_amex_mps_sul_conto_giusto.sql — solo NZ.
--
-- Rimette nei canali «POS MPS Amex» il conto che avevano in scheda (BCC). Si ferma se
-- il backup non c'e'. Attenzione: con il controllo della 629 attivo, rimettere il
-- conto sbagliato fa saltare il riscontro degli accrediti Amex di quel POS, perche'
-- arrivano su MPS. Prima di questo rollback va tolta la 629.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public._bkp_628_canali') IS NULL THEN
    RAISE EXCEPTION 'Manca il backup della 628: non si torna indietro alla cieca';
  END IF;
END $$;

UPDATE public.outlet_payment_channels c
   SET bank_account_id = b.bank_account_id, updated_at = now()
  FROM public._bkp_628_canali b
 WHERE c.id = b.id AND c.bank_account_id IS DISTINCT FROM b.bank_account_id;

COMMIT;

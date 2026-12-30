-- 650 (solo NZ, dato) · G&K GROUP 3592 abbinata al suo bonifico
-- Bonifico istantaneo del 25/11/2026 dal conto BCC finale 7334, 8.312,59, «BEN G E K
-- GROUP SRL». La chiude il motore con la regola 649: deve abbinare questa e basta.
BEGIN;

CREATE TABLE IF NOT EXISTS public._bkp_650_gk AS
SELECT 'payables'::text AS tabella, p.id, to_jsonb(p) AS riga FROM public.payables p WHERE p.id = '287b35a0-8a64-4f3c-be5d-a33baa75cdaa'
UNION ALL
SELECT 'bank_transactions', b.id, to_jsonb(b) FROM public.bank_transactions b WHERE b.id = '00a47b34-982a-4424-bf78-63a002124551';
ALTER TABLE public._bkp_650_gk ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_650_gk FROM anon, authenticated;

DO $$
DECLARE v jsonb;
BEGIN
  v := public.rerun_bijective_reconciliation();
  IF (v->>'coppie_abbinate')::int <> 1
     OR NOT EXISTS (SELECT 1 FROM public.payables
                    WHERE id = '287b35a0-8a64-4f3c-be5d-a33baa75cdaa' AND status::text = 'pagato'
                      AND amount_remaining = 0 AND payment_date = '2026-11-25'
                      AND bank_transaction_id = '00a47b34-982a-4424-bf78-63a002124551') THEN
    RAISE EXCEPTION '650: esito inatteso, annullo tutto: %', v;
  END IF;
END $$;

COMMIT;

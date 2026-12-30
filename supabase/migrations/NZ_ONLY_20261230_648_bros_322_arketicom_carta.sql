-- 648 (solo NZ, il fornitore non serve su Zago) · BROS SRL in banca e' «Arketicom».
-- (applicata su NZ come «646», numero poi preso su main: per questo il backup si chiama _bkp_646_bros)
-- Fattura 322 del 12/10/2026, 529,30: la fattura dichiara bonifico (MP05), ma e'
-- stata pagata con la carta di credito BCC *3145 il 05/10/2026 («SP ARKETICOM
-- BITRITTO ITA»), stesso giorno dell'ordine 530 citato in fattura. Arketicom e' il
-- marchio di BROS (stessa P.IVA 08458290726). La chiude il motore delle insegne (615).
BEGIN;

CREATE TABLE IF NOT EXISTS public._bkp_646_bros AS
SELECT 'payables'::text AS tabella, p.id, to_jsonb(p) AS riga FROM public.payables p WHERE p.id = 'd1ac70cc-82f5-4710-8fb3-eff4b411e1bd'
UNION ALL
SELECT 'card_transactions', c.id, to_jsonb(c) FROM public.card_transactions c WHERE c.id = 'e78f58d1-1de7-46ff-93fb-47d2cda4e5a1';
ALTER TABLE public._bkp_646_bros ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_646_bros FROM anon, authenticated;

UPDATE public.suppliers SET insegne = ARRAY['Arketicom']
WHERE partita_iva = '08458290726' AND insegne IS NULL;

DO $$
DECLARE v jsonb;
BEGIN
  v := public.rerun_insegne_reconciliation();
  IF (v->>'chiuse')::int <> 1 OR (v->>'errori')::int <> 0
     OR NOT EXISTS (SELECT 1 FROM public.payables p JOIN public.card_transactions c ON c.payable_id = p.id
                    WHERE p.id = 'd1ac70cc-82f5-4710-8fb3-eff4b411e1bd' AND p.status::text = 'pagato'
                      AND p.payment_date = '2026-10-05' AND c.id = 'e78f58d1-1de7-46ff-93fb-47d2cda4e5a1') THEN
    RAISE EXCEPTION '648: esito inatteso, annullo tutto: %', v;
  END IF;
END $$;

COMMIT;

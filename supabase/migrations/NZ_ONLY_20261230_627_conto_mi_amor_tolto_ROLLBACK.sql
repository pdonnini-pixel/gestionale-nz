-- ROLLBACK della NZ_ONLY_20261230_627 — rimette il conto che non e' di New Zago.
--
-- Da eseguire solo se Patrizio dice che quel conto va riportato dentro. Rimette
-- tutto dalle tabelle di backup, nell'ordine inverso, e toglie l'IBAN dagli esclusi
-- (senza quel passo il conto tornerebbe dentro ma il prossimo scarico lo scarterebbe
-- di nuovo, lasciando il gestionale in uno stato peggiore di prima).
--
-- Le tabelle _bkp_627_* NON si cancellano qui: restano come traccia. Se servisse
-- toglierle, farlo con una migration a parte e con la conferma di Patrizio.
--
-- Solo NZ.

BEGIN;

INSERT INTO public.bank_accounts SELECT * FROM public._bkp_627_conto
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.acube_accounts SELECT * FROM public._bkp_627_acube
ON CONFLICT (uuid) DO NOTHING;

INSERT INTO public.bank_transactions SELECT * FROM public._bkp_627_movimenti
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.reconciliation_log SELECT * FROM public._bkp_627_log
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.closing_bank_matches SELECT * FROM public._bkp_627_abbinamenti
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.bank_document_questions SELECT * FROM public._bkp_627_domande
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.bank_document_messages SELECT * FROM public._bkp_627_messaggi
ON CONFLICT (id) DO NOTHING;

-- Senza questo il prossimo scarico lo scarta di nuovo (trigger della 581).
DELETE FROM public.bank_conti_esclusi e
 USING public._bkp_627_conto b
 WHERE e.company_id = b.company_id AND e.iban = b.iban;

-- Verifica
DO $$
DECLARE v_n int;
BEGIN
  SELECT count(*) INTO v_n FROM public.bank_accounts ba
    JOIN public._bkp_627_conto b ON b.id = ba.id;
  IF v_n <> 1 THEN RAISE EXCEPTION 'Il conto non e'' tornato: trovati %', v_n; END IF;
  SELECT count(*) INTO v_n FROM public.bank_transactions t
    JOIN public._bkp_627_movimenti b ON b.id = t.id;
  IF v_n <> 131 THEN RAISE EXCEPTION 'Movimenti tornati: % invece di 131', v_n; END IF;
END $$;

COMMIT;

-- ROLLBACK della NZ_ONLY_20261230_627 — rimette il conto che non e' di New Zago.
--
-- Da eseguire solo se Patrizio dice che quel conto va riportato dentro. Rimette tutto
-- dalle tabelle di backup, nell'ordine inverso.
--
-- ORDINE DEI PASSI, due trappole da cui questo file e' dovuto passare:
--   1. l'IBAN va tolto dagli esclusi PRIMA di reinserire il conto: finche' e' li', il
--      trigger della 581 scarta in silenzio (`RETURN NULL`) le righe di bank_accounts e
--      acube_accounts, i movimenti puntano a un conto che non c'e' e la transazione si
--      annulla senza rimettere niente (rilievo dei revisori, 30/12/2026);
--   2. il conto va dichiarato «riconosciuto» fra quelli in attesa prima dell'INSERT,
--      altrimenti lo ferma il trigger della 633 (un conto A-Cube mai visto non entra).
--
-- Le tabelle _bkp_627_* NON si cancellano qui: restano come traccia. Se servisse
-- toglierle, con una migration a parte e la conferma di Patrizio.
--
-- ATTENZIONE: reinserire i movimenti fa scattare `trg_auto_reconcile_on_bank_tx`, che
-- potrebbe agganciare scadenze di New Zago a movimenti che non sono suoi. Dopo il
-- rollback, controllare payables e reconciliation_log su quei movimenti.
--
-- Solo NZ.

BEGIN;

-- 1. Fuori dagli esclusi, altrimenti il trigger della 581 scarta tutto in silenzio.
DELETE FROM public.bank_conti_esclusi e
 USING public._bkp_627_conto b
 WHERE e.company_id = b.company_id AND e.iban = b.iban;

-- 2. Dichiarato «riconosciuto», altrimenti lo ferma il trigger della 633.
INSERT INTO public.bank_conti_da_riconoscere
  (company_id, iban, acube_uuid, provider_name, account_name, stato, deciso_il)
SELECT b.company_id, b.iban, b.acube_account_uuid, b.bank_name, b.account_name,
       'riconosciuto', now()
  FROM public._bkp_627_conto b
ON CONFLICT (company_id, iban) DO UPDATE SET stato = 'riconosciuto', deciso_il = now();

-- 3. Il conto e la sua riga A-Cube.
INSERT INTO public.bank_accounts SELECT * FROM public._bkp_627_conto
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.acube_accounts SELECT * FROM public._bkp_627_acube
ON CONFLICT (uuid) DO NOTHING;

-- 4. I movimenti e quello che ci stava attaccato.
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

-- 5. Verifica: se qualcosa non e' tornato, la transazione si annulla.
DO $$
DECLARE v_n int;
BEGIN
  SELECT count(*) INTO v_n FROM public.bank_accounts ba
    JOIN public._bkp_627_conto b ON b.id = ba.id;
  IF v_n <> 1 THEN RAISE EXCEPTION 'Il conto non e'' tornato: trovati %', v_n; END IF;
  SELECT count(*) INTO v_n FROM public.bank_transactions t
    JOIN public._bkp_627_movimenti b ON b.id = t.id;
  IF v_n <> 131 THEN RAISE EXCEPTION 'Movimenti tornati: % invece di 131', v_n; END IF;
  SELECT count(*) INTO v_n FROM public.closing_bank_matches x
    JOIN public._bkp_627_abbinamenti b ON b.id = x.id;
  IF v_n <> 55 THEN RAISE EXCEPTION 'Abbinamenti tornati: % invece di 55', v_n; END IF;
END $$;

COMMIT;

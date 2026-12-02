-- =============================================================================
-- Comporre un effetto: il controllo «a ricevuta bancaria» vale per le fatture,
-- non per le note di credito. Applicata su NZ e Zago il 02/12/2026.
-- =============================================================================
--
-- IL CASO, trovato il 02/12/2026 componendo i cinque effetti rimasti della
-- distinta 139611727. `rpc_confirm_riba_distinta_line` rifiutava la composizione
-- con «NON_RIBA: una o piu' scadenze non sono a ricevuta bancaria», e la scadenza
-- incriminata era sempre una **nota di credito**.
--
-- Il perche': `fn_payable_is_riba` legge `payables.payment_method` della riga e
-- solo se e' NULL guarda il fornitore. Le note di credito arrivano quasi sempre
-- con `payment_method = 'bonifico_ordinario'` scritto sulla riga, anche quando il
-- fornitore paga a RiBa e anche quando la nota porta il codice MP12, che e'
-- proprio la ricevuta bancaria. Misura del 02/12 sulle note citate dagli effetti
-- del 30/11: 11 righe su 12 risultavano «non RiBa» (MIAN 151 e 171, S.B.A. 142NC,
-- TANESINI 5/326, SHINE 151/26; l'unica a posto era SHINE 152/26).
--
-- Una nota di credito pero' non si **paga**: si **scala** dentro l'effetto. Che
-- metodo di pagamento porti scritto non cambia niente, e pretendere che sia a
-- ricevuta bancaria impediva di comporre l'effetto a chiunque, anche dalla pagina.
--
-- COSA CAMBIA. Nel conteggio delle scadenze non-RiBa entrano solo le righe
-- positive, cioe' le fatture. Una riga sola cambia nel corpo della funzione:
--
--   count(*) FILTER (WHERE NOT public.fn_payable_is_riba(id)),
--   diventa
--   count(*) FILTER (WHERE gross_amount > 0 AND NOT public.fn_payable_is_riba(id)),
--
-- Tutto il resto della funzione resta identico, guardia della migration 380
-- compresa: l'innesto si fa sul testo vivo con `pg_get_functiondef` + `replace`,
-- si verifica che la riga nuova ci sia e che quella vecchia non ci sia piu', e poi
-- si esegue. Se il testo non contiene la riga attesa, la migration si ferma.
--
-- NON CAMBIA: chi puo' comporre (serve sempre contabile o super_advisor), la
-- quadratura al centesimo, il controllo che il fornitore sia uno solo e che ci sia
-- almeno una fattura. Le fatture restano controllate come prima.
--
-- Rollback: 20261202_519_effetto_nota_credito_non_e_un_pagamento_ROLLBACK.sql
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_vecchio CONSTANT text := 'count(*) FILTER (WHERE NOT public.fn_payable_is_riba(id)),';
  v_nuovo   CONSTANT text := 'count(*) FILTER (WHERE gross_amount > 0 AND NOT public.fn_payable_is_riba(id)),';
  v_def text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'rpc_confirm_riba_distinta_line';
  IF v_def IS NULL THEN
    RAISE EXCEPTION '519: rpc_confirm_riba_distinta_line non trovata, fermarsi';
  END IF;
  IF position(v_vecchio IN v_def) = 0 THEN
    IF position(v_nuovo IN v_def) > 0 THEN
      RAISE NOTICE '519: gia'' applicata, non faccio niente';
      RETURN;
    END IF;
    RAISE EXCEPTION '519: nel corpo della funzione non c''e'' la riga attesa, fermarsi e guardarla';
  END IF;

  v_def := replace(v_def, v_vecchio, v_nuovo);
  IF position(v_nuovo IN v_def) = 0 OR position(v_vecchio IN v_def) > 0 THEN
    RAISE EXCEPTION '519: la sostituzione non ha funzionato, fermarsi';
  END IF;
  IF position('ruoli_operativi_non_qui' IN v_def) = 0 THEN
    RAISE EXCEPTION '519: la guardia della migration 380 e'' sparita dal corpo, fermarsi';
  END IF;

  EXECUTE v_def;
  RAISE NOTICE '519: innestato, le note di credito non passano piu'' dal controllo RiBa';
END $$;

COMMIT;

-- =============================================================================
-- VERIFICA (su NZ e su Zago, le impronte devono essere uguali)
--   SELECT md5(prosrc) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
--    WHERE n.nspname = 'public' AND p.proname = 'rpc_confirm_riba_distinta_line';
-- =============================================================================

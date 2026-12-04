-- =============================================================================
-- La nota di credito tiene il piano rate scritto nel documento, e il suo metodo
-- Applicata su NZ e Zago il 04/12/2026.
-- =============================================================================
--
-- NUMERO DEL FILE E NUMERO APPLICATO. Questo file si chiama 537, ma sui tenant la
-- migration risulta registrata come **20261204_527**: quando l'ho applicata l'ultimo
-- numero su main era il 526, e nel frattempo sono entrate altre PR che hanno preso
-- 527, 528 e 529. Il testo SQL non cambia, quindi i database restano come sono: si
-- rinumera solo il file, per non avere due migration diverse con lo stesso numero
-- (rilievo del revisore del database, 04/12/2026). Dove il testo dentro la funzione
-- e dentro le note delle scadenze dice «migration 527», resta cosi': e' quello che
-- e' stato scritto davvero sui dati.
--
--
-- IL CASO. Patrizio, 04/12/2026, con l'anteprima della nota TANESINI 5/326 sotto
-- gli occhi: la fattura elettronica dichiara **due rate da 21,96 €**, al 30/11 e
-- al 31/12. Nel gestionale quella nota era una riga sola da 43,92 € al 30/11, e
-- per comporre l'effetto della distinta del 30/11 abbiamo dovuto dividerla a mano
-- (NZ_ONLY 515), ricavando il piano dallo scadenzario del fornitore. Il documento
-- lo diceva gia': non andava chiesto a nessuno.
--
-- DOV'ERA. In `sync_acube_sdi_passive_to_payable`, il trigger che crea le
-- scadenze dalle fatture che arrivano dallo SDI. Le rate le legge gia' lui, poche
-- righe sopra (`fn_parse_invoice_payments`), in `v_dues`, `v_amts`, `v_mets`. Ma
-- il ramo delle note di credito (TD04 e TD08) le ignorava e scriveva sempre:
--
--   * **una riga sola**, con il totale, anche quando il documento dichiara due o
--     tre rate;
--   * **la sola prima scadenza** (`v_dues[1]`), buttando le altre;
--   * **`payment_method` fisso a 'bonifico_ordinario'**, anche quando il codice
--     SDI e' MP12, cioe' ricevuta bancaria: il codice veniva copiato in
--     `payment_method_code` e il metodo diceva un'altra cosa.
--
-- Quest'ultimo punto e' lo stesso difetto che il 02/12 aveva impedito di comporre
-- gli effetti della distinta (migration 519): una nota «non a ricevuta bancaria»
-- non poteva entrare in un effetto. La 519 ha tolto il controllo dalle note,
-- perche' una nota non si paga ma si scala; questa migration toglie la causa.
--
-- MISURA del 04/12 su NZ, note di credito ricevute negli ultimi 12 mesi: 113 in
-- tutto, di cui **5 dichiarano piu' di una rata** nel documento (tutte TANESINI,
-- che il piano lo scrive sempre) e **26 portano il codice MP12** pur risultando
-- «bonifico ordinario». Per le note di MIAN, S.B.A. e SHINE che abbiamo diviso a
-- mano in questi giorni il documento invece **tace davvero**: li' lo scadenzario
-- del fornitore resta l'unica fonte, e quelle correzioni restano valide.
--
-- COSA CAMBIA. Il ramo delle note di credito diventa come quello delle fatture:
--
--   * se il documento dichiara **due o piu' rate** che sommano al totale (con la
--     stessa tolleranza usata per le fatture, un millesimo e almeno 5 centesimi),
--     nasce **una scadenza per rata**, con la sua data e il suo importo negativo;
--     l'ultima rata assorbe i centesimi, cosi' la somma e' esatta;
--   * altrimenti resta **una riga sola**, come prima;
--   * in tutti e due i casi il metodo e' quello **dichiarato nel documento**
--     (`fn_sdi_mp_to_payment_method`, con il metodo del fornitore come ripiego, la
--     stessa chiamata che usano le fatture), non piu' «bonifico» d'ufficio.
--
-- NON CAMBIA: le note gia' importate (le sistema la 538), il segno negativo, lo
-- stato `nota_credito`, l'aggancio alla fattura elettronica e l'`acube_uuid`, che
-- resta solo sulla prima rata come per le fatture.
--
-- COME: innesto sul testo vivo (`pg_get_functiondef` + sostituzione del solo ramo
-- delle note), con verifica che il pezzo vecchio ci fosse e non ci sia piu'. Se il
-- corpo non e' quello atteso la migration si ferma senza toccare niente.
--
-- Rollback: 20261204_537_nota_credito_tiene_le_sue_rate_ROLLBACK.sql
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_def  text;
  v_vecchio_segno CONSTANT text := '''bonifico_ordinario''::payment_method, coalesce(v_mets[1], null)';
  v_nuovo CONSTANT text :=
'if v_is_nc then
    -- 527: la nota di credito tiene il piano rate scritto nel documento e il
    -- metodo dichiarato. Prima nasceva sempre a rata unica con «bonifico
    -- ordinario», anche con MP12: il fornitore la scala a pezzi e le rate non
    -- c''erano.
    if coalesce(n,0) >= 2
       and abs(sum_rate - abs(coalesce(NEW.total_amount,0)))
           <= greatest(0.05, abs(coalesce(NEW.total_amount,0)) * 0.001) then
      v_amts[n] := round(abs(coalesce(NEW.total_amount,0))
                         - (select coalesce(sum(a),0) from unnest(v_amts[1:n-1]) a), 2);
      for i in 1..n loop
        insert into public.payables (id, company_id, supplier_id, invoice_number, invoice_date, due_date, original_due_date,
          gross_amount, status, payment_method, payment_method_code, payment_method_label, electronic_invoice_id, acube_uuid, supplier_name, supplier_vat, installment_number, installment_total, created_at)
        values (gen_random_uuid(), v_company_id, v_supplier_id, NEW.invoice_number, NEW.invoice_date,
          v_dues[i], v_dues[i],
          -abs(v_amts[i]), ''nota_credito''::payable_status,
          coalesce(public.fn_sdi_mp_to_payment_method(coalesce(v_mets[i], v_mets[1]), v_smethod), ''bonifico_ordinario''::payment_method),
          coalesce(v_mets[i], v_mets[1]), public.fn_sdi_mp_label(coalesce(v_mets[i], v_mets[1])),
          v_electronic_invoice_id, case when i = 1 then NEW.acube_uuid else null end, v_name, NEW.sender_vat, i, n, now())
        on conflict do nothing;
      end loop;
    else
      insert into public.payables (id, company_id, supplier_id, invoice_number, invoice_date, due_date, original_due_date,
        gross_amount, status, payment_method, payment_method_code, payment_method_label, electronic_invoice_id, acube_uuid, supplier_name, supplier_vat, installment_number, installment_total, created_at)
      values (gen_random_uuid(), v_company_id, v_supplier_id, NEW.invoice_number, NEW.invoice_date,
        coalesce(v_dues[1], v_due_fallback), coalesce(v_dues[1], v_due_fallback),
        -abs(NEW.total_amount), ''nota_credito''::payable_status,
        coalesce(public.fn_sdi_mp_to_payment_method(v_mets[1], v_smethod), ''bonifico_ordinario''::payment_method),
        coalesce(v_mets[1], null), public.fn_sdi_mp_label(v_mets[1]),
        v_electronic_invoice_id, NEW.acube_uuid, v_name, NEW.sender_vat, 1, 1, now())
      on conflict do nothing;
    end if;
    return NEW;
  end if;';
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def
    FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
   WHERE ns.nspname = 'public' AND p.proname = 'sync_acube_sdi_passive_to_payable';
  IF v_def IS NULL THEN
    RAISE EXCEPTION '527: sync_acube_sdi_passive_to_payable non trovata, fermarsi';
  END IF;

  IF position(v_vecchio_segno IN v_def) = 0 THEN
    IF position('-- 527: la nota di credito tiene il piano rate' IN v_def) > 0 THEN
      RAISE NOTICE '527: gia'' applicata, non faccio niente';
      RETURN;
    END IF;
    RAISE EXCEPTION '527: il ramo delle note di credito non e'' quello atteso, fermarsi e guardarlo';
  END IF;

  -- un solo ramo, dal suo inizio al primo end if che lo chiude
  v_def := regexp_replace(v_def, 'if v_is_nc then.*?end if;', v_nuovo);

  IF position(v_vecchio_segno IN v_def) > 0 THEN
    RAISE EXCEPTION '527: il pezzo vecchio e'' ancora li'', fermarsi';
  END IF;
  IF position('-- 527: la nota di credito tiene il piano rate' IN v_def) = 0 THEN
    RAISE EXCEPTION '527: la sostituzione non ha funzionato, fermarsi';
  END IF;
  -- il resto del corpo deve essere rimasto: tre ancore che non c'entrano col ramo
  IF position('fn_supplier_installment_schedule' IN v_def) = 0
     OR position('Termini letti dalla fattura' IN v_def) = 0
     OR position('fn_parse_invoice_payments' IN v_def) = 0 THEN
    RAISE EXCEPTION '527: la sostituzione ha mangiato altro codice, fermarsi';
  END IF;

  EXECUTE v_def;
  RAISE NOTICE '527: innestato, le note di credito tengono le loro rate e il loro metodo';
END $$;

COMMIT;

-- =============================================================================
-- VERIFICA (su NZ e su Zago: le impronte devono essere uguali)
--   SELECT md5(prosrc) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
--    WHERE n.nspname = 'public' AND p.proname = 'sync_acube_sdi_passive_to_payable';
-- =============================================================================

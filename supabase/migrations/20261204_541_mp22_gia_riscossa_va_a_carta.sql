-- 20261204_541 — MP22 «Trattenuta su somme già riscosse»: la fattura è già pagata, con la carta
--
-- PERCHE' (Patrizio, 04/12/2026): la fattura F 2427/H 2026 di Quattro Stelle S.r.l. - Fashion
-- Hotel (130,50 €, pernottamento a Valmontone del 21-22/10/2026) dichiara MP22. Vuol dire che
-- l'hotel ha già incassato la somma: la fattura documenta una spesa pagata al banco, l'IBAN in
-- fondo lo stampa il programma dell'hotel. Patrizio: «carta aziendale».
-- Il gestionale invece traduceva MP22 in 'compensazione' (che per noi è la compensazione con una
-- nota di credito) e la contava fra i canali «dichiarati» da non toccare: la scadenza nasceva da
-- pagare a 30 giorni fine mese e il 04/12 risultava scaduta, anche se la categoria Viaggi e
-- trasferte dice carta.
--
-- COSA CAMBIA
-- (A) fn_sdi_mp_to_payment_method: MP22 → famiglia 'carta' (carta_credito, o la carta del
--     fornitore se è di debito), come MP08.
-- (B) fn_payable_auto_debit: MP22 vale come MP08 → la scadenza è addebito automatico su carta,
--     data al 20 del mese dopo la fattura, e si chiude come le altre spese con carta (estratto
--     della carta). Il codice MP22 resta sulla scadenza come traccia del documento.
-- (C) Dati: le scadenze MP22 ancora aperte, senza pagamenti, si riscrivono con la regola nuova.
--     Al 04/12/2026: NZ 1 (la F 2427/H 2026), Zago 0.
--     Backup della riga NZ prima della modifica:
--       payables a6e0daa9-02cb-4d4b-b4dc-f7c093fa0555: payment_method 'compensazione',
--       is_auto_debit false, due_date 2026-11-30 (= original_due_date), status 'da_pagare', amount_paid 0,
--       notes 'Auto-generata da piano fornitore (fattura senza termini di pagamento)'.
--     Il rollback rimette questi valori riconoscendo le righe dalla nota aggiunta (niente id fissi).
--
-- NB: nel ramo carta il payment_method_code non viene più forzato a 'MP08': resta quello del
--     documento (MP08 o MP22) e si scrive solo se è vuoto.

BEGIN;

CREATE OR REPLACE FUNCTION public.fn_sdi_mp_to_payment_method(p_mp text, p_supplier_default text DEFAULT NULL::text)
 RETURNS payment_method
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_mp  text := upper(trim(coalesce(p_mp, '')));
  v_def text := lower(trim(coalesce(p_supplier_default, '')));
  v_def_enum public.payment_method;
  v_fam text;
BEGIN
  BEGIN
    v_def_enum := nullif(v_def, '')::public.payment_method;
  EXCEPTION WHEN others THEN
    v_def_enum := NULL;
  END;
  IF v_def_enum IS NULL THEN v_def_enum := 'bonifico_ordinario'::public.payment_method; END IF;

  v_fam := CASE v_mp
    WHEN 'MP01' THEN 'contanti'
    WHEN 'MP02' THEN 'assegno'
    WHEN 'MP03' THEN 'assegno'
    WHEN 'MP04' THEN 'contanti'
    WHEN 'MP05' THEN 'bonifico'
    WHEN 'MP06' THEN 'altro'
    WHEN 'MP07' THEN 'bollettino_postale'
    WHEN 'MP08' THEN 'carta'
    WHEN 'MP09' THEN 'rid'
    WHEN 'MP10' THEN 'rid'
    WHEN 'MP11' THEN 'rid'
    WHEN 'MP12' THEN 'riba'
    WHEN 'MP13' THEN 'mav'
    WHEN 'MP14' THEN 'altro'
    WHEN 'MP15' THEN 'altro'
    WHEN 'MP16' THEN 'sdd'
    WHEN 'MP17' THEN 'bollettino_postale'
    WHEN 'MP18' THEN 'bollettino_postale'
    WHEN 'MP19' THEN 'sdd'
    WHEN 'MP20' THEN 'sdd'
    WHEN 'MP21' THEN 'sdd_b2b'
    -- 541: somma già riscossa dal fornitore (hotel, ristoranti): pagata al banco con la carta
    WHEN 'MP22' THEN 'carta'
    WHEN 'MP23' THEN 'altro'
    ELSE NULL END;

  IF v_fam IS NULL THEN RETURN v_def_enum; END IF;

  IF v_fam = 'bonifico' AND v_def LIKE 'bonifico%' THEN RETURN v_def_enum; END IF;
  IF v_fam = 'riba'     AND v_def LIKE 'riba\_%'   THEN RETURN v_def_enum; END IF;
  IF v_fam = 'carta'    AND v_def IN ('carta_credito', 'carta_debito') THEN RETURN v_def_enum; END IF;
  IF v_fam IN ('sdd', 'rid', 'sdd_b2b') AND v_def IN ('rid', 'sdd_core', 'sdd_b2b') THEN RETURN v_def_enum; END IF;

  RETURN (CASE v_fam
    WHEN 'bonifico' THEN 'bonifico_ordinario'
    WHEN 'riba'     THEN 'riba_30'
    WHEN 'carta'    THEN 'carta_credito'
    WHEN 'sdd'      THEN 'sdd_core'
    ELSE v_fam END)::public.payment_method;
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_payable_auto_debit()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
DECLARE
  v_xml_mp    text := NULL;
  v_mp        text;
  v_scontrino boolean := false;
  v_is_mp08   boolean;
  v_is_mp01   boolean;
  v_gia_sdd   boolean;
  v_altro     boolean;
  v_should    boolean;
  v_cat       boolean;
  v_sup       boolean;
  v_regole    boolean;
BEGIN
  -- Nota: in Postgres il conteggio di ripetizione di un regex POSIX arriva a 255,
  -- {0,400} fa fallire l'espressione a runtime. Qui si resta sotto la soglia.
  IF NEW.electronic_invoice_id IS NOT NULL AND COALESCE(NEW.installment_total, 1) <= 1 THEN
    SELECT
      COALESCE(substring(e.xml_content from '"modalita_pagamento":\s*"(MP[0-9]{2})"'),
               substring(e.xml_content from '<ModalitaPagamento>(MP[0-9]{2})<')),
      COALESCE(e.xml_content ~* '("causale":\s*\[[^\]]{0,250}(scontrino|ricevuta fiscale)|<Causale>[^<]{0,250}(scontrino|ricevuta fiscale))', false)
    INTO v_xml_mp, v_scontrino
    FROM public.electronic_invoices e
    WHERE e.id = NEW.electronic_invoice_id;
  END IF;

  v_mp := COALESCE(NEW.payment_method_code, v_xml_mp);

  -- 541: MP22 (trattenuta su somme già riscosse) vale come MP08: pagata al banco con la carta.
  v_is_mp08 := COALESCE(NEW.payment_method_code IN ('MP08', 'MP22'), false)
               OR COALESCE(v_xml_mp IN ('MP08', 'MP22'), false);
  v_is_mp01 := COALESCE(NEW.payment_method_code = 'MP01', false) OR COALESCE(v_xml_mp = 'MP01', false)
               OR COALESCE(v_scontrino, false);

  -- Addebito diretto: esce dal conto da solo, per mandato, alla SUA data.
  -- Lista dei codici SDI verificata: MP09 RID, MP10 RID utenze, MP11 RID veloce,
  -- MP16 domiciliazione bancaria, MP17 domiciliazione postale, MP19 SEPA Direct Debit,
  -- MP20 SDD CORE, MP21 SDD B2B. La RiBa è MP12 e resta fuori: ha il suo meccanismo.
  v_gia_sdd := COALESCE(v_mp IN ('MP09','MP10','MP11','MP16','MP17','MP19','MP20','MP21'), false)
               OR COALESCE(NEW.payment_method::text IN ('rid','sdd_core','sdd_b2b'), false)
               OR COALESCE(NEW.payment_method::text LIKE 'riba\_%', false);

  -- Qualunque altro canale scritto in fattura (bonifico, assegno, Ri.Ba., MAV, bollettino):
  -- lo ha deciso il fornitore, non lo scavalca né la categoria né l'anagrafica.
  v_altro := v_mp IS NOT NULL AND v_mp NOT IN ('MP08', 'MP22', 'MP01')
             AND NOT v_is_mp08 AND NOT v_is_mp01;

  IF v_is_mp01 AND NOT v_is_mp08
     AND COALESCE(NEW.is_forecast, false) = false
     AND COALESCE(NEW.gross_amount, 0) > 0
     AND COALESCE(NEW.payment_method::text, '') <> 'contanti'
     AND COALESCE(NEW.status::text, 'da_pagare') NOT IN ('annullato','nota_credito','pagato','parziale','sospeso','bloccato')
  THEN
    NEW.payment_method := 'contanti'::payment_method;
    IF v_xml_mp = 'MP01' AND NEW.payment_method_code IS NULL THEN
      NEW.payment_method_code := 'MP01';
    END IF;
    RETURN NEW;
  END IF;

  -- Un addebito diretto si marca come automatico: esce dalla lista dei bonifici da
  -- disporre e dal totale da pagare. La scadenza resta la sua. La RiBa ha il suo
  -- meccanismo (migr. 146), quindi qui si marcano solo rid e SDD.
  IF v_gia_sdd AND NOT v_is_mp08
     AND COALESCE(NEW.payment_method::text, '') NOT LIKE 'riba\_%'
     AND COALESCE(NEW.is_forecast, false) = false
     AND COALESCE(NEW.gross_amount, 0) > 0
     AND COALESCE(NEW.amount_paid, 0) = 0
     AND COALESCE(NEW.status::text, 'da_pagare') NOT IN ('annullato','nota_credito','pagato','parziale','sospeso','bloccato')
  THEN
    -- La fattura è la fonte, la colonna è una copia (R18).
    IF NEW.payment_method_code IS NULL AND v_xml_mp IS NOT NULL THEN
      NEW.payment_method_code := v_xml_mp;
    END IF;
    IF COALESCE(NEW.payment_method::text, '') IN ('', 'bonifico_ordinario', 'bonifico_sepa', 'altro') THEN
      NEW.payment_method := CASE v_mp
                              WHEN 'MP20' THEN 'sdd_core'::payment_method
                              WHEN 'MP21' THEN 'sdd_b2b'::payment_method
                              ELSE 'rid'::payment_method
                            END;
    END IF;
    NEW.is_auto_debit := true;
    RETURN NEW;
  END IF;

  v_should := v_is_mp08;

  -- Migration 362: categoria e anagrafica sono valori di ripiego, non una scelta umana.
  -- Valgono quando la scadenza nasce, o quando cambiano categoria o fornitore.
  -- Una modifica successiva fatta a mano (per esempio da carta a bonifico, dalla
  -- matita dello Scadenzario) non viene più riscritta a ogni salvataggio.
  v_regole := TG_OP = 'INSERT'
              OR NEW.cost_category_id IS DISTINCT FROM OLD.cost_category_id
              OR NEW.supplier_id IS DISTINCT FROM OLD.supplier_id;

  -- La categoria e l'anagrafica fornitore decidono solo dove il canale non è già dichiarato.
  IF v_regole AND NOT v_should AND NOT v_gia_sdd AND NOT v_altro AND NEW.cost_category_id IS NOT NULL THEN
    SELECT COALESCE(c.auto_debit_card, false) INTO v_cat
    FROM public.cost_categories c WHERE c.id = NEW.cost_category_id;
    v_should := COALESCE(v_cat, false);
  END IF;

  IF v_regole AND NOT v_should AND NOT v_gia_sdd AND NOT v_altro AND NEW.supplier_id IS NOT NULL THEN
    SELECT (s.default_payment_method IN ('carta_credito','carta_debito')
            OR s.payment_method IN ('carta_credito','carta_debito'))
      INTO v_sup
    FROM public.suppliers s WHERE s.id = NEW.supplier_id;
    v_should := COALESCE(v_sup, false);
  END IF;

  IF v_should
     AND COALESCE(NEW.is_forecast, false) = false
     AND COALESCE(NEW.gross_amount, 0) > 0
     AND COALESCE(NEW.amount_paid, 0) = 0
     AND COALESCE(NEW.status::text, 'da_pagare') NOT IN ('annullato','nota_credito','pagato','parziale','sospeso','bloccato')
     AND NOT COALESCE(NEW.is_auto_debit, false)
  THEN
    NEW.is_auto_debit := true;
    -- il codice resta quello del documento (MP08 o MP22)
    IF v_is_mp08 AND NEW.payment_method_code IS NULL THEN
      NEW.payment_method_code := COALESCE(v_xml_mp, 'MP08');
    END IF;
    NEW.payment_method := 'carta_credito'::payment_method;
    NEW.due_date := (date_trunc('month', NEW.invoice_date) + interval '1 month' + interval '19 days')::date;
  END IF;
  RETURN NEW;
END;
$function$;

-- (C) le MP22 già nate da pagare, mai toccate da un pagamento: il trigger le riscrive
UPDATE public.payables
   SET payment_method = 'carta_credito'::payment_method,
       notes = coalesce(notes || ' | ', '')
               || 'MP22 somma già riscossa: pagata con la carta aziendale (Patrizio 04/12/2026, migration 541)'
 WHERE payment_method_code = 'MP22'
   AND status = 'da_pagare'
   AND coalesce(amount_paid, 0) = 0
   AND coalesce(is_auto_debit, false) = false
   AND coalesce(gross_amount, 0) > 0;

COMMIT;

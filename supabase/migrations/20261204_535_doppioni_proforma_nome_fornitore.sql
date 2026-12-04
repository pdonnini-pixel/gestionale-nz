-- =============================================================================
-- 535 — Doppioni proforma/notula ↔ fattura SDI anche con nomi del fornitore
--       scritti in modo diverso (NZ + Zago). Additiva, nessun dato toccato.
-- =============================================================================
--
-- IL CASO (NZ, 04/12/2026). Il 23/10/2026 è stata registrata a mano la proforma
-- Texcart 603 (3.580,70 €), pagata lo stesso giorno con un bonifico istantaneo.
-- Registrandola, il gestionale ha creato una scheda fornitore nuova «Texcart srl»
-- SENZA P.IVA. Il 07/11 è arrivata dallo SDI la fattura vera 2388/V del 26/10,
-- stesso importo, fornitore «TEXCART S.R.L. UNIPERSONALE» con P.IVA.
-- L'aggancio automatico proforma → fattura (098, 170, 176, 352) confronta il
-- fornitore per P.IVA, per scheda o per nome IDENTICO: nessuno dei tre combaciava,
-- quindi è nato un doppione (proforma pagata + fattura «scaduta»), e nemmeno il
-- riquadro dei doppioni (rpc_detect_notula_duplicates) lo mostrava.
-- Sistemato a mano il 04/12/2026 con rpc_merge_manual_notula (Patrizio).
--
-- COSA CAMBIA
--   A) public.fn_normalize_supplier_name(text): nome del fornitore senza forma
--      societaria e punteggiatura («TEXCART S.R.L. UNIPERSONALE» → «texcart»,
--      «Texcart srl» → «texcart»).
--   B) Quarto modo di riconoscere lo stesso fornitore, in fn_prevent_duplicate_payable
--      (tutti e tre i punti in cui cerca la riga manuale) e in
--      rpc_detect_notula_duplicates: la riga manuale NON ha P.IVA e il nome
--      pulito è uguale e lungo almeno 4 caratteri. Se la riga manuale ha una P.IVA
--      vale solo la P.IVA (due P.IVA diverse sono due aziende diverse).
--      Restano tutte le altre condizioni: importo, finestra di date o numero,
--      e l'aggancio automatico solo con UNA candidata.
--   C) Quando la riga manuale assorbe la fattura SDI (trigger e rpc_merge_manual_notula):
--      se la riga manuale non aveva P.IVA prende scheda, nome e P.IVA del fornitore
--      della fattura (il nome scritto a mano resta nella nota della riga), e una
--      proforma/notula/parcella diventa «fattura» (porta ora
--      numero e data della fattura vera). La scheda manuale rimasta senza righe
--      NON si tocca: si nasconde a mano da Fornitori.
--
-- MISURA (04/12/2026, dopo la sistemazione Texcart): coppie nuove trovate dalla
-- regola B fra le righe aperte: 0 su NZ, 0 su Zago. Collisioni fra fornitori con
-- P.IVA diverse e stesso nome pulito: solo nomi di 1-2 lettere (A.B.N./S.B.A.,
-- L&M/M & C.), esclusi dalla lunghezza minima di 4.
--
-- Funzioni riscritte partendo dalla definizione viva (pg_get_functiondef,
-- identica su NZ e Zago il 04/12/2026). rpc_merge_manual_notula tiene le righe di
-- guardia 380 e 364. Rollback: 20261204_535_..._ROLLBACK.sql.
-- =============================================================================

BEGIN;

-- ─── A) nome del fornitore pulito ────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_normalize_supplier_name(p_name text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT btrim(regexp_replace(regexp_replace(regexp_replace(
           lower(coalesce(p_name, '')),
           '[^a-z0-9]+', ' ', 'g'),
           '\m(srl|srls|spa|sas|snc|sapa|scarl|scrl|soc|societa|coop|cooperativa|unipersonale|semplificata|a|r|l|s|p|c|n|e|di|in|liquidazione)\M', '', 'g'),
           '\s+', ' ', 'g'));
$function$;

COMMENT ON FUNCTION public.fn_normalize_supplier_name(text) IS
  'Nome del fornitore senza forma societaria e punteggiatura, per riconoscere lo stesso fornitore scritto in modi diversi (migration 535).';

GRANT EXECUTE ON FUNCTION public.fn_normalize_supplier_name(text) TO authenticated, service_role;

-- ─── B + C) trigger di dedup ─────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_prevent_duplicate_payable()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
DECLARE
  existing_id uuid; existing_status text;
  v_notula_merge boolean := false; v_cands uuid[]; v_norm text;
  v_ei_gross numeric; v_ei_wh numeric;
  v_r1 uuid; v_excess numeric; v_give numeric; v_r1_paid_on date;
  v_new_sup text;  -- 535: nome pulito del fornitore della riga in arrivo
BEGIN
  IF NEW.is_forecast IS TRUE OR NEW.recurring_cost_id IS NOT NULL THEN RETURN NEW; END IF;
  v_new_sup := public.fn_normalize_supplier_name(NEW.supplier_name);
  IF NEW.electronic_invoice_id IS NOT NULL THEN
    SELECT id, status::text INTO existing_id, existing_status FROM payables
    WHERE company_id = NEW.company_id AND electronic_invoice_id = NEW.electronic_invoice_id
      AND COALESCE(installment_number,1) = COALESCE(NEW.installment_number,1)
    ORDER BY (status='annullato')::int ASC,
             (COALESCE(amount_paid,0)>0 OR bank_transaction_id IS NOT NULL OR status IN ('pagato','parziale'))::int DESC,
             created_at ASC LIMIT 1;
    IF existing_id IS NULL AND COALESCE(NEW.installment_number,1)=1 AND COALESCE(NEW.installment_total,1)=1 THEN
      v_norm := public.fn_normalize_invoice_number(NEW.invoice_number);
      IF v_norm <> '' THEN
        SELECT array_agg(id) INTO v_cands FROM payables
        WHERE company_id = NEW.company_id AND electronic_invoice_id IS NULL AND acube_uuid IS NULL
          AND status IS DISTINCT FROM 'annullato' AND COALESCE(installment_number,1)=1
          AND public.fn_normalize_invoice_number(invoice_number) = v_norm
          AND ((NEW.supplier_vat IS NOT NULL AND NEW.supplier_vat<>'' AND supplier_vat=NEW.supplier_vat)
               OR (NEW.supplier_id IS NOT NULL AND supplier_id=NEW.supplier_id)
               OR (NEW.supplier_name IS NOT NULL AND supplier_name=NEW.supplier_name)
               -- 535: riga manuale senza P.IVA, stesso nome pulito
               OR (COALESCE(supplier_vat,'')='' AND length(v_new_sup)>=4
                   AND public.fn_normalize_supplier_name(supplier_name)=v_new_sup));
        IF v_cands IS NOT NULL AND array_length(v_cands,1)=1 THEN existing_id:=v_cands[1]; v_notula_merge:=true; END IF;
      END IF;
      IF existing_id IS NULL AND NEW.gross_amount IS NOT NULL AND NEW.gross_amount<>0 THEN
        SELECT array_agg(id) INTO v_cands FROM payables
        WHERE company_id = NEW.company_id AND electronic_invoice_id IS NULL AND acube_uuid IS NULL
          AND status IS DISTINCT FROM 'annullato' AND COALESCE(installment_number,1)=1
          AND ( abs(coalesce(gross_amount,0) - NEW.gross_amount) < 0.01
                OR (COALESCE(NEW.withholding_amount,0) > 0
                    AND abs(coalesce(gross_amount,0) - (NEW.gross_amount + NEW.withholding_amount)) < 0.01) )
          AND NEW.invoice_date IS NOT NULL AND invoice_date IS NOT NULL
          AND invoice_date BETWEEN (NEW.invoice_date - 200) AND (NEW.invoice_date + 45)
          AND ((NEW.supplier_vat IS NOT NULL AND NEW.supplier_vat<>'' AND supplier_vat=NEW.supplier_vat)
               OR (NEW.supplier_id IS NOT NULL AND supplier_id=NEW.supplier_id)
               OR (NEW.supplier_name IS NOT NULL AND supplier_name=NEW.supplier_name)
               -- 535: riga manuale senza P.IVA, stesso nome pulito
               OR (COALESCE(supplier_vat,'')='' AND length(v_new_sup)>=4
                   AND public.fn_normalize_supplier_name(supplier_name)=v_new_sup));
        IF v_cands IS NOT NULL AND array_length(v_cands,1)=1 THEN
          existing_id:=v_cands[1]; v_notula_merge:=true;
          SELECT status::text INTO existing_status FROM payables WHERE id=existing_id;
        END IF;
      END IF;

    -- 352: fattura a più rate. La riga registrata dal PDF (importo = totale fattura)
    -- diventa la rata 1; l'acconto oltre la rata 1 passa alle rate successive.
    ELSIF existing_id IS NULL AND COALESCE(NEW.installment_total,1) > 1 THEN
      IF COALESCE(NEW.installment_number,1) = 1 THEN
        SELECT gross_amount, COALESCE(withholding_amount,0) INTO v_ei_gross, v_ei_wh
          FROM electronic_invoices WHERE id = NEW.electronic_invoice_id;
        IF COALESCE(v_ei_gross,0) > 0 THEN
          v_norm := public.fn_normalize_invoice_number(NEW.invoice_number);
          SELECT array_agg(id) INTO v_cands FROM payables
          WHERE company_id = NEW.company_id AND electronic_invoice_id IS NULL AND acube_uuid IS NULL
            AND status IS DISTINCT FROM 'annullato'
            AND COALESCE(installment_number,1)=1 AND COALESCE(installment_total,1)=1
            AND COALESCE(is_forecast,false)=false AND recurring_cost_id IS NULL
            AND ( abs(coalesce(gross_amount,0) - v_ei_gross) < 0.01
                  OR (v_ei_wh > 0 AND abs(coalesce(gross_amount,0) - (v_ei_gross - v_ei_wh)) < 0.01) )
            AND ( (COALESCE(v_norm,'') <> '' AND public.fn_normalize_invoice_number(invoice_number) = v_norm)
                  OR (NEW.invoice_date IS NOT NULL AND invoice_date IS NOT NULL
                      AND invoice_date BETWEEN (NEW.invoice_date - 200) AND (NEW.invoice_date + 45)) )
            AND ((NEW.supplier_vat IS NOT NULL AND NEW.supplier_vat<>'' AND supplier_vat=NEW.supplier_vat)
                 OR (NEW.supplier_id IS NOT NULL AND supplier_id=NEW.supplier_id)
                 OR (NEW.supplier_name IS NOT NULL AND supplier_name=NEW.supplier_name)
                 -- 535: riga manuale senza P.IVA, stesso nome pulito
                 OR (COALESCE(supplier_vat,'')='' AND length(v_new_sup)>=4
                     AND public.fn_normalize_supplier_name(supplier_name)=v_new_sup));
          IF v_cands IS NOT NULL AND array_length(v_cands,1)=1 THEN
            UPDATE payables SET
              invoice_number=NEW.invoice_number, invoice_date=NEW.invoice_date,
              electronic_invoice_id=NEW.electronic_invoice_id, acube_uuid=COALESCE(acube_uuid,NEW.acube_uuid),
              gross_amount=NEW.gross_amount, net_amount=NEW.net_amount, vat_amount=NEW.vat_amount,
              withholding_amount=COALESCE(NEW.withholding_amount,0),
              installment_number=1, installment_total=NEW.installment_total,
              due_date=CASE WHEN COALESCE(amount_paid,0)>0 OR status IN ('pagato','parziale') THEN due_date
                            ELSE COALESCE(NEW.due_date,due_date) END,
              original_due_date=COALESCE(NEW.original_due_date,NEW.due_date,original_due_date),
              payment_method=COALESCE(payment_method,NEW.payment_method),
              payment_method_code=COALESCE(payment_method_code,NEW.payment_method_code),
              payment_method_label=COALESCE(payment_method_label,NEW.payment_method_label),
              payment_bank_account_id=COALESCE(payment_bank_account_id,NEW.payment_bank_account_id),
              -- 535: senza P.IVA la riga passa alla scheda del fornitore della fattura
              supplier_id=CASE WHEN COALESCE(supplier_vat,'')='' AND NEW.supplier_id IS NOT NULL
                               THEN NEW.supplier_id ELSE COALESCE(supplier_id,NEW.supplier_id) END,
              supplier_name=COALESCE(NEW.supplier_name,supplier_name),
              supplier_vat=COALESCE(NEW.supplier_vat,supplier_vat), cost_category_id=COALESCE(cost_category_id,NEW.cost_category_id),
              document_type=CASE WHEN document_type IN ('proforma','notula','parcella') THEN 'fattura' ELSE document_type END,
              notes=COALESCE(NULLIF(notes,''),'')||CASE WHEN COALESCE(notes,'')<>'' THEN ' ' ELSE '' END
                    ||'[Registrata dal PDF, agganciata alla fattura SDI '||COALESCE(NEW.invoice_number,'')
                    ||' come rata 1 di '||NEW.installment_total||']'
                    ||CASE WHEN COALESCE(supplier_vat,'')='' AND NEW.supplier_id IS NOT NULL AND supplier_name IS DISTINCT FROM NEW.supplier_name THEN ' (fornitore scritto a mano: '||COALESCE(supplier_name,'')||')' ELSE '' END,
              updated_at=NOW()
            WHERE id=v_cands[1];
            RETURN NULL;
          END IF;
        END IF;
      ELSE
        SELECT id, amount_paid - gross_amount, payment_date INTO v_r1, v_excess, v_r1_paid_on
          FROM payables
         WHERE company_id = NEW.company_id AND electronic_invoice_id = NEW.electronic_invoice_id
           AND COALESCE(installment_number,1) = 1 AND status IS DISTINCT FROM 'annullato'
           AND COALESCE(amount_paid,0) > COALESCE(gross_amount,0) + 0.005
         LIMIT 1;
        IF v_r1 IS NOT NULL AND COALESCE(NEW.gross_amount,0) > 0 THEN
          v_give := round(least(v_excess, NEW.gross_amount - COALESCE(NEW.amount_paid,0)), 2);
          IF v_give > 0 THEN
            UPDATE payables SET amount_paid = amount_paid - v_give WHERE id = v_r1;
            NEW.amount_paid := COALESCE(NEW.amount_paid,0) + v_give;
            NEW.amount_remaining := NEW.gross_amount - NEW.amount_paid;
            NEW.status := CASE WHEN NEW.amount_remaining <= 0 THEN 'pagato'::payable_status
                               ELSE 'parziale'::payable_status END;
            NEW.payment_date := COALESCE(NEW.payment_date, v_r1_paid_on);
            NEW.notes := COALESCE(NULLIF(NEW.notes,'') || ' ', '')
                         || '[Pagato ' || trim(to_char(v_give, 'FM999999990.00'))
                         || ' con l''acconto registrato sulla rata 1]';
          END IF;
        END IF;
      END IF;
    END IF;
  ELSIF NEW.invoice_number IS NOT NULL AND NEW.invoice_number <> '' THEN
    SELECT id, status::text INTO existing_id, existing_status FROM payables
    WHERE company_id = NEW.company_id AND electronic_invoice_id IS NULL
      AND invoice_number = NEW.invoice_number
      AND COALESCE(installment_number,1) = COALESCE(NEW.installment_number,1)
      AND ((supplier_id IS NOT NULL AND supplier_id=NEW.supplier_id)
           OR (supplier_vat IS NOT NULL AND supplier_vat<>'' AND supplier_vat=NEW.supplier_vat)
           OR (supplier_name IS NOT NULL AND supplier_name<>'' AND supplier_name=NEW.supplier_name))
    ORDER BY (status='annullato')::int ASC,
             (COALESCE(amount_paid,0)>0 OR bank_transaction_id IS NOT NULL OR status IN ('pagato','parziale'))::int DESC,
             created_at ASC LIMIT 1;
  ELSE RETURN NEW; END IF;
  IF existing_id IS NULL THEN RETURN NEW; END IF;
  IF v_notula_merge THEN
    UPDATE payables SET
      invoice_number=NEW.invoice_number, invoice_date=NEW.invoice_date,
      electronic_invoice_id=NEW.electronic_invoice_id, acube_uuid=COALESCE(acube_uuid,NEW.acube_uuid),
      net_amount=COALESCE(NEW.net_amount,net_amount), vat_amount=COALESCE(NEW.vat_amount,vat_amount),
      gross_amount=COALESCE(NEW.gross_amount,gross_amount),
      withholding_amount=COALESCE(NEW.withholding_amount,withholding_amount),
      due_date=CASE WHEN status IN ('pagato','parziale') THEN due_date ELSE COALESCE(NEW.due_date,due_date) END,
      original_due_date=COALESCE(original_due_date,NEW.original_due_date,NEW.due_date),
      payment_method=COALESCE(payment_method,NEW.payment_method),
      payment_method_code=COALESCE(payment_method_code,NEW.payment_method_code),
      -- 535: senza P.IVA la riga passa alla scheda del fornitore della fattura
      supplier_id=CASE WHEN COALESCE(supplier_vat,'')='' AND NEW.supplier_id IS NOT NULL
                       THEN NEW.supplier_id ELSE COALESCE(supplier_id,NEW.supplier_id) END,
      supplier_name=COALESCE(NEW.supplier_name,supplier_name),
      supplier_vat=COALESCE(NEW.supplier_vat,supplier_vat), cost_category_id=COALESCE(cost_category_id,NEW.cost_category_id),
      document_type=CASE WHEN document_type IN ('proforma','notula','parcella') THEN 'fattura' ELSE document_type END,
      notes=COALESCE(NULLIF(notes,''),'')||CASE WHEN COALESCE(notes,'')<>'' THEN ' ' ELSE '' END||'[Notula agganciata alla fattura SDI '||COALESCE(NEW.invoice_number,'')||']'||CASE WHEN COALESCE(supplier_vat,'')='' AND NEW.supplier_id IS NOT NULL AND supplier_name IS DISTINCT FROM NEW.supplier_name THEN ' (fornitore scritto a mano: '||COALESCE(supplier_name,'')||')' ELSE '' END,
      updated_at=NOW()
    WHERE id=existing_id;
    RETURN NULL;
  END IF;
  IF existing_status IS DISTINCT FROM 'annullato' THEN
    UPDATE payables SET
      supplier_id=COALESCE(NEW.supplier_id,supplier_id), supplier_name=COALESCE(NEW.supplier_name,supplier_name),
      supplier_vat=COALESCE(NEW.supplier_vat,supplier_vat), gross_amount=COALESCE(NEW.gross_amount,gross_amount),
      withholding_amount=COALESCE(NEW.withholding_amount,withholding_amount),
      net_amount=COALESCE(NEW.net_amount,net_amount), vat_amount=COALESCE(NEW.vat_amount,vat_amount),
      due_date=COALESCE(NEW.due_date,due_date), original_due_date=COALESCE(original_due_date,NEW.original_due_date,NEW.due_date),
      payment_method=COALESCE(NEW.payment_method,payment_method), payment_method_code=COALESCE(NEW.payment_method_code,payment_method_code),
      payment_method_label=COALESCE(NEW.payment_method_label,payment_method_label), iban=COALESCE(NEW.iban,iban),
      installment_total=COALESCE(NEW.installment_total,installment_total),
      electronic_invoice_id=COALESCE(electronic_invoice_id,NEW.electronic_invoice_id), acube_uuid=COALESCE(acube_uuid,NEW.acube_uuid),
      cost_category_id=COALESCE(cost_category_id,NEW.cost_category_id), updated_at=NOW()
    WHERE id=existing_id;
  END IF;
  RETURN NULL;
END; $function$;

-- ─── B) riquadro dei doppioni da confermare ──────────────────────────────────
CREATE OR REPLACE FUNCTION public.rpc_detect_notula_duplicates(p_company uuid)
 RETURNS TABLE(manual_id uuid, manual_number text, manual_date date, manual_amount numeric, manual_status text, acube_id uuid, acube_number text, acube_date date, acube_amount numeric, acube_status text, supplier_name text, match_reason text, ambiguo boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
  WITH manual AS MATERIALIZED (  -- 535: nome pulito calcolato una volta per riga
    SELECT id, invoice_number, invoice_date, gross_amount, status::text AS st, supplier_id, supplier_vat, supplier_name,
           public.fn_normalize_supplier_name(supplier_name) AS n
    FROM payables WHERE company_id=p_company AND electronic_invoice_id IS NULL AND acube_uuid IS NULL
      AND status IS DISTINCT FROM 'annullato' AND COALESCE(installment_number,1)=1),
  acube AS MATERIALIZED (
    SELECT id, invoice_number, invoice_date, gross_amount, status::text AS st, supplier_id, supplier_vat, supplier_name,
           public.fn_normalize_supplier_name(supplier_name) AS n
    FROM payables WHERE company_id=p_company AND electronic_invoice_id IS NOT NULL
      AND status IS DISTINCT FROM 'annullato' AND COALESCE(installment_number,1)=1 AND COALESCE(installment_total,1)=1),
  pairs AS (
    SELECT m.id AS manual_id, m.invoice_number AS manual_number, m.invoice_date AS manual_date, m.gross_amount AS manual_amount, m.st AS manual_status,
           a.id AS acube_id, a.invoice_number AS acube_number, a.invoice_date AS acube_date, a.gross_amount AS acube_amount, a.st AS acube_status,
           COALESCE(m.supplier_name,a.supplier_name) AS supplier_name,
           CASE WHEN public.fn_normalize_invoice_number(m.invoice_number)<>'' AND public.fn_normalize_invoice_number(m.invoice_number)=public.fn_normalize_invoice_number(a.invoice_number) THEN 'numero' ELSE 'importo_data' END AS match_reason
    FROM manual m JOIN acube a
      ON ((m.supplier_vat IS NOT NULL AND m.supplier_vat<>'' AND a.supplier_vat=m.supplier_vat)
          OR (m.supplier_id IS NOT NULL AND a.supplier_id=m.supplier_id)
          OR (m.supplier_name IS NOT NULL AND a.supplier_name=m.supplier_name)
          -- 535: riga manuale senza P.IVA, stesso nome pulito
          OR (COALESCE(m.supplier_vat,'')='' AND length(m.n)>=4 AND m.n=a.n))
     AND ((public.fn_normalize_invoice_number(m.invoice_number)<>'' AND public.fn_normalize_invoice_number(m.invoice_number)=public.fn_normalize_invoice_number(a.invoice_number))
          OR (m.gross_amount IS NOT NULL AND m.gross_amount<>0 AND abs(coalesce(a.gross_amount,0)-m.gross_amount)<0.01
              AND m.invoice_date IS NOT NULL AND a.invoice_date IS NOT NULL AND m.invoice_date BETWEEN (a.invoice_date-200) AND (a.invoice_date+45))))
  SELECT p.manual_id,p.manual_number,p.manual_date,p.manual_amount,p.manual_status,p.acube_id,p.acube_number,p.acube_date,p.acube_amount,p.acube_status,
         p.supplier_name,p.match_reason,(COUNT(*) OVER (PARTITION BY p.manual_id))>1 AS ambiguo
  FROM pairs p ORDER BY p.supplier_name, p.manual_amount;
$function$;

-- ─── C) unione confermata a mano dal riquadro ────────────────────────────────
CREATE OR REPLACE FUNCTION public.rpc_merge_manual_notula(p_company uuid, p_manual_id uuid, p_acube_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
DECLARE m record; a record; m_paid boolean; a_paid boolean;
BEGIN
  PERFORM public.ruoli_operativi_non_qui(); -- migration 380
  PERFORM public.richiedi_profilo_gestionale(); -- migration 364
  SELECT * INTO m FROM payables WHERE id=p_manual_id AND company_id=p_company;
  SELECT * INTO a FROM payables WHERE id=p_acube_id AND company_id=p_company;
  IF m.id IS NULL OR a.id IS NULL THEN RETURN jsonb_build_object('ok',false,'error','coppia non trovata per questa azienda'); END IF;
  IF m.electronic_invoice_id IS NOT NULL OR a.electronic_invoice_id IS NULL THEN RETURN jsonb_build_object('ok',false,'error','la prima deve essere una notula manuale, la seconda una fattura A-Cube'); END IF;
  m_paid := (COALESCE(m.amount_paid,0)>0 OR m.bank_transaction_id IS NOT NULL OR m.status::text IN ('pagato','parziale'));
  a_paid := (COALESCE(a.amount_paid,0)>0 OR a.bank_transaction_id IS NOT NULL OR a.status::text IN ('pagato','parziale'));
  IF m_paid AND a_paid THEN RETURN jsonb_build_object('ok',false,'error','entrambe risultano pagate/riconciliate: verifica a mano'); END IF;
  IF a_paid AND NOT m_paid THEN
    UPDATE payables SET notes=COALESCE(NULLIF(a.notes,''),'')||CASE WHEN COALESCE(a.notes,'')<>'' THEN ' ' ELSE '' END||'[Notula manuale '||COALESCE(m.invoice_number,'')||' assorbita]', updated_at=NOW() WHERE id=a.id;
    UPDATE payables SET status='annullato'::payable_status, notes=COALESCE(NULLIF(notes,''),'')||CASE WHEN COALESCE(notes,'')<>'' THEN ' ' ELSE '' END||'[Annullata: doppione della fattura SDI '||COALESCE(a.invoice_number,'')||']', updated_at=NOW() WHERE id=m.id;
    RETURN jsonb_build_object('ok',true,'survivor',a.id,'annullato',m.id,'mode','acube_survives');
  END IF;
  UPDATE payables SET status='annullato'::payable_status, acube_uuid=NULL, electronic_invoice_id=NULL,
    notes=COALESCE(NULLIF(notes,''),'')||CASE WHEN COALESCE(notes,'')<>'' THEN ' ' ELSE '' END||'[Annullata: assorbita dalla notula manuale ora agganciata]', updated_at=NOW() WHERE id=a.id;
  UPDATE payables SET
    invoice_number=a.invoice_number, invoice_date=a.invoice_date, electronic_invoice_id=a.electronic_invoice_id,
    acube_uuid=COALESCE(m.acube_uuid,a.acube_uuid), net_amount=COALESCE(a.net_amount,m.net_amount), vat_amount=COALESCE(a.vat_amount,m.vat_amount),
    gross_amount=COALESCE(a.gross_amount,m.gross_amount),
    due_date=CASE WHEN m.status::text IN ('pagato','parziale') THEN m.due_date ELSE COALESCE(a.due_date,m.due_date) END,
    original_due_date=COALESCE(m.original_due_date,a.original_due_date,a.due_date),
    payment_method_code=COALESCE(m.payment_method_code,a.payment_method_code), cost_category_id=COALESCE(m.cost_category_id,a.cost_category_id),
    -- 535: senza P.IVA la riga passa alla scheda del fornitore della fattura
    supplier_id=CASE WHEN COALESCE(m.supplier_vat,'')='' AND a.supplier_id IS NOT NULL THEN a.supplier_id ELSE m.supplier_id END,
    supplier_name=CASE WHEN COALESCE(m.supplier_vat,'')='' AND a.supplier_id IS NOT NULL THEN COALESCE(a.supplier_name,m.supplier_name) ELSE m.supplier_name END,
    supplier_vat=COALESCE(NULLIF(m.supplier_vat,''),a.supplier_vat),
    document_type=CASE WHEN m.document_type IN ('proforma','notula','parcella') THEN 'fattura' ELSE m.document_type END,
    notes=COALESCE(NULLIF(m.notes,''),'')||CASE WHEN COALESCE(m.notes,'')<>'' THEN ' ' ELSE '' END||'[Notula agganciata alla fattura SDI '||COALESCE(a.invoice_number,'')||']'
          ||CASE WHEN COALESCE(m.supplier_vat,'')='' AND a.supplier_id IS NOT NULL AND m.supplier_name IS DISTINCT FROM a.supplier_name THEN ' (fornitore scritto a mano: '||COALESCE(m.supplier_name,'')||')' ELSE '' END, updated_at=NOW()
  WHERE id=m.id;
  RETURN jsonb_build_object('ok',true,'survivor',m.id,'annullato',a.id,'mode','notula_survives');
END; $function$;

COMMIT;

-- =============================================================================
-- VERIFICA (per tenant, dopo l'apply)
--   SELECT fn_normalize_supplier_name('TEXCART S.R.L. UNIPERSONALE'),
--          fn_normalize_supplier_name('Texcart srl');            -- 'texcart' e 'texcart'
--   SELECT count(*) FROM rpc_detect_notula_duplicates('<company_id>');  -- come prima
--   SELECT prosrc LIKE '%ruoli_operativi_non_qui%' FROM pg_proc
--    WHERE proname = 'rpc_merge_manual_notula';                  -- true
-- =============================================================================

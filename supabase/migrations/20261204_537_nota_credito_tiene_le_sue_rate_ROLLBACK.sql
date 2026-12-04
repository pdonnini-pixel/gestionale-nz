-- =============================================================================
-- ROLLBACK della 20261204_537 — la nota di credito torna a rata unica
-- Rimette il ramo delle note di credito com'era prima del 04/12/2026: una riga
-- sola con il totale, la sola prima scadenza e «bonifico ordinario» d'ufficio.
-- Stessa tecnica dell'andata: innesto sul testo vivo del solo ramo.
--
-- Da usare solo se il ramo nuovo producesse scadenze sbagliate. Le note gia'
-- create con le loro rate NON tornano indietro da sole: per quelle c'e' il
-- rollback della 538.
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_def text;
  v_vecchio CONSTANT text :=
'if v_is_nc then
    insert into public.payables (id, company_id, supplier_id, invoice_number, invoice_date, due_date, original_due_date,
      gross_amount, status, payment_method, payment_method_code, electronic_invoice_id, acube_uuid, supplier_name, supplier_vat, installment_number, installment_total, created_at)
    values (gen_random_uuid(), v_company_id, v_supplier_id, NEW.invoice_number, NEW.invoice_date,
      coalesce(v_dues[1], v_due_fallback), coalesce(v_dues[1], v_due_fallback),
      -abs(NEW.total_amount), ''nota_credito''::payable_status, ''bonifico_ordinario''::payment_method, coalesce(v_mets[1], null),
      v_electronic_invoice_id, NEW.acube_uuid, v_name, NEW.sender_vat, 1, 1, now())
    on conflict do nothing;
    return NEW;
  end if;';
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def
    FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
   WHERE ns.nspname = 'public' AND p.proname = 'sync_acube_sdi_passive_to_payable';
  IF v_def IS NULL THEN
    RAISE EXCEPTION 'ROLLBACK 537: la funzione non c''e'', fermarsi';
  END IF;
  IF position('-- 527: la nota di credito tiene il piano rate' IN v_def) = 0 THEN
    RAISE NOTICE 'ROLLBACK 537: il ramo nuovo non c''e'', non faccio niente';
    RETURN;
  END IF;

  -- il ramo nuovo contiene un if annidato: si prende fino al SUO «end if;»,
  -- cioe' il terzo, ancorando la fine a «return NEW;».
  v_def := regexp_replace(v_def, 'if v_is_nc then.*?return NEW;\s*\n\s*end if;', v_vecchio);

  IF position('-- 527: la nota di credito tiene il piano rate' IN v_def) > 0 THEN
    RAISE EXCEPTION 'ROLLBACK 537: il ramo nuovo e'' ancora li'', fermarsi';
  END IF;
  IF position('''bonifico_ordinario''::payment_method, coalesce(v_mets[1], null)' IN v_def) = 0 THEN
    RAISE EXCEPTION 'ROLLBACK 537: il ramo vecchio non e'' stato rimesso, fermarsi';
  END IF;
  IF position('fn_supplier_installment_schedule' IN v_def) = 0
     OR position('Termini letti dalla fattura' IN v_def) = 0
     OR position('fn_parse_invoice_payments' IN v_def) = 0 THEN
    RAISE EXCEPTION 'ROLLBACK 537: la sostituzione ha mangiato altro codice, fermarsi';
  END IF;

  EXECUTE v_def;
  RAISE NOTICE 'ROLLBACK 537: le note di credito tornano a rata unica';
END $$;

COMMIT;

-- ROLLBACK di 20261221_595_candidata_piu_vicina_col_fornitore_confermato.sql — NZ + Zago.
--
-- Toglie dalla sottoquery della 594 le due condizioni sul fornitore e sul
-- beneficiario. Si ferma senza toccare niente se il blocco non c'e' o non e' unico.
-- Dopo il rollback torna possibile che una candidata piu' vicina faccia cedere il
-- posto a un'altra pur non potendo prendere quel movimento: il movimento resterebbe
-- senza nessuno. Non toglie la regola della 594: per quella c'e' il suo rollback,
-- che va eseguito DOPO questo, mai prima.

BEGIN;

DO $do$
DECLARE
  v_src text;
  v_old text;
  v_n integer;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_src
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'rerun_bijective_reconciliation';

  IF v_src IS NULL THEN
    RAISE EXCEPTION 'rerun_bijective_reconciliation non esiste su questo database';
  END IF;

  IF position('q.supplier_vat' in v_src) = 0 THEN
    RAISE NOTICE 'rerun_bijective_reconciliation: il blocco della 595 non c''e'', non la tocco';
    RETURN;
  END IF;

  v_old := E'\n' ||
    '                -- 595: la candidata che fa cedere il posto deve poter prendere' || E'\n' ||
    '                -- davvero quel movimento anche per fornitore e beneficiario (444),' || E'\n' ||
    '                -- non solo per date e importo.' || E'\n' ||
    '                AND public.supplier_confirmed_in_text(' || E'\n' ||
    '                      q.supplier_name, q.supplier_vat,' || E'\n' ||
    '                      coalesce(bt.description, '''') || '' '' || coalesce(bt.counterpart, '''') || '' ''' || E'\n' ||
    '                      || coalesce(bt.merchant_name, '''') || '' '' || coalesce(bt.statement_description, ''''))' || E'\n' ||
    '                AND (public.invoice_cited_in_text(coalesce(q.invoice_number, ''''),' || E'\n' ||
    '                                                  public.causale_per_numeri(bt.description), 2)' || E'\n' ||
    '                     OR public.beneficiario_coerente(' || E'\n' ||
    '                          coalesce(bt.statement_description, '''') || '' '' || coalesce(bt.description, ''''),' || E'\n' ||
    '                          q.supplier_name, q.supplier_vat))';

  v_n := (length(v_src) - length(replace(v_src, v_old, ''))) / length(v_old);
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'rollback 595: il blocco da togliere compare % volte', v_n;
  END IF;

  EXECUTE replace(v_src, v_old, '');
  RAISE NOTICE 'rerun_bijective_reconciliation: tolte le condizioni della 595';
END
$do$;

COMMIT;

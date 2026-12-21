-- 20261221_595_candidata_piu_vicina_col_fornitore_confermato.sql — NZ + Zago.
--
-- Rilievo del revisore del database sulla 594, valido. La regola della «fattura
-- piu' vicina» fa cedere il posto a una scadenza quando ne esiste una libera, dello
-- stesso fornitore e importo, con la data fattura piu' vicina al movimento. La
-- sottoquery della 594 pero' non ripeteva due condizioni del giro vero, quelle che
-- dipendono dalla P.IVA della scadenza: `supplier_confirmed_in_text` e, in mancanza
-- del numero di fattura in causale, `beneficiario_coerente` (regola 444).
--
-- Lo scenario: due scadenze con lo stesso `supplier_name` ma P.IVA diversa (o una
-- senza P.IVA), e un movimento che nomina il fornitore solo per P.IVA. La candidata
-- piu' vicina bloccherebbe la piu' vecchia pur non potendo prendere quel movimento,
-- e il movimento resterebbe senza nessuno, ogni notte.
--
-- Misurato il 21/12/2026 su NZ e Zago: fra le scadenze senza movimento non c'e'
-- nessun `supplier_name` con piu' di una P.IVA, quindi oggi il caso non esiste. La
-- condizione si aggiunge lo stesso, perche' puo' solo far cedere il posto MENO
-- spesso: non crea blocchi nuovi, ne toglie.
--
-- Resta fuori, per scelta, un bordo da due centesimi: la sottoquery chiede che la
-- candidata sia entro 0,02 dall'importo della scadenza, mentre il giro vero accetta
-- uno scarto fra movimento e scadenza fino all'1%. Su un importo grande le due
-- soglie possono non coincidere per due centesimi. Nessun caso reale trovato; se
-- servisse, la riga da aggiungere e'
--   AND abs(abs(bt.amount) - q.gross_amount) <= GREATEST(0.02, q.gross_amount * 0.01)
--
-- Rollback: 20261221_595_candidata_piu_vicina_col_fornitore_confermato_ROLLBACK.sql

BEGIN;

DO $do$
DECLARE
  v_src text;
  v_old text;
  v_sost text;
  v_n integer;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_src
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'rerun_bijective_reconciliation';

  IF v_src IS NULL THEN
    RAISE EXCEPTION 'rerun_bijective_reconciliation non esiste su questo database';
  END IF;

  IF position('594:' in v_src) = 0 THEN
    RAISE EXCEPTION 'manca il blocco della 594: applicare prima quella';
  END IF;

  IF position('q.supplier_vat' in v_src) > 0 THEN
    RAISE NOTICE 'rerun_bijective_reconciliation: gia aggiornata, non la tocco';
    RETURN;
  END IF;

  v_old := '                AND NOT public.coppia_esclusa(bt.id, q.id)';
  v_n := (length(v_src) - length(replace(v_src, v_old, ''))) / length(v_old);
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'la riga di aggancio della 595 compare % volte', v_n;
  END IF;

  v_sost := v_old || E'\n' ||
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

  EXECUTE replace(v_src, v_old, v_sost);
  RAISE NOTICE 'rerun_bijective_reconciliation: candidata piu vicina col fornitore confermato';
END
$do$;

COMMIT;

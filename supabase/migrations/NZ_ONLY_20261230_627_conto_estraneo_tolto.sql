-- NZ_ONLY_20261230_627_conto_estraneo_tolto.sql — solo NZ.
-- Correzione di dati vivi, autorizzata da Patrizio il 30/12/2026 («togli tutto, con
-- backup»).
--
-- IL CASO. Fra i conti di New Zago c'e' un conto BCC che **non e' di New Zago**: tutti
-- i suoi incassi portano l'insegna di un'altra attivita' (insegna diversa, terminale che
-- finisce 00006) e dal conto partono persino bonifici **verso** New Zago e verso GGZ.
-- E' arrivato con lo scarico A-Cube del 21/05/2026 insieme agli altri conti BCC.
-- E' lo stesso caso del conto finale 4177 tolto da Zago il 18/12/2026 (ZAGO_ONLY 582).
--
-- IL DANNO, misurato il 30/12/2026:
--   - 131 movimenti (31/08-23/12/2026), di cui 76 gia' categorizzati dal motore di NZ
--     (stipendi, spese di banca, tasse): sono spese di un'altra attivita' finite nei
--     conti di New Zago;
--   - 55 di quegli incassi sono stati presi per il riscontro bancario delle chiusure
--     di cassa di FRANCIACORTA, 21.335,88 € su 30 chiusure, perche' il terminale di
--     quell'attivita' finisce con le stesse cinque cifre del canale POS BCC di
--     Franciacorta e il riscontro non controllava il conto (corretto dalla 629);
--   - 1 domanda aperta in «Da chiarire» su uno stipendio che non e' di New Zago.
--
-- COSA FA, in quest'ordine:
--   1. iscrive l'IBAN fra i conti esclusi (tabella della 581), leggendolo dalla riga
--      viva: cosi' nessuno scarico lo riporta, nemmeno al rinnovo del consenso, e
--      l'IBAN non viene scritto in questo file;
--   2. copia di sicurezza di tutto quello che si cancella, in tabelle senza accesso
--      dall'API (RLS accesa, nessun GRANT);
--   3. cancella, in ordine di dipendenza: messaggi e domanda, abbinamenti con le
--      chiusure, righe di riconciliazione, movimenti di cassa, movimenti bancari,
--      riga A-Cube, conto.
-- `cash_movements` non si tocca: e' una VISTA sui movimenti bancari, quindi le 131
-- righe che mostrava sono gli stessi movimenti visti da un'altra parte e spariscono
-- da sole (un primo tentativo che provava a cancellarle e' stato rifiutato da
-- Postgres, «cannot delete from view», e la transazione si e' annullata da sola).
-- Verificato prima: 0 righe su payables, payroll_payment_links, coppie escluse,
-- saldi, outlet collegati, canali di incasso, estratti, scadenze fiscali, versamenti,
-- commissioni, righe di estratto e fatture elettroniche.
--
-- DOPO: le 30 chiusure di Franciacorta torneranno a mostrare 38 righe senza riscontro
-- bancario. E' la verita': quei soldi non sono mai arrivati sui conti di New Zago.
--
-- Rollback: NZ_ONLY_20261230_627_conto_estraneo_tolto_ROLLBACK.sql

BEGIN;

-- 1. Prima di tutto negli esclusi, leggendo l'IBAN dalla riga viva.
INSERT INTO public.bank_conti_esclusi (company_id, iban, motivo)
SELECT ba.company_id, ba.iban,
       'Non e'' un conto di New Zago: e'' di un''altra attivita'' (insegna diversa negli '
       'incassi, bonifici verso New Zago). Arrivato con lo scarico A-Cube del 21/05/2026, '
       'tolto il 30/12/2026 con la migration 627 su decisione di Patrizio.'
  FROM public.bank_accounts ba
 WHERE ba.iban LIKE 'IT%016967'
ON CONFLICT (company_id, iban) DO NOTHING;

-- 2. BACKUP. Un CREATE TABLE AS in public eredita i SELECT di default e non accende
--    la RLS: si chiude subito, nella stessa migration (lezione della 573).
CREATE TABLE IF NOT EXISTS public._bkp_627_conto AS
SELECT * FROM public.bank_accounts WHERE iban LIKE 'IT%016967';

CREATE TABLE IF NOT EXISTS public._bkp_627_acube AS
SELECT * FROM public.acube_accounts WHERE iban LIKE 'IT%016967';

CREATE TABLE IF NOT EXISTS public._bkp_627_movimenti AS
SELECT t.* FROM public.bank_transactions t
 WHERE t.bank_account_id IN (SELECT id FROM public.bank_accounts WHERE iban LIKE 'IT%016967');

CREATE TABLE IF NOT EXISTS public._bkp_627_abbinamenti AS
SELECT x.* FROM public.closing_bank_matches x
 WHERE x.bank_transaction_id IN (SELECT id FROM public._bkp_627_movimenti);

CREATE TABLE IF NOT EXISTS public._bkp_627_log AS
SELECT x.* FROM public.reconciliation_log x
 WHERE x.bank_transaction_id IN (SELECT id FROM public._bkp_627_movimenti);

CREATE TABLE IF NOT EXISTS public._bkp_627_domande AS
SELECT x.* FROM public.bank_document_questions x
 WHERE x.bank_transaction_id IN (SELECT id FROM public._bkp_627_movimenti);

CREATE TABLE IF NOT EXISTS public._bkp_627_messaggi AS
SELECT x.* FROM public.bank_document_messages x
 WHERE x.question_id IN (SELECT id FROM public._bkp_627_domande);

REVOKE ALL ON public._bkp_627_conto, public._bkp_627_acube, public._bkp_627_movimenti,
              public._bkp_627_abbinamenti, public._bkp_627_log,
              public._bkp_627_domande, public._bkp_627_messaggi
  FROM PUBLIC, anon, authenticated;
ALTER TABLE public._bkp_627_conto            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._bkp_627_acube            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._bkp_627_movimenti        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._bkp_627_abbinamenti      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._bkp_627_log              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._bkp_627_domande          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._bkp_627_messaggi         ENABLE ROW LEVEL SECURITY;

-- 3. GUARDIE: i numeri devono essere quelli misurati, altrimenti non si tocca niente.
DO $$
DECLARE v_n int; v_escl int;
BEGIN
  SELECT count(*) INTO v_n FROM public._bkp_627_conto;
  IF v_n <> 1 THEN RAISE EXCEPTION 'Atteso 1 conto nel backup, trovati %', v_n; END IF;

  SELECT count(*) INTO v_escl FROM public.bank_conti_esclusi e
    JOIN public._bkp_627_conto b ON b.iban = e.iban AND b.company_id = e.company_id;
  IF v_escl <> 1 THEN RAISE EXCEPTION 'Il conto non risulta fra gli esclusi: senza quello tornerebbe al prossimo scarico'; END IF;

  SELECT count(*) INTO v_n FROM public._bkp_627_movimenti;
  IF v_n <> 131 THEN RAISE EXCEPTION 'Attesi 131 movimenti nel backup, trovati %', v_n; END IF;
  SELECT count(*) INTO v_n FROM public._bkp_627_abbinamenti;
  IF v_n <> 55 THEN RAISE EXCEPTION 'Attesi 55 abbinamenti nel backup, trovati %', v_n; END IF;

  -- niente di contabile deve dipendere da questi movimenti
  SELECT count(*) INTO v_n FROM public.payables p
   WHERE p.bank_transaction_id IN (SELECT id FROM public._bkp_627_movimenti);
  IF v_n <> 0 THEN RAISE EXCEPTION 'Ci sono % scadenze agganciate a questi movimenti: fermarsi', v_n; END IF;
  SELECT count(*) INTO v_n FROM public.payroll_payment_links l
   WHERE l.bank_transaction_id IN (SELECT id FROM public._bkp_627_movimenti);
  IF v_n <> 0 THEN RAISE EXCEPTION 'Ci sono % buste paga collegate a questi movimenti: fermarsi', v_n; END IF;
END $$;

-- 4. Cancellazione, in ordine di dipendenza.
DELETE FROM public.bank_document_messages
 WHERE question_id IN (SELECT id FROM public._bkp_627_domande);
DELETE FROM public.bank_document_questions
 WHERE id IN (SELECT id FROM public._bkp_627_domande);
DELETE FROM public.closing_bank_matches
 WHERE bank_transaction_id IN (SELECT id FROM public._bkp_627_movimenti);
DELETE FROM public.reconciliation_log
 WHERE bank_transaction_id IN (SELECT id FROM public._bkp_627_movimenti);
DELETE FROM public.bank_transactions
 WHERE id IN (SELECT id FROM public._bkp_627_movimenti);
DELETE FROM public.acube_accounts WHERE iban LIKE 'IT%016967';
DELETE FROM public.bank_accounts  WHERE iban LIKE 'IT%016967';

COMMIT;

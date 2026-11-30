-- =============================================================================
-- 490 — Distinta RiBa: gli effetti cumulativi non chiedono piu' «le fatture sono
--       registrate?», dicono quali rate sono e quanto manca
-- NZ + Zago. Nessun dato toccato: una funzione di lettura e tre innesti nel motore.
-- =============================================================================
--
-- IL CASO (distinta MPS 139611727 del 27/11/2026, 32 effetti per 140.159,64,
-- caricata da Sabrina il 30/11 alle 08:41). Sei effetti per 110.884,79 sono finiti
-- fra le «rate non trovate», e a chi lavora e' arrivata la domanda «ma nel
-- gestionale non trovo rate che tornino. Le fatture sono registrate?».
-- Le fatture erano registrate tutte. Sono effetti CUMULATIVI: un addebito che
-- salda molte rate insieme, con causali come «SALDO FT DA 839 A 1131-NC 151 E 171».
-- Il motore leggeva quei quattro numeri come quattro fatture singole e cercava una
-- combinazione di quattro rate, mentre l'effetto e' il saldo di TUTTE le fatture
-- dalla 839 alla 1131.
--
-- REGOLA GRANITICA: il gestionale non chiede un dato che puo' ricavare da solo, e
-- una domanda che non serve e' un difetto del codice. Qui la domanda serviva (le
-- somme NON tornano, vedi misura), ma era quella sbagliata: chiedeva una cosa
-- vera e nota al sistema invece di dire cosa aveva trovato e cosa manca.
--
-- COSA CAMBIA.
--   1. Il motore legge l'intervallo «DA x A y» della causale.
--   2. Mette insieme il gruppo delle rate di quel fornitore che scadono il giorno
--      dell'effetto (dentro l'intervallo, se c'e'), con le note di credito citate.
--   3. Se la somma torna AL CENTESIMO e quel fornitore ha un solo effetto in quella
--      data, chiude il gruppo come fa per ogni altro aggancio. La regola di agosto
--      resta intera: si chiude solo cio' che si riscontra al centesimo, mai a fiducia.
--   4. Se non torna, non chiude niente, ma scrive sulla riga il fornitore
--      riconosciuto (cosi' il modale della distinta mostra le SUE rate e non tutte)
--      e fa la domanda giusta, con i numeri: quante rate, quanto sommano, quanto
--      manca.
--
-- MISURA sui dati veri (NZ, distinta 139611727, 30/11/2026, dopo la 487 e la 489).
-- Gruppo delle rate alla scadenza dell'effetto, differenza con l'effetto:
--   MIAN 48.375,23        16 rate  48.664,58   -289,35
--   S.B.A. 16.679,35       4 rate  28.010,35   (due effetti sullo stesso gruppo)
--   GRUPPO F.B. 15.921,06  6 rate  24.727,17  -8.806,11
--   SHINE 12.263,44        6 rate   8.091,65  +4.171,79  (manca roba al gestionale)
--   S.B.A. 11.083,94       4 rate  28.010,35   (due effetti sullo stesso gruppo)
--   TANESINI 6.561,77     21 rate   6.603,86    -42,09
-- Nessuno torna al centesimo: con questa migration nessuno di loro viene chiuso
-- in automatico, e tutti e sei portano il fornitore riconosciuto e una domanda che
-- dice i numeri. Il punto 3 serve alle distinte in cui il gruppo torna davvero.
--
-- Rollback: 20261130_490_distinta_effetto_cumulativo_proposta_ROLLBACK.sql
--
-- NOTA DI APPLICAZIONE. Su NZ questo file e' stato applicato in due passi: prima
-- la versione iniziale, poi `NZ_ONLY_20261130_490b_distinta_gruppo_note_credito_precise.sql`
-- (versionato qui accanto)
-- che ha corretto tre cose nella funzione (le note di credito si prendono solo dai
-- numeri attaccati a «NC» e non da tutti i numeri della causale; il conteggio
-- degli effetti dello stesso fornitore usa la partita quando c'e'; singolare e
-- plurale nel testo). Su Zago e' stato applicato questo file, che contiene gia' la
-- versione corretta. Alla fine `apply_riba_distinta` e `riba_gruppo_proposto` hanno
-- la STESSA impronta md5 sui due tenant (verificato il 30/11/2026:
-- b775f31399db4238cac3c6bdb3267689 e 4da4956ff08faa4ad3f42b3ae20b93eb).
-- =============================================================================

BEGIN;

-- Il gruppo di rate che un effetto cumulativo potrebbe pagare, con i conti.
-- Non scrive niente: legge e riferisce.
CREATE OR REPLACE FUNCTION public.riba_gruppo_proposto(
  p_company uuid,
  p_distinta uuid,
  p_row_no int,
  p_vat text,
  p_nome text,
  p_amt numeric,
  p_due date,
  p_causale text,
  p_used uuid[] DEFAULT ARRAY[]::uuid[])
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
DECLARE
  v_sup      uuid;
  v_nome     text;
  v_da       int;
  v_a        int;
  v_ids      uuid[];
  v_n        int := 0;
  v_somma    numeric := 0;
  v_nc_ids   uuid[];
  v_nc_somma numeric := 0;
  v_effetti  int;
  v_diff     numeric;
  v_testo    text;
BEGIN
  -- 1. Di chi e' l'effetto. Prima la partita (P.IVA o codice fiscale), poi il nome:
  --    il nome vale solo se porta a UN SOLO fornitore.
  SELECT s.id, s.name INTO v_sup, v_nome
    FROM public.suppliers s
   WHERE s.company_id = p_company
     AND COALESCE(p_vat, '') <> ''
     AND (regexp_replace(upper(COALESCE(s.vat_number, '')),     '[^0-9]', '', 'g') = p_vat
       OR regexp_replace(upper(COALESCE(s.partita_iva, '')),    '[^0-9]', '', 'g') = p_vat
       OR regexp_replace(upper(COALESCE(s.fiscal_code, '')),    '[^0-9]', '', 'g') = p_vat
       OR regexp_replace(upper(COALESCE(s.codice_fiscale, '')), '[^0-9]', '', 'g') = p_vat)
   ORDER BY COALESCE(s.is_active, true) DESC
   LIMIT 1;

  IF v_sup IS NULL AND public.riba_prima_parola(p_nome) IS NOT NULL THEN
    SELECT s.id, s.name INTO v_sup, v_nome
      FROM public.suppliers s
     WHERE s.company_id = p_company
       AND (' ' || regexp_replace(upper(COALESCE(s.name, '')), '[^A-Z]', ' ', 'g') || ' ')
           LIKE ('% ' || public.riba_prima_parola(p_nome) || ' %')
       AND (SELECT count(DISTINCT regexp_replace(upper(COALESCE(s2.name, '')), '[^A-Z]', '', 'g'))
              FROM public.suppliers s2
             WHERE s2.company_id = p_company
               AND (' ' || regexp_replace(upper(COALESCE(s2.name, '')), '[^A-Z]', ' ', 'g') || ' ')
                   LIKE ('% ' || public.riba_prima_parola(p_nome) || ' %')) = 1
     ORDER BY COALESCE(s.is_active, true) DESC
     LIMIT 1;
  END IF;

  IF v_sup IS NULL THEN
    RETURN jsonb_build_object(
      'fornitore_trovato', false, 'quadra', false, 'unico_effetto', false, 'rate', '[]'::jsonb,
      'testo', 'non riconosco il fornitore: quella partita non e'' su nessuna scheda e il nome non porta a un fornitore solo');
  END IF;

  -- 2. L'intervallo di fatture citato in causale: «SALDO FT DA 839 A 1131».
  v_da := (regexp_match(upper(COALESCE(p_causale, '')),
             'DA\s*(?:FT|FATT[A-Z]*)?\s*N?\.?\s*([0-9]{1,6})\s*A\s*([0-9]{1,6})'))[1]::int;
  v_a  := (regexp_match(upper(COALESCE(p_causale, '')),
             'DA\s*(?:FT|FATT[A-Z]*)?\s*N?\.?\s*([0-9]{1,6})\s*A\s*([0-9]{1,6})'))[2]::int;

  -- 3. Le rate di quel fornitore che scadono il giorno dell'effetto.
  SELECT array_agg(py.id ORDER BY py.invoice_number), count(*), COALESCE(sum(py.gross_amount), 0)
    INTO v_ids, v_n, v_somma
    FROM public.payables py
   WHERE py.company_id = p_company
     AND py.supplier_id = v_sup
     AND py.gross_amount > 0
     AND COALESCE(py.status::text, '') <> 'annullato'
     AND NOT COALESCE(py.is_placeholder, false)
     AND py.bank_transaction_id IS NULL
     AND py.due_date = p_due
     AND COALESCE(py.payment_method::text, '') LIKE 'riba%'
     AND NOT (py.id = ANY (COALESCE(p_used, ARRAY[]::uuid[])))
     AND (v_da IS NULL
          OR (regexp_match(COALESCE(py.invoice_number, ''), '([0-9]+)'))[1]::int BETWEEN v_da AND v_a);

  -- 4. Le note di credito citate in causale, aperte e dello stesso fornitore.
  -- Solo i numeri che nella causale stanno ATTACCATI a «NC»: «NC 151 E 171»,
  -- «142NC», «NC4731-4767-...». Gli altri numeri della causale (l'intervallo delle
  -- fatture, un «+ DIFF 30») non sono note di credito.
  WITH nc_nums AS (
    SELECT m[1] AS num FROM regexp_matches(upper(COALESCE(p_causale, '')), 'N\.?C\.?\s*([0-9]{2,6})', 'g') m
    UNION
    SELECT m[1] FROM regexp_matches(upper(COALESCE(p_causale, '')), '([0-9]{2,6})\s*N\.?C\.?', 'g') m
    UNION
    SELECT m[1] FROM regexp_matches(
             COALESCE(substring(upper(COALESCE(p_causale, '')) from 'N\.?C\.?(.*)$'), ''),
             '([0-9]{3,6})', 'g') m
  )
  SELECT array_agg(py.id), COALESCE(sum(py.gross_amount), 0)
    INTO v_nc_ids, v_nc_somma
    FROM public.payables py
   WHERE py.company_id = p_company
     AND py.supplier_id = v_sup
     AND py.gross_amount < 0
     AND COALESCE(py.status::text, '') <> 'annullato'
     AND NOT COALESCE(py.closed_manually, false)
     AND py.bank_transaction_id IS NULL
     AND NOT (py.id = ANY (COALESCE(p_used, ARRAY[]::uuid[])))
     -- una nota di credito si compensa quando c'e' gia': non quelle che scadono dopo
     AND COALESCE(py.due_date, p_due) <= p_due
     AND EXISTS (SELECT 1 FROM nc_nums n
                  WHERE COALESCE(py.invoice_number, '') ~ ('(^|[^0-9])0*' || n.num || '([^0-9]|$)'));

  -- 5. Quanti effetti ha questo fornitore in questa distinta con questa scadenza.
  --    Con due o piu' non si sa come dividere il gruppo: non si chiude niente.
  SELECT count(*) INTO v_effetti
    FROM public.riba_distinta_lines rl
   WHERE rl.distinta_id = p_distinta
     AND rl.raw_due_date = p_due
     AND rl.raw_amount > 0
     AND (CASE WHEN COALESCE(p_vat, '') <> ''
               THEN regexp_replace(upper(COALESCE(rl.raw_vat, '')), '[^0-9]', '', 'g') = p_vat
               ELSE public.riba_prima_parola(rl.raw_supplier) IS NOT NULL
                    AND public.riba_prima_parola(rl.raw_supplier) = public.riba_prima_parola(p_nome)
          END);

  v_diff := round(p_amt - (v_somma + COALESCE(v_nc_somma, 0)), 2);

  IF v_n = 0 THEN
    v_testo := format('il fornitore e'' %s, ma non ha rate aperte con metodo Ri.Ba. che scadano il %s',
                      v_nome, to_char(p_due, 'DD/MM/YYYY'));
  ELSIF v_diff = 0 THEN
    v_testo := format('il fornitore e'' %s: %s che scade il %s torna esatta all''importo dell''effetto',
                      v_nome,
                      CASE WHEN v_n = 1 THEN 'una rata' ELSE v_n || ' rate' END,
                      to_char(p_due, 'DD/MM/YYYY'));
  ELSE
    v_testo := format('il fornitore e'' %s: ha %s che scadono il %s per %s%s. L''effetto e'' %s, quindi %s %s. Non chiudo niente da solo: apri la distinta e componi l''effetto a mano.',
                      v_nome,
                      CASE WHEN v_n = 1 THEN 'una rata' ELSE v_n || ' rate' END,
                      to_char(p_due, 'DD/MM/YYYY'), public.fn_eur_it(v_somma),
                      CASE WHEN COALESCE(v_nc_somma, 0) <> 0
                           THEN ', piu'' note di credito citate per ' || public.fn_eur_it(abs(v_nc_somma))
                           ELSE '' END,
                      public.fn_eur_it(p_amt),
                      CASE WHEN v_diff > 0 THEN 'mancano' ELSE 'ci sono di troppo' END,
                      public.fn_eur_it(abs(v_diff)));
    IF v_effetti > 1 THEN
      v_testo := v_testo || format(' Attenzione: in questa distinta questo fornitore ha %s effetti con la stessa scadenza, quindi il gruppo va diviso fra loro.', v_effetti);
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'fornitore_trovato', true,
    'fornitore_id', v_sup,
    'fornitore', v_nome,
    'da', v_da, 'a', v_a,
    'rate', COALESCE(to_jsonb(v_ids || COALESCE(v_nc_ids, ARRAY[]::uuid[])), '[]'::jsonb),
    'n', v_n,
    'somma', round(v_somma + COALESCE(v_nc_somma, 0), 2),
    'differenza', v_diff,
    'quadra', (v_n > 0 AND v_diff = 0),
    'unico_effetto', (v_effetti <= 1),
    'testo', v_testo);
END;
$function$;

COMMENT ON FUNCTION public.riba_gruppo_proposto(uuid, uuid, int, text, text, numeric, date, text, uuid[]) IS
  '490: il gruppo di rate che un effetto cumulativo di distinta RiBa potrebbe pagare, con somma e differenza. Legge e riferisce, non scrive.';

REVOKE ALL ON FUNCTION public.riba_gruppo_proposto(uuid, uuid, int, text, text, numeric, date, text, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.riba_gruppo_proposto(uuid, uuid, int, text, text, numeric, date, text, uuid[])
  TO authenticated, service_role;

-- Gli innesti nel motore, sul testo vivo.
DO $patch$
DECLARE v_def text; v_new text;
BEGIN
  SELECT pg_get_functiondef('public.apply_riba_distinta(uuid,jsonb,text)'::regprocedure) INTO v_def;

  -- A) la variabile del gruppo
  IF position('  v_summary jsonb;' in v_def) = 0 THEN
    RAISE EXCEPTION '490: non trovo il DECLARE di apply_riba_distinta';
  END IF;
  v_new := replace(v_def, '  v_summary jsonb;', '  v_summary jsonb;
  v_grp jsonb;  -- 490: il gruppo proposto per un effetto cumulativo');

  -- B) il gruppo si calcola quando ne' i numeri ne' il ripiego hanno dato una rata,
  --    e si chiude solo se torna al centesimo ed e' l'unico effetto di quel giorno.
  IF position('    -- Due combinazioni alla pari: non si sceglie.' in v_new) = 0 THEN
    RAISE EXCEPTION '490: non trovo il punto dove innestare il gruppo';
  END IF;
  v_new := replace(v_new,
'    -- Due combinazioni alla pari: non si sceglie.',
'    -- 490: effetto cumulativo. Il gruppo delle rate che scadono quel giorno (dentro
    -- l''intervallo «DA x A y», se la causale lo porta) con le note di credito citate.
    -- Si chiude solo se torna al centesimo e se quel fornitore ha un solo effetto
    -- in quella data: con due non si sa come dividere il gruppo.
    v_grp := NULL;
    IF v_best IS NULL AND v_second_dist IS NULL THEN
      v_grp := public.riba_gruppo_proposto(v_company, d.id, r.row_no, r.vat, r.benef, r.amt, r.due, r.causale, v_used);
      IF COALESCE((v_grp->>''quadra'')::boolean, false) AND COALESCE((v_grp->>''unico_effetto'')::boolean, false) THEN
        SELECT array_agg(x::uuid) INTO v_best FROM jsonb_array_elements_text(v_grp->''rate'') x;
        v_best_dist := 0; v_best_diff := 0;
      END IF;
    END IF;

    -- Due combinazioni alla pari: non si sceglie.');

  -- C) la domanda dice cosa ha trovato, e la riga si porta il fornitore riconosciuto
  IF position('UPDATE public.riba_distinta_lines SET match_status = ''unmatched'', note = ''rate non trovate'' WHERE id = v_line_id;' in v_new) = 0 THEN
    RAISE EXCEPTION '490: non trovo il ramo delle rate non trovate';
  END IF;
  v_new := replace(v_new,
'        UPDATE public.riba_distinta_lines SET match_status = ''unmatched'', note = ''rate non trovate'' WHERE id = v_line_id;',
'        -- 490: la riga si porta il fornitore riconosciuto, cosi'' il modale della
        -- distinta mostra le SUE rate, e la nota dice cosa e'' stato trovato.
        UPDATE public.riba_distinta_lines
           SET match_status = ''unmatched'',
               matched_supplier_id = COALESCE(matched_supplier_id, NULLIF(v_grp->>''fornitore_id'', '''')::uuid),
               note = CASE WHEN COALESCE((v_grp->>''n'')::int, 0) > 0
                           THEN (v_grp->>''n'') || '' rate il '' || to_char(r.due, ''DD/MM/YYYY'')
                                || '' per '' || public.fn_eur_it((v_grp->>''somma'')::numeric)
                                || '', differenza '' || public.fn_eur_it((v_grp->>''differenza'')::numeric)
                           ELSE ''rate non trovate'' END
         WHERE id = v_line_id;');

  IF position('ma nel gestionale non trovo rate che tornino. Le fatture sono registrate?' in v_new) = 0 THEN
    RAISE EXCEPTION '490: non trovo il testo della domanda da sostituire';
  END IF;
  v_new := replace(v_new,
'             format(''Nella distinta %s c''''e'''' un effetto di %s a favore di %s (P.IVA %s) con scadenza %s («%s»), ma nel gestionale non trovo rate che tornino. Le fatture sono registrate?'',
                    COALESCE(d.supporto, d.file_name, ''''), public.fn_eur_it(r.amt), COALESCE(r.benef, ''?''), COALESCE(NULLIF(r.vat, ''''), ''?''),
                    to_char(r.due, ''DD/MM/YYYY''), left(COALESCE(r.causale, ''''), 120)),',
'             format(''Nella distinta %s c''''e'''' un effetto di %s a favore di %s (P.IVA %s) con scadenza %s («%s»): %s'',
                    COALESCE(d.supporto, d.file_name, ''''), public.fn_eur_it(r.amt), COALESCE(r.benef, ''?''), COALESCE(NULLIF(r.vat, ''''), ''?''),
                    to_char(r.due, ''DD/MM/YYYY''), left(COALESCE(r.causale, ''''), 120),
                    COALESCE(v_grp->>''testo'', ''nel gestionale non trovo rate che tornino'')),');

  IF v_new = v_def THEN
    RAISE EXCEPTION '490: gli innesti non hanno cambiato niente';
  END IF;
  IF position('riba_gruppo_proposto' in v_new) = 0 THEN
    RAISE EXCEPTION '490: nel testo nuovo manca la chiamata al gruppo proposto';
  END IF;

  EXECUTE v_new;
END
$patch$;

COMMIT;

-- =============================================================================
-- VERIFICA (NZ e Zago)
--   SELECT public.riba_gruppo_proposto(
--            (SELECT company_id FROM public.riba_distinta_lines WHERE id = '<riga>'),
--            '<distinta>', <row_no>, '09215381212', 'MIAN SRL POGGIOMARINO80040NA',
--            48375.23, DATE '2026-11-30', 'SALDO FT DA 839 A 1131-NC 151 E 171');
--   Atteso su NZ: fornitore MIAN SRL, 16 rate, differenza -289,35, quadra false.
--
--   SELECT md5(prosrc) FROM pg_proc
--    WHERE oid = 'public.apply_riba_distinta(uuid,jsonb,text)'::regprocedure;
--   La stessa impronta su NZ e su Zago.
-- =============================================================================

-- =============================================================================
-- 490b — Distinta RiBa: le note di credito dell'effetto si prendono solo dai
--        numeri attaccati a «NC», e il testo torna in italiano corretto
-- Applicata SOLO su NZ: su Zago il file della 490 conteneva gia' questa versione
-- della funzione, quindi non serviva un secondo passaggio.
-- =============================================================================
--
-- PERCHE' ESISTE. La 490 e' stata applicata su NZ in due passi. Provandola sui dati
-- veri (distinta MPS 139611727) la prima versione sbagliava tre cose:
--   * le note di credito: cercava TUTTI i numeri della causale, quindi su «SALDO FT
--     DA 839 A 1131-NC 151 E 171» pescava anche note di credito con 839 o 1131 nel
--     numero, e diceva «note di credito citate per 694,79 €» invece di 521,55 €;
--   * il conteggio degli effetti dello stesso fornitore nella distinta: l'OR sul nome
--     allargava anche dove la partita c'era, e diceva «5 effetti» a chi ne aveva uno;
--   * «1 rate che scadono»: singolare e plurale.
-- Questo file e' la funzione corretta, cioe' quella che sta nel file della 490.
-- A fine giornata `riba_gruppo_proposto` ha la stessa impronta md5 sui due tenant
-- (verificato: 4da4956ff08faa4ad3f42b3ae20b93eb prima della 492).
--
-- Rollback: non serve. La versione buona e' questa; per tornare indietro si usa il
-- ROLLBACK della 490, che toglie gli innesti dal motore.
-- =============================================================================

BEGIN;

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

COMMIT;

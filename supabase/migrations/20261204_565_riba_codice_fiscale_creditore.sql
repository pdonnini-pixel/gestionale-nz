-- 565: le distinte RiBa riconoscono il fornitore anche dal codice fiscale con le lettere.
--
-- Perche'. La distinta MPS identifica il creditore con la P.IVA, ma per le ditte individuali
-- (NOIR DI NIGRO PATRIZIA, MANICHINI MODA DI GRANCHI) con il codice fiscale della titolare,
-- 16 caratteri con lettere. apply_riba_distinta, riba_gruppo_proposto e riba_stesso_fornitore
-- normalizzavano il codice con regexp_replace(upper(...), '[^0-9]', '', 'g'): toglievano le
-- lettere, e quello che restava non era uguale a nessuna anagrafica. Misura del 04/12/2026
-- su NZ: 8 effetti (7 NOIR, 1 MANICHINI) mai riconosciuti, anche con anagrafica giusta.
--
-- Cosa cambia.
-- 1. public.riba_id_norm(text): maiuscolo, solo lettere e cifre, «IT» davanti a una P.IVA di
--    11 cifre tolto. Una P.IVA resta come prima; un codice fiscale tiene le lettere.
-- 2. Le tre funzioni usano riba_id_norm su tutti e due i lati del confronto (anche p_vat,
--    cosi' una chiamata con il codice grezzo funziona lo stesso).
-- 3. apply_riba_distinta cerca il fornitore anche su fiscal_code e codice_fiscale (prima solo
--    vat_number e partita_iva nella ricerca per numero di fattura).
-- Il resto delle funzioni non cambia: le modifiche sono sostituzioni di testo sulla
-- definizione viva, con il controllo che ognuna trovi esattamente quello che deve.
-- Le definizioni di prima restano in _bkp_riba_id_norm_565 per il rollback.
-- Va con la correzione del lettore dei PDF (src/lib/documentiBanca.ts), che fino a oggi
-- prendeva solo 11 cifre e lasciava il codice fiscale vuoto.

BEGIN;

CREATE OR REPLACE FUNCTION public.riba_id_norm(p text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT CASE WHEN v ~ '^IT[0-9]{11}$' THEN substr(v, 3) ELSE v END
  FROM (SELECT regexp_replace(upper(COALESCE(p, '')), '[^0-9A-Z]', '', 'g') AS v) z;
$$;
REVOKE ALL ON FUNCTION public.riba_id_norm(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.riba_id_norm(text) TO authenticated, service_role;

CREATE TABLE IF NOT EXISTS public._bkp_riba_id_norm_565 (
  proname text PRIMARY KEY,
  def text NOT NULL,
  saved_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public._bkp_riba_id_norm_565 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_riba_id_norm_565 FROM anon, authenticated;

DO $mig$
DECLARE
  f text;
  v_def text;
  v_new text;
  v_re constant text := 'regexp_replace\(upper\(COALESCE\(([a-z0-9_.]+), ''''\)\),\s*''\[\^0-9\]'', '''', ''g''\)';
  v_n int;
  v_att int;
BEGIN
  FOREACH f IN ARRAY ARRAY['riba_stesso_fornitore', 'riba_gruppo_proposto', 'apply_riba_distinta'] LOOP
    SELECT pg_get_functiondef(p.oid) INTO v_def
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = f;
    IF v_def IS NULL THEN RAISE EXCEPTION '565: funzione % assente', f; END IF;
    IF v_def LIKE '%riba_id_norm%' THEN
      RAISE NOTICE '565: % gia'' aggiornata', f;
      CONTINUE;
    END IF;
    INSERT INTO public._bkp_riba_id_norm_565 (proname, def) VALUES (f, v_def)
      ON CONFLICT (proname) DO NOTHING;

    -- a) ogni normalizzazione «solo cifre» di una colonna diventa riba_id_norm
    v_n := (SELECT count(*) FROM regexp_matches(v_def, v_re, 'g'));
    v_new := regexp_replace(v_def, v_re, 'public.riba_id_norm(\1)', 'g');

    IF f IN ('riba_stesso_fornitore', 'riba_gruppo_proposto') THEN
      v_att := CASE f WHEN 'riba_stesso_fornitore' THEN 9 ELSE 5 END;
      IF v_n <> v_att THEN
        RAISE EXCEPTION '565: in % attese % normalizzazioni, trovate %', f, v_att, v_n;
      END IF;
      -- b) anche p_vat, se arriva grezzo
      v_new := replace(v_new, ') = p_vat', ') = public.riba_id_norm(p_vat)');
      -- e la guardia sul codice vuoto guarda il codice normalizzato: un «-» non vale
      -- come codice e non deve combaciare con i fornitori senza P.IVA
      v_new := replace(v_new, 'COALESCE(p_vat, '''') <> ''''', 'public.riba_id_norm(p_vat) <> ''''');
    ELSE
      IF v_n <> 3 THEN RAISE EXCEPTION '565: in apply_riba_distinta attese 3 normalizzazioni, trovate %', v_n; END IF;
      -- c) il codice della riga, letto dal file
      IF position('regexp_replace(upper(COALESCE(x->>''vat'', '''')), ''[^0-9]'', '''', ''g'') AS vat' IN v_new) = 0 THEN
        RAISE EXCEPTION '565: normalizzazione della riga non trovata';
      END IF;
      v_new := replace(v_new,
        'regexp_replace(upper(COALESCE(x->>''vat'', '''')), ''[^0-9]'', '''', ''g'') AS vat',
        'public.riba_id_norm(x->>''vat'') AS vat');
      -- d) il fornitore anche per codice fiscale
      IF position('OR public.riba_id_norm(s.partita_iva) = r.vat)))' IN v_new) = 0 THEN
        RAISE EXCEPTION '565: ricerca del fornitore per P.IVA non trovata';
      END IF;
      v_new := replace(v_new,
        'OR public.riba_id_norm(s.partita_iva) = r.vat)))',
        'OR public.riba_id_norm(s.partita_iva) = r.vat'
        || E'\n                                             OR public.riba_id_norm(s.fiscal_code) = r.vat'
        || E'\n                                             OR public.riba_id_norm(s.codice_fiscale) = r.vat)))  -- 565');
    END IF;

    IF v_new ~ '''\[\^0-9\]''' AND f <> 'apply_riba_distinta' THEN
      RAISE EXCEPTION '565: in % resta una normalizzazione solo cifre', f;
    END IF;
    EXECUTE v_new;
  END LOOP;
END
$mig$;

COMMIT;

-- Verifica:
-- SELECT public.riba_id_norm('IT 01234567890'), public.riba_id_norm('rssmra80a41h501u');
-- SELECT proname, pg_get_functiondef(oid) LIKE '%riba_id_norm%' FROM pg_proc
--  WHERE proname IN ('riba_stesso_fornitore','riba_gruppo_proposto','apply_riba_distinta');

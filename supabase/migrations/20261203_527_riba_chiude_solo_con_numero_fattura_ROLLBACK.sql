-- ROLLBACK 527: apply_riba_distinta torna come prima (ripiego senza numero di fattura e gruppo
-- cumulativo senza intervallo di nuovo ammessi). Nessun dato toccato.
DO $mig$
DECLARE
  v_def text := pg_get_functiondef('public.apply_riba_distinta'::regproc);
  a1 constant text := 'AND (v_n > 0 AND EXISTS (SELECT 1 FROM jsonb_array_elements(v_nums) e';
  b1 constant text := 'AND (v_n = 0 OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_nums) e';
  a2 constant text := ' AND (v_grp->>''da'') IS NOT NULL THEN  -- 527: solo se la causale dice quali fatture';
  b2 constant text := ' THEN';
  a3 constant text := 'CASE WHEN COALESCE((v_grp->>''quadra'')::boolean, false) AND (v_grp->>''da'') IS NULL THEN COALESCE(v_grp->>''testo'', '''') || '' Non lo chiudo da solo: la causale non dice quali fatture paga. Controlla e confermalo a mano dallo Scadenzario, «Abbina effetti RiBa».'' ELSE COALESCE(v_grp->>''testo'', ''nel gestionale non trovo rate che tornino'') END';
  b3 constant text := 'COALESCE(v_grp->>''testo'', ''nel gestionale non trovo rate che tornino'')';
BEGIN
  IF strpos(v_def, a1) = 0 OR strpos(v_def, a2) = 0 THEN
    RAISE EXCEPTION 'ROLLBACK 527: la funzione non ha le modifiche della 527';
  END IF;
  EXECUTE replace(replace(replace(v_def, a1, b1), a2, b2), a3, b3);
END
$mig$;

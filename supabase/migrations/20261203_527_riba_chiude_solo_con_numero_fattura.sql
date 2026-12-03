-- 527: Distinta RiBa, un effetto si chiude da solo SOLO se corrispondono importo al centesimo,
-- fornitore (partita IVA o ragione sociale) e numero di fattura (Patrizio, 03/12/2026: «le fatture
-- tornano al centesimo e corrispondono per ragione sociale, partita IVA e numero di fattura:
-- chiudile in automatico»). NZ + Zago. Nessun dato toccato: cambiano solo le chiusure future.
--
-- In apply_riba_distinta tre strade chiudevano un effetto:
--   1. numeri di fattura della causale + partita IVA + importo: resta com'e' (rispetta la regola;
--      la tolleranza di 2 centesimi copre gli arrotondamenti delle rate);
--   2. ripiego «una sola rata del fornitore con quell'importo»: chiudeva anche quando la causale
--      non portava nessun numero di fattura. Ora solo se la causale porta un numero e la rata lo ha;
--   3. effetto cumulativo (490): chiudeva il gruppo delle rate del giorno anche senza sapere quali
--      fatture. Ora solo se la causale dice quali (intervallo «DA x A y»).
-- Quando un gruppo torna esatto ma la causale non dice quali fatture, la domanda in chat lo dice
-- e rimanda all'abbinamento a mano. Quello che non si chiude resta «non trovato» o «ambiguo», con la domanda nella chat di
-- Documenti banca e l'abbinamento a mano dalla finestra della distinta, come oggi.
--
-- Misura del 03/12/2026 su NZ: 102 effetti chiusi, 41 con causale senza numeri di fattura
-- (in parte chiusi a mano), 23 cumulativi senza intervallo. Zago: 56 chiusi, tutti con il numero.
-- Gli effetti gia' chiusi non cambiano.
--
-- La funzione si modifica sul posto (sostituzione di due pezzi del testo, uguale su NZ e Zago:
-- md5 ded2ca732ca660a39a3ca6f6428e2f88 al 03/12/2026). Se un pezzo non c'e' la migration si ferma.

DO $mig$
DECLARE
  v_def text := pg_get_functiondef('public.apply_riba_distinta'::regproc);
  v_nuova text;
  a1 constant text := 'AND (v_n = 0 OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_nums) e';
  b1 constant text := 'AND (v_n > 0 AND EXISTS (SELECT 1 FROM jsonb_array_elements(v_nums) e';
  a2 constant text := 'IF COALESCE((v_grp->>''quadra'')::boolean, false) AND COALESCE((v_grp->>''unico_effetto'')::boolean, false) THEN';
  b2 constant text := 'IF COALESCE((v_grp->>''quadra'')::boolean, false) AND COALESCE((v_grp->>''unico_effetto'')::boolean, false) AND (v_grp->>''da'') IS NOT NULL THEN  -- 527: solo se la causale dice quali fatture';
  -- la domanda in chat dice perche' un gruppo che torna non si e' chiuso e cosa fare (revisore database)
  a3 constant text := 'COALESCE(v_grp->>''testo'', ''nel gestionale non trovo rate che tornino'')';
  b3 constant text := 'CASE WHEN COALESCE((v_grp->>''quadra'')::boolean, false) AND (v_grp->>''da'') IS NULL THEN COALESCE(v_grp->>''testo'', '''') || '' Non lo chiudo da solo: la causale non dice quali fatture paga. Controlla e confermalo a mano dallo Scadenzario, «Abbina effetti RiBa».'' ELSE COALESCE(v_grp->>''testo'', ''nel gestionale non trovo rate che tornino'') END';
BEGIN
  IF strpos(v_def, b1) > 0 AND strpos(v_def, b2) > 0 AND strpos(v_def, b3) > 0 THEN
    RAISE NOTICE '527 gia'' applicata';
    RETURN;
  END IF;
  IF (length(v_def) - length(replace(v_def, a1, ''))) / length(a1) <> 1 THEN
    RAISE EXCEPTION '527: il ripiego della distinta non e'' come atteso, migration fermata';
  END IF;
  IF (length(v_def) - length(replace(v_def, a2, ''))) / length(a2) <> 1 THEN
    RAISE EXCEPTION '527: la chiusura dell''effetto cumulativo non e'' come attesa, migration fermata';
  END IF;
  IF (length(v_def) - length(replace(v_def, a3, ''))) / length(a3) <> 1 THEN
    RAISE EXCEPTION '527: il testo della domanda non e'' come atteso, migration fermata';
  END IF;
  v_nuova := replace(replace(replace(v_def, a1, b1), a2, b2), a3, b3);
  EXECUTE v_nuova;
END
$mig$;

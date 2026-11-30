-- =============================================================================
-- ROLLBACK 490 — il motore torna a dire «le fatture sono registrate?»
-- =============================================================================
-- La funzione di lettura `riba_gruppo_proposto` resta: non decide niente da sola.
-- Si tolgono i tre innesti da apply_riba_distinta. Conseguenza: gli effetti
-- cumulativi tornano a finire fra le «rate non trovate» senza dire di chi sono,
-- quante rate ci sono e quanto manca, e la riga non porta piu' il fornitore
-- riconosciuto (quindi il modale della distinta torna a mostrare tutte le rate).
-- =============================================================================

BEGIN;

DO $patch$
DECLARE v_def text; v_new text;
BEGIN
  SELECT pg_get_functiondef('public.apply_riba_distinta(uuid,jsonb,text)'::regprocedure) INTO v_def;

  -- il testo della domanda
  v_new := replace(v_def,
'             format(''Nella distinta %s c''''e'''' un effetto di %s a favore di %s (P.IVA %s) con scadenza %s («%s»): %s'',
                    COALESCE(d.supporto, d.file_name, ''''), public.fn_eur_it(r.amt), COALESCE(r.benef, ''?''), COALESCE(NULLIF(r.vat, ''''), ''?''),
                    to_char(r.due, ''DD/MM/YYYY''), left(COALESCE(r.causale, ''''), 120),
                    COALESCE(v_grp->>''testo'', ''nel gestionale non trovo rate che tornino'')),',
'             format(''Nella distinta %s c''''e'''' un effetto di %s a favore di %s (P.IVA %s) con scadenza %s («%s»), ma nel gestionale non trovo rate che tornino. Le fatture sono registrate?'',
                    COALESCE(d.supporto, d.file_name, ''''), public.fn_eur_it(r.amt), COALESCE(r.benef, ''?''), COALESCE(NULLIF(r.vat, ''''), ''?''),
                    to_char(r.due, ''DD/MM/YYYY''), left(COALESCE(r.causale, ''''), 120)),');

  -- la riga che si porta il fornitore e la nota
  v_new := replace(v_new,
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
         WHERE id = v_line_id;',
'        UPDATE public.riba_distinta_lines SET match_status = ''unmatched'', note = ''rate non trovate'' WHERE id = v_line_id;');

  -- il blocco del gruppo
  v_new := replace(v_new,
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

    -- Due combinazioni alla pari: non si sceglie.',
'    -- Due combinazioni alla pari: non si sceglie.');

  -- la variabile
  v_new := replace(v_new, '  v_summary jsonb;
  v_grp jsonb;  -- 490: il gruppo proposto per un effetto cumulativo', '  v_summary jsonb;');

  IF position('riba_gruppo_proposto' in v_new) > 0 OR position('v_grp' in v_new) > 0 THEN
    RAISE EXCEPTION 'Rollback 490: nel testo restano pezzi del gruppo proposto, non ho trovato tutto';
  END IF;
  IF v_new = v_def THEN
    RAISE EXCEPTION 'Rollback 490: non ho trovato niente da rimettere a posto';
  END IF;

  EXECUTE v_new;
END
$patch$;

COMMIT;

-- Per togliere anche la funzione di lettura:
--   DROP FUNCTION IF EXISTS public.riba_gruppo_proposto(uuid, uuid, int, text, text, numeric, date, text, uuid[]);

-- =============================================================================
-- NZ_ONLY — Distinta 139611727: chiuse le cinque domande rimaste aperte
-- Applicata su NZ il 02/12/2026 via MCP. Dati NZ-specifici: non si replica.
-- Solo UPDATE su `bank_document_questions`. Nessun dato operativo toccato.
-- =============================================================================
--
-- IL CASO. Le cinque domande nate il 30/11 («apri la distinta e componi l'effetto
-- a mano») sono senza oggetto: la 518 ha composto tutti e cinque gli effetti.
-- Subito dopo, i tre addebiti della banca sono stati agganciati chiamando
-- `riba_distinta_addebiti(distinta, true)` (la funzione della migration 491): non
-- lo fa questa migration e non lo fa la 518, e' una chiamata a parte, fatta il
-- 02/12 dopo la composizione. Le domande restavano aperte solo perche' nessuno le
-- aveva chiuse, e il numerino accanto a Banche le contava ancora.
--
-- COSA FA. Porta a «risolta» le domande delle righe 2, 3, 5, 14 e 17 di quella
-- distinta, scrivendo in `resolution` con che cosa e' stato composto l'effetto.
-- `resolved_by` resta NULL: non e' stata una persona dalla pagina, e' stata la
-- migration 518.
--
-- GUARDIE: tocca solo le domande di questa distinta che sono ancora aperte e la
-- cui riga risulta `confirmed`; si ferma se non ne trova cinque.
--
-- Rollback: NZ_ONLY_20261202_520_domande_distinta_risolte_ROLLBACK.sql
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_distinta CONSTANT uuid := '7d739331-f9ba-4849-aed0-b62505b9fcc5';
  v_tocche int;
BEGIN
  UPDATE public.bank_document_questions q
     SET status = 'risolta',
         resolution = 'Risolta il 02/12/2026: l''effetto e'' stato composto con le rate che lo '
                      || 'scadenzario del fornitore indica (risposte arrivate tramite Sabrina il '
                      || '02/12), e l''addebito della banca e'' agganciato. Composizione fatta '
                      || 'dalla migration 518 su richiesta di Patrizio.',
         resolved_at = now(),
         updated_at = now()
    FROM public.riba_distinta_lines l
   WHERE l.id IS NOT NULL
     AND q.riba_distinta_id = v_distinta
     AND q.status = 'aperta'
     AND l.distinta_id = v_distinta
     AND l.row_no = (q.context->>'row_no')::int
     AND l.match_status = 'confirmed';
  GET DIAGNOSTICS v_tocche = ROW_COUNT;

  IF v_tocche <> 5 THEN
    RAISE EXCEPTION '520: chiuse % domande invece di 5, annullo', v_tocche;
  END IF;

  RAISE NOTICE '520: cinque domande chiuse';
END $$;

COMMIT;

-- =============================================================================
-- VERIFICA
--   SELECT count(*) FROM public.bank_document_questions
--    WHERE riba_distinta_id = '7d739331-f9ba-4849-aed0-b62505b9fcc5' AND status = 'aperta';
--   Deve dare 0.
-- =============================================================================

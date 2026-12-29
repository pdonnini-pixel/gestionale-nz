-- ROLLBACK di NZ_ONLY_20261229_624_domande_aperte_di_oggi.sql — solo NZ.
--
-- Riapre le domande che la 624 ha chiuso, rimettendo stato e risoluzione dal
-- backup. Si ferma se il backup non c'e'.
--
-- NON tocca i collegamenti busta-disposizione (`payroll_payment_links`) creati
-- dall'abbinamento: sono dati veri e verificati al centesimo (le sette buste di
-- VALMONTONE ottobre fanno 7.152,86 € = 7.082,43 + 70,43, gli importi delle due
-- disposizioni). Toglierli vorrebbe dire far risultare di nuovo non pagate buste
-- che sono state pagate. Chi proprio volesse disfarli deve farlo a mano.
--
-- NON toglie i messaggi di sistema scritti nei thread: restano come traccia.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public._bkp_domande_624_20261229') IS NULL THEN
    RAISE EXCEPTION 'Manca il backup della 624: non si riapre niente alla cieca';
  END IF;
END $$;

-- Solo le domande che ha chiuso la 624, cioe' quelle con la risoluzione scritta dal
-- controllo automatico e senza una persona che le abbia decise. Senza questi due
-- filtri si riaprivano anche quelle a cui Sabrina ha risposto dopo il 29/12,
-- cancellandone la risposta (rilievo del revisore del database). L'ultimo NOT EXISTS
-- evita di violare l'indice unico sulle domande aperte, se nel frattempo ne e' nata
-- una nuova con la stessa chiave.
UPDATE public.bank_document_questions q SET
  status      = b.status,
  resolution  = b.resolution,
  resolved_at = b.resolved_at,
  updated_at  = now()
FROM public._bkp_domande_624_20261229 b
WHERE q.id = b.id
  AND q.status <> b.status
  AND q.resolution LIKE 'Chiusa da sola%'
  AND q.resolved_by IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.bank_document_questions a
     WHERE a.company_id = q.company_id AND a.subject_key = q.subject_key
       AND a.status = 'aperta' AND a.id <> q.id);

COMMIT;

-- ROLLBACK di NZ_ONLY_20261214_572_humatics_aggancio_sbagliato.sql — solo NZ.
--
-- Riporta tutto com'era prima, leggendo dai backup della 572. Non inventa nessun
-- valore: ogni campo torna da _bkp_humatics_572_payables_20261214 e
-- _bkp_humatics_572_log_20261214. Se i backup non ci sono, o se nel frattempo
-- qualcuno ha toccato quelle righe, si ferma senza scrivere niente: sovrascrivere
-- un pagamento o una nota arrivati dopo sarebbe perdere dati (rilievo del revisore
-- del database, 14/12).
--
-- Nota: al momento del backup tutte e quattro le scadenze avevano
-- closed_manually = false e manual_close_reason NULL; i due campi si ripristinano
-- lo stesso, perche' la 572 puo' averli spenti col trigger
-- trg_payable_zz_clear_stale_manual_close.

BEGIN;

DO $$
DECLARE
  v_n integer;
BEGIN
  IF to_regclass('public._bkp_humatics_572_payables_20261214') IS NULL
     OR to_regclass('public._bkp_humatics_572_log_20261214') IS NULL
     OR to_regclass('public._bkp_humatics_572_mov_20261214') IS NULL THEN
    RAISE EXCEPTION 'Backup della 572 mancanti: rollback non eseguibile';
  END IF;

  -- i backup devono essere pieni: con un backup vuoto gli UPDATE non farebbero
  -- niente e il rollback finirebbe «bene» senza aver ripristinato nulla
  SELECT count(*) INTO v_n FROM public._bkp_humatics_572_payables_20261214;
  IF v_n <> 4 THEN
    RAISE EXCEPTION 'Nel backup delle scadenze ci sono % righe invece di 4', v_n;
  END IF;
  SELECT count(*) INTO v_n FROM public._bkp_humatics_572_log_20261214;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'Nel backup del log ci sono % righe invece di 1', v_n;
  END IF;
  SELECT count(*) INTO v_n FROM public._bkp_humatics_572_mov_20261214;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'Nel backup del movimento ci sono % righe invece di 1', v_n;
  END IF;

  -- le righe devono essere ancora come le ha lasciate la 572
  SELECT count(*) INTO v_n FROM public.payables
   WHERE id = '35fff9a0-e9b1-45c2-bb39-322a0e030a11'
     AND bank_transaction_id IS NULL
     AND COALESCE(amount_paid, 0) = 0;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'La 26103688 non e'' piu'' come l''ha lasciata la 572 (aperta e senza movimento): qualcuno l''ha toccata, rollback fermato';
  END IF;

  SELECT count(*) INTO v_n FROM public.payables
   WHERE id IN ('89085f16-c6db-4c9f-9eef-a2c5b197c424',
                'baa60ff8-2506-4e56-a2c2-9df767d66a7c',
                'e291ad97-8eae-472e-8c04-0a164023f873')
     AND bank_transaction_id = 'da5e6222-90cc-4a23-a279-4cf8648aab12';
  IF v_n <> 3 THEN
    RAISE EXCEPTION 'Le tre fatture della distinta non sono piu'' agganciate al movimento del 01/12 (trovate %): rollback fermato', v_n;
  END IF;

  SELECT count(*) INTO v_n FROM public.reconciliation_log
   WHERE id = '42385359-b614-4665-93eb-d6840ba69b1e' AND status = 'rejected';
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'La riga di log dell''aggancio a mano non e'' piu'' rejected: rollback fermato';
  END IF;
END $$;

-- 1. Via le tre righe di log scritte dalla 572 (solo quelle: collegamento, quel
--    movimento, quelle tre scadenze, nota della 572)
DELETE FROM public.reconciliation_log l
 WHERE l.bank_transaction_id = 'da5e6222-90cc-4a23-a279-4cf8648aab12'
   AND l.payable_id IN ('89085f16-c6db-4c9f-9eef-a2c5b197c424',
                        'baa60ff8-2506-4e56-a2c2-9df767d66a7c',
                        'e291ad97-8eae-472e-8c04-0a164023f873')
   AND l.linked_only IS TRUE
   AND l.notes LIKE 'migration 572:%';

-- 2. La riga di log dell'aggancio a mano torna come stava
UPDATE public.reconciliation_log l
   SET status = b.status,
       notes  = b.notes
  FROM public._bkp_humatics_572_log_20261214 b
 WHERE l.id = b.id;

-- 3. Le quattro scadenze tornano come stavano (la 26103688 e le tre della distinta)
UPDATE public.payables p
   SET bank_transaction_id = b.bank_transaction_id,
       amount_paid         = b.amount_paid,
       payment_date        = b.payment_date,
       is_provisional_paid = b.is_provisional_paid,
       provisional_paid_at = b.provisional_paid_at,
       status              = b.status,
       closed_manually     = b.closed_manually,
       manual_close_reason = b.manual_close_reason,
       notes               = b.notes
  FROM public._bkp_humatics_572_payables_20261214 b
 WHERE p.id = b.id;

-- 4. Il movimento torna allo stato di prima
UPDATE public.bank_transactions t
   SET is_reconciled = b.is_reconciled,
       reconciled_at = b.reconciled_at
  FROM public._bkp_humatics_572_mov_20261214 b
 WHERE t.id = b.id;

COMMIT;

-- Nota: le tabelle di backup non si cancellano qui. Si tolgono a mano, con
-- conferma di Patrizio, quando la correzione e' considerata chiusa.

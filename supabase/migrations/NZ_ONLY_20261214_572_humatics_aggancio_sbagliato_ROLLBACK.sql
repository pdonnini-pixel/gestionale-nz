-- ROLLBACK di NZ_ONLY_20261214_572_humatics_aggancio_sbagliato.sql — solo NZ.
-- Riporta tutto com'era prima, leggendo dai backup della 572. Non inventa nessun
-- valore: ogni campo torna da _bkp_humatics_572_payables_20261214 e
-- _bkp_humatics_572_log_20261214. Se i backup non ci sono, si ferma.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public._bkp_humatics_572_payables_20261214') IS NULL
     OR to_regclass('public._bkp_humatics_572_log_20261214') IS NULL
     OR to_regclass('public._bkp_humatics_572_mov_20261214') IS NULL THEN
    RAISE EXCEPTION 'Backup della 572 mancanti: rollback non eseguibile';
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

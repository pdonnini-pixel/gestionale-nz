-- =============================================================================
-- ROLLBACK della NZ_ONLY_20261204_536 — riapre i 30,00 sulla 4340 rata 2
-- Legge i valori dal backup per id. Solo UPDATE; la riga del registro azioni
-- resta (il registro non si ritocca) e se ne aggiunge una di annullamento.
-- =============================================================================

BEGIN;

UPDATE public.payables p
   SET amount_paid = b.amount_paid,
       amount_remaining = b.amount_remaining,
       notes = b.notes,
       updated_at = now()
  FROM public._bkp_fb_4340_r2_20261204 b
 WHERE b.id = p.id;

INSERT INTO public.payable_actions
  (payable_id, action_type, old_status, new_status, amount, note, operator_name, performed_at)
VALUES
  ('571d2046-4073-4700-8821-794677692b9a', 'annulla_chiusura_differenza', 'pagato', 'parziale', 30.00,
   'Rollback della migration NZ_ONLY_20261204_536', 'Claude Code', now());

COMMIT;

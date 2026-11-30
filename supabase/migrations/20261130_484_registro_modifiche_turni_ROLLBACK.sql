-- ROLLBACK 484: toglie il trigger che scrive il registro. La tabella turni_registro resta (è storico:
-- si toglie solo con una decisione di Patrizio e un backup, regola NO DATA LOSS).
DROP TRIGGER IF EXISTS trg_shifts_registra_modifica ON public.shifts;
DROP FUNCTION IF EXISTS public.shifts_registra_modifica();

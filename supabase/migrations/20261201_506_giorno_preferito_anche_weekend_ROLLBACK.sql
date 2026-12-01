-- Rollback della 506: torna il vincolo «solo feriali» sui preferiti.
-- NOT VALID: le righe gia' salvate con sabato o domenica restano come sono (nessun dato
-- si perde); il vincolo vale solo per le scritture nuove. Per pulirle serve una decisione
-- di Patrizio, non questo file.
BEGIN;
ALTER TABLE public.employee_riposi DROP CONSTRAINT IF EXISTS employee_riposi_preferiti_giorni;
ALTER TABLE public.employee_riposi DROP CONSTRAINT IF EXISTS employee_riposi_preferiti_feriali;
ALTER TABLE public.employee_riposi ADD CONSTRAINT employee_riposi_preferiti_feriali
  CHECK (preferiti <@ ARRAY[1, 2, 3, 4, 5]::smallint[]) NOT VALID;
COMMIT;

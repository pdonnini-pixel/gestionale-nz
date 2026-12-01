-- 506: il giorno libero preferito si puo' segnare anche il sabato e la domenica
-- (Patrizio, 01/12/2026, scelta «B»). Fino a qui employee_riposi.preferiti accettava solo
-- i feriali (1-5, migration 405). Il piano dei turni continua a NON proporre mai un riposo
-- nel weekend (regola base dei riposi del 01/12/2026): una preferenza per il sabato o la
-- domenica resta scritta e chi fa i turni la vede per decidere a mano. «mai» resta sui feriali.
-- Nessun dato cambia: si allarga solo il vincolo.
BEGIN;

ALTER TABLE public.employee_riposi DROP CONSTRAINT IF EXISTS employee_riposi_preferiti_feriali;
ALTER TABLE public.employee_riposi DROP CONSTRAINT IF EXISTS employee_riposi_preferiti_giorni;
ALTER TABLE public.employee_riposi ADD CONSTRAINT employee_riposi_preferiti_giorni
  CHECK (preferiti <@ ARRAY[1, 2, 3, 4, 5, 6, 7]::smallint[]);

COMMENT ON TABLE public.employee_riposi IS
  'Riposi di ogni persona (Patrizio, 12/11/2026): preferiti = giorni liberi che preferisce (1 = lunedi'' ... 7 = domenica; sabato e domenica dal 01/12/2026, migration 506: il piano non li propone, li vede chi fa i turni), mai = giorni in cui non vuole essere libera (solo feriali, 1-5). Il sistema li rispetta il piu'' possibile senza rompere le regole principali; senza preferiti il riposo lo decide la turnazione.';

COMMIT;

-- Rollback della NZ_ONLY 498: rimette 40 ore sulla scheda e toglie scheda_prima (il cambiamento resta confermato come prima della 498).
-- La nota datata resta (storico).
UPDATE public.employees SET ore_settimanali = 40.0, part_time_pct = NULL
 WHERE id = '7a2d6e52-e205-4286-bac0-83ac4526674f';
UPDATE public.employee_events SET scheda_prima = NULL
 WHERE id = 'a45194f1-9edb-4420-bf17-a1bfbc2ebf12';

-- ROLLBACK della NZ_ONLY 601 — solo NZ. Rimette i valori di prima, solo se la scheda
-- e' ancora come l'ha lasciata la 601. La nota si toglie, le altre restano.
BEGIN;

UPDATE public.employees
   SET contratto_tipo = 'a_chiamata',
       scadenza_td = NULL, ore_settimanali = NULL, part_time_pct = NULL,
       durata_mesi = NULL, proroghe = NULL, proroghe_disponibili = NULL,
       note = regexp_replace(note, E'\n\\[22/12/2026\\] Contratto a tempo determinato dal 19/12/2026[^\n]*', '')
 WHERE id = 'a09dc237-3527-4543-a2ee-815398a580c6'
   AND contratto_tipo = 'determinato' AND scadenza_td = '2027-03-18'
   AND ore_settimanali = 30 AND part_time_pct = 75 AND proroghe = 0;

COMMIT;

-- NZ_ONLY 601 — Una scheda di Roma Soratte passa da «a chiamata» a tempo determinato.
-- SOLO NEW ZAGO: dati, non schema. Una riga di employees.
--
-- FONTE: lettera di assunzione dello studio paghe del 18/12/2026 (vale come dato vero,
-- vedi CLAUDE.md): tempo determinato dal 19/12/2026 al 18/03/2027, 30 ore (75%), 4° livello.
-- data_assunzione resta 16/12/2026, inizio del rapporto a chiamata con la stessa azienda
-- (chiamata fatta dallo studio per il 16/12): se l'elenco dello studio portera' una
-- matricola nuova, l'import chiude questa scheda e ne apre un'altra (nuoviRapporti in
-- src/lib/elencoDipendenti.ts). I mesi disponibili con e senza causale non sono nella
-- lettera: li porta l'elenco dello studio.
-- L'UPDATE vale solo sullo stato vecchio: rieseguirlo non cambia niente.
-- Rollback: stesso nome con _ROLLBACK (tutti i valori di prima erano NULL, salvo il tipo).
BEGIN;

UPDATE public.employees
   SET contratto_tipo = 'determinato',
       scadenza_td = '2027-03-18',
       ore_settimanali = 30,
       part_time_pct = 75,
       durata_mesi = 3,
       proroghe = 0,
       proroghe_disponibili = 4,
       note = concat_ws(E'\n', note, '[22/12/2026] Contratto a tempo determinato dal 19/12/2026 al 18/03/2027, 30 ore settimanali (75%), 4° livello: lettera di assunzione dello studio paghe del 18/12/2026. Prima: a chiamata dal 16/12/2026, senza ore. La data di assunzione resta quella del rapporto a chiamata finché lo studio non comunica la nuova matricola. Le dimissioni del 17/12/2026 allegate alla pratica riguardano un altro datore di lavoro, non New Zago.')
 WHERE id = 'a09dc237-3527-4543-a2ee-815398a580c6'
   AND contratto_tipo = 'a_chiamata'
   AND scadenza_td IS NULL AND ore_settimanali IS NULL AND part_time_pct IS NULL
   AND durata_mesi IS NULL AND proroghe IS NULL AND proroghe_disponibili IS NULL;

COMMIT;

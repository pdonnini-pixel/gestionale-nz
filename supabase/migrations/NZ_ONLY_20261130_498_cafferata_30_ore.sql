-- NZ_ONLY 498 — Francesca Cafferata (Brugnato) a 30 ore dal 30/11/2026
-- Patrizio ha segnato il cambio d'orario il 30/11/2026 alle 16:40, prima della
-- 497. Alle 17:15 un'altra sessione l'aveva segnato «confermato» senza toccare
-- la scheda, che diceva ancora 40. Su richiesta di Patrizio la scheda si
-- allinea come farebbe la 497: nota datata e valori di prima in scheda_prima.
-- Prima: ore_settimanali 40.0, part_time_pct NULL. Solo NZ.
-- APPLICATA il 30/11/2026 via connettore. Rollback: _ROLLBACK.sql
BEGIN;
UPDATE public.employee_events SET
  scheda_prima = jsonb_build_object('ore_settimanali', 40.0, 'part_time_pct', NULL, 'outlet_id', '31cd1d0d-f172-4bd3-9c3b-992657b2154f', 'contratto_tipo', NULL, 'scadenza_td', NULL),
  esito_nota = esito_nota || '. Scritto sulla scheda il 30/11/2026 (migration 497): ore 40 → 30.'
WHERE id = 'a45194f1-9edb-4420-bf17-a1bfbc2ebf12' AND scheda_prima IS NULL;
UPDATE public.employees SET
  ore_settimanali = 30, part_time_pct = 75.0,
  note = note || ' [30/11/2026] Cambio d''orario dal 30/11/2026, segnato da Patrizio Donnini Gallo il 30/11/2026 alle 16:40: ore 40 → 30.'
WHERE id = '7a2d6e52-e205-4286-bac0-83ac4526674f' AND ore_settimanali = 40.0;
COMMIT;

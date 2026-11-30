-- 496 — Nessun permesso al ruolo anonimo sulle stagioni delle ferie (revisore database, 30/11/2026)
-- La 495 non lo toglieva: la RLS blocca comunque anon, questa è la difesa in più, come nella 405.
REVOKE ALL ON public.outlet_ferie_stagioni FROM anon;
-- Verifica: SELECT has_table_privilege('anon','public.outlet_ferie_stagioni','select'); -- false

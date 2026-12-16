-- 577 — Sigla dei conti bancari (Patrizio, 16/12/2026)
--
-- «I conti devono poter avere una specifica per l'identificazione, per esempio
-- FDM o FI per Zago: stesse banche ma divise per area, e la stessa specifica
-- riportata in distinta per far capire a Veronica dove si paga.»
--
-- Colonna facoltativa, additiva. Il frontend la mostra accanto al nome della
-- banca («BCC di Pontassieve · FDM») in Tesoreria, Scadenzario, distinta e
-- Storico distinte. Dove la colonna manca (Made) tutto resta come prima.
-- Nessun riempimento automatico qui: su Zago le sigle si scrivono a parte,
-- con un UPDATE che riempie solo le sigle vuote.

ALTER TABLE public.bank_accounts ADD COLUMN IF NOT EXISTS sigla text;

COMMENT ON COLUMN public.bank_accounts.sigla IS
  'Sigla facoltativa del conto (es. FDM, FI) mostrata accanto al nome della banca, anche nella distinta pagamenti. Migration 577.';

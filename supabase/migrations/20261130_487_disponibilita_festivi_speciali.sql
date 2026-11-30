-- 487 — Quando lavora ogni persona: anche i festivi e i giorni speciali (Patrizio, 30/11/2026)
--
-- «mi serve di più poter dire dipendente per dipendente quando lavora e se lavora anche
--  festivi e giorni speciali [...] esempio vero: Daria Pampaloni lavora solo il mercoledì,
--  venerdì, sabato, domenica e festivi».
--
-- employee_availability (322) dice già in quali giorni della settimana la persona lavora.
-- Due colonne in più dicono se lavora ANCHE nei festivi e nei giorni speciali del negozio
-- (eventi e giorni speciali del calendario) che cadono fuori dai suoi giorni: con false,
-- come oggi, vale solo il giorno della settimana.
--
-- Solo colonne nuove con DEFAULT: nessuna riga cambia. Vale per NZ e Zago.

BEGIN;

ALTER TABLE public.employee_availability
  ADD COLUMN IF NOT EXISTS festivi boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS giorni_speciali boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.employee_availability.festivi IS
  'true = lavora anche nei festivi che cadono fuori dai suoi giorni (Patrizio, 30/11/2026). false = nei festivi vale il giorno della settimana.';
COMMENT ON COLUMN public.employee_availability.giorni_speciali IS
  'true = lavora anche negli eventi e nei giorni speciali del negozio che cadono fuori dai suoi giorni (Patrizio, 30/11/2026).';

COMMIT;

-- Verifica:
-- SELECT column_name, data_type, column_default FROM information_schema.columns
--  WHERE table_name = 'employee_availability' AND column_name IN ('festivi', 'giorni_speciali');

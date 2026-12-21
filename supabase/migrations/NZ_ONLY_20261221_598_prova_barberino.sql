-- =====================================================================
-- NZ_ONLY 598 — La prova completa di Barberino (solo New Zago)
-- =====================================================================
-- Patrizio, 21/12/2026: prova di tutto il giro dei turni e dell'app su Barberino. Lui fa l'HR,
-- Lilian la responsabile del negozio; nessun altro deve ricevere mail o avvisi.
--
-- Cosa fa (solo dipendenti di prova, is_demo, che il gestionale nasconde e non conta: 368):
--   1. Il dipendente di prova «Demo New Zago» (il telefono dell'ufficio) passa da Roma Soratte
--      a Barberino.
--   2. Nasce un secondo dipendente di prova a Barberino, «Demo Barberino», per l'iPhone di Lilian.
--      Il codice di attivazione lo crea il trigger trg_employees_accesso_app.
--   3. Turni a mano, pubblicati, per i due di prova dal 21/12/2026 al 31/01/2027 (solo nei mesi
--      non chiusi: al 21/12 dicembre ha gia' i cedolini, quindi da gennaio): 10:00-18:30 con
--      30 minuti di pausa; riposo la domenica per «Demo New Zago» e il mercoledi' per «Demo
--      Barberino»; niente turni il 25/12 e l'1/1. Le ragazze vere non li vedono.
--   4. Timbrature accese a Barberino SENZA nessun avviso (niente notifiche sul telefono, niente
--      WhatsApp, niente avvisi a dipendenti, responsabile, ufficio o chi conferma): serve solo a
--      far comparire Barberino sulla timbratrice di prova. Nessuna delle ragazze vere ha l'app.
--   5. L'account di cassa di prova di Barberino (ruolo operatore_cassa, gia' esistente e spento)
--      torna attivo per fare da timbratrice (profilo attivo e blocco del login tolto).
-- Nessun dato vero toccato: niente piani, turni o schede delle persone vere.
-- Idempotente. Rollback: NZ_ONLY_20261221_598_prova_barberino_ROLLBACK.sql
-- =====================================================================

BEGIN;

DO $$
DECLARE
  v_brb     uuid;
  v_company uuid;
  v_demo1   uuid;
  v_demo2   uuid;
  v_cassa   uuid;
  g         date;
BEGIN
  SELECT o.id, o.company_id INTO v_brb, v_company FROM public.outlets o WHERE o.code = 'BRB';
  IF v_brb IS NULL THEN RAISE EXCEPTION 'Negozio BRB (Barberino) non trovato'; END IF;

  -- 1. il dipendente di prova del telefono dell'ufficio passa a Barberino
  SELECT e.id INTO v_demo1 FROM public.employees e
   WHERE e.is_demo AND e.company_id = v_company AND e.first_name = 'Demo' AND e.last_name = 'New Zago';
  IF v_demo1 IS NULL THEN RAISE EXCEPTION 'Dipendente di prova «Demo New Zago» non trovato'; END IF;
  UPDATE public.employees SET outlet_id = v_brb,
         note = COALESCE(note || E'\n', '') || '21/12/2026: spostato a Barberino per la prova completa del giro turni e dell''app (NZ_ONLY 598).'
   WHERE id = v_demo1 AND outlet_id IS DISTINCT FROM v_brb;

  -- 2. il secondo dipendente di prova, per l'iPhone di Lilian
  SELECT e.id INTO v_demo2 FROM public.employees e
   WHERE e.is_demo AND e.company_id = v_company AND e.first_name = 'Demo' AND e.last_name = 'Barberino';
  IF v_demo2 IS NULL THEN
    INSERT INTO public.employees
      (company_id, outlet_id, first_name, last_name, nome, cognome, is_active, is_demo,
       contratto_tipo, ore_settimanali, ore_settimanali_paghe, data_assunzione, qualifica, note)
    VALUES
      (v_company, v_brb, 'Demo', 'Barberino', 'Demo', 'Barberino', true, true,
       'indeterminato', 40, 40, DATE '2026-12-01', 'Addetta vendite (prova)',
       '21/12/2026: secondo dipendente di prova, a Barberino, per la prova completa del giro turni e dell''app (NZ_ONLY 598). Non e'' una persona vera.')
    RETURNING id INTO v_demo2;
  END IF;

  -- 3. turni di prova, solo se la persona di prova non ne ha gia' in quel giorno
  FOR g IN SELECT generate_series(DATE '2026-12-21', DATE '2027-01-31', interval '1 day')::date LOOP
    CONTINUE WHEN g IN (DATE '2026-12-25', DATE '2027-01-01');
    -- un mese con i cedolini arrivati non accetta turni nuovi (trigger turni_blocca_mese_chiuso):
    -- al 21/12/2026 dicembre e' gia' chiuso, quindi i turni di prova partono da gennaio
    CONTINUE WHEN public.turni_mese_chiuso(v_company, g);
    IF extract(isodow FROM g) <> 7 AND NOT EXISTS (SELECT 1 FROM public.shifts s WHERE s.employee_id = v_demo1 AND s.data = g) THEN
      INSERT INTO public.shifts (company_id, outlet_id, employee_id, data, inizio, fine, pausa_minuti, origine, stato, nota)
      VALUES (v_company, v_brb, v_demo1, g, TIME '10:00', TIME '18:30', 30, 'manuale', 'pubblicato', 'Turno di prova (app New Zago)');
    END IF;
    IF extract(isodow FROM g) <> 3 AND NOT EXISTS (SELECT 1 FROM public.shifts s WHERE s.employee_id = v_demo2 AND s.data = g) THEN
      INSERT INTO public.shifts (company_id, outlet_id, employee_id, data, inizio, fine, pausa_minuti, origine, stato, nota)
      VALUES (v_company, v_brb, v_demo2, g, TIME '10:00', TIME '18:30', 30, 'manuale', 'pubblicato', 'Turno di prova (app New Zago)');
    END IF;
  END LOOP;

  -- 4. timbrature accese a Barberino, con tutti gli avvisi spenti
  INSERT INTO public.attendance_settings (outlet_id, company_id, attive, avvisi_whatsapp, avvisi_push,
         ritardo_attivo, uscita_attivo, avvisa_dipendente, avvisa_responsabile, avvisa_ufficio, avvisa_confermatori)
  VALUES (v_brb, v_company, true, false, false, false, false, false, false, false, false)
  ON CONFLICT (outlet_id) DO NOTHING;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Barberino ha già le impostazioni delle timbrature: guardarle prima della prova';
  END IF;

  -- 5. l'account di cassa di prova di Barberino torna attivo (timbratrice)
  SELECT u.id INTO v_cassa FROM public.user_profiles u
    JOIN public.user_outlet_access a ON a.user_id = u.id AND a.outlet_id = v_brb
   WHERE u.company_id = v_company AND u.role = 'operatore_cassa' AND u.first_name = 'Barberino' AND u.last_name = 'Prova';
  IF v_cassa IS NULL THEN RAISE EXCEPTION 'Account di cassa di prova di Barberino non trovato'; END IF;
  IF v_cassa IS NOT NULL THEN
    UPDATE public.user_profiles SET is_active = true WHERE id = v_cassa AND is_active IS DISTINCT FROM true;
    -- spento dal 04/12/2026 anche nel login (banned_until): si toglie il blocco, come «Riattiva» in Utenti
    UPDATE auth.users SET banned_until = NULL WHERE id = v_cassa AND banned_until IS NOT NULL;
  END IF;
END;
$$;

COMMIT;

-- Verifica:
-- SELECT e.first_name, e.last_name, o.code, (SELECT count(*) FROM shifts s WHERE s.employee_id = e.id AND s.data >= '2026-12-21') turni,
--        (SELECT a.codice IS NOT NULL FROM employee_app_access a WHERE a.employee_id = e.id) codice
--   FROM employees e JOIN outlets o ON o.id = e.outlet_id WHERE e.is_demo;      -- 2 righe, BRB
-- SELECT attive, avvisi_push, avvisi_whatsapp FROM attendance_settings a JOIN outlets o ON o.id = a.outlet_id WHERE o.code = 'BRB';

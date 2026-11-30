-- =============================================================================
-- NZ_ONLY — S.B.A. srl: si torna alle DUE RATE A META'
-- Applicata su NZ il 30/11/2026 via MCP. Dati NZ-specifici: non si replica.
-- Solo UPDATE, nessun DELETE. Backup integrale in public._bkp_sba_due_rate_20261130.
-- =============================================================================
--
-- PERCHE'. Il 05/11/2026 la scheda S.B.A. (P.IVA 03507621211) e' stata portata a
-- rata unica a 60 giorni fine mese (migration NZ_ONLY_20261105_362), annullando le
-- seconde meta'. Nelle note era rimasto scritto: «se una prossima distinta S.B.A.
-- torna a meta' importo, l'accordo vero e' ancora a 2 rate: segnalarlo a Patrizio
-- prima di toccare la scheda».
--
-- La distinta MPS 139611727 del 27/11/2026 (RI.BA scadenza 30/11, caricata da
-- Sabrina il 30/11 alle 08:41) lo dimostra al centesimo:
--   * effetto 16.679,35 «872FV-890FV-142NC»
--       = 10.591,55 (seconda meta' della 872, gia' a meta')
--       +  6.334,85 (PRIMA META' della 890)
--       -    247,05 (META' della nota di credito 142 da 494,10)
--   * effetto 11.083,94 «965FV-983FV»
--       =  4.087,91 (meta' della 965) + 6.996,03 (meta' della 983)
-- Le meta' che la banca ha addebitato sono, oggi, le rate ANNULLATE dalla 362.
--
-- EFFETTO SUI SOLDI, prima di questa migration: per S.B.A. il gestionale dava per
-- pagati 45.429,14 (4 rate intere chiuse in via provvisoria dal cron del 30/11
-- alle 06:45), mentre la banca ne ha addebitati 27.763,29. 17.418,80 di debito
-- risultavano pagati senza esserlo, con scadenza vera il 31/12.
--
-- Patrizio, 30/11/2026: «Torna a due rate a meta'».
--
-- COSA FA.
--   1. Backup integrale di TUTTE le scadenze S.B.A. e della scheda fornitore.
--   2. Guardia: nessuna scadenza S.B.A. agganciata a un movimento della banca.
--   3. Toglie la chiusura provvisoria del 30/11 dalle rate intere (890, 965, 983):
--      amount_paid a 0, payment_date NULL, is_provisional_paid false.
--      NON tocca la 872FV2026, che e' gia' a meta' ed e' giusta: resta provvisoria
--      e la conferma la distinta.
--   4. Ripristina le 16 scadenze (8 fatture x 2 rate) dal backup del 05/11:
--      rata 1 a meta' con la sua scadenza, rata 2 a meta' RIATTIVATA.
--   5. Ripristina la scheda fornitore a 2 rate, 60 gg fine mese.
--
-- NON FA. Non divide le note di credito. L'effetto 16.679,35 mostra che anche la
-- NC 142 e' compensata a meta' (247,05): quella resta da decidere con Patrizio e
-- quell'effetto, per ora, non si aggancia da solo.
--
-- Rollback: NZ_ONLY_20261130_487_sba_torna_a_due_rate_ROLLBACK.sql
-- =============================================================================

BEGIN;

-- 1. Backup integrale dello stato di oggi (NO DATA LOSS: si guarda prima di toccare)
CREATE TABLE public._bkp_sba_due_rate_20261130 AS
SELECT p.* FROM public.payables p
WHERE p.supplier_id = 'd1e4ac7b-507e-45d0-85f9-23391ab5e414';
ALTER TABLE public._bkp_sba_due_rate_20261130 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_sba_due_rate_20261130 FROM anon, authenticated;

CREATE TABLE public._bkp_sba_scheda_20261130 AS
SELECT s.* FROM public.suppliers s WHERE s.id = 'd1e4ac7b-507e-45d0-85f9-23391ab5e414';
ALTER TABLE public._bkp_sba_scheda_20261130 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_sba_scheda_20261130 FROM anon, authenticated;

DO $$
DECLARE
  v_backup int;
  v_mov    int;
  v_undone int;
  v_rip    int;
BEGIN
  -- 2. Guardie. Il backup del 05/11 deve esserci intero: e' lui la fonte delle meta'.
  SELECT count(*) INTO v_backup FROM public._bkp_sba_rata_unica_20261105;
  IF v_backup <> 16 THEN
    RAISE EXCEPTION 'S.B.A.: nel backup del 05/11 attese 16 righe, trovate %', v_backup;
  END IF;

  -- Una scadenza agganciata a un movimento della banca e' un pagamento vero: si ferma tutto.
  SELECT count(*) INTO v_mov
    FROM public.payables p
    JOIN public._bkp_sba_rata_unica_20261105 b ON b.id = p.id
   WHERE p.bank_transaction_id IS NOT NULL;
  IF v_mov <> 0 THEN
    RAISE EXCEPTION 'S.B.A.: % scadenze hanno un movimento della banca, ripristino fermato', v_mov;
  END IF;

  -- 3. Via la chiusura provvisoria del 30/11 dalle rate intere di 890, 965, 983.
  WITH tolte AS (
    UPDATE public.payables p
       SET amount_paid = 0,
           payment_date = NULL,
           is_provisional_paid = false,
           provisional_paid_at = NULL,
           updated_at = now()
      FROM public._bkp_sba_rata_unica_20261105 b
     WHERE p.id = b.id
       AND COALESCE(p.is_provisional_paid, false)
       AND p.bank_transaction_id IS NULL
    RETURNING p.id, p.invoice_number, p.gross_amount, p.status
  )
  INSERT INTO public.payable_actions (payable_id, action_type, old_status, new_status, amount, note, performed_at)
  SELECT t.id, 'annulla_chiusura_provvisoria', t.status, t.status, t.gross_amount,
         'S.B.A. ' || t.invoice_number || ': togliere la chiusura provvisoria del 30/11, la rata torna a meta'''
           || ' (distinta MPS 139611727: la banca ha addebitato la meta'')', now()
    FROM tolte t;
  GET DIAGNOSTICS v_undone = ROW_COUNT;

  -- 4. Le 16 scadenze tornano come erano prima del 05/11: due rate a meta'.
  UPDATE public.payables p
     SET gross_amount = b.gross_amount,
         net_amount = b.net_amount,
         vat_amount = b.vat_amount,
         due_date = b.due_date,
         original_due_date = b.original_due_date,
         installment_total = b.installment_total,
         status = b.status,
         previous_status = b.previous_status,
         notes = COALESCE(b.notes || ' | ', '')
                 || '30/11/2026: tornata a meta'' (2 rate). La distinta MPS 139611727 del 27/11'
                 || ' ha addebitato la meta'': l''accordo con S.B.A. e'' a 2 rate (Patrizio).',
         updated_at = now()
    FROM public._bkp_sba_rata_unica_20261105 b
   WHERE p.id = b.id;
  GET DIAGNOSTICS v_rip = ROW_COUNT;

  INSERT INTO public.payable_actions (payable_id, action_type, old_due_date, new_due_date, amount, note, performed_at)
  SELECT b.id, 'ricalcolo_piano', NULL, b.due_date, b.gross_amount,
         'S.B.A. ' || b.invoice_number || ' rata ' || b.installment_number || '/2: ripristino delle due rate a meta'''
           || ' (distinta MPS 139611727 del 27/11/2026, Patrizio 30/11/2026)', now()
    FROM public._bkp_sba_rata_unica_20261105 b;

  -- 5. La scheda fornitore torna a 2 rate.
  UPDATE public.suppliers s
     SET numero_rate = b.numero_rate,
         prima_scadenza_gg = b.prima_scadenza_gg,
         payment_base = b.payment_base,
         payment_terms = b.payment_terms,
         default_payment_terms = b.default_payment_terms
    FROM public._bkp_sba_fornitore_20261105 b
   WHERE s.id = b.id;

  RAISE NOTICE 'S.B.A.: % chiusure provvisorie tolte, % scadenze ripristinate a meta''', v_undone, v_rip;
END $$;

COMMIT;

-- =============================================================================
-- VERIFICA (da leggere dopo l'applicazione)
-- =============================================================================
-- Le 16 rate tornate a meta', due per fattura, con la rata 2 di nuovo attiva:
--   SELECT invoice_number, installment_number, gross_amount, due_date, status,
--          is_provisional_paid
--     FROM public.payables
--    WHERE supplier_id = 'd1e4ac7b-507e-45d0-85f9-23391ab5e414'
--    ORDER BY invoice_number, installment_number;
--
-- Gli effetti della distinta ritrovano le loro meta':
--   890 rata 1 = 6.334,85 al 30/11 · 965 rata 1 = 4.087,92 · 983 rata 1 = 6.996,03

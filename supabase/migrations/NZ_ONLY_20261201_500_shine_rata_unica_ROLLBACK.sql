-- =============================================================================
-- ROLLBACK NZ_ONLY 500 — SHINE torna alle tre rate con la stessa scadenza
-- =============================================================================
-- Attenzione: rimette lo stato che rende le rate interscambiabili e che il
-- 01/12/2026 ha reso impossibile comporre l'effetto della distinta. Serve solo se
-- la 500 si e' rivelata un errore mio. Da notare che la scheda SHINE e' a UNA
-- rata (numero_rate = 1, 90 gg fine mese, riba_90, deciso il 05/11 su risposta di
-- Sabrina): tornare a tre rate rimette le rate in disaccordo con la scheda.
--
-- Solo UPDATE dal backup, e SOLO sulle righe che la 500 ha davvero cambiato:
-- le rate annullate da lei e le rate 1 che hanno preso l'intero. Le altre righe
-- di SHINE (movimento bancario, chiusura a mano, fatture gia' a una rata) non
-- si toccano, altrimenti il rollback cancellerebbe lavoro fatto dopo il 01/12.
--
-- Si ferma se, nel frattempo, una di quelle righe ha preso un movimento bancario,
-- e' stata chiusa a mano, e' stata agganciata a una riga di distinta, oppure e'
-- stata modificata da qualcuno (`updated_at` piu' recente della 500).
-- Rilievi dei revisori del 01/12/2026 recepiti qui: il rollback di prima riscriveva
-- tutte le righe SHINE e scriveva una riga di storico per ognuna.
-- =============================================================================

BEGIN;

CREATE TEMP TABLE _rb_toccate ON COMMIT DROP AS
SELECT p.id, b.installment_total AS tot_bkp
  FROM public.payables p
  JOIN public._bkp_shine_rata_unica_20261201 b ON b.id = p.id
 WHERE b.installment_total = 3
   AND (
     -- le due rate annullate dalla 500
     (p.status::text = 'annullato' AND COALESCE(b.status::text,'') <> 'annullato'
      AND COALESCE(p.notes,'') LIKE '%la fattura si paga in una rata sola%')
     -- la rata 1 che ha preso l'intero
     OR (p.installment_total = 1
         AND COALESCE(p.notes,'') LIKE '%le tre rate con la stessa scadenza sono state accorpate%')
   );

DO $$
DECLARE
  v_bkp     int;
  v_toccate int;
  v_momento timestamptz;
  v_bad     int;
BEGIN
  SELECT count(*) INTO v_bkp FROM public._bkp_shine_rata_unica_20261201;
  IF v_bkp = 0 THEN
    RAISE EXCEPTION 'Rollback 500: backup assente o vuoto';
  END IF;

  SELECT count(*) INTO v_toccate FROM _rb_toccate;
  IF v_toccate = 0 THEN
    RAISE EXCEPTION 'Rollback 500: nessuna riga da ripristinare, la 500 non risulta applicata';
  END IF;
  IF v_toccate <> 54 THEN
    RAISE WARNING 'Rollback 500: righe da ripristinare % invece delle 54 attese, controllare prima di proseguire', v_toccate;
  END IF;

  -- Il momento in cui la 500 ha scritto, letto dalle righe di storico che lei ha
  -- lasciato: quelle non si riscrivono, mentre `updated_at` delle rate si sposta a
  -- ogni modifica, e prenderne il massimo nasconderebbe proprio la modifica che
  -- qui va scoperta. Nessuna delle righe toccate deve essere cambiata dopo,
  -- altrimenti il ripristino cancellerebbe quel cambiamento.
  SELECT min(a.performed_at) INTO v_momento
    FROM public.payable_actions a
   WHERE a.note LIKE 'SHINE %tre rate con la stessa scadenza accorpate in una%';
  IF v_momento IS NULL THEN
    RAISE EXCEPTION 'Rollback 500: non trovo lo storico scritto dalla 500, fermarsi';
  END IF;

  SELECT count(*) INTO v_bad
    FROM public.payables p
    JOIN _rb_toccate t ON t.id = p.id
    JOIN public._bkp_shine_rata_unica_20261201 b ON b.id = p.id
   WHERE (p.bank_transaction_id IS NOT NULL AND b.bank_transaction_id IS NULL)
      OR (COALESCE(p.closed_manually,false) AND NOT COALESCE(b.closed_manually,false))
      OR p.updated_at > v_momento + interval '1 second'
      OR EXISTS (SELECT 1 FROM public.riba_distinta_lines rl
                  WHERE p.id = ANY (rl.matched_payable_ids) OR rl.matched_payable_id = p.id);
  IF v_bad <> 0 THEN
    RAISE EXCEPTION 'Rollback 500: % righe sono state toccate dopo la 500 (movimento, chiusura a mano, distinta o modifica): fermarsi e guardarle una per una', v_bad;
  END IF;
END $$;

UPDATE public.payables p
   SET gross_amount = b.gross_amount,
       net_amount = b.net_amount,
       vat_amount = b.vat_amount,
       installment_number = b.installment_number,
       installment_total = b.installment_total,
       status = b.status,
       previous_status = b.previous_status,
       amount_paid = b.amount_paid,
       payment_date = b.payment_date,
       is_provisional_paid = b.is_provisional_paid,
       provisional_paid_at = b.provisional_paid_at,
       notes = COALESCE(b.notes || ' | ', '')
               || '01/12/2026: rollback della 500, la fattura torna a tre rate.',
       updated_at = now()
  FROM public._bkp_shine_rata_unica_20261201 b
  JOIN _rb_toccate t ON t.id = b.id
 WHERE p.id = b.id;

INSERT INTO public.payable_actions (payable_id, action_type, amount, note, performed_at)
SELECT b.id, 'ricalcolo_piano', b.gross_amount,
       'SHINE ' || b.invoice_number || ': ripristino delle tre rate (rollback 500)', now()
  FROM public._bkp_shine_rata_unica_20261201 b
  JOIN _rb_toccate t ON t.id = b.id;

COMMIT;

-- =============================================================================
-- VERIFICA dopo il rollback
--   Il debito vivo verso SHINE deve tornare 178.367,46 e le 18 fatture devono
--   avere di nuovo tre rate ciascuna con la stessa scadenza.
-- =============================================================================

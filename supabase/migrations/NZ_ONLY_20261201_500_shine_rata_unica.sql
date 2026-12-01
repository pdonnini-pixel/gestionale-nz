-- =============================================================================
-- NZ_ONLY — SHINE SRL: le tre rate con la stessa scadenza tornano UNA rata
-- Applicata su NZ il 01/12/2026 via MCP. Dati NZ-specifici: non si replica.
-- Solo UPDATE, nessun DELETE. Backup in public._bkp_shine_rata_unica_20261201.
-- =============================================================================
--
-- IL CASO. Ogni fattura di SHINE (P.IVA 05363951210) e' spezzata in TRE rate che
-- scadono lo STESSO GIORNO: la 1574/26 ha tre rate da 2.005,88 tutte al 30/11/2026.
-- Le note sulle rate dicono perche':
--   «Auto-generata da piano fornitore (fattura senza termini di pagamento)
--    | 05/11/2026: SHINE paga a 90 gg fine mese in un'unica scadenza
--    (risposta di Sabrina)»
-- Il 05/11 la scheda fornitore e' stata messa a 1 rata a 90 giorni fine mese, ma le
-- tre rate che esistevano sono state lasciate tutte, cambiando solo la scadenza.
-- E' lo stesso errore della NZ_ONLY_20261105_362 su S.B.A., corretto il 30/11.
--
-- PERCHE' E' UN PROBLEMA, non solo un'imprecisione. Tre rate identiche nello stesso
-- giorno non sono un piano di pagamento: rendono le rate interscambiabili, e quando
-- una distinta RiBa porta un effetto cumulativo le combinazioni che tornano a quel
-- importo diventano decine. Misura del 01/12/2026 sull'effetto SHINE da 12.263,44
-- della distinta 139611727 («SALDO FT DA 1574 A 1874-NC 151 E 152»): ragionando per
-- rate le combinazioni sono **piu' di cinquanta**, ragionando per fatture intere
-- e' **una sola**. L'ambiguita' l'ha creata il gestionale, non il documento.
--
-- COSA FA. Per ogni fattura SHINE che ha tre rate con la stessa scadenza e nessun
-- impegno (niente movimento bancario, non chiusa a mano, non dentro una distinta):
--   * la rata 1 prende l'importo intero (lordo, netto e IVA sommati), installment_total 1;
--   * le rate 2 e 3 passano ad «annullato» (restano nel database, la vista operativa
--     le esclude), con amount_paid azzerato;
--   * dove le tre rate erano chiuse in via provvisoria dal cron (1574/26 e 1579/26,
--     8.091,65 al 30/11), la rata 1 resta provvisoria con l'importo intero: lo stato
--     sostanziale non cambia, cambia solo la struttura.
--
-- NON TOCCA: le fatture con un movimento bancario vero, quelle chiuse a mano, quelle
-- che hanno gia' una rata sola e qualunque fattura le cui tre rate abbiano scadenze
-- diverse. Misurato dopo l'applicazione: restano a piu' rate 30 fatture, 22 con
-- movimento e 8 chiuse a mano, nessuna per altri motivi.
--
-- LA SCHEDA E' GIA' A UNA RATA, controllato su NZ il 01/12: SHINE SRL ha
-- numero_rate = 1, prima_scadenza_gg = 90, payment_base = fine_mese, riba_90. Quindi
-- un ricalcolo del piano non ricrea le tre rate. Le note del 03/09 e del 30/09 (tre
-- rate 60-90-120 concordate) sono superate dalla decisione del 05/11.
--
-- ATTESO: 18 fatture accorpate, 57.080,14; il debito totale verso SHINE non cambia.
--
-- Rollback: NZ_ONLY_20261201_500_shine_rata_unica_ROLLBACK.sql
-- =============================================================================

BEGIN;

CREATE TABLE public._bkp_shine_rata_unica_20261201 AS
SELECT p.* FROM public.payables p
WHERE p.supplier_id = 'b926acc6-b91a-418e-a9d3-8aab08e2b316';
ALTER TABLE public._bkp_shine_rata_unica_20261201 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_shine_rata_unica_20261201 FROM anon, authenticated;

DO $$
DECLARE
  v_prima_debito  numeric;
  v_dopo_debito   numeric;
  v_fatture       int := 0;
  v_importo       numeric := 0;
  r               record;
BEGIN
  -- Il debito «vivo» verso SHINE prima di toccare niente: deve restare identico.
  SELECT round(sum(p.gross_amount), 2) INTO v_prima_debito
    FROM public.payables p
   WHERE p.supplier_id = 'b926acc6-b91a-418e-a9d3-8aab08e2b316'
     AND COALESCE(p.status::text, '') <> 'annullato';

  FOR r IN
    SELECT p.electronic_invoice_id AS eid,
           min(p.invoice_number) AS numero,
           min(p.due_date) AS scadenza,
           round(sum(p.gross_amount), 2) AS gross,
           round(sum(p.net_amount), 2) AS net,
           round(sum(p.vat_amount), 2) AS vat,
           bool_or(COALESCE(p.is_provisional_paid, false)) AS provvisoria,
           (array_agg(p.id ORDER BY p.installment_number))[1] AS id_prima,
           array_agg(p.id ORDER BY p.installment_number) AS tutte
      FROM public.payables p
     WHERE p.supplier_id = 'b926acc6-b91a-418e-a9d3-8aab08e2b316'
       AND p.gross_amount > 0
       AND COALESCE(p.status::text, '') <> 'annullato'
       AND p.electronic_invoice_id IS NOT NULL
     GROUP BY p.electronic_invoice_id
    HAVING count(*) = 3
       AND count(DISTINCT p.due_date) = 1              -- tre rate lo stesso giorno
       AND count(p.bank_transaction_id) = 0             -- nessun movimento bancario
       AND count(*) FILTER (WHERE COALESCE(p.closed_manually, false)) = 0
       AND NOT bool_or(EXISTS (SELECT 1 FROM public.riba_distinta_lines rl
                                WHERE p.id = ANY (rl.matched_payable_ids)))
  LOOP
    -- la prima rata prende tutta la fattura
    UPDATE public.payables
       SET gross_amount = r.gross,
           net_amount = r.net,
           vat_amount = r.vat,
           installment_number = 1,
           installment_total = 1,
           amount_paid = CASE WHEN r.provvisoria THEN r.gross ELSE COALESCE(amount_paid, 0) END,
           notes = COALESCE(notes || ' | ', '')
                   || '01/12/2026: le tre rate con la stessa scadenza sono state accorpate'
                   || ' in una, come dice la scheda (90 gg fine mese in un''unica scadenza).',
           updated_at = now()
     WHERE id = r.id_prima;

    -- le altre due escono di scena, senza essere cancellate
    UPDATE public.payables
       SET previous_status = status,
           status = 'annullato',
           amount_paid = 0,
           payment_date = NULL,
           is_provisional_paid = false,
           provisional_paid_at = NULL,
           notes = COALESCE(notes || ' | ', '')
                   || '01/12/2026: annullata, la fattura si paga in una rata sola'
                   || ' (accorpata nella rata 1).',
           updated_at = now()
     WHERE id = ANY (r.tutte) AND id <> r.id_prima;

    INSERT INTO public.payable_actions
      (payable_id, action_type, old_due_date, new_due_date, amount, note, performed_at)
    VALUES (r.id_prima, 'ricalcolo_piano', r.scadenza, r.scadenza, r.gross,
            'SHINE ' || r.numero || ': tre rate con la stessa scadenza accorpate in una'
              || ' (Patrizio 01/12/2026)', now());

    v_fatture := v_fatture + 1;
    v_importo := v_importo + r.gross;
  END LOOP;

  SELECT round(sum(p.gross_amount), 2) INTO v_dopo_debito
    FROM public.payables p
   WHERE p.supplier_id = 'b926acc6-b91a-418e-a9d3-8aab08e2b316'
     AND COALESCE(p.status::text, '') <> 'annullato';

  IF v_fatture = 0 THEN
    RAISE EXCEPTION 'SHINE: nessuna fattura da accorpare, controllare prima di ripetere';
  END IF;
  IF v_prima_debito <> v_dopo_debito THEN
    RAISE EXCEPTION 'SHINE: il debito e'' passato da % a %, annullo tutto',
      v_prima_debito, v_dopo_debito;
  END IF;

  RAISE NOTICE 'SHINE: % fatture accorpate per %, debito invariato a %',
    v_fatture, v_importo, v_dopo_debito;
END $$;

COMMIT;

-- =============================================================================
-- VERIFICA
--   SELECT p.invoice_number, p.installment_number, p.installment_total,
--          p.gross_amount, p.due_date, p.status, p.is_provisional_paid
--     FROM public.payables p
--    WHERE p.supplier_id = 'b926acc6-b91a-418e-a9d3-8aab08e2b316'
--      AND COALESCE(p.status::text,'') <> 'annullato'
--    ORDER BY p.due_date, p.invoice_number;
--   Ogni fattura deve avere UNA riga, e il totale vivo deve essere quello di prima.
-- =============================================================================

-- =============================================================================
-- ESITO VERIFICATO su NZ il 01/12/2026, dopo l'applicazione:
--   18 fatture accorpate, 36 rate annullate (38.053,43 passati sulla rata 1).
--   Debito vivo verso SHINE: 178.367,46 prima e 178.367,46 dopo, identico.
--   Le fatture che restano a piu' rate hanno tutte un movimento bancario vero
--   o una chiusura a mano: sono quelle che le guardie escludono di proposito.
--   Intervallo 1574-1874 della causale: 16 fatture, tutte a rata unica.
--   Controllato anche il PAGATO, che la guardia interna non guarda (rilievo dei
--   revisori): amount_paid sulle 18 fatture 8.091,65 prima e 8.091,65 dopo, quindi
--   nessun pagamento parziale perso. Gli unici amount_paid diversi fra le tre rate
--   erano i centesimi della divisione per tre (2.005,88 e 2.005,89 sulla 1574/26).
--   Nessun credit_note_links sulle rate annullate: quella tabella non esiste su NZ.
--   Nessuna rata 1 risulta pagata senza movimento bancario e senza flag provvisorio.
-- =============================================================================

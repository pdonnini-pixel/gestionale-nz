-- =============================================================================
-- Le note di credito prendono il metodo di pagamento scritto nel documento
-- Applicata su NZ e Zago il 04/12/2026. Viene dopo la 539, che toglie la causa.
-- Solo UPDATE. Backup in public._bkp_note_credito_metodo_20261204.
-- =============================================================================
--
-- NUMERO DEL FILE E NUMERO APPLICATO. Questo file si chiama 539, ma sui tenant la
-- migration risulta registrata come **20261204_529**: quando l'ho applicata l'ultimo
-- numero su main era il 526, e nel frattempo sono entrate altre PR che hanno preso
-- 527, 528 e 529. Il testo SQL non cambia, quindi i database restano come sono: si
-- rinumera solo il file, per non avere due migration diverse con lo stesso numero
-- (rilievo del revisore del database, 04/12/2026). Dove il testo dentro la funzione
-- e dentro le note delle scadenze dice «migration 529», resta cosi': e' quello che
-- e' stato scritto davvero sui dati.
--
--
-- IL CASO. Fino alla 527 ogni nota di credito nasceva con `payment_method` fisso
-- a «bonifico ordinario», mentre il codice SDI del documento finiva, giusto, in
-- `payment_method_code`. Cosi' una nota con **MP12** (ricevuta bancaria) risultava
-- «bonifico»: e' il motivo per cui il 02/12 non si riusciva a comporre gli effetti
-- della distinta, perche' `fn_payable_is_riba` legge `payment_method` della riga.
--
-- MISURA del 04/12 su NZ: delle 113 note di credito degli ultimi 12 mesi, **26
-- portano il codice MP12** pur risultando bonifico.
--
-- COSA FA. Dove una nota ha un codice SDI scritto e il metodo dice
-- «bonifico_ordinario» mentre il codice ne direbbe un altro, scrive il metodo del
-- documento (`fn_sdi_mp_to_payment_method`, la stessa funzione che usano le
-- fatture) e l'etichetta leggibile. Niente altro cambia: importi, date, stato e
-- compensazioni restano come sono.
--
-- PERCHE' E' SICURO toccare anche le note gia' chiuse: il metodo dice **come** si
-- regola la partita, non se e' regolata. Correggerlo su una nota gia' compensata
-- non la riapre e non sposta un centesimo.
--
-- NON TOCCA: le note senza codice SDI (il metodo resta quello che ha deciso il
-- profilo del fornitore) e quelle in cui qualcuno ha gia' messo un metodo diverso
-- da «bonifico_ordinario», che si presume scelto a mano.
--
-- Rollback: 20261204_539_nota_credito_metodo_dal_documento_ROLLBACK.sql
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public._bkp_note_credito_metodo_20261204 AS
SELECT p.id, p.invoice_number, p.supplier_name, p.payment_method, p.payment_method_code,
       p.payment_method_label, now() AS salvato_il
  FROM public.payables p WHERE false;
ALTER TABLE public._bkp_note_credito_metodo_20261204 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_note_credito_metodo_20261204 FROM anon, authenticated;

DO $$
DECLARE
  v_quante int;
BEGIN
  INSERT INTO public._bkp_note_credito_metodo_20261204
  SELECT p.id, p.invoice_number, p.supplier_name, p.payment_method, p.payment_method_code,
         p.payment_method_label, now()
    FROM public.payables p
   WHERE p.gross_amount < 0
     AND coalesce(p.payment_method_code, '') <> ''
     AND p.payment_method = 'bonifico_ordinario'
     AND public.fn_sdi_mp_to_payment_method(p.payment_method_code, NULL) IS NOT NULL
     AND public.fn_sdi_mp_to_payment_method(p.payment_method_code, NULL) <> 'bonifico_ordinario';
  GET DIAGNOSTICS v_quante = ROW_COUNT;

  IF v_quante = 0 THEN
    RAISE NOTICE '529: nessuna nota con il metodo da correggere su questo tenant';
    RETURN;
  END IF;

  UPDATE public.payables p
     SET payment_method = public.fn_sdi_mp_to_payment_method(p.payment_method_code, NULL),
         payment_method_label = public.fn_sdi_mp_label(p.payment_method_code),
         notes = coalesce(p.notes || ' | ', '')
                 || '04/12/2026: metodo preso dal documento (' || p.payment_method_code
                 || '), era rimasto «bonifico ordinario» (migration 529).',
         updated_at = now()
    FROM public._bkp_note_credito_metodo_20261204 b
   WHERE b.id = p.id;

  RAISE NOTICE '529: % note allineate al metodo del documento', v_quante;
END $$;

COMMIT;

-- =============================================================================
-- VERIFICA
--   SELECT p.payment_method_code, p.payment_method, count(*)
--     FROM public.payables p WHERE p.gross_amount < 0 AND coalesce(p.payment_method_code,'') <> ''
--    GROUP BY 1, 2 ORDER BY 1, 2;
--   Nessuna riga con codice MP12 e metodo «bonifico_ordinario».
-- =============================================================================

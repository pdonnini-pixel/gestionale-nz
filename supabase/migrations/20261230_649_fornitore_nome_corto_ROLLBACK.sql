-- Rollback 649: supplier_confirmed_in_text torna alla versione della 174.
BEGIN;

CREATE OR REPLACE FUNCTION public.supplier_confirmed_in_text(p_name text, p_vat text, p_text text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp', 'extensions'
AS $function$
  SELECT
    (p_vat IS NOT NULL AND p_vat <> '' AND position(lower(p_vat) in lower(coalesce(p_text, ''))) > 0)
    OR EXISTS (
      SELECT 1 FROM regexp_split_to_table(lower(coalesce(p_name, '')), '[^a-z0-9]+') w
      WHERE length(w) >= 4
        AND w NOT IN (
          -- forme societarie e parole di contorno (gia' presenti prima)
          'srl','srls','spa','snc','sas','sapa','scarl','scrl','propco','group','gruppo',
          'holding','italia','italy','italiana','societa','coop','cooperativa',
          'unipersonale','socio','unico','associati','associato','servizi','service','services',
          -- lessico delle causali bancarie: compare in QUALUNQUE movimento e
          -- percio' non puo' valere come conferma dell'identita' del fornitore
          'codice','mandato','importo','importi','bonifico','bonifici','commissioni',
          'spese','favore','disposizione','disposizioni','banca','banco','banking',
          'carta','carte','credito','debito','diretto','diretta','addebito','addebiti',
          'pagamento','pagamenti','fattura','fatture','fatt','saldo','incasso','incassi',
          'sepa','core','flusso','filiale','ordinante','beneficiario','riferimento',
          'numero','data','scadenza','effetti','ritirati','causale','descrizione',
          'vostra','nostra','vostro','nostro','tramite','internet','corporate',
          'richiesta','totale','operazione','operazioni','conto','corrente','giroconto',
          'valuta','anticipo','rata','rate','mese','anno'
        )
        -- PAROLA INTERA: il confine impedisce che «rica» corrisponda dentro «americana».
        -- w viene da uno split su [^a-z0-9]+, quindi contiene solo a-z0-9: nessun
        -- carattere da escapare nella regex.
        AND lower(coalesce(p_text, '')) ~ ('(^|[^a-z0-9])' || w || '([^a-z0-9]|$)')
    );
$function$;

COMMENT ON FUNCTION public.supplier_confirmed_in_text(text, text, text) IS
  'Dice se la causale di un movimento conferma davvero l''identita'' del fornitore: P.IVA presente, oppure almeno una parola distintiva del nome (>= 4 lettere, non una forma societaria ne'' una parola del lessico bancario) presente COME PAROLA INTERA. Il confronto per parola intera e la stoplist bancaria sono nati dai quattro agganci sbagliati del 04/09/2026: vedi MOTORE_RICONCILIAZIONE_FALLA_CHIAVI_CORTE.md.';

DROP FUNCTION IF EXISTS public.fornitore_nome_corto(text);

COMMIT;

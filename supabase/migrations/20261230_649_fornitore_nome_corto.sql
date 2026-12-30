-- 649 (NZ e Zago) · Il fornitore con il nome corto si riconosce dalla ragione sociale intera
--
-- G&K GROUP SRL, fattura 3592 del 25/11/2026, 8.312,59: pagata lo stesso giorno con un
-- bonifico istantaneo dalla BCC («BEN G E K GROUP SRL») e mai abbinata. Il controllo del
-- nome (113, 174) guarda solo parole di almeno 4 lettere non generiche: di «G&K GROUP»
-- non restava niente, quindi nessun motore poteva confermarla.
--
-- Solo per i nomi senza parole distintive vale la frase intera, a confini di parola.
-- Gli altri fornitori non cambiano. Sigle da sole (BRT, S.I.A.E., L&M) restano fuori.
-- Misura sullo storico di NZ: 10 movimenti riconosciuti in piu', tutti di quel fornitore;
-- abbinamenti nuovi: uno, la 3592.
BEGIN;

CREATE OR REPLACE FUNCTION public.fornitore_nome_corto(p_name text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- Ragione sociale senza forma societaria, minuscola, «&» come «e». NULL quando la
  -- frase e' troppo debole: una parola sola, meno di 7 lettere, o solo parole
  -- generiche (serve almeno una sigla sotto le 4 lettere che non sia un connettivo).
  SELECT CASE
    WHEN f LIKE '% %' AND length(replace(f, ' ', '')) >= 7
         AND EXISTS (SELECT 1 FROM regexp_split_to_table(f, ' ') w
                     WHERE length(w) < 4
                       AND w NOT IN ('e','ed','di','de','del','da','per','in','il','lo','la','i','gli','le','a','al','the','and','of'))
    THEN f END
  FROM (
    SELECT btrim(regexp_replace(
             regexp_replace(replace(lower(coalesce(p_name, '')), '&', ' e '), '[^a-z0-9]+', ' ', 'g'),
             '\s+(s r l s|s r l|srls|srl|s p a|spa|s a s|sas|s n c|snc)( .*)?$', '')) AS f
  ) x;
$function$;

REVOKE ALL ON FUNCTION public.fornitore_nome_corto(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fornitore_nome_corto(text) TO authenticated, service_role;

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
    )
    -- 649: nome senza nessuna parola distintiva («G&K GROUP», «GRUPPO FB»): vale la
    -- ragione sociale intera, come frase. La banca scrive «&» come «E».
    OR coalesce(position(' ' || public.fornitore_nome_corto(p_name) || ' ' in
         ' ' || regexp_replace(replace(lower(coalesce(p_text, '')), '&', ' e '), '[^a-z0-9]+', ' ', 'g') || ' ') > 0, false);
$function$;

COMMENT ON FUNCTION public.supplier_confirmed_in_text(text, text, text) IS
  'Dice se la causale di un movimento conferma davvero l''identita'' del fornitore: P.IVA presente, oppure almeno una parola distintiva del nome (>= 4 lettere, non una forma societaria ne'' una parola del lessico bancario) presente COME PAROLA INTERA. 649: se il nome non ha parole distintive (G&K GROUP) vale la ragione sociale intera, come frase. Il confronto per parola intera e la stoplist bancaria sono nati dai quattro agganci sbagliati del 04/09/2026: vedi MOTORE_RICONCILIAZIONE_FALLA_CHIAVI_CORTE.md.';

COMMIT;

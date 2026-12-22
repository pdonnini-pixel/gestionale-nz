-- 603 — Costo della merce al netto degli sconti in fattura (Patrizio, 22/12/2026).
-- MODA valorizza la merce venduta al prezzo di listino del fornitore: gli sconti in fondo alla fattura e
-- le note di credito di «ulteriore sconto» non ci sono. Qui si misurano dai documenti, senza scrivere niente.
-- «L'importante è che tu non mi vada a duplicare gli sconti, quelli che mi levi più le note di credito»:
--   * ogni documento conta una volta sola (fornitore, numero, data, tipo);
--   * fattura: listino in più, sconto in più;
--   * nota di credito di reso: listino in meno e lo sconto della merce resa in meno (non è uno sconto);
--   * nota di credito di solo sconto (testo «sconto/abbuono/premio/bonus», nessun capo fra le righe): solo sconto;
--   * controllo: la somma delle righe deve dare quanto si paga (net_amount). I documenti che non tornano o
--     non si leggono restano fuori e si contano a parte.
-- L'interruttore è per azienda e parte spento: dove è spento non cambia nessun numero.
BEGIN;

ALTER TABLE public.company_settings ADD COLUMN IF NOT EXISTS merce_sconti_fattura boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.company_settings.merce_sconti_fattura IS
  'true: il costo della merce MODA si corregge con gli sconti letti dalle fatture (migration 603)';

CREATE OR REPLACE FUNCTION public.costo_merce_sconti(p_anno integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  v_cid uuid := (SELECT public.get_my_company_id());
BEGIN
  IF v_cid IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.company_settings s WHERE s.company_id = v_cid AND s.merce_sconti_fattura
  ) THEN
    RETURN jsonb_build_object('attivo', false);
  END IF;

  RETURN (
    WITH fornitori AS MATERIALIZED (
      SELECT s.id, regexp_replace(upper(v.piva), '^IT|[^A-Z0-9]', '', 'g') piva
      FROM public.suppliers s
      JOIN public.cost_categories c ON c.id = s.default_cost_category_id
      CROSS JOIN LATERAL (VALUES (coalesce(s.partita_iva, '')), (coalesce(s.vat_number, ''))) v(piva)
      WHERE s.company_id = v_cid AND c.macro_group::text = 'costo_venduto'
    ),
    fatture AS MATERIALIZED (
      SELECT e.id, e.invoice_date, e.tipo_documento, abs(e.net_amount) netto,
             -- stessa fattura scritta in due modi (IT davanti, spazi, minuscole): la chiave è la stessa
             coalesce(nullif(regexp_replace(upper(coalesce(e.supplier_vat, '')), '^IT|[^A-Z0-9]', '', 'g'), ''), upper(btrim(e.supplier_name))) piva,
             regexp_replace(upper(coalesce(e.invoice_number, '')), '\s', '', 'g') numero,
             e.xml_content IS NOT NULL con_testo
      FROM public.electronic_invoices e
      WHERE e.company_id = v_cid
        AND e.invoice_date >= make_date(p_anno - 1, 1, 1) AND e.invoice_date < make_date(p_anno + 1, 1, 1)
        AND e.tipo_documento IN ('TD01', 'TD24', 'TD25', 'TD04', 'TD08')
    ),
    -- fornitore di merce dallo scadenzario oppure dalla P.IVA: una nota di credito appena arrivata, non
    -- ancora in scadenzario, conta lo stesso (e una volta sola)
    scelte AS MATERIALIZED (
      SELECT DISTINCT ON (f.piva, f.numero, f.invoice_date, f.tipo_documento)
             f.id, extract(year FROM f.invoice_date)::int y, extract(month FROM f.invoice_date)::int m,
             f.tipo_documento IN ('TD04', 'TD08') nc, f.netto
      FROM fatture f
      WHERE f.piva IN (SELECT piva FROM fornitori WHERE piva <> '')
         OR EXISTS (SELECT 1 FROM public.payables p WHERE p.electronic_invoice_id = f.id AND p.company_id = v_cid
                      AND p.supplier_id IN (SELECT id FROM fornitori))
      ORDER BY f.piva, f.numero, f.invoice_date, f.tipo_documento, f.con_testo DESC, f.id
    ),
    -- il testo della fattura si apre solo adesso, per i soli documenti di merce (prima costava 5 secondi)
    puliti AS MATERIALIZED (
      SELECT c.*, ltrim(e.xml_content, E' \n\r\t\uFEFF') xc
      FROM scelte c JOIN public.electronic_invoices e ON e.id = c.id
    ),
    doc AS MATERIALIZED (
      SELECT p.*, CASE WHEN p.xc LIKE '{%' AND pg_input_is_valid(p.xc, 'jsonb') THEN 'j'
                       WHEN p.xc LIKE '<%' AND xml_is_well_formed_document(p.xc) THEN 'x' END formato
      FROM puliti p
    ),
    testo AS MATERIALIZED (
      SELECT j.id, g->>'descrizione' d, g->>'quantita' q, g->>'prezzo_totale' t
      FROM (SELECT id, xc FROM doc WHERE formato = 'j') j, LATERAL jsonb_path_query(j.xc::jsonb, 'strict $.**.dettaglio_linee[*]') g
      UNION ALL
      SELECT z.id, (xpath('string(//*[local-name()="Descrizione"])', n))[1]::text,
             (xpath('string(//*[local-name()="Quantita"])', n))[1]::text,
             (xpath('string(//*[local-name()="PrezzoTotale"])', n))[1]::text
      FROM (SELECT id, xc FROM doc WHERE formato = 'x') z, LATERAL unnest(xpath('//*[local-name()="DettaglioLinee"]', z.xc::xml)) n
    ),
    righe AS MATERIALIZED (
      SELECT id, coalesce(d, '') d,
             CASE WHEN pg_input_is_valid(q, 'numeric') THEN q::numeric END q,
             CASE WHEN pg_input_is_valid(t, 'numeric') THEN t::numeric END t
      FROM testo
    ),
    -- sconto è solo la riga negativa che dice di esserlo: storni d'acconto e resi scritti in fattura no
    tipi AS (
      SELECT *, coalesce(t < 0 AND coalesce(q, 0) >= 0 AND d ~* '(sconto|sconti|abbuono|premio|bonus)', false) di_sconto FROM righe
    ),
    conto AS (
      SELECT d.y, d.m, d.nc, d.netto, coalesce(sum(r.t), 0) totale,
             coalesce(sum(r.t) FILTER (WHERE NOT r.di_sconto AND r.q IS NOT NULL), 0) merce,
             coalesce(-sum(r.t) FILTER (WHERE r.di_sconto), 0) sconto,
             coalesce(sum(r.t) FILTER (WHERE r.t > 0), 0) positivo,
             -- nota di credito di solo sconto: lo dice il testo, non parla di resi e ogni riga con un importo
             -- è lo sconto stesso o la voce generica «VARIE»: se c'è anche un solo capo è un reso
             d.nc AND coalesce(bool_or(NOT r.di_sconto AND r.d ~* '(sconto|sconti|abbuono|premio|bonus)'), false)
                  AND NOT coalesce(bool_or(r.d ~* '\mres[oi]\M'), false)
                  AND count(*) FILTER (WHERE r.t < 0) = 0
                  AND count(*) FILTER (WHERE r.t > 0 AND r.d !~* '(sconto|sconti|abbuono|premio|bonus|^\s*varie\s*$)') = 0 solo_sconto,
             coalesce(abs(d.netto - coalesce(sum(r.t), 0)) <= 1, false) torna
      FROM doc d LEFT JOIN tipi r ON r.id = d.id
      GROUP BY d.id, d.y, d.m, d.nc, d.netto
    )
    SELECT jsonb_build_object(
      'attivo', true,
      'anni', coalesce((
        SELECT jsonb_agg(jsonb_build_object('y', x.y, 'primo_mese', x.primo_mese, 'ultimo_mese', x.ultimo_mese, 'documenti', x.documenti, 'esclusi', x.esclusi,
                 'listino', x.listino, 'sconti_fattura', x.sconti_fattura, 'note_sconto', x.note_sconto) ORDER BY x.y)
        FROM (SELECT y, min(m) primo_mese, max(m) ultimo_mese, count(*) documenti,
                     count(*) FILTER (WHERE NOT torna) esclusi,
                     round(coalesce(sum(CASE WHEN solo_sconto THEN 0 WHEN nc THEN -merce ELSE merce END) FILTER (WHERE torna), 0), 2) listino,
                     round(coalesce(sum(CASE WHEN solo_sconto THEN 0 WHEN nc THEN -sconto ELSE sconto END) FILTER (WHERE torna), 0), 2) sconti_fattura,
                     round(coalesce(sum(CASE WHEN solo_sconto THEN positivo ELSE 0 END) FILTER (WHERE torna), 0), 2) note_sconto
              FROM conto GROUP BY y) x), '[]'::jsonb),
      'bilancio', coalesce((
        SELECT jsonb_agg(jsonb_build_object('y', b.y, 'ricavi', b.ricavi, 'merce', b.merce))
        FROM (SELECT year y, sum(amount) FILTER (WHERE account_code = 'ricavi_vendite') ricavi,
                     sum(amount) FILTER (WHERE account_code IN ('materie_prime', 'variazione_rimanenze')) merce
              FROM public.balance_sheet_data
              WHERE company_id = v_cid AND year IN (p_anno - 1, p_anno) AND section = 'conto_economico' AND period_type = 'annuale'
              GROUP BY year) b
        WHERE b.ricavi > 0 AND b.merce > 0), '[]'::jsonb))
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.costo_merce_sconti(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.costo_merce_sconti(integer) TO authenticated, service_role;

COMMIT;

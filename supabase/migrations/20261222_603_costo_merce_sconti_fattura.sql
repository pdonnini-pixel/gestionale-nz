-- 603 — Costo della merce al netto degli sconti in fattura (Patrizio, 22/12/2026).
-- MODA valorizza la merce venduta al prezzo di listino del fornitore: gli sconti in fondo alla fattura e
-- le note di credito di «ulteriore sconto» non ci sono. Qui si misurano dai documenti, senza scrivere niente.
-- «L'importante è che tu non mi vada a duplicare gli sconti, quelli che mi levi più le note di credito»:
--   * ogni documento conta una volta sola (fornitore, numero, data, tipo);
--   * fattura: listino in più, sconto in più;
--   * nota di credito di reso: listino in meno e lo sconto della merce resa in meno (non è uno sconto);
--   * nota di credito di solo sconto (testo «sconto/abbuono/premio/bonus», nessun capo reso): solo sconto;
--   * controllo: listino - sconti = quanto si paga davvero (net_amount). I documenti che non tornano restano
--     fuori e si contano a parte.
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
    WITH doc AS MATERIALIZED (
      SELECT DISTINCT ON (coalesce(e.supplier_vat, e.supplier_name), e.invoice_number, e.invoice_date, e.tipo_documento)
             e.id, extract(year FROM e.invoice_date)::int y, extract(month FROM e.invoice_date)::int m,
             e.tipo_documento IN ('TD04', 'TD08') nc, abs(e.net_amount) netto, e.xml_content xc,
             left(ltrim(e.xml_content, E' \n\r\t\uFEFF'), 1) f
      FROM public.electronic_invoices e
      WHERE e.company_id = v_cid
        AND e.invoice_date >= make_date(p_anno - 1, 1, 1) AND e.invoice_date < make_date(p_anno + 1, 1, 1)
        AND e.tipo_documento IN ('TD01', 'TD02', 'TD06', 'TD24', 'TD25', 'TD04', 'TD08')
        AND EXISTS (SELECT 1 FROM public.payables p
                    JOIN public.suppliers s ON s.id = p.supplier_id
                    JOIN public.cost_categories c ON c.id = s.default_cost_category_id
                    WHERE p.electronic_invoice_id = e.id AND p.company_id = v_cid AND c.macro_group::text = 'costo_venduto')
      ORDER BY coalesce(e.supplier_vat, e.supplier_name), e.invoice_number, e.invoice_date, e.tipo_documento, e.id
    ),
    righe AS MATERIALIZED (
      SELECT j.id, g->>'descrizione' d, (g->>'quantita')::numeric q, (g->>'prezzo_totale')::numeric t
      FROM (SELECT id, xc FROM doc WHERE f = '{') j, LATERAL jsonb_path_query(j.xc::jsonb, 'strict $.**.dettaglio_linee[*]') g
      UNION ALL
      SELECT z.id, (xpath('string(//*[local-name()="Descrizione"])', n))[1]::text,
             nullif((xpath('string(//*[local-name()="Quantita"])', n))[1]::text, '')::numeric,
             nullif((xpath('string(//*[local-name()="PrezzoTotale"])', n))[1]::text, '')::numeric
      FROM (SELECT id, xc FROM doc WHERE f = '<') z, LATERAL unnest(xpath('//*[local-name()="DettaglioLinee"]', z.xc::xml)) n
    ),
    conto AS (
      SELECT d.y, d.m, d.nc, d.netto, coalesce(sum(r.t), 0) totale,
             coalesce(sum(r.t) FILTER (WHERE r.t > 0 AND r.q IS NOT NULL), 0) merce,
             coalesce(-sum(r.t) FILTER (WHERE r.t < 0), 0) sconto,
             -- nota di credito di solo sconto: lo dice una riga di testo e non ci sono capi resi né righe di sconto
             d.nc AND coalesce(bool_or(r.t = 0 AND r.d ~* '(sconto|abbuono|premio|bonus)'), false)
                  AND coalesce(max(r.q), 0) <= 1 AND count(*) FILTER (WHERE r.t < 0) = 0 solo_sconto
      FROM doc d LEFT JOIN righe r ON r.id = d.id
      GROUP BY d.id, d.y, d.m, d.nc, d.netto
    )
    SELECT jsonb_build_object(
      'attivo', true,
      'anni', coalesce((
        SELECT jsonb_agg(jsonb_build_object('y', x.y, 'ultimo_mese', x.ultimo_mese, 'documenti', x.documenti, 'esclusi', x.esclusi,
                 'listino', x.listino, 'sconti_fattura', x.sconti_fattura, 'note_sconto', x.note_sconto) ORDER BY x.y)
        FROM (SELECT y, max(m) ultimo_mese, count(*) documenti,
                     count(*) FILTER (WHERE abs(netto - totale) > 1) esclusi,
                     round(coalesce(sum(CASE WHEN solo_sconto THEN 0 WHEN nc THEN -merce ELSE merce END) FILTER (WHERE abs(netto - totale) <= 1), 0), 2) listino,
                     round(coalesce(sum(CASE WHEN solo_sconto THEN 0 WHEN nc THEN -sconto ELSE sconto END) FILTER (WHERE abs(netto - totale) <= 1), 0), 2) sconti_fattura,
                     round(coalesce(sum(CASE WHEN solo_sconto THEN merce ELSE 0 END) FILTER (WHERE abs(netto - totale) <= 1), 0), 2) note_sconto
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

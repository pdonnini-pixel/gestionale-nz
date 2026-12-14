-- Migrazione 576 — Elenco delle fatture d'acquisto con il negozio di ciascuna (14/12/2026)
--
-- Patrizio (14/12/2026): il gestionale deve poter fare da solo lo stesso file che Sabrina
-- manda ogni mese allo Studio Poli (elenco delle fatture d'acquisto con il negozio nella
-- colonna «Note piede»). Questa vista dà una riga per fattura passiva, con gli importi del
-- documento e il negozio secondo il gestionale, nello stesso ordine di precedenza di
-- v_costi_outlet_da_fatture:
--   1. classificazione a mano o negozio letto dal documento (v_negozio_fattura);
--   2. centro di costo del fornitore (un solo negozio);
--   3. regola di riparto attiva del fornitore: un negozio, oppure «TUTTI I PUNTI VENDITA»
--      quando copre tutti i negozi attivi (la sede può esserci o no), oppure l'elenco.
-- Non cambia niente di quello che c'è: niente tabelle, niente dati. Non la legge la Prima
-- Nota (regola del 15/10/2026: Prima Nota e fatture d'acquisto hanno vite separate).
-- Vale su NZ e Zago. Rollback: DROP VIEW public.v_fatture_acquisto_negozio.

CREATE OR REPLACE VIEW public.v_fatture_acquisto_negozio WITH (security_invoker = on) AS
WITH forn AS (
  SELECT DISTINCT ON (p.electronic_invoice_id) p.electronic_invoice_id, p.supplier_id
  FROM public.payables p
  WHERE p.electronic_invoice_id IS NOT NULL AND p.supplier_id IS NOT NULL
  ORDER BY p.electronic_invoice_id, p.supplier_id
),
negozi_attivi AS (
  SELECT o.company_id, count(*) AS n
  FROM public.outlets o
  WHERE o.is_active AND coalesce(o.cost_center_key, '') NOT LIKE 'sede%'
  GROUP BY o.company_id
),
riparto AS (
  SELECT r.supplier_id,
         count(*) AS n_negozi,
         count(*) FILTER (WHERE o.is_active AND coalesce(o.cost_center_key, '') NOT LIKE 'sede%') AS n_vendita,
         string_agg(o.name, ' - ' ORDER BY o.name) AS nomi,
         string_agg(coalesce(o.code, o.name) || ' ' || to_char(d.percentage, 'FM990D00') || '%', ' · ' ORDER BY o.name) AS dettaglio
  FROM public.supplier_allocation_rules r
  JOIN public.supplier_allocation_details d ON d.rule_id = r.id
  JOIN public.outlets o ON o.id = d.outlet_id
  WHERE r.is_active
  GROUP BY r.supplier_id
)
SELECT e.company_id,
       e.id AS invoice_id,
       e.invoice_number AS numero,
       e.invoice_date AS data_fattura,
       (e.created_at AT TIME ZONE 'Europe/Rome')::date AS arrivata_il,
       coalesce(e.tipo_documento, 'TD01') AS tipo_documento,
       coalesce(s.name, e.supplier_name) AS fornitore,
       e.supplier_vat AS partita_iva,
       e.net_amount AS imponibile,
       e.vat_amount AS imposta,
       e.gross_amount AS totale,
       coalesce(e.withholding_amount, 0) AS ritenuta,
       e.gross_amount - coalesce(e.withholding_amount, 0) AS netto_a_pagare,
       CASE
         WHEN nf.outlet_id IS NOT NULL THEN onf.name
         WHEN occ.id IS NOT NULL THEN occ.name
         WHEN rp.n_negozi = 1 THEN rp.nomi
         WHEN rp.n_negozi > 1 AND rp.n_vendita >= na.n THEN 'TUTTI I PUNTI VENDITA'
         WHEN rp.n_negozi > 1 THEN rp.nomi
       END AS negozio,
       CASE
         WHEN nf.outlet_id IS NOT NULL THEN nf.fonte
         WHEN occ.id IS NOT NULL THEN 'centro di costo'
         WHEN rp.n_negozi IS NOT NULL THEN 'regola del fornitore'
       END AS fonte_negozio,
       CASE WHEN nf.outlet_id IS NULL AND occ.id IS NULL AND rp.n_negozi > 1 THEN rp.dettaglio END AS riparto
FROM public.electronic_invoices e
LEFT JOIN forn f ON f.electronic_invoice_id = e.id
LEFT JOIN public.suppliers s ON s.id = f.supplier_id
LEFT JOIN public.v_negozio_fattura nf ON nf.invoice_id = e.id
LEFT JOIN public.outlets onf ON onf.id = nf.outlet_id
LEFT JOIN public.outlets occ
       ON nf.outlet_id IS NULL
      AND occ.company_id = s.company_id
      AND coalesce(nullif(s.cost_center, ''), 'all') <> 'all'
      AND occ.cost_center_key = s.cost_center
LEFT JOIN riparto rp ON rp.supplier_id = s.id AND coalesce(nullif(s.cost_center, ''), 'all') = 'all'
LEFT JOIN negozi_attivi na ON na.company_id = e.company_id;

COMMENT ON VIEW public.v_fatture_acquisto_negozio IS
  'Una riga per fattura d''acquisto con importi e negozio secondo il gestionale (classificazione a mano o documento, centro di costo, regola del fornitore). Base dell''elenco mensile per lo studio, come il file di Sabrina. Migrazione 576.';

GRANT SELECT ON public.v_fatture_acquisto_negozio TO authenticated, service_role;

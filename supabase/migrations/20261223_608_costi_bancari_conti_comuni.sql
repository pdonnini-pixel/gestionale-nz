-- 608 — Costi bancari nelle viste per negozio, anche dai conti di tutta l'azienda (Patrizio, 23/12/2026)
--
-- Perche': dove un conto serve a piu' negozi (New Zago) la vista non vedeva le commissioni delle carte
-- addebitate dalla banca, quelle trattenute da Nexi sull'accredito, le fideiussioni e le spese di conto.
-- Il risultato dell'anno (Budget & Controllo) le comprendeva gia': cambiano Dashboard e Confronto Outlet.
--
-- Cosa fa:
--  * Commissioni carte trattenute sull'accredito: da acquirer_fees, regime 'netto', nel mese dell'estratto.
--    Solo fee_amount: quote fisse e bollo sono addebitati in banca e contati da li'.
--  * Commissioni carte e PagoBancomat addebitate su un conto senza negozio: il negozio viene dal terminale
--    scritto in causale (outlet_payment_channels). Per le carte la causale ha il codice esercente: il suo
--    terminale si legge dagli accrediti dello stesso codice. Codice sconosciuto = costo senza negozio.
--  * Fideiussioni e spese di conto di un conto senza negozio: alla sede.
--  * Canoni POS Nexi abbinati a una fattura: tolti dalle commissioni, sono gia' nei costi con la fattura.
--  * Dalle voci nuove restano fuori i movimenti «pending» e quelli abbinati a una fattura.
--
-- Dove ogni conto ha il suo negozio e non ci sono contratti (Zago) non cambia nessun numero.
-- La Prima Nota non legge questa vista. Parita' tenant: NZ + Zago. Rollback: file _ROLLBACK (definizione 606).

BEGIN;

CREATE OR REPLACE VIEW public.v_costi_outlet_da_fatture WITH (security_invoker = on) AS
 WITH inv AS MATERIALIZED (
         SELECT DISTINCT ON (e.id) e.id AS invoice_id,
            e.company_id,
            e.invoice_date,
            p.supplier_id,
                CASE
                    WHEN (e.tipo_documento = 'TD04'::text) THEN (- abs(COALESCE(e.net_amount, (0)::numeric)))
                    ELSE COALESCE(e.net_amount, (0)::numeric)
                END AS netto,
            nf.outlet_id AS ov_outlet,
            ov.gruppo AS ov_gruppo
           FROM (((electronic_invoices e
             LEFT JOIN payables p ON ((p.electronic_invoice_id = e.id)))
             LEFT JOIN invoice_cost_overrides ov ON ((ov.invoice_id = e.id)))
             LEFT JOIN v_negozio_fattura nf ON ((nf.invoice_id = e.id)))
          WHERE ((COALESCE(e.tipo_documento, 'TD01'::text) <> ALL (ARRAY['TD16'::text, 'TD17'::text, 'TD18'::text])) AND (NOT (EXISTS ( SELECT 1
                   FROM invoice_cost_flags f
                  WHERE (f.invoice_id = e.id)))))
          ORDER BY e.id, p.supplier_id
        ), quote AS MATERIALIZED (
         SELECT s.id AS supplier_id,
            o.id AS outlet_id,
            (100)::numeric AS pct
           FROM (suppliers s
             JOIN outlets o ON (((o.company_id = s.company_id) AND (o.cost_center_key = s.cost_center))))
          WHERE (COALESCE(NULLIF(s.cost_center, ''::text), 'all'::text) <> 'all'::text)
        UNION ALL
         SELECT r.supplier_id,
            d.outlet_id,
            d.percentage
           FROM ((supplier_allocation_rules r
             JOIN supplier_allocation_details d ON ((d.rule_id = r.id)))
             JOIN suppliers s ON ((s.id = r.supplier_id)))
          WHERE (r.is_active AND (COALESCE(NULLIF(s.cost_center, ''::text), 'all'::text) = 'all'::text))
        ), ol AS MATERIALIZED (
         SELECT o.id,
            o.company_id,
            o.name,
            o.cost_center_key
           FROM outlets o
        ), cassa AS MATERIALIZED (
         SELECT e.outlet_id,
            d.closing_date,
            sum(e.amount) AS cash_expenses
           FROM (outlet_daily_closing_expenses e
             JOIN outlet_daily_closings d ON ((d.id = e.closing_id)))
          WHERE ((e.kind = 'spesa'::text) AND (COALESCE(d.status, ''::text) <> 'bozza'::text))
          GROUP BY e.outlet_id, d.closing_date
         HAVING (sum(e.amount) <> (0)::numeric)
        ), banca AS MATERIALIZED (
         SELECT b.id,
            b.company_id,
            b.transaction_date,
            b.amount,
            upper(b.description) AS d
           FROM bank_transactions b
          WHERE ((b.amount < (0)::numeric) AND (b.description ~* 'A FAVORE NEXI PAYMENTS|AMERICAN EXPRESS PAYMENTS'::text)
             AND (NOT ((b.description ~* 'A FAVORE NEXI PAYMENTS'::text) AND (b.description !~* 'COMM NEXI'::text)
                  AND (COALESCE(b.invoice_id, b.reconciled_invoice_id) IS NOT NULL))))
        ), banca_conto AS MATERIALIZED (
         SELECT b.id,
            b.company_id,
            b.transaction_date,
            b.amount,
            a.outlet_id
           FROM (bank_transactions b
             JOIN bank_accounts a ON (((a.id = b.bank_account_id) AND (a.company_id = b.company_id))))
          WHERE ((b.amount < (0)::numeric) AND (a.outlet_id IS NOT NULL) AND (COALESCE(b.status, ''::text) <> 'pending'::text)
             AND (b.description ~* 'NEXI PAYMENTS.*COMM NEXI|AMERICAN EXPRESS PAYMENTS|^\s*AMERICAN EXPRESS\s*$|COMMISS\.\s+ESERC\.\s+CARTE|COMMIS\.\s+ESERCENTI\s+PAGOBAN'::text))
        ), spese_conto AS MATERIALIZED (
         SELECT b.company_id,
            b.transaction_date,
            b.amount,
            a.outlet_id
           FROM (bank_transactions b
             JOIN bank_accounts a ON (((a.id = b.bank_account_id) AND (a.company_id = b.company_id))))
          WHERE ((b.amount < (0)::numeric) AND (a.outlet_id IS NOT NULL) AND (COALESCE(b.status, ''::text) <> 'pending'::text)
             AND (b.invoice_id IS NULL) AND (b.reconciled_invoice_id IS NULL)
             AND (b.description !~* 'NEXI|AMERICAN EXPRESS PAYMENTS|ESERCENTI|ESERC\.'::text)
             AND (b.description ~* 'ONERI\s+E\s+COMMISSIONI|GIRO\s+(ONERI|COMPETENZE)\s+DAL\s+C/C|IMP\.\s+BOLLO\s+E/C|^\s*IMPOSTA\s+DI\s+BOLLO|LIQ\.COMP\.|^\s*CANONE\s+MENSILE\s+TENUTA\s+CONTO|^\s*CANONE\s*$|ADDEBITO\s+DI\s+PASKEY|^\s*COMM\s*$|^\s*COMMISSIONI\s+(SU\s+BONIFICO|DEL\s+[0-9]|(PER\s+)?PAGAMENTO\s+BOLLETT|AMERICAN\s+EXPRESS)'::text))
        ), conto_comune AS MATERIALIZED (
         SELECT b.id,
            b.company_id,
            b.transaction_date,
            b.amount,
            b.description,
            COALESCE(b.invoice_id, b.reconciled_invoice_id) AS fattura
           FROM (bank_transactions b
             JOIN bank_accounts a ON (((a.id = b.bank_account_id) AND (a.company_id = b.company_id))))
          WHERE ((a.outlet_id IS NULL) AND (COALESCE(b.status, ''::text) <> 'pending'::text)
             AND (upper(ltrim(b.description)) ~~ ANY (ARRAY['COMM%'::text, '%LIQ.COMP.%'::text, '%NUMIA%'::text, '%SPESE SU FIDE%'::text, '%BOLL%'::text, '%CANONE%'::text, '%COMPETENZE%'::text, '%ONERI%'::text])))
        ), terminali AS MATERIALIZED (
         SELECT ch.company_id,
            TRIM(BOTH FROM ch.terminal_code) AS terminale,
            (min((ch.outlet_id)::text))::uuid AS outlet_id
           FROM outlet_payment_channels ch
          WHERE (TRIM(BOTH FROM ch.terminal_code) ~ '^[0-9]{5}$'::text)
          GROUP BY ch.company_id, TRIM(BOTH FROM ch.terminal_code)
         HAVING (count(DISTINCT ch.outlet_id) = 1)
        ), esercenti AS MATERIALIZED (
         SELECT x.company_id,
            x.codice,
            min(x.terminale) AS terminale
           FROM ( SELECT DISTINCT c.company_id,
                    (regexp_match(c.description, 'NUMIA\s+SPA\s+([0-9]{7})\D'::text, 'i'::text))[1] AS codice,
                    (regexp_match(c.description, '\D[0-9]{7}([0-9]{5})(?!\d)'::text))[1] AS terminale
                   FROM conto_comune c
                  WHERE ((c.amount > (0)::numeric) AND (c.description ~* 'INCASSI\s+INTERNAZIONALI\s+NUMIA'::text))) x
          WHERE ((x.codice IS NOT NULL) AND (x.terminale IS NOT NULL))
          GROUP BY x.company_id, x.codice
         HAVING (count(DISTINCT x.terminale) = 1)
        ), carte_comune AS MATERIALIZED (
         SELECT c.company_id,
            c.transaction_date,
            c.amount,
            t.outlet_id
           FROM ((conto_comune c
             LEFT JOIN esercenti e ON (((e.company_id = c.company_id) AND (e.codice = (regexp_match(c.description, 'CIRCUITO\s+INTE\s+([0-9]{7})\D'::text, 'i'::text))[1]))))
             LEFT JOIN terminali t ON (((t.company_id = c.company_id) AND (t.terminale = COALESCE(e.terminale,
                  (regexp_match(c.description, 'PAGOBANCOMAT\s+[0-9]{7}([0-9]{5})(?!\d)'::text, 'i'::text))[1])))))
          WHERE ((c.amount < (0)::numeric) AND (c.fattura IS NULL) AND (c.description ~* 'COMMISSIONI\s+(TRANSATO\s+CIRCUITO|PAGOBANCOMAT)'::text))
        ), sede AS MATERIALIZED (
         SELECT o.company_id,
            (min((o.id)::text))::uuid AS outlet_id
           FROM outlets o
          WHERE ((o.outlet_type)::text = 'sede'::text)
          GROUP BY o.company_id
         HAVING (count(*) = 1)
        ), spese_comune AS MATERIALIZED (
         SELECT c.company_id,
            c.transaction_date,
            c.amount,
            s.outlet_id
           FROM (conto_comune c
             LEFT JOIN sede s ON ((s.company_id = c.company_id)))
          WHERE ((c.amount < (0)::numeric) AND (c.fattura IS NULL)
             AND (c.description !~* 'NEXI|AMERICAN EXPRESS PAYMENTS|ESERCENTI|ESERC\.|EMOLUMENTI|^\s*BONIFICO|ADDEBITO DIRETTO'::text)
             AND (c.description ~* 'COMM\S*\s*(E\s+)?/?SPESE\s+SU\s+FIDE[IJ]USS|^\s*COMMISSIONI\s+SU\s+CREDITI\s+DI\s+FIRMA|ONERI\s+E\s+COMMISSIONI|GIRO\s+(ONERI|COMPETENZE|SPESE\s+BOLLI)\s+DAL\s+C/C|IMP\.\s+BOLLO\s+E/C|^\s*BOLLO\s+E/C|^\s*IMPOSTA\s+DI\s+BOLLO|DESCRIZIONE:\s+(IMPOSTA\s+DI\s+BOLLO|COMPETENZE)\s+CC|MAGGIORE\s+IMPOSTA\s+DI\s+BOLLO|LIQ\.COMP\.|^\s*CANONE\s+(MENSILE|PER\s+UTILIZZO\s+CARTA)|ADDEBITO\s+CANONE\s+HOME\s+BANKING|CANONE\s+RAPPORTO\s+PACKAGE|^\s*COMMISSIONI\s+(SU\s+BONIFICO|(PER\s+)?PAGAMENTO\s+BOLLETT)|^\s*COMM\.'::text))
        ), contratti AS MATERIALIZED (
         SELECT c.company_id,
            c.outlet_id,
                CASE
                    WHEN (length(TRIM(BOTH FROM c.merchant_code)) >= 8) THEN upper(TRIM(BOTH FROM c.merchant_code))
                    ELSE NULL::text
                END AS mc,
                CASE
                    WHEN (length(TRIM(BOTH FROM c.payment_contract)) >= 8) THEN upper(TRIM(BOTH FROM c.payment_contract))
                    ELSE NULL::text
                END AS pc
           FROM acquirer_contracts c
          WHERE (c.outlet_id IS NOT NULL)
        )
 SELECT i.company_id,
    COALESCE(i.ov_outlet, q.outlet_id) AS outlet_id,
    o.name AS outlet,
    o.cost_center_key,
    (EXTRACT(year FROM i.invoice_date))::integer AS anno,
    (EXTRACT(month FROM i.invoice_date))::integer AS mese,
        CASE
            WHEN (i.ov_gruppo IS NOT NULL) THEN i.ov_gruppo
            WHEN (i.supplier_id IS NULL) THEN 'senza_fornitore'::text
            WHEN ((c.code = 'ALLESTIMENTI'::text) OR (c.code ~~ 'BENI\_%'::text)) THEN 'allestimenti'::text
            ELSE COALESCE((c.macro_group)::text, 'senza_categoria'::text)
        END AS gruppo,
    round(sum(((i.netto *
        CASE
            WHEN (i.ov_outlet IS NOT NULL) THEN (100)::numeric
            ELSE COALESCE(q.pct, (100)::numeric)
        END) / (100)::numeric)), 2) AS importo,
    count(DISTINCT i.invoice_id) AS fatture
   FROM ((((inv i
     LEFT JOIN suppliers s ON ((s.id = i.supplier_id)))
     LEFT JOIN cost_categories c ON ((c.id = s.default_cost_category_id)))
     LEFT JOIN quote q ON (((i.ov_outlet IS NULL) AND (q.supplier_id = i.supplier_id))))
     LEFT JOIN ol o ON ((o.id = COALESCE(i.ov_outlet, q.outlet_id))))
  WHERE (i.invoice_date IS NOT NULL)
  GROUP BY i.company_id, COALESCE(i.ov_outlet, q.outlet_id), o.name, o.cost_center_key, ((EXTRACT(year FROM i.invoice_date))::integer), ((EXTRACT(month FROM i.invoice_date))::integer),
        CASE
            WHEN (i.ov_gruppo IS NOT NULL) THEN i.ov_gruppo
            WHEN (i.supplier_id IS NULL) THEN 'senza_fornitore'::text
            WHEN ((c.code = 'ALLESTIMENTI'::text) OR (c.code ~~ 'BENI\_%'::text)) THEN 'allestimenti'::text
            ELSE COALESCE((c.macro_group)::text, 'senza_categoria'::text)
        END
UNION ALL
 SELECT g.company_id,
    g.outlet_id,
    o.name AS outlet,
    o.cost_center_key,
    g.year AS anno,
    g.month AS mese,
    x.gruppo,
    round(sum(x.importo), 2) AS importo,
    (0)::bigint AS fatture
   FROM ((v_personnel_gross_cost g
     CROSS JOIN LATERAL ( VALUES ('personale'::text,g.costo_lordo_outlet), ('amministratori'::text,g.amministratori_totale)) x(gruppo, importo))
     LEFT JOIN ol o ON ((o.id = g.outlet_id)))
  WHERE (x.importo <> (0)::numeric)
  GROUP BY g.company_id, g.outlet_id, o.name, o.cost_center_key, g.year, g.month, x.gruppo
UNION ALL
 SELECT o.company_id,
    o.id AS outlet_id,
    o.name AS outlet,
    o.cost_center_key,
    (EXTRACT(year FROM d.closing_date))::integer AS anno,
    (EXTRACT(month FROM d.closing_date))::integer AS mese,
    'spese_cassa'::text AS gruppo,
    round(sum(d.cash_expenses), 2) AS importo,
    (0)::bigint AS fatture
   FROM (cassa d
     JOIN ol o ON ((o.id = d.outlet_id)))
  GROUP BY o.company_id, o.id, o.name, o.cost_center_key, ((EXTRACT(year FROM d.closing_date))::integer), ((EXTRACT(month FROM d.closing_date))::integer), 'spese_cassa'::text
UNION ALL
 SELECT x.company_id,
    x.outlet_id,
    o.name AS outlet,
    o.cost_center_key,
    (EXTRACT(year FROM x.transaction_date))::integer AS anno,
    (EXTRACT(month FROM x.transaction_date))::integer AS mese,
    'commissioni_incasso'::text AS gruppo,
    round(sum((- x.amount)), 2) AS importo,
    (0)::bigint AS fatture
   FROM (( WITH da_contratto AS (
         SELECT b.id,
            b.company_id,
            b.transaction_date,
            b.amount,
            (min((c.outlet_id)::text))::uuid AS outlet_id
           FROM (banca b
             JOIN contratti c ON (((c.company_id = b.company_id) AND (((c.mc IS NOT NULL) AND (POSITION((c.mc) IN (b.d)) > 0)) OR ((c.pc IS NOT NULL) AND (POSITION((c.pc) IN (b.d)) > 0))))))
          GROUP BY b.id, b.company_id, b.transaction_date, b.amount
         HAVING (count(DISTINCT c.outlet_id) = 1))
         SELECT dc.id, dc.company_id, dc.transaction_date, dc.amount, dc.outlet_id FROM da_contratto dc
        UNION ALL
         SELECT bc.id, bc.company_id, bc.transaction_date, bc.amount, bc.outlet_id FROM banca_conto bc
          WHERE (NOT (EXISTS ( SELECT 1 FROM da_contratto dc WHERE (dc.id = bc.id))))
        UNION ALL
         SELECT NULL::uuid AS id, cc.company_id, cc.transaction_date, cc.amount, cc.outlet_id FROM carte_comune cc
        UNION ALL
         SELECT NULL::uuid AS id, f.company_id, make_date(f.period_year, f.period_month, 1) AS transaction_date, (- f.fee_amount) AS amount, f.outlet_id
           FROM acquirer_fees f
          WHERE ((f.settlement_mode = 'netto'::text) AND (f.period_month BETWEEN 1 AND 12) AND (COALESCE(f.fee_amount, (0)::numeric) <> (0)::numeric))) x
     LEFT JOIN ol o ON ((o.id = x.outlet_id)))
  GROUP BY x.company_id, x.outlet_id, o.name, o.cost_center_key, ((EXTRACT(year FROM x.transaction_date))::integer), ((EXTRACT(month FROM x.transaction_date))::integer), 'commissioni_incasso'::text
UNION ALL
 SELECT sc.company_id,
    sc.outlet_id,
    o.name AS outlet,
    o.cost_center_key,
    (EXTRACT(year FROM sc.transaction_date))::integer AS anno,
    (EXTRACT(month FROM sc.transaction_date))::integer AS mese,
    'finanziarie'::text AS gruppo,
    round(sum((- sc.amount)), 2) AS importo,
    (0)::bigint AS fatture
   FROM (( SELECT p.company_id, p.transaction_date, p.amount, p.outlet_id FROM spese_conto p
        UNION ALL
         SELECT q1.company_id, q1.transaction_date, q1.amount, q1.outlet_id FROM spese_comune q1) sc
     LEFT JOIN ol o ON ((o.id = sc.outlet_id)))
  GROUP BY sc.company_id, sc.outlet_id, o.name, o.cost_center_key, ((EXTRACT(year FROM sc.transaction_date))::integer), ((EXTRACT(month FROM sc.transaction_date))::integer), 'finanziarie'::text
UNION ALL
 SELECT o.company_id,
    o.id AS outlet_id,
    o.name AS outlet,
    o.cost_center_key,
    (EXTRACT(year FROM m.mese))::integer AS anno,
    (EXTRACT(month FROM m.mese))::integer AS mese,
    'locazione'::text AS gruppo,
    round(o.rent_monthly, 2) AS importo,
    (0)::bigint AS fatture
   FROM (outlets o
     CROSS JOIN LATERAL generate_series(
       (date_trunc('month', COALESCE(o.rent_start_date, o.contract_start)::timestamp))::date,
       (date_trunc('month', LEAST(COALESCE(o.contract_end, CURRENT_DATE), COALESCE(o.closing_date, CURRENT_DATE), CURRENT_DATE)::timestamp))::date,
       '1 mon'::interval) m(mese))
  WHERE o.affitto_senza_fattura
    AND COALESCE(o.rent_monthly, (0)::numeric) > (0)::numeric
    AND COALESCE(o.rent_start_date, o.contract_start) IS NOT NULL;

COMMIT;

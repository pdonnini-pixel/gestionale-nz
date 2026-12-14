-- NZ_ONLY 574 — Regole fornitori "come Sabrina" (14/12/2026)
--
-- Patrizio (14/12/2026): «metti le regole fornitori su NZ come Sabrina così che possa
-- poi fare lo stesso file automaticamente».
-- Fonte: «FattureAcquisto Novembre.xlsx» mandato da Sabrina allo Studio Poli il 14/12/2026,
-- colonna «Note piede» (negozio di ogni fattura). Nei file di agosto e ottobre la colonna è
-- quasi sempre vuota: il riferimento è novembre.
-- Corrispondenze: ROMA = ROMA SORATTE; CAPANNONE ed EX MAGAZZINO BORRATINO = SEDE / MAGAZZINO;
-- TUTTI I PUNTI VENDITA = riparto sui negozi.
--
-- Cosa fa (nessun DELETE):
--  1. copia di sicurezza delle regole attive e dei loro dettagli dei fornitori toccati
--     (_bkp_regole_fornitori_574, _bkp_regole_fornitori_574_det; nessun GRANT);
--  2. per i fornitori con un solo negozio in tutto novembre: la regola attiva va a
--     is_active=false e ne nasce una nuova DIRETTO (o SPLIT_PCT per Wind Tre e Gladiotex),
--     con descrizione «Come Sabrina ...»: non inizia per «Automatica:», quindi
--     fn_riparto_automatico non la riscrive e invoice_outlet_auto non la scavalca;
--  3. per i fornitori che cambiano negozio da una fattura all'altra (BRT, Realcart, Enel,
--     G.R.A., Ferramenta Soldi, Humatics/SYS-DAT): classificazione a mano della singola
--     fattura di novembre in invoice_cost_overrides, solo dove non ce n'è già una.
-- Le regole non hanno data di validità: cambiano anche il riparto dei mesi passati.

BEGIN;

CREATE TEMP TABLE _sab(supplier_id uuid, negozio text, modo text) ON COMMIT DROP;
INSERT INTO _sab VALUES
 ('64e8d450-76a1-4e6d-8197-899d8a9584c7','BARBERINO','DIRETTO'),        -- Family Center
 ('5d257c18-628b-420d-887f-9b7a80aa2701','BRUGNATO','DIRETTO'),         -- Nume
 ('a3fe7379-adaa-4843-ab61-2f187ed9fd5a','FRANCIACORTA','DIRETTO'),     -- AM 4
 ('705e00b5-a018-428f-855c-4f5d894e8efe','FRANCIACORTA','DIRETTO'),     -- Ingros Carta Giustacchini
 ('5a99e37e-9c13-454c-9b11-9128d5a527fa','PALMANOVA','DIRETTO'),        -- Lignano Banda Larga
 ('d9d92305-c40b-48c3-b957-cc53f79f1bd8','PALMANOVA','DIRETTO'),        -- Piticco Group
 ('c6857801-9278-4858-bb61-c4df6234589f','PALMANOVA','DIRETTO'),        -- TEDi
 ('09a9dc98-e34d-400e-b498-ff708efc0b70','ROMA SORATTE','DIRETTO'),     -- Adueprint
 ('c5c0e2af-a737-4589-aa7a-38f7995c0734','ROMA SORATTE','DIRETTO'),     -- Best Tool
 ('0428ede3-fa97-416f-92e0-d7be3000b81b','ROMA SORATTE','DIRETTO'),     -- Valia Caterina
 ('38b7f121-8929-43d6-833a-6c5b238e4a9c','ROMA SORATTE','DIRETTO'),     -- Cerbino (era Torino)
 ('9a4a78bc-0751-4903-aedb-257b3204bd66','ROMA SORATTE','DIRETTO'),     -- Comet Antincendio
 ('b156542b-c003-465f-b529-fa319305ee34','ROMA SORATTE','DIRETTO'),     -- Crystal Clear
 ('e772a431-f279-4717-8272-cc1d1cad18f5','ROMA SORATTE','DIRETTO'),     -- Faliero grafica
 ('93bf1b26-eccb-4704-a58b-70dbb817925e','ROMA SORATTE','DIRETTO'),     -- Fraboni
 ('306a94f7-9fb4-49bf-9fad-4f9a4b3cb0a5','ROMA SORATTE','DIRETTO'),     -- Il Chiodo Fisso
 ('c55b5f0e-ab71-4080-93e9-bba45466b83e','ROMA SORATTE','DIRETTO'),     -- Manichini Moda
 ('025300d0-8119-41a1-8c8b-ad52b7f53cd7','ROMA SORATTE','DIRETTO'),     -- Multitec
 ('e9704953-3d64-429b-926c-994f42bf597c','ROMA SORATTE','DIRETTO'),     -- N.R. Palace (era Sede)
 ('9c9817d6-3ee4-448b-a510-9f22832bb234','ROMA SORATTE','DIRETTO'),     -- SIAE
 ('4f33b5e2-5083-4092-aec6-5955ee0686ee','ROMA SORATTE','DIRETTO'),     -- Sistemi Antitaccheggio
 ('88e018f1-6b0d-4ee4-9355-9b232206a96d','ROMA SORATTE','DIRETTO'),     -- Unodiciotto
 ('d7974503-056c-47e7-a5ed-8f9b5a68e4e0','SEDE / MAGAZZINO','DIRETTO'), -- B&B Hotels
 ('4418286c-44f0-42d2-b50f-ce9fbbce4178','SEDE / MAGAZZINO','DIRETTO'), -- C.C.S. Canonici
 ('59c30195-7260-469d-aff6-056368b021a1','SEDE / MAGAZZINO','DIRETTO'), -- Chef Express
 ('6731c939-20a6-4bca-acc1-fdc050696bbf','SEDE / MAGAZZINO','DIRETTO'), -- CNH Industrial
 ('4f3ba992-6a06-4bc4-8c8c-9fdfdf104b98','SEDE / MAGAZZINO','DIRETTO'), -- Da Yong
 ('ba125228-8d8b-4220-9b2b-555fa1e3bf4c','SEDE / MAGAZZINO','DIRETTO'), -- EniMoov
 ('02544682-c2f3-4172-bec0-340d6bf49c6b','SEDE / MAGAZZINO','DIRETTO'), -- IP Plus
 ('016e661f-f02b-4644-8f3f-edfba058cd4a','SEDE / MAGAZZINO','DIRETTO'), -- MediaMarket
 ('cbb1f7ce-f1bb-492b-841e-dda66e505c86','SEDE / MAGAZZINO','DIRETTO'), -- Mugello Fuel
 ('b22f6d12-7e34-4786-a144-2eca62264f95','SEDE / MAGAZZINO','DIRETTO'), -- Plures (ex magazzino Borratino)
 ('f0e5aab7-c13d-4279-a7f3-79a1b1027423','SEDE / MAGAZZINO','DIRETTO'), -- Servizi e Gestioni Italia
 ('265fb41c-1479-4089-9451-8df5cb88b06f','SEDE / MAGAZZINO','DIRETTO'), -- UnipolTech
 ('ec3a05e7-dc5a-4609-9549-69d321dea873','TORINO','DIRETTO'),           -- A.B.N.
 ('91b7255e-911f-408c-b6c9-946cf6cef78e','TORINO','DIRETTO'),           -- Cartolibreria Dal Baldo
 ('920583fd-f6c8-4d2f-ace7-3fff77d8fe16','TORINO','DIRETTO'),           -- DHL Express
 ('ba272e10-733d-4128-97a4-67711a8df184','TORINO','DIRETTO'),           -- MF Vogue
 ('b2b6a814-4294-41b7-a524-64ca3ad6f5d4','VALDICHIANA','DIRETTO'),      -- Arco Spedizioni
 ('bfbad79f-2c8d-4249-9ae1-e1539eb090d3','VALDICHIANA','DIRETTO'),      -- DX
 ('e739cd27-0e84-457c-a0eb-d366f6e610eb','VALDI-FRANCIA-BARBERINO','SPLIT_PCT'), -- Wind Tre
 ('5d156d88-22e7-4a6c-ab1b-e3c112a529c2','TUTTI I PUNTI VENDITA','SPLIT_PCT');  -- Gladiotex (era Sede)

-- Riparti: Wind Tre in tre parti uguali; Gladiotex (cancelleria) come i costi di struttura.
CREATE TEMP TABLE _pct(negozio text, outlet text, pct numeric) ON COMMIT DROP;
INSERT INTO _pct VALUES
 ('VALDI-FRANCIA-BARBERINO','VALDICHIANA',33.34),
 ('VALDI-FRANCIA-BARBERINO','FRANCIACORTA',33.33),
 ('VALDI-FRANCIA-BARBERINO','BARBERINO',33.33),
 ('TUTTI I PUNTI VENDITA','BARBERINO',12.06),
 ('TUTTI I PUNTI VENDITA','BRUGNATO',9.61),
 ('TUTTI I PUNTI VENDITA','FRANCIACORTA',14.54),
 ('TUTTI I PUNTI VENDITA','PALMANOVA',10.69),
 ('TUTTI I PUNTI VENDITA','ROMA SORATTE',4.44),
 ('TUTTI I PUNTI VENDITA','TORINO',11.27),
 ('TUTTI I PUNTI VENDITA','VALDICHIANA',20.08),
 ('TUTTI I PUNTI VENDITA','VALMONTONE',17.31);

-- 1. Copia di sicurezza
CREATE TABLE IF NOT EXISTS public._bkp_regole_fornitori_574 AS
  SELECT r.* FROM public.supplier_allocation_rules r
  WHERE r.is_active AND r.supplier_id IN (SELECT supplier_id FROM _sab);
CREATE TABLE IF NOT EXISTS public._bkp_regole_fornitori_574_det AS
  SELECT d.* FROM public.supplier_allocation_details d
  WHERE d.rule_id IN (SELECT id FROM public._bkp_regole_fornitori_574);
ALTER TABLE public._bkp_regole_fornitori_574 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._bkp_regole_fornitori_574_det ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_regole_fornitori_574, public._bkp_regole_fornitori_574_det FROM anon, authenticated;

-- 2. Regole nuove
UPDATE public.supplier_allocation_rules r
   SET is_active = false, updated_at = now()
 WHERE r.is_active AND r.supplier_id IN (SELECT supplier_id FROM _sab);

WITH nuove AS (
  INSERT INTO public.supplier_allocation_rules (company_id, supplier_id, allocation_mode, description, is_active, created_by)
  SELECT s.company_id, x.supplier_id, x.modo,
         'Come Sabrina (file fatture d''acquisto novembre 2026, Note piede): ' ||
         CASE x.negozio WHEN 'VALDI-FRANCIA-BARBERINO' THEN 'Valdichiana, Franciacorta e Barberino in parti uguali'
                        WHEN 'TUTTI I PUNTI VENDITA' THEN 'tutti i punti vendita, come i costi di struttura'
                        ELSE x.negozio END,
         true, NULL
  FROM _sab x JOIN public.suppliers s ON s.id = x.supplier_id
  RETURNING id, supplier_id, company_id
)
INSERT INTO public.supplier_allocation_details (rule_id, outlet_id, percentage)
SELECT n.id, o.id, coalesce(p.pct, 100)
FROM nuove n
JOIN _sab x ON x.supplier_id = n.supplier_id
LEFT JOIN _pct p ON p.negozio = x.negozio
JOIN public.outlets o ON o.company_id = n.company_id
                     AND o.name = CASE WHEN x.modo = 'DIRETTO' THEN x.negozio ELSE p.outlet END;

-- 3. Fatture di novembre dei fornitori che cambiano negozio
INSERT INTO public.invoice_cost_overrides (invoice_id, company_id, outlet_id, note)
SELECT e.id, e.company_id, o.id,
       'Come Sabrina, file fatture d''acquisto novembre 2026: ' || v.nota
FROM (VALUES
  ('d99b496b-eefb-4302-bd1b-e6c2860f193d'::uuid,'SEDE / MAGAZZINO','BRT 685020, CAPANNONE'),
  ('dfa8e5e7-77ed-429b-9a21-5aa01bb9087d'::uuid,'PALMANOVA','BRT 676555'),
  ('8692ddd4-906e-41f4-bd22-b019b25acefe'::uuid,'FRANCIACORTA','BRT 670061'),
  ('d86857c7-69a5-488d-8568-bef77642b476'::uuid,'VALMONTONE','BRT 663052'),
  ('c3c482c9-e3fd-4620-a650-bdffee447717'::uuid,'VALDICHIANA','BRT 647021'),
  ('5e916180-11dd-4509-b8a8-c0a5618f1ada'::uuid,'BARBERINO','BRT 697102'),
  ('bfdb789d-d533-4d36-80f2-78348735cfa0'::uuid,'TORINO','BRT 693132'),
  ('99b4a08f-fcc2-4db4-98e1-d6cd746c7347'::uuid,'BRUGNATO','BRT 652365'),
  ('799650d4-78ea-4f06-b34c-5efc1c0204b8'::uuid,'ROMA SORATTE','Realcart 1215/2026, ROMA'),
  ('fde93d46-c476-4a72-a83c-d949079091c6'::uuid,'ROMA SORATTE','Enel 005488189618, ROMA'),
  ('199b72a6-c66f-4cd2-a6af-5485f51b1489'::uuid,'SEDE / MAGAZZINO','G.R.A. 2053, CAPANNONE'),
  ('94a8288f-018f-4d33-a5db-7f8d5ad2ae12'::uuid,'SEDE / MAGAZZINO','Ferramenta Soldi 1901, CAPANNONE'),
  ('3d08fb18-e02b-4d3e-9edb-aa5697f33319'::uuid,'ROMA SORATTE','SYS-DAT/Humatics 26103495, ROMA'),
  ('30ed3e5b-30ab-4924-9697-6cb6d92e4184'::uuid,'SEDE / MAGAZZINO','SYS-DAT/Humatics 26103269, CAPANNONE')
) v(invoice_id, negozio, nota)
JOIN public.electronic_invoices e ON e.id = v.invoice_id
JOIN public.outlets o ON o.company_id = e.company_id AND o.name = v.negozio
ON CONFLICT (invoice_id) DO NOTHING;

COMMIT;

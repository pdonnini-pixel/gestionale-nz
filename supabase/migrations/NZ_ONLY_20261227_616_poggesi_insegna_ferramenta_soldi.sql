-- 616 (solo NZ, il fornitore non c'e' su Zago) · Poggesi Fabio & C. in banca e' «Ferramenta Soldi».
UPDATE public.suppliers SET insegne = ARRAY['Ferramenta Soldi']
WHERE partita_iva = '05805450482' AND insegne IS NULL;

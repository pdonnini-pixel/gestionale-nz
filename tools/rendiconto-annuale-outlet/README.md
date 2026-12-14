# Rendiconto annuale del fatturato di un outlet

Script in sola lettura che prepara il rendiconto annuale del fatturato chiesto dal centro outlet
(primo uso: VICOLO Barberino Outlet, anno 2026). Non scrive sul database e non invia niente.

## Cosa produce (cartella `output/`)
- `Rendiconto_<negozio>_<anno>.xlsx`: prospetto Mese | Fatturato lordo | IVA | Fatturato netto IVA, dettaglio
  mensile, corrispettivi fiscali, confronto giorno per giorno registro / gestionale, fatture, anomalie, fonti e
  criteri, verifica del contratto.
- Il modulo del centro compilato. Finché manca anche un solo registro mensile il dato è **PROVVISORIO** e il
  modulo esce con la scritta «BOZZA - NON INVIARE».
- I registri corrispettivi mensili uniti in un PDF, da allegare al modulo.
- Il riepilogo delle anomalie e delle informazioni mancanti.

## Criterio
Fatturato netto IVA = imponibile dei corrispettivi del registro dello studio + imponibile delle fatture di
vendita del sezionale del negozio. Per un mese senza registro si usano le chiusure di cassa del gestionale con
scorporo IVA al 22%, marcate PROVVISORIO: nessun dato stimato entra nel dato definitivo.

## Cartelle locali (fuori dal repository, che è pubblico)
I dati aziendali non vanno mai su GitHub: `.gitignore` esclude `dati/`, `registri_pdf/` e `output/`.
- `registri_pdf/AAAA-MM_*.pdf`: un registro corrispettivi per mese.
- `dati/chiusure_gestionale.json` e `dati/fatture_barb.json`: esportati con le due query scritte in testa allo
  script (tenant del negozio, sola lettura).
- `dati/parametri.json`: come `parametri.esempio.json` (negozio, unità, insegna, modulo vuoto, condizioni del
  contratto, punti da verificare scritti a mano).

## Uso
```bash
python3 -I aggiorna_rendiconto.py --data-agg 01/01/2027
```
Dopo il 31/12: aggiungere il registro di dicembre, riesportare i due JSON, rilanciare.
Richiede `pdftotext`, `openpyxl`, `pypdf`, `reportlab`.

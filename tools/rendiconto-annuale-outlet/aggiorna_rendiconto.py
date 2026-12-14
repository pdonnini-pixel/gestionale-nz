#!/usr/bin/env python3
"""Rendiconto annuale 2026, VICOLO Barberino Outlet (unità n. 121), New Zago S.r.l.

Rigenera, in sola lettura, i documenti del rendiconto a partire da tre fonti:

  registri_pdf/2026-MM_*.pdf      registri corrispettivi dello Studio Poli, uno per mese
  dati/chiusure_gestionale.json   chiusure di cassa del gestionale (outlet_daily_closings)
  dati/fatture_barb.json          fatture di vendita del sezionale /A/BARB (active_invoices)

Uso:
  python3 -I aggiorna_rendiconto.py [--data-agg GG/MM/AAAA]

Uscita (cartella output/):
  Rendiconto_Barberino_2026.xlsx              prospetto, dettaglio mensile, giornaliero, fatture, anomalie, fonti
  Modulo_Rendiconto_Annuale_2026_BOZZA.pdf    modulo BMG compilato (con filigrana finché il dato è provvisorio)
  Registro_corrispettivi_Barberino_2026.pdf   i registri mensili uniti, da allegare al modulo
  Anomalie_e_informazioni_mancanti.md

Il dato annuale è DEFINITIVO solo quando ci sono i 12 registri e nessun mese usa le chiusure del
gestionale. Fino ad allora tutto è marcato PROVVISORIO e il modulo porta la filigrana «non inviare».

Per aggiornare i dati dopo il 31/12/2026:
  1. mettere in registri_pdf/ il registro di dicembre (nome che inizia con 2026-12_);
  2. riesportare dal database NZ (sola lettura) le due query qui sotto nei due JSON;
  3. rilanciare lo script.

QUERY_CHIUSURE (NZ, xfvfxsvqpnpvibgeqpqp):
  select json_object_agg(closing_date::text, json_build_object(
           'corrispettivi', total_receipts, 'fatture', invoices_total, 'chiuso', is_closed_day)
         order by closing_date)
  from outlet_daily_closings
  where outlet_id = '<outlet_id di dati/parametri.json>'
    and closing_date between '2026-01-01' and '2026-12-31';

QUERY_FATTURE (NZ):
  select json_agg(json_build_object('numero', invoice_number, 'data', invoice_date,
           'tipo', tipo_documento, 'cliente', client_name, 'lordo', total_amount,
           'imponibile', taxable_amount, 'iva', vat_amount) order by invoice_date)
  from active_invoices
  where invoice_number ilike '%/A/BARB' and invoice_date between '2026-01-01' and '2026-12-31';
  (le note di credito TD04 vanno inserite con importi negativi)
"""
import argparse, calendar, datetime as dt, glob, json, os, re, subprocess, sys
from io import BytesIO

BASE = os.path.dirname(os.path.abspath(__file__))
ANNO = 2026
MESI = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto',
        'Settembre', 'Ottobre', 'Novembre', 'Dicembre']
PAR = json.load(open(os.path.join(BASE, 'dati', 'parametri.json')))
UNITA, BRAND = PAR['unita'], PAR['brand']
ALIQUOTA = 0.22
MODULO = PAR['modulo_pdf']

# Contratto di affitto di ramo d'azienda con il concedente del centro (estremi in dati/parametri.json)
CANONE_MIN_FATTURATO_2026 = PAR['canone_minimo_fatturato']
PERCENTUALE_CANONE = PAR['percentuale_canone']
ANOMALIE_NOTE_PAR = [tuple(x) for x in PAR.get('note_anomalie', [])]


def it(v):
    return f'{v:,.2f}'.replace(',', 'X').replace('.', ',').replace('X', '.')


def gg(d):
    return f'{d[8:]}/{d[5:7]}/{d[:4]}' if d else '-'


def num(s):
    s = s.strip()
    neg = s.startswith('-') or s.endswith('-')
    v = float(s.strip('-').replace('.', '').replace(',', '.'))
    return -v if neg else v


def leggi_registro(pdf):
    txt = subprocess.run(['pdftotext', '-layout', pdf, '-'], capture_output=True, text=True, check=True).stdout
    giorni, note, cur = {}, [], None
    righe_imp = righe_iva = 0.0
    for l in txt.splitlines():
        m = re.match(r'\s*(\d\d/\d\d/\d{4})\s+(\d+)\s+(.*?)\s+(-?[\d.]+,\d\d-?)\s+(\S+)\s+(-?[\d.]+,\d\d-?)\s*$', l)
        if m:
            cur = dt.datetime.strptime(m.group(1), '%d/%m/%Y').date().isoformat()
            imp, al, iva = num(m.group(4)), m.group(5), num(m.group(6))
            righe_imp += imp; righe_iva += iva
            if al != '22':
                note.append(f'aliquota {al}% il {cur}')
            if imp < 0 or iva < 0:
                note.append(f'importo negativo (reso o annullo) il {cur}: {imp}')
            continue
        m = re.search(r'Totale di giornata\s+(-?[\d.]+,\d\d-?)', l)
        if m and cur:
            if cur in giorni:
                note.append(f'più registrazioni per il {cur}')
            giorni[cur] = round(giorni.get(cur, 0) + num(m.group(1)), 2)
    imp = num(re.search(r'Totale Imponibile\s+([\d.,-]+)', txt).group(1))
    iva = num(re.search(r'Totale Imposta\s+([\d.,-]+)', txt).group(1))
    if abs(round(sum(giorni.values()), 2) - round(imp + iva, 2)) > 0.01:
        note.append('la somma dei totali di giornata non torna con il riepilogo')
    if abs(righe_imp - imp) > 0.01 or abs(righe_iva - iva) > 0.01:
        note.append('la somma delle righe non torna con il riepilogo')
    return {'imponibile': round(imp, 2), 'iva': round(iva, 2), 'lordo': round(imp + iva, 2),
            'giorni': giorni, 'note': note, 'file': os.path.basename(pdf)}


def calcola():
    chius = json.load(open(os.path.join(BASE, 'dati', 'chiusure_gestionale.json')))
    fatt = json.load(open(os.path.join(BASE, 'dati', 'fatture_barb.json')))
    registri = {}
    for pdf in sorted(glob.glob(os.path.join(BASE, 'registri_pdf', f'{ANNO}-??_*.pdf'))):
        registri[int(os.path.basename(pdf)[5:7])] = leggi_registro(pdf)
    ultima_chiusura = max(chius) if chius else None

    mesi, giornaliero, anomalie = [], [], []
    for m in range(1, 13):
        n = calendar.monthrange(ANNO, m)[1]
        date_mese = [f'{ANNO}-{m:02d}-{d:02d}' for d in range(1, n + 1)]
        ch = {d: chius[d] for d in date_mese if d in chius}
        reg = registri.get(m)
        f_mese = [f for f in fatt if f['data'][:7] == f'{ANNO}-{m:02d}']
        f_lordo = round(sum(f['lordo'] for f in f_mese), 2)
        f_imp = round(sum(f['imponibile'] for f in f_mese), 2)
        f_iva = round(sum(f['iva'] for f in f_mese), 2)
        g_corr = round(sum(v['corrispettivi'] for v in ch.values()), 2)
        g_fatt = round(sum(v['fatture'] for v in ch.values()), 2)
        if reg:
            c_lordo, c_imp, c_iva = reg['lordo'], reg['imponibile'], reg['iva']
            stato, fonte = 'definitivo', f"Registro corrispettivi Studio Poli ({reg['file']})"
            for x in reg['note']:
                anomalie.append((f'{MESI[m-1]}', 'registro', x))
        elif ch:
            c_lordo = g_corr
            c_imp = round(c_lordo / (1 + ALIQUOTA), 2)
            c_iva = round(c_lordo - c_imp, 2)
            ult = max(ch)
            parz = '' if ult == date_mese[-1] else f' (solo fino al {ult[8:]}/{ult[5:7]})'
            stato = 'PROVVISORIO'
            fonte = f'Chiusure di cassa del gestionale, scorporo IVA 22%{parz}; manca il registro dello studio'
        else:
            c_lordo = c_imp = c_iva = 0.0
            stato, fonte = 'MANCANTE', 'nessun dato'
        aperti = sum(1 for v in ch.values() if not v['chiuso'])
        chiusi = [d for d, v in ch.items() if v['chiuso']]
        senza = [d for d in date_mese if d not in ch and (ultima_chiusura is None or d <= ultima_chiusura)]
        mesi.append(dict(mese=MESI[m-1], c_lordo=c_lordo, c_imp=c_imp, c_iva=c_iva, f_lordo=f_lordo,
                         f_imp=f_imp, f_iva=f_iva, n_fatt=len(f_mese), lordo=round(c_lordo + f_lordo, 2),
                         iva=round(c_iva + f_iva, 2), netto=round(c_imp + f_imp, 2), stato=stato,
                         fonte=fonte, aperti=aperti, chiusi=chiusi, g_corr=g_corr, g_fatt=g_fatt,
                         diff_reg=round(c_lordo - g_corr, 2) if reg else None))
        # confronto giorno per giorno
        for d in date_mese:
            r = reg['giorni'].get(d) if reg else None
            c = ch.get(d)
            fatt_doc = round(sum(f['lordo'] for f in fatt if f['data'] == d), 2)
            if r is None and c is None:
                continue
            g = c['corrispettivi'] if c else None
            diff = round((r or 0) - (g or 0), 2) if reg else None
            giornaliero.append(dict(data=d, registro=r, gestionale=g, diff=diff,
                                    fatt_chius=c['fatture'] if c else None, fatt_doc=fatt_doc,
                                    chiuso=bool(c and c['chiuso'])))
            if reg and abs(diff or 0) > 0.009:
                anomalie.append((d, 'registro / gestionale', f'corrispettivi diversi: registro {it(r or 0)}, gestionale {it(g or 0)}'))
            if reg and r is None and c and not c['chiuso'] and g:
                anomalie.append((d, 'registro', 'giorno con incasso nel gestionale ma senza riga nel registro'))
            if c and abs((c['fatture'] or 0) - fatt_doc) > 0.009:
                anomalie.append((d, 'fatture', f"fatture nella chiusura {it(c['fatture'])}, fatture emesse con data del giorno {it(fatt_doc)}"))
        for d in senza:
            anomalie.append((d, 'gestionale', 'giorno senza chiusura di cassa'))
    tot = {k: round(sum(x[k] for x in mesi), 2) for k in ('c_lordo', 'c_imp', 'c_iva', 'f_lordo', 'f_imp', 'f_iva', 'lordo', 'iva', 'netto')}
    definitivo = all(x['stato'] == 'definitivo' for x in mesi)
    return dict(mesi=mesi, tot=tot, giornaliero=giornaliero, anomalie=anomalie, fatture=fatt,
                registri=registri, definitivo=definitivo, ultima_chiusura=ultima_chiusura)


def scrivi_excel(r, out, data_agg):
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
    from openpyxl.utils import get_column_letter
    wb = Workbook()
    eur = '#,##0.00 €'
    bold, head = Font(bold=True), PatternFill('solid', fgColor='DDEBF7')
    rosso = PatternFill('solid', fgColor='FCE4D6')
    thin = Border(bottom=Side(style='thin', color='999999'))
    stato_txt = 'DEFINITIVO' if r['definitivo'] else 'PROVVISORIO, non utilizzabile per la dichiarazione ufficiale'

    def intest(ws, row, vals):
        for i, v in enumerate(vals, 1):
            c = ws.cell(row=row, column=i, value=v); c.font = bold; c.fill = head
            c.alignment = Alignment(wrap_text=True, vertical='center'); c.border = thin

    def larghezze(ws, w):
        for i, x in enumerate(w, 1):
            ws.column_dimensions[get_column_letter(i)].width = x

    ws = wb.active; ws.title = 'Prospetto'
    ws['A1'] = 'Rendiconto annuale 2026, VICOLO Barberino Outlet, unità n. 121, New Zago S.r.l.'; ws['A1'].font = Font(bold=True, size=13)
    ws['A2'] = f'Aggiornato il {data_agg}; ultima chiusura di cassa nel gestionale: {gg(r["ultima_chiusura"])}'
    ws['A3'] = f'Stato del dato annuale: {stato_txt}'; ws['A3'].font = Font(bold=True, color='006100' if r['definitivo'] else 'C00000')
    intest(ws, 5, ['Mese', 'Fatturato lordo', 'IVA', 'Fatturato netto IVA', 'Stato', 'Fonte'])
    for i, x in enumerate(r['mesi'], 6):
        ws.append([x['mese'], x['lordo'], x['iva'], x['netto'], x['stato'], x['fonte']])
        if x['stato'] != 'definitivo':
            for c in range(1, 7): ws.cell(row=i, column=c).fill = rosso
    t = r['tot']; ws.append(['Totale 2026', t['lordo'], t['iva'], t['netto'], 'DEFINITIVO' if r['definitivo'] else 'PROVVISORIO', 'Corrispettivi + fatture del sezionale /A/BARB'])
    for c in range(1, 7): ws.cell(row=18, column=c).font = bold
    for row in ws.iter_rows(min_row=6, max_row=18, min_col=2, max_col=4):
        for c in row: c.number_format = eur
    ws['A20'] = 'Dato per il modulo BMG (Fatturato annuale IVA esclusa):'; ws['A20'].font = bold
    ws['D20'] = t['netto']; ws['D20'].number_format = eur; ws['D20'].font = bold
    larghezze(ws, [16, 17, 15, 20, 14, 80])

    ws = wb.create_sheet('Dettaglio mensile')
    intest(ws, 1, ['Mese', 'Corrispettivi lordo', 'Corrispettivi imponibile', 'Corrispettivi IVA', 'N. fatture',
                   'Fatture lordo', 'Fatture imponibile', 'Fatture IVA', 'Totale lordo', 'Totale IVA',
                   'Totale netto IVA', 'Giorni aperti', 'Giorni chiusi', 'Resi / annulli',
                   'N. documenti commerciali', 'Corrispettivi nel gestionale', 'Differenza registro - gestionale'])
    for x in r['mesi']:
        ws.append([x['mese'], x['c_lordo'], x['c_imp'], x['c_iva'], x['n_fatt'], x['f_lordo'], x['f_imp'], x['f_iva'],
                   x['lordo'], x['iva'], x['netto'], x['aperti'], ', '.join(d[8:] + '/' + d[5:7] for d in x['chiusi']) or '-',
                   0, 'non disponibile', x['g_corr'], x['diff_reg'] if x['diff_reg'] is not None else 'nessun registro'])
    ws.append(['Totale', t['c_lordo'], t['c_imp'], t['c_iva'], sum(x['n_fatt'] for x in r['mesi']), t['f_lordo'], t['f_imp'],
               t['f_iva'], t['lordo'], t['iva'], t['netto']])
    for c in range(1, 18): ws.cell(row=14, column=c).font = bold
    for row in ws.iter_rows(min_row=2, max_row=14):
        for c in row:
            if c.column in (2, 3, 4, 6, 7, 8, 9, 10, 11, 16, 17) and isinstance(c.value, (int, float)): c.number_format = eur
    larghezze(ws, [12] + [15] * 16)

    ws = wb.create_sheet('Corrispettivi fiscali')
    ws['A1'] = 'Prospetto dei corrispettivi fiscali (registro corrispettivi dello studio contabile, ' + PAR.get('registratore', '') + ')'; ws['A1'].font = bold
    intest(ws, 3, ['Mese', 'File del registro', 'Imponibile 22%', 'Imposta', 'Totale', 'Giorni registrati', 'Controlli'])
    for m in range(1, 13):
        g = r['registri'].get(m)
        if g:
            ws.append([MESI[m-1], g['file'], g['imponibile'], g['iva'], g['lordo'], len(g['giorni']),
                       '; '.join(g['note']) or 'una registrazione al giorno, solo aliquota 22%, nessun reso, totali coerenti'])
        else:
            ws.append([MESI[m-1], 'registro non ancora disponibile'])
    for row in ws.iter_rows(min_row=4, max_row=15, min_col=3, max_col=5):
        for c in row: c.number_format = eur
    larghezze(ws, [12, 58, 15, 13, 14, 10, 80])

    ws = wb.create_sheet('Giornaliero')
    intest(ws, 1, ['Data', 'Registro corrispettivi', 'Corrispettivi gestionale', 'Differenza', 'Fatture nella chiusura', 'Fatture emesse (data)', 'Chiuso'])
    for x in r['giornaliero']:
        ws.append([x['data'], x['registro'], x['gestionale'], x['diff'], x['fatt_chius'], x['fatt_doc'], 'sì' if x['chiuso'] else ''])
        if (x['diff'] or 0) != 0 or abs((x['fatt_chius'] or 0) - (x['fatt_doc'] or 0)) > 0.009:
            for c in range(1, 8): ws.cell(row=ws.max_row, column=c).fill = rosso
    for row in ws.iter_rows(min_row=2, min_col=2, max_col=6):
        for c in row: c.number_format = eur
    ws.freeze_panes = 'A2'; larghezze(ws, [12, 18, 18, 12, 18, 18, 8])

    ws = wb.create_sheet('Fatture')
    intest(ws, 1, ['Numero', 'Data', 'Tipo', 'Cliente', 'Lordo', 'Imponibile', 'IVA'])
    for f in r['fatture']:
        ws.append([f['numero'], f['data'], f['tipo'], f['cliente'], f['lordo'], f['imponibile'], f['iva']])
    ws.append(['Totale', '', '', '', t['f_lordo'], t['f_imp'], t['f_iva']])
    for row in ws.iter_rows(min_row=2, min_col=5, max_col=7):
        for c in row: c.number_format = eur
    larghezze(ws, [16, 12, 7, 36, 12, 12, 11])

    ws = wb.create_sheet('Anomalie')
    intest(ws, 1, ['Data o mese', 'Fonte', 'Descrizione'])
    for a in r['anomalie']:
        ws.append(list(a))
    for a in ANOMALIE_NOTE_PAR:
        ws.append(list(a))
    larghezze(ws, [14, 22, 120])

    ws = wb.create_sheet('Fonti e criteri')
    for riga in FONTI_CRITERI:
        ws.append([riga])
    larghezze(ws, [150])

    ws = wb.create_sheet('Contratto')
    for riga in contratto_righe(r):
        ws.append(riga)
    larghezze(ws, [60, 22, 80])
    wb.save(out)



FONTI_CRITERI = [
    'FONTI',
    '1. Registri corrispettivi mensili di Barberino redatti dallo studio contabile e ricevuti via mail; i mesi mancanti sono indicati nel foglio «Corrispettivi fiscali».',
    '2. Gestionale New Zago, tabella outlet_daily_closings (chiusure di cassa giornaliere del negozio BARBERINO, codice BRB): usata per dicembre e per il confronto giorno per giorno.',
    '3. Gestionale New Zago, tabella active_invoices, sezionale /A/BARB: fatture di vendita emesse dal negozio.',
    '4. Contratto di affitto di ramo d\'azienda BMG Barberino S.r.l. / New Zago S.r.l., (estremi di registrazione in dati/parametri.json), e fatture BMG 2026 nel gestionale (electronic_invoices).',
    '',
    'CRITERI DI CALCOLO',
    'Fatturato netto IVA = imponibile dei corrispettivi del registro + imponibile delle fatture /A/BARB. È la definizione dell\'art. 4(a) delle Condizioni e Termini Generali: corrispettivo al netto di IVA, comunque denominato, per i beni venduti nell\'unità.',
    'IVA: quella esposta nel registro dello studio (scorporo giornaliero al 22%) e nelle fatture. Per i mesi senza registro: scorporo del 22% sul totale del mese (lordo / 1,22), marcato PROVVISORIO.',
    'Mese di competenza: data del corrispettivo e data della fattura.',
    'Resi e rimborsi: dedotti solo se registrati (nessuno nel 2026). Nessuna deduzione per commissioni delle carte (art. 4 CTG).',
    'Le fatture registrate nella chiusura di cassa (invoices_total) NON si usano per il totale: si usano le fatture emesse, per evitare doppioni e differenze di battitura.',
    'Nessun dato stimato entra nel dato DEFINITIVO: il totale diventa definitivo solo con il registro di dicembre.',
    '',
    'LIMITI',
    'Il numero dei documenti commerciali non è disponibile nel gestionale.',
    'Non è stato possibile confrontare i corrispettivi con il portale dell\'Agenzia delle Entrate né con la memoria del registratore: il riscontro fiscale è il registro dello studio.',
    'Lo script non modifica il database e non invia niente.',
]


def contratto_righe(r):
    netto = r['tot']['netto']
    pct = round(netto * PERCENTUALE_CANONE, 2)
    soglia = round(CANONE_MIN_FATTURATO_2026 / PERCENTUALE_CANONE, 2)
    return [
        ['Verifica contrattuale (art. 4 Condizioni Speciali e artt. 4 e 6 CTG)', '', ''],
        ['', '', ''],
        ['Canone 2026', 'il maggiore fra', 'a) minimo garantito; b) 10% del Fatturato netto IVA'],
        ['Minimo garantito 2026 da contratto', PAR['minimo_contratto'], 'oppure 90% del canone 2025 rivalutato ISTAT, se maggiore'],
        ['Canone minimo fatturato da BMG nel 2026', CANONE_MIN_FATTURATO_2026, PAR['nota_canone_fatturato']],
        ['Fatturato netto IVA 2026 (questo rendiconto)', netto, 'DEFINITIVO' if r['definitivo'] else 'PROVVISORIO'],
        ['10% del Fatturato netto IVA', pct, ''],
        ['Fatturato oltre il quale scatta la parte variabile', soglia, 'minimo / 10%'],
        ['Conguaglio a favore di BMG', max(0.0, round(pct - CANONE_MIN_FATTURATO_2026, 2)), 'differenza positiva fra 10% e acconti versati (art. 4(c)(iii))'],
        ['', '', ''],
        ['Scadenze', '', ''],
        ['Rendiconto di Fine Anno', 'entro 31/01/2027', 'art. 6 CTG: entro un mese dalla fine del periodo; la circolare 48/2026 chiede il 07/01/2027'],
        ['Rendiconto Mensile', 'entro il 7 del mese dopo', 'a mario.varavallo@promosgroup.it, art. 6(c)(i) CTG'],
        ['Rendiconto Settimanale', 'lunedì entro le 11', 'art. 6(c)(ii) CTG'],
        ['Conguaglio annuale', 'entro 10/01/2027', 'art. 4(c)(iii): entro il 10° giorno dopo la prima data di inizio trimestre'],
        ['Acconto I trimestre 2027', 'entro 10/01/2027', PAR['nota_acconto_anno_dopo']],
        ['', '', ''],
        ['Non verificato', '', 'il canone 2025 effettivamente pagato (non è nel gestionale) e lo stato di pagamento delle fatture BMG 2026'],
    ]


def scrivi_modulo(r, out, data_agg):
    from pypdf import PdfReader, PdfWriter
    from reportlab.pdfgen import canvas
    from reportlab.lib.colors import Color
    reader = PdfReader(MODULO)
    pg = reader.pages[0]
    H = float(pg.mediabox.height)
    buf = BytesIO()
    c = canvas.Canvas(buf, pagesize=(float(pg.mediabox.width), H))
    c.setFont('Helvetica-Bold', 11)
    y = lambda ymin: H - ymin - 11   # coordinate pdftotext (dall'alto) -> reportlab (dal basso)
    c.drawString(120, y(366.67), UNITA)
    c.drawString(360, y(366.67), BRAND)
    c.drawString(165, y(394.87), str(ANNO))
    valore = it(r['tot']['netto'])
    c.drawString(250, y(465.19), valore)
    if not r['definitivo']:
        c.setFont('Helvetica', 8); c.setFillColor(Color(0.75, 0, 0))
        c.drawString(250, y(465.19) - 12, f'dato provvisorio al {gg(r["ultima_chiusura"])}, aggiornato il {data_agg}')
        c.saveState(); c.translate(300, 420); c.rotate(35)
        c.setFont('Helvetica-Bold', 40); c.setFillColor(Color(0.85, 0, 0, alpha=0.25))
        c.drawCentredString(0, 0, 'BOZZA - NON INVIARE'); c.restoreState()
    c.save()
    overlay = PdfReader(BytesIO(buf.getvalue())).pages[0]
    pg.merge_page(overlay)
    w = PdfWriter(); w.add_page(pg); w.write(out)


def unisci_registri(r, out):
    from pypdf import PdfWriter
    w = PdfWriter()
    for pdf in sorted(glob.glob(os.path.join(BASE, 'registri_pdf', f'{ANNO}-??_*.pdf'))):
        w.append(pdf)
    w.write(out)


def scrivi_anomalie(r, out, data_agg):
    t = r['tot']
    L = [f'# Rendiconto Barberino 2026: anomalie e informazioni mancanti', '',
         f'Aggiornato il {data_agg}. Dato annuale: **{"DEFINITIVO" if r["definitivo"] else "PROVVISORIO"}**, fatturato netto IVA {it(t["netto"])} €.', '']
    L += ['## Controlli automatici', '']
    L += ['Confronto giorno per giorno fra registro dello studio e chiusure del gestionale: ' + ('nessuna differenza sui corrispettivi.' if not any(a[1] == 'registro / gestionale' for a in r['anomalie']) else 'ci sono differenze, elencate sotto.'), '']
    L += [f'- {a[0][8:]}/{a[0][5:7]}/{a[0][:4]} ({a[1]}): {a[2]}' if re.match(r'\d{4}-', a[0]) else f'- {a[0]} ({a[1]}): {a[2]}' for a in r['anomalie']] or ['- nessuna differenza']
    L += ['', '## Punti da verificare', '']
    L += [f'- {a[0]} ({a[1]}): {a[2]}' for a in ANOMALIE_NOTE_PAR]
    open(out, 'w').write('\n'.join(L) + '\n')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data-agg', default=dt.date.today().strftime('%d/%m/%Y'))
    a = ap.parse_args()
    r = calcola()
    od = os.path.join(BASE, 'output'); os.makedirs(od, exist_ok=True)
    scrivi_excel(r, os.path.join(od, 'Rendiconto_Barberino_2026.xlsx'), a.data_agg)
    nome_mod = 'Modulo_Rendiconto_Annuale_2026.pdf' if r['definitivo'] else 'Modulo_Rendiconto_Annuale_2026_BOZZA.pdf'
    scrivi_modulo(r, os.path.join(od, nome_mod), a.data_agg)
    unisci_registri(r, os.path.join(od, 'Registro_corrispettivi_Barberino_2026.pdf'))
    scrivi_anomalie(r, os.path.join(od, 'Anomalie_e_informazioni_mancanti.md'), a.data_agg)
    for x in r['mesi']:
        print(f"{x['mese']:<10} lordo {x['lordo']:>11,.2f}  IVA {x['iva']:>10,.2f}  netto {x['netto']:>11,.2f}  {x['stato']}")
    t = r['tot']
    print(f"{'TOTALE':<10} lordo {t['lordo']:>11,.2f}  IVA {t['iva']:>10,.2f}  netto {t['netto']:>11,.2f}  {'DEFINITIVO' if r['definitivo'] else 'PROVVISORIO'}")
    print('anomalie automatiche:', len(r['anomalie']))


if __name__ == '__main__':
    main()

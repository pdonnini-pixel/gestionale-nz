import { describe, it, expect } from 'vitest';
import {
  giorniLiberi, letturaDaRisposta, negozioDelVillage, normalizza, pianoCircolare, promozioneForte, promozioniValide,
  regoleDellaPromozione, stessoNome, type EventoEsistente, type IngressoPiano, type LetturaCircolare,
} from './circolariVillage';
import type { ControlloModa } from './eventiTurni';
import { REGOLE_DEFAULT } from './turni';

const VDC = 'outlet-vdc';
const FRC = 'outlet-frc';

const moda = (pct: number | null): ControlloModa => ({
  esito: pct == null ? 'senza_dati' : pct > 10 ? 'sopra' : pct < -10 ? 'sotto' : 'nella_media',
  periodo: { dal: '2026-01-01', al: '2026-01-01', mediaGiorno: 0, giorniConDati: 0 },
  picco: { dal: '2026-01-01', al: '2026-01-01', mediaGiorno: 0 },
  riferimento: { mediaGiorno: 0, giorni: 0 },
  scostamentoPct: pct,
  spostaDiGiorni: 0,
  proposta: null,
  barre: [],
});

// La circolare 50/2026 di Valdichiana Designer Village, come la legge la funzione
const valdichiana: LetturaCircolare = {
  village: 'Valdichiana Designer Village',
  numero: '50/2026',
  data_circolare: '2026-12-01',
  oggetto: 'Calendario promozionale 1° semestre 2027 e scadenza allestimenti P-E',
  promozioni: [
    { nome: 'Extra Winter Sales', descrizione: 'extra 20% sugli articoli in saldo', dal: '2027-01-28', al: '2027-01-31' },
    { nome: 'Final Sales Countdown', descrizione: '70% su articoli selezionati in saldo', dal: '2027-02-25', al: '2027-02-28' },
    { nome: 'Flash Day (Spend & Save)', descrizione: '50% di sconto su una spesa minima', dal: '2027-05-08', al: '2027-05-08' },
    { nome: 'Spring Black Days', descrizione: 'Sconti fino al 50% sulla collezione P-E', dal: '2027-05-28', al: '2027-06-02' },
  ],
  allestimenti: [
    { descrizione: 'Corner interno P-E', scadenza: '2027-01-29' },
    { descrizione: 'Almeno una vetrina P-E', scadenza: '2027-02-12' },
  ],
};

const ingresso = (x: Partial<IngressoPiano> = {}): IngressoPiano => ({
  outletId: VDC, nomeFile: 'circolare.pdf', lettura: valdichiana, eventi: [], promozioniPrima: [], allestimentiPrima: [],
  regoleNegozio: REGOLE_DEFAULT, controllo: () => moda(5), ...x,
});

describe('nomi e negozi', () => {
  it('normalizza e riconosce la stessa promozione', () => {
    expect(normalizza('Flash Day (Spend & Save)')).toBe('flash day spend save');
    expect(stessoNome('SPRING BLACK DAYS', 'Spring Black Days')).toBe(true);
    expect(stessoNome('Flash Day', 'Flash Day (Spend & Save)')).toBe(true);
    expect(stessoNome('Spring Days', 'Spring Black Days')).toBe(false);
    expect(stessoNome('Day', 'Flash Day')).toBe(false);
  });

  it('il negozio dal nome del village; nessuno se non torna o se ne tornano due', () => {
    const negozi = [
      { id: VDC, nome: 'VALDICHIANA' }, { id: FRC, nome: 'FRANCIACORTA' }, { id: 'rso', nome: 'ROMA SORATTE' },
      { id: 'sed', nome: 'SEDE / MAGAZZINO' },
    ];
    expect(negozioDelVillage('Valdichiana Designer Village', negozi)?.id).toBe(VDC);
    expect(negozioDelVillage('FRANCIACORTA DESIGNER VILLAGE FREY', negozi)?.id).toBe(FRC);
    expect(negozioDelVillage('Soratte Outlet Shopping', negozi)?.id).toBe('rso');
    expect(negozioDelVillage('Barberino Designer Outlet', negozi)).toBeNull();
    expect(negozioDelVillage('Valdichiana e Franciacorta', negozi)).toBeNull();
  });

  it('riconosce il negozio anche dal nome del centro commerciale', () => {
    const conCentro = [
      { id: 'rso', nome: 'ROMA SORATTE', centro: 'Roma Outlet Village' },
      { id: 'vlm', nome: 'VALMONTONE', centro: 'Valmontone Outlet' },
      { id: 'trn', nome: 'TORINO', centro: 'Torino Outlet Village (Fase 2)' },
      { id: 'brb', nome: 'BARBERINO', centro: 'McArthurGlen Barberino' },
      { id: 'sed', nome: 'SEDE / MAGAZZINO', centro: null },
    ];
    expect(negozioDelVillage('Roma Outlet Village', conCentro)?.id).toBe('rso');
    expect(negozioDelVillage('ROMA OUTLET VILLAGE - Arcus Real Estate', conCentro)?.id).toBe('rso');
    expect(negozioDelVillage('Valmontone Outlet', conCentro)?.id).toBe('vlm');
    expect(negozioDelVillage('Torino Outlet Village', conCentro)?.id).toBe('trn');
    expect(negozioDelVillage('Outlet Village', conCentro)).toBeNull();
    // il centro viene dopo il nome e deve tornare per intero
    expect(negozioDelVillage('McArthurGlen Serravalle Designer Outlet', conCentro)).toBeNull();
    expect(negozioDelVillage('McArthurGlen Valmontone', conCentro)?.id).toBe('vlm');
    expect(negozioDelVillage('Barberino Designer Outlet McArthurGlen', conCentro)?.id).toBe('brb');
  });
});

describe('giorni liberi e regole', () => {
  it('i pezzi di giorni che nessun evento copre', () => {
    expect(giorniLiberi('2026-12-05', '2026-12-08', [{ data_dal: '2026-12-08', data_al: '2026-12-08' }])).toEqual([{ dal: '2026-12-05', al: '2026-12-07' }]);
    expect(giorniLiberi('2026-12-01', '2026-12-10', [{ data_dal: '2026-12-05', data_al: '2026-12-05' }]))
      .toEqual([{ dal: '2026-12-01', al: '2026-12-04' }, { dal: '2026-12-06', al: '2026-12-10' }]);
    expect(giorniLiberi('2026-12-08', '2026-12-08', [{ data_dal: '2026-12-01', data_al: '2026-12-31' }])).toEqual([]);
  });

  it('forte solo dal 30% in su e con i dati MODA', () => {
    expect(promozioneForte(moda(30))).toBe(true);
    expect(promozioneForte(moda(29.9))).toBe(false);
    expect(promozioneForte(moda(null))).toBe(false);
    expect(promozioneForte(null)).toBe(false);
  });

  it('come un sabato, ferie libere; forte: ferie bloccate e straordinari', () => {
    expect(regoleDellaPromozione(REGOLE_DEFAULT, false)).toMatchObject({ ferie: true, permessi: true, straordinari: false, moda: true });
    expect(regoleDellaPromozione(REGOLE_DEFAULT, true)).toMatchObject({ ferie: false, permessi: false, straordinari: true });
    expect(regoleDellaPromozione(REGOLE_DEFAULT, true).fasce).toBeUndefined();
  });
});

describe('il piano di una circolare', () => {
  it('circolare nuova: ogni promozione diventa un evento del suo negozio, Flash Day un giorno singolo', () => {
    const { carico, riepilogo } = pianoCircolare(ingresso());
    expect(carico.outlet_id).toBe(VDC);
    expect(carico.promozioni.map((p) => p.esito)).toEqual(['creata', 'creata', 'creata', 'creata']);
    const flash = carico.promozioni[2].nuovi[0];
    expect(flash).toMatchObject({ tipo: 'giorno', regole: { ferie: true, permessi: true }, data_dal: '2027-05-08', blocca_ferie: false, straordinari: false });
    const black = carico.promozioni[3].nuovi[0];
    expect(black).toMatchObject({ tipo: 'periodo', regole_origine: 'sabato', regole: { ferie: true, permessi: true } });
    expect(black.nota).toContain('Circolare 50/2026 Valdichiana Designer Village');
    expect(riepilogo.every((r) => r.tipo === 'ok')).toBe(true);
  });

  it('oltre il 30% MODA: blocca ferie e permessi, ammette straordinari', () => {
    const { carico } = pianoCircolare(ingresso({ controllo: (dal) => moda(dal === '2027-05-28' ? 42 : 12) }));
    const black = carico.promozioni[3];
    expect(black.forte).toBe(true);
    expect(black.nuovi[0]).toMatchObject({ blocca_ferie: true, straordinari: true, regole: { ferie: false, permessi: false, straordinari: true } });
    expect(carico.promozioni[0].forte).toBe(false);
  });

  it('Immacolata già salvata per tutti i negozi e la circolare la annuncia: nessun doppione, l’evento resta com’è', () => {
    const immacolata: EventoEsistente = { id: 'imm', nome: 'Immacolata', data_dal: '2027-12-08', data_al: '2027-12-08', outlet_ids: null };
    const lettura = { ...valdichiana, promozioni: [{ nome: 'Immacolata Day', descrizione: null, dal: '2027-12-08', al: '2027-12-08' }], allestimenti: [] };
    const { carico } = pianoCircolare(ingresso({ lettura, eventi: [immacolata] }));
    const p = carico.promozioni[0];
    expect(p.esito).toBe('gia_presente');
    expect(p.nuovi).toEqual([]);
    expect(p.aggiorna).toEqual([]);
    expect(p.evento_esistente_id).toBe('imm');
  });

  it('ponte che tocca l’Immacolata: la promozione prende solo i giorni liberi, l’Immacolata non cambia', () => {
    const immacolata: EventoEsistente = { id: 'imm', nome: 'Immacolata', data_dal: '2027-12-08', data_al: '2027-12-08', outlet_ids: null };
    const lettura = { ...valdichiana, promozioni: [{ nome: 'Ponte dell’Immacolata', descrizione: null, dal: '2027-12-05', al: '2027-12-08' }], allestimenti: [] };
    const { carico, riepilogo } = pianoCircolare(ingresso({ lettura, eventi: [immacolata] }));
    const p = carico.promozioni[0];
    expect(p.esito).toBe('unita');
    expect(p.nuovi).toHaveLength(1);
    expect(p.nuovi[0]).toMatchObject({ data_dal: '2027-12-05', data_al: '2027-12-07' });
    expect(p.nuovi[0].nota).toContain('restano a «Immacolata»');
    expect(p.aggiorna).toEqual([]);
    expect(riepilogo[0].testo).toContain('«Immacolata» resta com’è');
  });

  it('un evento di un altro negozio non conta', () => {
    const altro: EventoEsistente = { id: 'x', nome: 'Festa di Franciacorta', data_dal: '2027-01-28', data_al: '2027-01-31', outlet_ids: [FRC] };
    expect(pianoCircolare(ingresso({ eventi: [altro] })).carico.promozioni[0].esito).toBe('creata');
  });

  it('due promozioni della stessa circolare non si sovrappongono fra loro', () => {
    const lettura = { ...valdichiana, promozioni: [
      { nome: 'Spring Days', descrizione: null, dal: '2027-03-18', al: '2027-03-22' },
      { nome: 'Crazy Weekend', descrizione: null, dal: '2027-03-20', al: '2027-03-21' },
    ], allestimenti: [] };
    const { carico } = pianoCircolare(ingresso({ lettura }));
    expect(carico.promozioni[1].esito).toBe('gia_presente');
    expect(carico.promozioni[1].evento_esistente_id).toBeNull();
  });

  it('circolare nuova con date cambiate: aggiorna l’evento nato dalla circolare di prima, se nessuno l’ha toccato', () => {
    const ev: EventoEsistente = { id: 'e1', nome: 'Spring Black Days', data_dal: '2027-05-28', data_al: '2027-06-02', outlet_ids: [VDC], promozione_id: 'p1', modificato_a_mano: null };
    const prima = { id: 'p1', outlet_id: VDC, nome: 'Spring Black Days', data_dal: '2027-05-28', data_al: '2027-06-02', event_ids: ['e1'] };
    const lettura = { ...valdichiana, numero: '61/2026', promozioni: [{ nome: 'SPRING BLACK DAYS', descrizione: null, dal: '2027-05-27', al: '2027-06-02' }], allestimenti: [] };
    const p = pianoCircolare(ingresso({ lettura, eventi: [ev], promozioniPrima: [prima] })).carico.promozioni[0];
    expect(p.esito).toBe('aggiornata');
    expect(p.aggiorna).toEqual([expect.objectContaining({ id: 'e1', data_dal: '2027-05-27', data_al: '2027-06-02' })]);
    expect(p.nuovi).toEqual([]);
  });

  it('stesse date: invariata, niente da scrivere', () => {
    const ev: EventoEsistente = { id: 'e1', nome: 'Spring Black Days', data_dal: '2027-05-28', data_al: '2027-06-02', outlet_ids: [VDC], promozione_id: 'p1' };
    const prima = { id: 'p1', outlet_id: VDC, nome: 'Spring Black Days', data_dal: '2027-05-28', data_al: '2027-06-02', event_ids: ['e1'] };
    const lettura = { ...valdichiana, promozioni: [{ nome: 'Spring Black Days', descrizione: null, dal: '2027-05-28', al: '2027-06-02' }], allestimenti: [] };
    const p = pianoCircolare(ingresso({ lettura, eventi: [ev], promozioniPrima: [prima] })).carico.promozioni[0];
    expect(p.esito).toBe('invariata');
    expect(p.aggiorna).toEqual([]);
    expect(p.nuovi).toEqual([]);
  });

  it('evento toccato a mano o tolto: resta una proposta, non si cambia niente', () => {
    const prima = { id: 'p1', outlet_id: VDC, nome: 'Spring Black Days', data_dal: '2027-05-28', data_al: '2027-06-02', event_ids: ['e1'] };
    const lettura = { ...valdichiana, promozioni: [{ nome: 'Spring Black Days', descrizione: null, dal: '2027-05-27', al: '2027-06-02' }], allestimenti: [] };
    const toccato: EventoEsistente = { id: 'e1', nome: 'Spring Black Days', data_dal: '2027-05-28', data_al: '2027-06-02', outlet_ids: [VDC], promozione_id: 'p1', modificato_a_mano: true };
    const a = pianoCircolare(ingresso({ lettura, eventi: [toccato], promozioniPrima: [prima] }));
    expect(a.carico.promozioni[0]).toMatchObject({ esito: 'proposta', aggiorna: [], nuovi: [] });
    expect(a.riepilogo[0].tipo).toBe('avviso');
    const tolto = pianoCircolare(ingresso({ lettura, eventi: [], promozioniPrima: [prima] }));
    expect(tolto.carico.promozioni[0].esito).toBe('proposta');
  });

  it('allestimenti: il giorno prima della scadenza; uno toccato a mano non si cambia', () => {
    const { carico } = pianoCircolare(ingresso());
    expect(carico.allestimenti).toEqual([
      { descrizione: 'Corner interno P-E', scadenza: '2027-01-29', giorno: '2027-01-28', aggiorna_id: null },
      { descrizione: 'Almeno una vetrina P-E', scadenza: '2027-02-12', giorno: '2027-02-11', aggiorna_id: null },
    ]);
    const primaA = [{ id: 'a1', outlet_id: VDC, descrizione: 'Corner interno P-E', scadenza: '2027-01-22', circolare_id: 'c0', modificato_a_mano: true }];
    const r = pianoCircolare(ingresso({ allestimentiPrima: primaA }));
    expect(r.carico.allestimenti.map((a) => a.descrizione)).toEqual(['Almeno una vetrina P-E']);
    const primaB = [{ id: 'a1', outlet_id: VDC, descrizione: 'Corner interno P-E', scadenza: '2027-01-22', circolare_id: 'c0', modificato_a_mano: null }];
    expect(pianoCircolare(ingresso({ allestimentiPrima: primaB })).carico.allestimenti[0]).toMatchObject({ aggiorna_id: 'a1', giorno: '2027-01-28' });
  });

  it('righe con date sballate si scartano e si dice', () => {
    const lettura = { ...valdichiana, promozioni: [
      { nome: 'Buona', descrizione: null, dal: '2027-04-08', al: '2027-04-11' },
      { nome: 'Rovesciata', descrizione: null, dal: '2027-04-11', al: '2027-04-08' },
      { nome: 'Lontana', descrizione: null, dal: '2030-04-08', al: '2030-04-11' },
      { nome: 'Inventata', descrizione: null, dal: '2027-02-30', al: '2027-02-30' },
    ] };
    expect(promozioniValide(lettura).buone.map((p) => p.nome)).toEqual(['Buona']);
    const { carico, riepilogo } = pianoCircolare(ingresso({ lettura }));
    expect(carico.promozioni).toHaveLength(1);
    expect(riepilogo.filter((r) => r.tipo === 'avviso')).toHaveLength(3);
  });
});

describe('risposta della lettura', () => {
  it('si tiene solo quello che ha la forma giusta; senza village o numero niente', () => {
    expect(letturaDaRisposta({ village: 'Valdichiana' })).toBeNull();
    // calendario annuale senza numero né village: il titolo fa da numero, il negozio lo dà la pagina
    expect(letturaDaRisposta({ numero: null, titolo: 'Marketing Retail Calendar 2027', promozioni: [] }))
      .toMatchObject({ village: '', numero: 'Marketing Retail Calendar 2027' });
    const l = letturaDaRisposta({ village: ' Valdichiana Designer Village ', numero: '50/2026', promozioni: [{ nome: 'Flash Day', dal: '2027-05-08' }, { dal: 'x' }], allestimenti: 'no' });
    expect(l).toEqual({ village: 'Valdichiana Designer Village', numero: '50/2026', data_circolare: null, oggetto: null,
      promozioni: [{ nome: 'Flash Day', descrizione: null, dal: '2027-05-08', al: '2027-05-08' }], allestimenti: [] });
  });
});

describe('allestimenti con date fuori misura', () => {
  it('una scadenza lontana anni dalla circolare non si carica', () => {
    const lettura = { ...valdichiana, promozioni: [], allestimenti: [{ descrizione: 'Vetrina', scadenza: '2031-03-05' }] };
    const r = pianoCircolare(ingresso({ lettura }));
    expect(r.carico.allestimenti).toEqual([]);
    expect(r.riepilogo[0].tipo).toBe('avviso');
  });
});

describe('calendario commerciale annuale (Valmontone, 14/12/2026)', () => {
  it('giorni non consecutivi diventano eventi separati, senza allestimenti', () => {
    const lettura = { village: 'Valmontone', numero: 'Marketing Retail Calendar 2027', data_circolare: null, oggetto: null, allestimenti: [], promozioni: [
      { nome: 'Special Shopping Days', descrizione: '-50% su metà assortimento per VVC', dal: '2027-03-25', al: '2027-03-27' },
      { nome: 'Special Shopping Days', descrizione: '-50% su metà assortimento per VVC', dal: '2027-03-29', al: '2027-03-29' },
    ] };
    const { carico } = pianoCircolare(ingresso({ outletId: 'vlm', lettura }));
    expect(carico.promozioni.map((p) => [p.esito, p.nuovi[0]?.tipo])).toEqual([['creata', 'periodo'], ['creata', 'giorno']]);
    expect(carico.allestimenti).toEqual([]);
  });
});

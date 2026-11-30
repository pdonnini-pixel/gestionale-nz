import { describe, it, expect } from 'vitest';
import { avvisiPerChiRiceve, avvisiPerIlGiorno, bloccoMossa, bloccoNegozioScoperto, dopoLaMossa, mezzeVuote, mossePossibili } from './spostaTurni';

const t = (id: string, employee_id: string, data: string, inizio: string, fine: string) => ({ id, employee_id, data, inizio, fine });

describe('spostare i turni dal calendario', () => {
  it('le mosse dipendono da cosa c\'e\' sulla casella di arrivo', () => {
    expect(mossePossibili(false, false)).toEqual(['sposta', 'affianca']);
    expect(mossePossibili(true, false)).toEqual(['scambia', 'sostituisci']);
    expect(mossePossibili(false, true)).toEqual(['sposta']);
    expect(mossePossibili(true, true)).toEqual([]);
  });

  it('dopo la mossa: sposta, affianca, scambia, sostituisci', () => {
    const lista = [t('a', 'claudia', '2026-11-05', '10:00', '14:00'), t('b', 'susanna', '2026-11-05', '14:00', '20:00')];
    expect(dopoLaMossa(lista, 'sposta', lista[0], 'elisa', '2026-11-05').map((x) => x.employee_id)).toEqual(['elisa', 'susanna']);
    expect(dopoLaMossa(lista, 'affianca', lista[0], 'elisa', '2026-11-05')).toHaveLength(3);
    const sc = dopoLaMossa(lista, 'scambia', lista[0], 'susanna', '2026-11-05');
    expect(sc.find((x) => x.id === 'a')!.employee_id).toBe('susanna');
    expect(sc.find((x) => x.id === 'b')!.employee_id).toBe('claudia');
    const so = dopoLaMossa(lista, 'sostituisci', lista[0], 'susanna', '2026-11-05');
    expect(so).toEqual([{ ...lista[0], employee_id: 'susanna' }]);
  });

  it('avvisa se il giorno resta con una persona sola o scoperto', () => {
    const lista = [t('a', 'claudia', '2026-11-05', '10:00', '14:00'), t('b', 'claudia', '2026-11-06', '10:00', '20:00')];
    expect(avvisiPerIlGiorno(lista, '2026-11-05', 600, 1200, 'Giovedì 5/11')).toEqual([
      'Giovedì 5/11 resta con una persona sola.', 'Giovedì 5/11 resta scoperto 14-20.',
    ]);
    expect(avvisiPerIlGiorno([], '2026-11-05', 600, 1200, 'Giovedì 5/11')).toEqual(['Giovedì 5/11 resta senza nessuno.']);
  });

  it('avvisa per chi riceve il turno: ferie, accordi, giorni', () => {
    const base = { nome: 'Susanna Rossi', inFerie: false, inTrasferta: false, puoLavorare: true, fascia: null, inizio: '10:00', fine: '14:00', giorniSettimana: 3, giorniMax: 6, inServizio: true };
    expect(avvisiPerChiRiceve(base)).toEqual([]);
    expect(avvisiPerChiRiceve({ ...base, inFerie: true, giorniSettimana: 6 })).toEqual([
      'Susanna quel giorno è in ferie o permesso.', 'Susanna quella settimana avrebbe 7 giorni di lavoro (massimo 6).',
    ]);
    expect(avvisiPerChiRiceve({ ...base, fascia: { dalle: 840, alle: 1200 } })).toEqual(['Per gli accordi della scheda Susanna quel giorno lavora solo dalle 14 alle 20.']);
  });
});

describe('scritture della mossa', () => {
  it('scambia aggiorna i due turni, sostituisci toglie quello di arrivo, affianca inserisce', async () => {
    const { scrittureMossa } = await import('./spostaTurni');
    const lista = [
      { id: 'a', employee_id: 'claudia', data: '2026-11-05', inizio: '10:00', fine: '14:00', pausa_minuti: 0, stato: 'bozza' },
      { id: 'b', employee_id: 'susanna', data: '2026-11-05', inizio: '14:00', fine: '20:00', pausa_minuti: 30, stato: 'pubblicato' },
    ];
    const sc = scrittureMossa({ turni: lista }, 'scambia', lista[0], 'susanna', '2026-11-05', undefined);
    expect(sc.aggiorna.map((x) => [x.id, x.valori.employee_id])).toEqual([['a', 'susanna'], ['b', 'claudia']]);
    const so = scrittureMossa({ turni: lista }, 'sostituisci', lista[0], 'susanna', '2026-11-05', undefined);
    expect(so.togli).toEqual({ id: 'b', pubblicato: true });
    const af = scrittureMossa({ turni: lista }, 'affianca', lista[0], 'elisa', '2026-11-05', { inizio: '11:00', fine: '15:00', pausa_minuti: 0 });
    expect(af.inserisci).toMatchObject({ employee_id: 'elisa', inizio: '11:00', origine: 'manuale' });
  });
});

// Il negozio scoperto blocca (Patrizio, 30/11/2026). Il caso vero: Roma Soratte, mercoledì 9/12/2026,
// negozio 10-20; tolto il turno di chiusura restavano 10-14 e 12-18.
describe('bloccoNegozioScoperto', () => {
  const g = { apre: 600, chiude: 1200, chiuso: false };
  const ap = () => g;
  const d = '2026-12-09';
  const prima = [
    { id: 'a', employee_id: 'martina', data: d, inizio: '10:00', fine: '14:00' },
    { id: 'b', employee_id: 'tania', data: d, inizio: '12:00', fine: '18:00' },
    { id: 'c', employee_id: 'letizia', data: d, inizio: '14:00', fine: '20:00' },
  ];
  it('blocca chi toglie il turno di chiusura e dice che nessuno chiude', () => {
    const msg = bloccoNegozioScoperto(prima, prima.filter((t) => t.id !== 'c'), [d], ap);
    expect(msg).toContain('mer 9/12 dalle 18 alle 20 il negozio resterebbe senza nessuno (nessuno chiude)');
  });
  it('blocca chi accorcia il turno di chiusura', () => {
    const msg = bloccoNegozioScoperto(prima, prima.map((t) => (t.id === 'c' ? { ...t, fine: '19:30' } : t)), [d], ap);
    expect(msg).toContain('dalle 19:30 alle 20');
  });
  it('blocca chi toglie l\'apertura e dice che nessuno apre', () => {
    const msg = bloccoNegozioScoperto(prima, prima.filter((t) => t.id !== 'a'), [d], ap);
    expect(msg).toContain('dalle 10 alle 12');
    expect(msg).toContain('nessuno apre');
  });
  it('lascia passare una modifica che non scopre niente', () => {
    expect(bloccoNegozioScoperto(prima, prima.map((t) => (t.id === 'b' ? { ...t, fine: '16:00' } : t)), [d], ap)).toBeNull();
  });
  it('non blocca sulle mezz\'ore già scoperte prima: un giorno scoperto si sistema a passi', () => {
    const scoperto = prima.filter((t) => t.id !== 'c');
    expect(bloccoNegozioScoperto(scoperto, scoperto.map((t) => (t.id === 'b' ? { ...t, fine: '19:00' } : t)), [d], ap)).toBeNull();
  });
  it('non chiede nessuno nella chiusura di metà giornata', () => {
    const fdm = { apre: 600, chiude: 1140, chiuso: false, chiusura: { dalle: 780, alle: 930 } };
    const t = [
      { id: 'x', employee_id: 'a', data: d, inizio: '10:00', fine: '13:00' },
      { id: 'y', employee_id: 'b', data: d, inizio: '15:30', fine: '19:00' },
    ];
    expect(mezzeVuote(t, d, fdm)).toEqual([]);
  });
  it('ignora i giorni chiusi', () => {
    expect(bloccoNegozioScoperto(prima, [], [d], () => ({ ...g, chiuso: true }))).toBeNull();
  });
});

describe('bloccoMossa', () => {
  const d = '2026-12-09';
  const turni = [
    { id: 'a', employee_id: 'martina', data: d, inizio: '10:00', fine: '15:00', pausa_minuti: 0, stato: 'bozza' },
    { id: 'c', employee_id: 'letizia', data: d, inizio: '14:00', fine: '20:00', pausa_minuti: 0, stato: 'bozza' },
  ];
  const c = { turni, coperture: [], apertura: () => ({ apre: 600, chiude: 1200, chiuso: false }) };
  it('blocca lo spostamento del turno di chiusura su un altro giorno', () => {
    expect(bloccoMossa(c, 'sposta', turni[1], 'letizia', '2026-12-10')).toContain('nessuno chiude');
  });
  it('lascia passare il passaggio del turno a una collega lo stesso giorno', () => {
    expect(bloccoMossa(c, 'sposta', turni[1], 'maria', d)).toBeNull();
  });
});

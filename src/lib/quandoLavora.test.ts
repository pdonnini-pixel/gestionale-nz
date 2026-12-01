import { describe, expect, it } from 'vitest';
import { accordoDa, accordoVuoto, chiaveAccordo, erroreRighe, righeDa, riposiDa, stessiRiposi, testoRiposi } from './quandoLavora';
import type { Accordo } from './accordiOrario';

const extra = { nota: '', dal: '', al: '', festivi: false, speciali: false };

describe('quando lavora e riposi', () => {
  it('senza accordo: tutti i giorni sempre, riposi del piano', () => {
    const r = righeDa(null, [], []);
    expect(Object.values(r).every((x) => x.lavora === 'sempre' && x.riposo === 'piano')).toBe(true);
    expect(accordoVuoto(accordoDa(r, extra))).toBe(true);
  });

  it('andata e ritorno: accordo e riposi restano gli stessi', () => {
    // esempio vero di Patrizio: lavora solo mercoledì, venerdì, sabato, domenica e festivi
    const a: Accordo = { giorni: [3, 5, 6, 7], fasce: { '3': [{ dalle: '14:00', alle: '20:00' }] }, validoDal: null, validoAl: null, nota: 'studia', festivi: true, speciali: false };
    const r = righeDa(a, [3], [5]);
    expect(r[1].lavora).toBe('mai');
    expect(r[3]).toEqual({ lavora: 'fascia', dalle: '14:00', alle: '20:00', riposo: 'preferito' });
    expect(r[5].riposo).toBe('mai');
    expect(accordoDa(r, { ...extra, nota: 'studia', festivi: true })).toEqual(a);
    expect(riposiDa(r)).toEqual({ preferiti: [3], mai: [5] });
  });

  it('un giorno che non lavora non porta riposi, e nemmeno sabato e domenica', () => {
    const r = righeDa({ giorni: [1, 2, 3, 4, 6, 7], fasce: {}, validoDal: null, validoAl: null, nota: null, festivi: false, speciali: false }, [5], []);
    expect(r[5].riposo).toBe('preferito'); // ricordato, ma non scritto finché il venerdì non è lavorato
    expect(riposiDa(r)).toEqual({ preferiti: [], mai: [] });
    r[5].lavora = 'sempre';
    expect(riposiDa(r)).toEqual({ preferiti: [5], mai: [] });
    r[5].lavora = 'mai';
    r[6].riposo = 'preferito';
    expect(riposiDa(r)).toEqual({ preferiti: [], mai: [] });
  });

  it('errori in parole semplici', () => {
    const tuttiMai = righeDa({ giorni: [], fasce: {}, validoDal: null, validoAl: null, nota: null, festivi: false, speciali: false }, [], []);
    expect(erroreRighe(tuttiMai, extra)).toMatch(/almeno un giorno/);
    const r = righeDa(null, [], []);
    r[2] = { ...r[2], lavora: 'fascia', dalle: '18:00', alle: '10:00' };
    expect(erroreRighe(r, extra)).toMatch(/Martedì/);
    const s = righeDa(null, [], [1, 2, 3, 4, 5]);
    expect(erroreRighe(s, extra)).toMatch(/per legge/);
    expect(erroreRighe(righeDa(null, [], []), { dal: '2026-12-10', al: '2026-12-01' })).toMatch(/fine/);
    expect(erroreRighe(righeDa(null, [], []), extra)).toBeNull();
  });

  it('riassunto dei riposi', () => {
    expect(testoRiposi([], [])).toBe('giorno libero deciso dall’azienda');
    expect(testoRiposi([2], [5])).toBe('libero preferito mar · mai libero ven');
  });

  it('un riposo salvato su un giorno che ora non lavora resta (revisore, 01/12/2026)', () => {
    const a: Accordo = { giorni: [1, 3, 4, 5, 6, 7], fasce: {}, validoDal: null, validoAl: null, nota: null, festivi: false, speciali: false };
    const salvati = { preferiti: [2], mai: [] as number[] }; // martedì preferito, messo quando lavorava il martedì
    const r = righeDa(a, salvati.preferiti, salvati.mai);
    expect(stessiRiposi(riposiDa(r, salvati), salvati)).toBe(true); // all'apertura niente da salvare
    r[4].riposo = 'preferito';
    expect(riposiDa(r, salvati)).toEqual({ preferiti: [2, 4], mai: [] });
  });

  it('il confronto degli accordi non guarda secondi e ordine delle chiavi', () => {
    const base: Accordo = { giorni: [3, 5], fasce: { '3': [{ dalle: '14:00', alle: '20:00' }] }, validoDal: null, validoAl: null, nota: null, festivi: false, speciali: false };
    const dalDb = { ...base, giorni: [5, 3], fasce: { '3': [JSON.parse('{"alle":"20:00:00","dalle":"14:00:00"}')] } } as Accordo;
    expect(chiaveAccordo(dalDb)).toBe(chiaveAccordo(base));
    expect(chiaveAccordo({ ...base, nota: 'x' })).not.toBe(chiaveAccordo(base));
  });
});

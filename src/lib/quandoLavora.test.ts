import { describe, expect, it } from 'vitest';
import { accordoDa, accordoVuoto, chiaveAccordo, erroreRighe, righeDa, stessiRiposi, testoRiposi, toccaMai, toccaPreferito } from './quandoLavora';
import type { Accordo } from './accordiOrario';

const extra = { nota: '', dal: '', al: '', festivi: false, speciali: false };

describe('quando lavora e giorni liberi', () => {
  it('senza accordo: tutti i giorni sempre, accordo vuoto', () => {
    const r = righeDa(null);
    expect(Object.values(r).every((x) => x.lavora === 'sempre')).toBe(true);
    expect(accordoVuoto(accordoDa(r, extra))).toBe(true);
  });

  it('andata e ritorno: l’accordo resta lo stesso', () => {
    // esempio vero di Patrizio: lavora solo mercoledì, venerdì, sabato, domenica e festivi
    const a: Accordo = { giorni: [3, 5, 6, 7], fasce: { '3': [{ dalle: '14:00', alle: '20:00' }] }, validoDal: null, validoAl: null, nota: 'studia', festivi: true, speciali: false };
    const r = righeDa(a);
    expect(r[1].lavora).toBe('mai');
    expect(r[3]).toEqual({ lavora: 'fascia', dalle: '14:00', alle: '20:00' });
    expect(accordoDa(r, { ...extra, nota: 'studia', festivi: true })).toEqual(a);
  });

  it('giorno preferito: anche sabato e domenica; preferito e «mai libera» non stanno insieme', () => {
    let l = { preferiti: [] as number[], mai: [5] };
    l = toccaPreferito(l, 1);
    l = toccaPreferito(l, 6);
    expect(l).toEqual({ preferiti: [1, 6], mai: [5] });
    l = toccaPreferito(l, 5); // venerdì diventa preferito: non è più «mai libera»
    expect(l).toEqual({ preferiti: [1, 5, 6], mai: [] });
    l = toccaMai(l, 1); // lunedì «mai libera»: esce dai preferiti
    expect(l).toEqual({ preferiti: [5, 6], mai: [1] });
    expect(toccaMai(l, 7)).toEqual(l); // «mai libera» solo nei feriali
    expect(toccaPreferito(l, 6)).toEqual({ preferiti: [5], mai: [1] }); // secondo clic: si spegne
  });

  it('errori in parole semplici', () => {
    expect(erroreRighe(righeDa({ giorni: [], fasce: {}, validoDal: null, validoAl: null, nota: null, festivi: false, speciali: false }), extra)).toMatch(/almeno un giorno/);
    const r = righeDa(null);
    r[2] = { ...r[2], lavora: 'fascia', dalle: '18:00', alle: '10:00' };
    expect(erroreRighe(r, extra)).toMatch(/Martedì/);
    expect(erroreRighe(righeDa(null), extra, { preferiti: [], mai: [1, 2, 3, 4, 5] })).toMatch(/per legge/);
    expect(erroreRighe(righeDa(null), { dal: '2026-12-10', al: '2026-12-01' })).toMatch(/fine/);
    expect(erroreRighe(righeDa(null), extra, { preferiti: [6], mai: [5] })).toBeNull();
  });

  it('riassunto, confronti', () => {
    expect(testoRiposi([], [])).toBe('giorno libero deciso dall’azienda');
    expect(testoRiposi([6, 2], [5])).toBe('libero preferito mar, sab · mai libero ven');
    expect(stessiRiposi({ preferiti: [2, 1], mai: [] }, { preferiti: [1, 2, 2], mai: [] })).toBe(true);
    const base: Accordo = { giorni: [3, 5], fasce: { '3': [{ dalle: '14:00', alle: '20:00' }] }, validoDal: null, validoAl: null, nota: null, festivi: false, speciali: false };
    const dalDb = { ...base, giorni: [5, 3], fasce: { '3': [JSON.parse('{"alle":"20:00:00","dalle":"14:00:00"}')] } } as Accordo;
    expect(chiaveAccordo(dalDb)).toBe(chiaveAccordo(base));
  });
});

import { describe, expect, it } from 'vitest';
import { eIndirizzoScheda, indirizzoScheda, posizioneDa, posizioneDaVecchio, type Posizione } from './indirizziDipendenti';

describe('indirizzi delle schede di Dipendenti', () => {
  const casi: [Posizione, string][] = [
    [{ scheda: 'oggi' }, '/dipendenti/organico'],
    [{ scheda: 'oggi', organico: 'confronto' }, '/dipendenti/organico/confronto'],
    [{ scheda: 'presenze' }, '/dipendenti/presenze'],
    [{ scheda: 'presenze', presenze: 'conferme' }, '/dipendenti/presenze/da-confermare'],
    [{ scheda: 'presenze', presenze: 'studio' }, '/dipendenti/presenze/per-lo-studio'],
    [{ scheda: 'ferie' }, '/dipendenti/ferie'],
    [{ scheda: 'ferie', ferie: 'approvazioni' }, '/dipendenti/ferie/approvazioni'],
    [{ scheda: 'ferie', ferie: 'ratei' }, '/dipendenti/ferie/saldi'],
    [{ scheda: 'panoramica' }, '/dipendenti/costi'],
    [{ scheda: 'per_outlet' }, '/dipendenti/costi/per-negozio'],
    [{ scheda: 'costi' }, '/dipendenti/costi/cedolini'],
    [{ scheda: 'lordi' }, '/dipendenti/costi/costo-lordo'],
  ];

  it('andata e ritorno per ogni scheda', () => {
    for (const [pos, url] of casi) {
      expect(indirizzoScheda(pos)).toBe(url);
      const back = posizioneDa(url)!;
      expect(indirizzoScheda(back)).toBe(url);
    }
    expect(indirizzoScheda({ scheda: 'turni' })).toBe('/dipendenti/turni');
  });

  it('persone, turni e parole sbagliate non sono schede', () => {
    expect(posizioneDa('/dipendenti/giulia-rinaldi')).toBeNull();
    expect(posizioneDa('/dipendenti/giulia-rinaldi/turni')).toBeNull();
    expect(posizioneDa('/dipendenti/turni/regole')).toBeNull();
    expect(posizioneDa('/dipendenti/ferie/boh')).toBeNull();
    expect(eIndirizzoScheda('/dipendenti/ferie/boh')).toBe(true);
    expect(eIndirizzoScheda('/dipendenti/giulia-rinaldi')).toBe(false);
    expect(posizioneDa('/dipendenti/Ferie/Approvazioni/')).toEqual({ scheda: 'ferie', ferie: 'approvazioni' });
  });

  it('i link di prima portano all’indirizzo nuovo e tengono gli altri parametri', () => {
    const v = posizioneDaVecchio(new URLSearchParams('view=ferie&ferie=approvazioni&mese=3'))!;
    expect(indirizzoScheda(v.posizione)).toBe('/dipendenti/ferie/approvazioni');
    expect(v.resto).toBe('?mese=3');
    expect(indirizzoScheda(posizioneDaVecchio(new URLSearchParams('view=organico'))!.posizione)).toBe('/dipendenti/organico');
    expect(indirizzoScheda(posizioneDaVecchio(new URLSearchParams('view=presenze&presenze=riepilogo'))!.posizione)).toBe('/dipendenti/presenze/riepilogo');
    expect(indirizzoScheda(posizioneDaVecchio(new URLSearchParams('view=costi'))!.posizione)).toBe('/dipendenti/costi/cedolini');
    expect(posizioneDaVecchio(new URLSearchParams('view=boh'))).toBeNull();
    expect(posizioneDaVecchio(new URLSearchParams(''))).toBeNull();
  });
});

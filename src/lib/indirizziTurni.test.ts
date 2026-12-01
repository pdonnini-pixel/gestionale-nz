import { describe, expect, it } from 'vitest';
import { eIndirizzoTurni, indirizzoTurni, sottoDaIndirizzo, INDIRIZZI_TURNI, type SottoTurni } from './indirizziTurni';

describe('indirizzi dei Turni', () => {
  it('ogni pulsante ha un indirizzo diverso e si torna indietro', () => {
    const parole = Object.values(INDIRIZZI_TURNI);
    expect(new Set(parole).size).toBe(parole.length);
    for (const k of Object.keys(INDIRIZZI_TURNI) as SottoTurni[]) {
      const ind = indirizzoTurni(k);
      expect(ind.startsWith('/dipendenti/turni/')).toBe(true);
      expect(sottoDaIndirizzo(ind.split('/').pop())).toBe(k);
    }
  });
  it('nomi in chiaro', () => {
    expect(indirizzoTurni('orari')).toBe('/dipendenti/turni/regole');
    expect(indirizzoTurni('piano')).toBe('/dipendenti/turni/settimana');
    expect(indirizzoTurni('persone')).toBe('/dipendenti/turni/persone');
  });
  it('parola sconosciuta o assente', () => {
    expect(sottoDaIndirizzo(undefined)).toBeNull();
    expect(sottoDaIndirizzo('pippo')).toBeNull();
    expect(sottoDaIndirizzo('Regole')).toBe('orari');
  });
  it('riconosce i percorsi dei Turni', () => {
    expect(eIndirizzoTurni('/dipendenti/turni')).toBe(true);
    expect(eIndirizzoTurni('/dipendenti/turni/regole')).toBe(true);
    expect(eIndirizzoTurni('/dipendenti')).toBe(false);
    expect(eIndirizzoTurni('/dipendenti/turnista-rossi')).toBe(false);
  });
});

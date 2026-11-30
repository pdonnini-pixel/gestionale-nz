import { describe, it, expect } from 'vitest';
import { allungaVersoModa } from './pianoMensile';
import { REGOLE_DEFAULT, oreSottoModa, type GiornoPiano, type PersonaTurni, type Turno } from './turni';

// Barberino, domenica 20/12/2026 (Patrizio, 30/11/2026): sotto MODA 0,46 h alle 12-13 e alle 15-16,
// con Elisa e Silvia che avevano ancora ore da assegnare. Le ore si aggiungono ai loro turni.
const regole = { ...REGOLE_DEFAULT, turnoMaxOre: 8 };
const giorno = (data: string, esatto: number[]): GiornoPiano => ({
  data, giorno: 0, chiuso: false, apre: 600, chiude: 1200, nota: null, speciale: false,
  fabbisogno: esatto.map((x) => Math.round(x)), esatto, minimo: esatto.map(() => 1),
});
// 10-20 a mezz'ore: una persona la prima e l'ultima ora, due persone e un quarto alle 12-13
// (slot 4-5) e alle 15-16 (slot 10-11), una e mezza nel resto
const esatto = Array.from({ length: 20 }, (_, i) => ([4, 5, 10, 11].includes(i) ? 2.25 : [0, 1, 18, 19].includes(i) ? 1 : 1.5));
const t = (employeeId: string, data: string, inizio: string, fine: string, pausaMinuti = 0): Turno => ({ employeeId, data, inizio, fine, pausaMinuti });
const persona = (id: string, ore: number): PersonaTurni => ({ id, ore, nonDisponibile: new Set() });

describe('ore aggiunte dove MODA chiede una frazione di persona', () => {
  const domenica = '2026-12-20';
  const turni = [
    t('claudia', domenica, '11:00', '19:00', 30), // 7,5 h
    t('elisa', domenica, '13:00', '17:00'),
    t('daria', domenica, '10:00', '14:00'),
    t('silvia', domenica, '16:00', '20:00'),
  ];

  it('allunga i turni di chi ha ore libere invece di aggiungere un turno', () => {
    const g = giorno(domenica, esatto);
    const persone = [persona('claudia', 7.5), persona('elisa', 8), persona('daria', 4), persona('silvia', 9)];
    expect(oreSottoModa([g], turni)).toBeGreaterThan(0.4);
    const out = allungaVersoModa([g], turni, persone, regole);
    expect(out).toHaveLength(4);
    expect(out.find((x) => x.employeeId === 'elisa')).toMatchObject({ inizio: '12:00', fine: '17:00' });
    expect(out.find((x) => x.employeeId === 'silvia')).toMatchObject({ inizio: '15:00', fine: '20:00' });
    expect(out.find((x) => x.employeeId === 'claudia')).toMatchObject({ inizio: '11:00', fine: '19:00' });
    expect(out.find((x) => x.employeeId === 'daria')).toMatchObject({ inizio: '10:00', fine: '14:00' });
    expect(oreSottoModa([g], out)).toBeLessThan(0.01);
  });

  it('senza ore libere non tocca niente: mai straordinario', () => {
    const g = giorno(domenica, esatto);
    const persone = [persona('claudia', 7.5), persona('elisa', 4), persona('daria', 4), persona('silvia', 4)];
    expect(allungaVersoModa([g], turni, persone, regole)).toEqual(turni);
  });

  it('non tocca i turni fissi e lascia stare il lunedì fisso', () => {
    const g = giorno(domenica, esatto);
    const persone = [persona('claudia', 7.5), persona('elisa', 8), persona('daria', 4), persona('silvia', 9)];
    const fissi = turni.filter((x) => x.employeeId === 'elisa' || x.employeeId === 'silvia');
    const out = allungaVersoModa([g], turni.filter((x) => !fissi.includes(x)), persone, regole, fissi);
    expect(out.map((x) => `${x.inizio}-${x.fine}`)).toEqual(['11:00-19:00', '10:00-14:00']);
    const lunedi = '2026-12-14';
    const tl = [t('a', lunedi, '10:00', '18:30', 30), t('b', lunedi, '11:30', '20:00', 30)];
    const tutti = Array.from({ length: 20 }, () => 2.4);
    expect(allungaVersoModa([giorno(lunedi, tutti)], tl, [persona('a', 20), persona('b', 20)], { ...regole, lunediFisso: true })).toEqual(tl);
  });

  it('nei feriali non arriva mai a 7 ore e mezza pagate: salta a 8', () => {
    const giovedi = '2026-12-17';
    // 10-17 = 7 ore pagate (6,5 + 30'): allungare di mezz'ora darebbe 7,5 pagate, si va a 8
    const tf = [t('a', giovedi, '10:00', '17:30', 30), t('b', giovedi, '12:00', '20:00', 30)];
    const e = Array.from({ length: 20 }, (_, i) => (i >= 15 && i < 16 ? 2.4 : 1.4));
    const out = allungaVersoModa([giorno(giovedi, e)], tf, [persona('a', 20), persona('b', 0)], regole);
    const a = out.find((x) => x.employeeId === 'a')!;
    expect(a).toMatchObject({ inizio: '10:00', fine: '18:30' });
  });

  it('oltre le 6 ore aggiunge anche la pausa: mezz\'ora di lavoro, un\'ora di presenza', () => {
    const sabato = '2026-12-19';
    // 10-16 = 6 ore senza pausa; alle 16-17 manca un quarto di persona
    const ts = [t('a', sabato, '10:00', '16:00'), t('b', sabato, '14:00', '20:00')];
    const e = Array.from({ length: 20 }, (_, i) => (i >= 12 && i < 14 ? 2.25 : 1));
    // pause come nei negozi di New Zago e Zago dal 25/11/2026: 30 minuti sopra le 6 ore
    const out = allungaVersoModa([giorno(sabato, e)], ts, [persona('a', 20), persona('b', 6)], { ...regole, pausaMinuti: 30 });
    expect(out.find((x) => x.employeeId === 'a')).toMatchObject({ inizio: '10:00', fine: '17:00', pausaMinuti: 30 });
  });
});

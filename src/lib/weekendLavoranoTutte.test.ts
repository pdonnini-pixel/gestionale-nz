import { describe, it, expect } from 'vitest';
import { weekendLavoranoTutte } from './pianoMensile';
import { type Turno, type PersonaTurni, REGOLE_DEFAULT, costruisciGiorni, giorniDellaSettimana, oreLavorate, coperturaLorda } from './turni';

// Patrizio, 28/12/2026: «nel weekend vince la regola, anche oltre il contratto ma cercando di recuperare le ore nei feriali».
const orari = [1, 2, 3, 4, 5, 6, 7].map((g) => ({ giorno: g, chiuso: false, apre: '10:00', chiude: '20:00' }));
const sett = giorniDellaSettimana('2027-01-11'); // lunedì 11 - domenica 17 gennaio 2027, nessun festivo
const giorni = costruisciGiorni(sett, orari, [], []).map((g) => ({ ...g, fabbisogno: g.fabbisogno.map(() => 1), minimo: undefined }));
const regole = { ...REGOLE_DEFAULT, duePersone: false };
// la collega che copre ogni giorno dalle 10 alle 20: turni fissi, non si toccano
const collega: Turno[] = sett.map((d) => ({ employeeId: 'b', data: d, inizio: '10:00', fine: '20:00', pausaMinuti: 30 }));
const persona = (nonDisponibile: string[] = []): PersonaTurni => ({ id: 'a', ore: 20, nonDisponibile: new Set(nonDisponibile), saldoOre: 0 });
const feriali = (n: number): Turno[] => sett.slice(0, n).map((d) => ({ employeeId: 'a', data: d, inizio: '10:00', fine: '15:00', pausaMinuti: 0 }));
const suoi = (lista: Turno[]) => lista.filter((t) => t.employeeId === 'a');

describe('nel weekend lavorano tutte, anche oltre il contratto', () => {
  it('chi ha finito le ore lavora sabato e domenica, e le ore si recuperano accorciando i feriali', () => {
    const out = suoi(weekendLavoranoTutte(giorni, feriali(4), [persona()], regole, collega));
    expect(out.some((t) => t.data === '2027-01-16')).toBe(true);
    expect(out.some((t) => t.data === '2027-01-17')).toBe(true);
    // ogni turno resta almeno di 4 ore; i feriali scendono da 5 a 4
    for (const t of out) expect(oreLavorate(t)).toBeGreaterThanOrEqual(4);
    expect(out.filter((t) => sett.slice(0, 4).includes(t.data)).every((t) => oreLavorate(t) === 4)).toBe(true);
    // 4 feriali da 4 + 2 giorni del weekend da 4: 24 ore, 4 oltre il contratto che non si possono recuperare
    expect(out.reduce((a, t) => a + oreLavorate(t), 0)).toBe(24);
    // il negozio resta coperto ogni giorno
    for (const g of giorni) expect(coperturaLorda(g, [...out, ...collega]).every((c) => c >= 1)).toBe(true);
  });

  it('con le ore libere il turno del weekend usa quelle, senza toccare i feriali', () => {
    const p = { ...persona(), ore: 30 };
    const out = suoi(weekendLavoranoTutte(giorni, feriali(4), [p], regole, collega));
    expect(out.filter((t) => sett.slice(0, 4).includes(t.data)).every((t) => oreLavorate(t) === 5)).toBe(true);
    expect(out.reduce((a, t) => a + oreLavorate(t), 0)).toBeLessThanOrEqual(30);
  });

  it('il riposo di legge vince: con sei giorni nella settimana resta a casa se nessun feriale si può spostare', () => {
    const out = suoi(weekendLavoranoTutte(giorni, feriali(5), [persona()], regole, collega, new Map([['a', 1]])));
    expect(out.some((t) => t.data === '2027-01-16' || t.data === '2027-01-17')).toBe(false);
  });

  it('ferie, permessi, trasferte e accordi restano', () => {
    const out = suoi(weekendLavoranoTutte(giorni, feriali(4), [persona(['2027-01-16', '2027-01-17'])], regole, collega));
    expect(out).toEqual(feriali(4));
  });

  it('il recupero non toglie ore dove il negozio e\' gia\' sotto MODA', () => {
    const sotto = giorni.map((g) => ({ ...g, fabbisogno: g.fabbisogno.map(() => 3) }));
    const out = suoi(weekendLavoranoTutte(sotto, feriali(4), [persona()], regole, collega));
    expect(out.filter((t) => sett.slice(0, 4).includes(t.data)).every((t) => oreLavorate(t) === 5)).toBe(true);
  });

  it('una trasferta conta come giorno lavorato: niente settimo giorno', () => {
    const cinque = sett.slice(1, 6).map((d) => ({ employeeId: 'a', data: d, inizio: '10:00', fine: '15:00', pausaMinuti: 0 }));
    const out = suoi(weekendLavoranoTutte(giorni, cinque, [persona([sett[0]])], regole, collega, new Map([['a', 1]])));
    expect(out.some((t) => t.data === '2027-01-17')).toBe(false);
  });
});

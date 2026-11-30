import { describe, it, expect } from 'vitest';
import { eLunediFisso, orariDelLunedi, scegliLunedi, chiHaChiuso, coperturaDelLunedi } from './lunediFisso';
import { REGOLE_DEFAULT, hhmm, costruisciGiorni, oreLavorate, copertura, type GiornoPiano, type PersonaTurni, type Turno } from './turni';
import { pianificaMese } from './pianoMensile';
import { contoSettimana, derogheSettimana, ottimizzaSettimana, riequilibraRiposi } from './ottimizzaTurni';

// Le regole del 27/11/2026 (Patrizio): turno massimo 8 ore lavorate + 30' nei feriali; il lunedì due
// persone, una 10-18:30 e una 11:30-chiusura (8 ore pagate + 30'); chi apre il lunedì non ha chiuso la
// domenica prima. Nei feriali niente turni da 7 ore e mezza pagate + 30' (8 ore di presenza).

const giorno = (data: string, extra: Partial<GiornoPiano> = {}): GiornoPiano => ({
  data, giorno: 1, chiuso: false, apre: 600, chiude: 1200, fabbisogno: new Array(20).fill(1), nota: null, speciale: false, ...extra,
});
const persona = (id: string, ore = 30, extra: Partial<PersonaTurni> = {}): PersonaTurni => ({ id, ore, nonDisponibile: new Set(), ...extra });
const R = { ...REGOLE_DEFAULT, pausaMinuti: 30, pausaLungaMinuti: 30 };

describe('il lunedì fisso', () => {
  it('vale per i lunedì normali, non per festivi, eventi, giorni caldi o speciali del calendario', () => {
    expect(eLunediFisso(giorno('2026-12-07'))).toBe(true);
    expect(eLunediFisso(giorno('2026-12-08'))).toBe(false); // martedì
    expect(eLunediFisso(giorno('2027-03-29'))).toBe(false); // lunedì dell'Angelo
    expect(eLunediFisso(giorno('2026-12-07', { evento: 'Natale' }))).toBe(false);
    expect(eLunediFisso(giorno('2026-12-07', { speciale: true }))).toBe(false);
    expect(eLunediFisso(giorno('2026-12-07', { caldo: true }))).toBe(false);
    expect(eLunediFisso(giorno('2026-12-07', { chiuso: true }))).toBe(false);
    expect(eLunediFisso(giorno('2026-12-07', { chiusura: { dalle: 780, alle: 930 } }))).toBe(false);
  });

  it('negozio 10-20: 10-18:30 e 11:30-20 (8 ore pagate + 30 minuti); con le pulizie dalle 9 chi apre fa 9-17:30', () => {
    const o = orariDelLunedi(giorno('2026-12-07'), R);
    expect(o.apre.map(hhmm)).toEqual(['10:00', '18:30']);
    expect(o.chiude.map(hhmm)).toEqual(['11:30', '20:00']);
    const p = orariDelLunedi(giorno('2026-12-07', { apre: 540, apreVendita: 600, fabbisogno: new Array(22).fill(1) }), R);
    expect(p.apre.map(hhmm)).toEqual(['09:00', '17:30']);
    expect(p.chiude.map(hhmm)).toEqual(['11:30', '20:00']);
  });

  it('il fabbisogno del lunedì: una persona, due dalle 11:30 alle 18:30, una', () => {
    expect(coperturaDelLunedi(giorno('2026-12-07'), R)).toEqual([1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1]);
  });

  it('chi ha chiuso la domenica non apre il lunedì', () => {
    const domenica: Turno[] = [
      { employeeId: 'anna', data: '2026-12-06', inizio: '12:00', fine: '20:00', pausaMinuti: 30 },
      { employeeId: 'bea', data: '2026-12-06', inizio: '10:00', fine: '16:00', pausaMinuti: 0 },
    ];
    const chiuso = chiHaChiuso(domenica, '2026-12-06');
    expect([...chiuso]).toEqual(['anna']);
    const t = scegliLunedi({ g: giorno('2026-12-07'), persone: [persona('anna', 40), persona('bea')], regole: R, chiusoDomenica: chiuso })!;
    expect(t.map((x) => [x.employeeId, x.inizio, x.fine])).toEqual([['bea', '10:00', '18:30'], ['anna', '11:30', '20:00']]);
  });

  it('chiavi, responsabile o vice, ore e accordi', () => {
    const g = giorno('2026-12-07');
    // solo carla può aprire: apre carla
    const conChiavi = scegliLunedi({ g, persone: [persona('anna'), persona('carla')], regole: R, chiavi: { apre: new Set(['carla']), chiude: new Set(['anna', 'carla']) } })!;
    expect(conChiavi[0].employeeId).toBe('carla');
    // con responsabile e vice, almeno una delle due lavora; possono anche essere tutte e due
    const guidate = scegliLunedi({ g, persone: [persona('carla', 40), persona('dora', 40), persona('anna', 10), persona('bea', 10)], regole: R, guida: { responsabile: 'anna', vice: 'bea' } })!;
    expect(guidate.some((x) => x.employeeId === 'anna' || x.employeeId === 'bea')).toBe(true);
    // chi non ha più ore nella settimana o non è disponibile non è scelta
    expect(scegliLunedi({ g, persone: [persona('anna', 4), persona('bea')], regole: R })).toBeNull();
    expect(scegliLunedi({ g, persone: [persona('anna', 30, { nonDisponibile: new Set(['2026-12-07']) }), persona('bea')], regole: R })).toBeNull();
  });

  it('evita la coppia del lunedì prima', () => {
    const t = scegliLunedi({ g: giorno('2026-12-07'), persone: [persona('anna'), persona('bea'), persona('carla')], regole: R, lunediPrima: ['anna|bea'] })!;
    expect(t.map((x) => x.employeeId).sort()).not.toEqual(['anna', 'bea']);
  });

  it('le deroghe: lunedì cambiato a mano, turno oltre le 8 ore in un feriale (non la domenica fino a 10)', () => {
    const lun = giorno('2026-12-07');
    const mar = giorno('2026-12-09', { giorno: 3 }); // mercoledì (l'8 è festivo)
    const dom = giorno('2026-12-13', { giorno: 7 });
    const persone = ['anna', 'bea'].map((id) => ({ ...persona(id, 40), nome: id }));
    const t = (employeeId: string, data: string, inizio: string, fine: string, pausaMinuti = 30): Turno => ({ employeeId, data, inizio, fine, pausaMinuti });
    const giusto = derogheSettimana({ giorni: [lun], persone, regole: R, turni: [t('anna', lun.data, '10:00', '18:30'), t('bea', lun.data, '11:30', '20:00')] });
    expect(giusto.map((d) => d.regola)).not.toContain('lunedi_fisso');
    const cambiato = derogheSettimana({ giorni: [lun], persone, regole: R, turni: [t('anna', lun.data, '10:00', '19:00'), t('bea', lun.data, '11:30', '20:00')] });
    expect(cambiato.map((d) => d.regola)).toContain('lunedi_fisso');
    const lungo = derogheSettimana({ giorni: [mar], persone, regole: R, turni: [t('anna', mar.data, '10:00', '19:30'), t('bea', mar.data, '11:00', '20:00')] });
    expect(lungo.filter((d) => d.regola === 'turno_lungo').map((d) => d.employeeId).sort()).toEqual(['anna', 'bea']);
    const domenica = derogheSettimana({ giorni: [dom], persone, regole: R, turni: [t('anna', dom.data, '10:00', '19:30'), t('bea', dom.data, '11:00', '20:00')] });
    expect(domenica.map((d) => d.regola)).not.toContain('turno_lungo');
  });

  it('sabato e domenica fino a 9 ore e mezza lavorate + 30\' (Patrizio, 30/11/2026), oltre è deroga', () => {
    const dom = giorno('2026-12-13', { giorno: 7, apre: 540, chiude: 1260, fabbisogno: new Array(24).fill(1) });
    const persone = ['anna', 'bea'].map((id) => ({ ...persona(id, 40), nome: id }));
    const t = (employeeId: string, inizio: string, fine: string): Turno => ({ employeeId, data: dom.data, inizio, fine, pausaMinuti: 30 });
    const dieci = derogheSettimana({ giorni: [dom], persone, regole: R, turni: [t('anna', '10:00', '20:00'), t('bea', '11:00', '21:00')] });
    expect(dieci.map((d) => d.regola)).not.toContain('turno_lungo');
    const oltre = derogheSettimana({ giorni: [dom], persone, regole: R, turni: [t('anna', '09:30', '20:00'), t('bea', '11:00', '21:00')] });
    expect(oltre.filter((d) => d.regola === 'turno_lungo').map((d) => d.employeeId)).toEqual(['anna']);
  });

  it('la proposta del sabato arriva fino a 10 ore di presenza, quella del feriale resta a 8 e mezza', () => {
    const sab = giorno('2026-12-12', { giorno: 6, fabbisogno: new Array(20).fill(2) });
    const mer = giorno('2026-12-09', { giorno: 3, fabbisogno: new Array(20).fill(2) });
    const tt = (employeeId: string, data: string, inizio: string, fine: string): Turno => ({ employeeId, data, inizio, fine, pausaMinuti: 0 });
    const esce = ottimizzaSettimana([mer, sab], [tt('anna', mer.data, '10:00', '14:00'), tt('bea', mer.data, '14:00', '20:00'), tt('anna', sab.data, '10:00', '14:00'), tt('bea', sab.data, '14:00', '20:00')],
      [persona('anna', 40), persona('bea', 40)], R, { giri: 3000 });
    const presenza = (x: Turno) => (Number(x.fine.slice(0, 2)) * 60 + Number(x.fine.slice(3)) - Number(x.inizio.slice(0, 2)) * 60 - Number(x.inizio.slice(3))) / 60;
    expect(Math.max(...esce.filter((x) => x.data === sab.data).map(presenza))).toBeGreaterThan(8.5);
    expect(esce.filter((x) => x.data === sab.data).every((x) => oreLavorate(x) <= 9.5 + 1e-9)).toBe(true);
    expect(esce.filter((x) => x.data === mer.data).every((x) => oreLavorate(x) <= 8 + 1e-9)).toBe(true);
  });

  it('anche un festivo infrasettimanale arriva fino a 10 ore di presenza (8/12, martedì)', () => {
    const fest = giorno('2026-12-08', { giorno: 2, fabbisogno: new Array(20).fill(2) });
    const tt = (employeeId: string, inizio: string, fine: string): Turno => ({ employeeId, data: fest.data, inizio, fine, pausaMinuti: 0 });
    const esce = ottimizzaSettimana([fest], [tt('anna', '10:00', '14:00'), tt('bea', '14:00', '20:00')], [persona('anna', 40), persona('bea', 40)], R, { giri: 3000 });
    const presenza = (x: Turno) => (Number(x.fine.slice(0, 2)) * 60 + Number(x.fine.slice(3)) - Number(x.inizio.slice(0, 2)) * 60 - Number(x.inizio.slice(3))) / 60;
    expect(Math.max(...esce.map(presenza))).toBeGreaterThan(8.5);
    expect(esce.every((x) => oreLavorate(x) <= 9.5 + 1e-9)).toBe(true);
  });
});

describe('niente 7 ore e mezza pagate nei feriali', () => {
  const t = (employeeId: string, data: string, inizio: string, fine: string, pausaMinuti = 30): Turno => ({ employeeId, data, inizio, fine, pausaMinuti });
  const mer = giorno('2026-12-09', { giorno: 3 });
  const sab = giorno('2026-12-12', { giorno: 6 });

  it('il turno da 8 e mezza in un feriale e quello da 8 il sabato restano ammessi', () => {
    const persone = [persona('anna', 40), persona('bea', 40)];
    expect(Number.isFinite(contoSettimana([mer], [t('anna', mer.data, '10:00', '18:30'), t('bea', mer.data, '11:30', '20:00')], persone, R))).toBe(true);
    expect(Number.isFinite(contoSettimana([sab], [t('anna', sab.data, '10:00', '18:00'), t('bea', sab.data, '12:00', '20:00')], persone, R))).toBe(true);
  });

  it('la proposta porta il turno a 8 + 30\' se il contratto lo permette, se no a 7 + 30\'', () => {
    const esce = ottimizzaSettimana([mer], [t('anna', mer.data, '10:00', '18:00'), t('bea', mer.data, '12:00', '20:00')], [persona('anna', 40), persona('bea', 7.5)], R, { giri: 2000 });
    expect(esce.every((x) => Math.abs(oreLavorate(x) - 7.5) > 1e-9)).toBe(true);
    expect(oreLavorate(esce.find((x) => x.employeeId === 'bea')!)).toBeLessThanOrEqual(7.5);
  });
});

describe('il lunedì fisso nel piano del mese', () => {
  // Novembre 2026, negozio 10-20 tutti i giorni, cinque persone, traffico basso nei feriali e alto nel weekend.
  const orari = [1, 2, 3, 4, 5, 6, 7].map((g) => ({ giorno: g, chiuso: false, apre: '10:00', chiude: '20:00' }));
  const tutte = Array.from({ length: 42 }, (_, i) => { const d = new Date(Date.UTC(2026, 9, 26 + i)); return d.toISOString().slice(0, 10); });
  const giorni = costruisciGiorni(tutte, orari, [], []);
  const atteso = new Map(tutte.map((d) => { const we = [0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay()); return [d, Array.from({ length: 24 }, (_, h) => (h >= 10 && h < 20 ? (we ? 40 : 10) : 0))]; }));
  const persone = [40, 36, 30, 30, 25].map((ore, i) => ({ id: `p${i}`, oreSettimana: ore, nonDisponibile: new Set<string>(), oreFerie: new Map<string, number>() }));
  const piano = (regole: typeof R) => pianificaMese({ mese: '2026-11', giorni, persone, regola: 'nessuno', storicoWeekend: new Map(), atteso, regole, rapido: true });

  it('ogni lunedì del mese: due persone, 10-18:30 e 11:30-20; nessun turno oltre le 8 ore nei feriali', () => {
    const e = piano(R);
    for (const lun of ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30']) {
      expect(e.turni.filter((t) => t.data === lun).map((t) => `${t.inizio}-${t.fine}`).sort()).toEqual(['10:00-18:30', '11:30-20:00']);
    }
    expect(e.turni.every((t) => oreLavorate(t) <= 8 + 1e-9)).toBe(true);
  });

  it('chi fa il lunedì non perde ore di contratto negli altri giorni (le ore del lunedì contano una volta)', () => {
    const con = piano(R);
    const senza = piano({ ...R, lunediFisso: false });
    const tot = (e: ReturnType<typeof piano>) => Object.values(e.persone).reduce((a, p) => a + p.pianificate, 0);
    for (const p of persone) expect(con.persone[p.id].pianificate).toBeLessThanOrEqual(con.persone[p.id].contratto + 1e-6);
    // con le ore del lunedì tolte due volte il mese perdeva circa 8 ore a lunedì (40 in novembre)
    expect(tot(con)).toBeGreaterThan(tot(senza) - 10);
  });
});

describe('riposi: chi è in ferie li cede alle colleghe (Patrizio, 30/11/2026)', () => {
  it('le colleghe senza ferie restano a 2 riposi; chi è in ferie lavora i giorni che le restano anche senza riposo vero', () => {
    const date = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'];
    // negozio 10-18:30 (un turno pieno copre la giornata): 2 persone lun-gio, 3 il venerdì, e nel weekend lavorano
    // tutte (4 persone): 19 giornate. a, b, c con 2 riposi ne fanno 15: le altre 4 le fa d, che ha ferie lun-mer.
    const gg = date.map((d, i) => giorno(d, { giorno: i + 1, apre: 600, chiude: 1110, fabbisogno: new Array(17).fill(i < 4 ? 2 : 3), minimo: new Array(17).fill(i < 4 ? 2 : 3) }));
    const ferie = new Set(['2026-12-14', '2026-12-15', '2026-12-16']);
    const persone = [persona('a', 40), persona('b', 40), persona('c', 40), persona('d', 32, { nonDisponibile: ferie })];
    const R2 = { ...R, riposiMinSettimana: 2, lunediFisso: false };
    const esce = ottimizzaSettimana(gg, [], persone, R2, { riposi: { min: 2 }, giorniFuori: 0, giri: 8000 });
    const giorni = (id: string) => new Set(esce.filter((t) => t.employeeId === id).map((t) => t.data)).size;
    for (const id of ['a', 'b', 'c']) expect(giorni(id), id).toBeLessThanOrEqual(5);
    expect(giorni('d')).toBe(4);
  }, 60000);
});

describe('riposi equilibrati sui turni veri di Brugnato, 14-20/12/2026 (Patrizio, 30/11/2026)', () => {
  // i turni del piano di Brugnato rifatto il 30/11 (letti dal database): Buratta 6 giorni, Cafferata 5, Rossini 5, Ruggeri 4
  const B = (s: string) => s.split(',').map(Number);
  const fasce: Record<number, number[]> = {
    1: B('1,1,1,2,2,2,2,2,2,2,2,2,2,2,2,2,2,1,1,1'), 2: B('1,1,1,1,2,2,2,2,2,2,2,2,2,2,2,2,1,1,1,1'), 3: B('1,1,1,1,2,2,2,2,2,2,2,2,2,2,2,2,1,1,1,1'),
    4: B('2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,1,1,1,1'), 5: B('1,1,1,1,2,2,2,2,2,2,2,2,2,2,2,2,1,1,1,1'), 6: B('1,1,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,1,1'), 7: B('1,1,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,1,1'),
  };
  const date = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'];
  const gg = date.map((d, i) => giorno(d, { giorno: i + 1, fabbisogno: fasce[i + 1], minimo: fasce[i + 1], esatto: fasce[i + 1] }));
  const t = (e: string, d: number, i: string, f: string): Turno => {
    const lav = (Number(f.slice(0, 2)) * 60 + Number(f.slice(3)) - Number(i.slice(0, 2)) * 60 - Number(i.slice(3)));
    return { employeeId: e, data: `2026-12-${d}`, inizio: i, fine: f, pausaMinuti: lav > 360 ? 30 : 0 };
  };
  const lunedi = [t('buratta', 14, '11:30', '20:00'), t('rossini', 14, '10:00', '18:30')];
  const turni = [
    t('buratta', 15, '10:00', '14:00'), t('buratta', 17, '10:00', '18:30'), t('buratta', 18, '10:00', '18:30'), t('buratta', 19, '11:00', '16:00'), t('buratta', 20, '11:00', '15:00'),
    t('cafferata', 15, '14:00', '20:00'), t('cafferata', 16, '10:00', '18:30'), t('cafferata', 17, '14:00', '20:00'), t('cafferata', 19, '14:00', '19:00'), t('cafferata', 20, '10:00', '14:30'),
    t('rossini', 15, '12:00', '18:00'), t('rossini', 17, '10:00', '14:00'), t('rossini', 19, '16:00', '20:00'), t('rossini', 20, '14:30', '20:00'),
    t('ruggeri', 16, '11:30', '20:00'), t('ruggeri', 18, '11:30', '20:00'), t('ruggeri', 19, '10:00', '14:00'), t('ruggeri', 20, '15:00', '19:00'),
  ];
  const persone = [persona('buratta', 40), persona('cafferata', 40), persona('rossini', 30), persona('ruggeri', 30)];
  const R2 = { ...R, riposiMinSettimana: 2 };
  const nuove = { riposi: { min: 2 }, giorniFuori: 0, guida: ['buratta', 'rossini'] };

  it('nessuna resta con un riposo solo: il turno passa a chi ne aveva tre, e il conto scende', () => {
    const giorni = (lista: Turno[], id: string) => new Set([...lista, ...lunedi].filter((x) => x.employeeId === id).map((x) => x.data)).size;
    expect(giorni(turni, 'buratta')).toBe(6);
    const dopo = riequilibraRiposi(gg, turni, persone, R2, nuove, lunedi);
    for (const id of ['buratta', 'cafferata', 'rossini', 'ruggeri']) expect(giorni(dopo, id), id).toBeLessThanOrEqual(5);
    expect(contoSettimana(gg, dopo, persone, R2, nuove, lunedi)).toBeLessThan(contoSettimana(gg, turni, persone, R2, nuove, lunedi));
    for (const g of gg) expect(copertura(g, [...dopo, ...lunedi]).every((c) => c >= 1), g.data).toBe(true);
  });
});

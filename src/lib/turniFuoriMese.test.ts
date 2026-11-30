import { describe, it, expect } from 'vitest';
import { turniCheValgono, quotaSettimanaDelMese, type PianoDelMese } from './turniFuoriMese';

const N = 'negozio';
const t = (data: string, plan_id: string | null, outlet_id = N) => ({ data, plan_id, outlet_id, chi: `${data}/${plan_id ?? 'senza'}` });
const piano = (id: string, stato: string, created_at: string, altro: Partial<PianoDelMese> = {}): PianoDelMese =>
  ({ id, outlet_id: N, mese: '2026-11-01', stato, created_at, simulazione: false, ...altro });

describe('turni dei giorni dell\'altro mese che contano', () => {
  it('con un piano scelto valgono solo i suoi turni: quelli settimanali del mese non si vedono più', () => {
    const righe = [t('2026-11-30', 'A'), t('2026-11-30', null), t('2026-11-30', 'B')];
    const out = turniCheValgono(righe, [piano('A', 'scelto', '2026-11-12T19:17'), piano('B', 'bozza', '2026-11-12T19:30')]);
    expect(out.map((x) => x.chi)).toEqual(['2026-11-30/A']);
  });

  it('senza piano scelto valgono i turni senza piano, non le bozze dei piani', () => {
    const righe = [t('2026-11-30', 'A'), t('2026-11-30', null)];
    expect(turniCheValgono(righe, [piano('A', 'bozza', '2026-11-12T19:17')]).map((x) => x.chi)).toEqual(['2026-11-30/senza']);
  });

  it('senza piano scelto e senza turni settimanali vale il piano vero più recente, anche in bozza (Roma Soratte, 12/11/2026)', () => {
    const righe = [t('2026-11-30', 'A'), t('2026-11-30', 'B')];
    const out = turniCheValgono(righe, [piano('A', 'bozza', '2026-11-12T19:00'), piano('B', 'bozza', '2026-11-12T19:17')]);
    expect(out.map((x) => x.chi)).toEqual(['2026-11-30/B']);
  });

  it('le simulazioni non contano mai', () => {
    const righe = [t('2026-11-30', 'S'), t('2026-11-30', 'A')];
    const out = turniCheValgono(righe, [piano('S', 'bozza', '2026-11-12T20:00', { simulazione: true }), piano('A', 'bozza', '2026-11-12T19:00')]);
    expect(out.map((x) => x.chi)).toEqual(['2026-11-30/A']);
  });

  it('ogni negozio e ogni mese per conto suo', () => {
    const righe = [t('2026-11-30', 'A'), t('2026-11-30', null, 'altro'), t('2026-12-01', null), t('2026-12-01', 'D')];
    const out = turniCheValgono(righe, [piano('A', 'scelto', '2026-11-12T19:17'), piano('D', 'bozza', '2026-11-12T19:18', { mese: '2026-12-01' })]);
    expect(out.map((x) => x.chi)).toEqual(['2026-11-30/A', '2026-11-30/senza', '2026-12-01/senza']);
  });

  it('un piano scelto senza turni in quei giorni: non conta niente, nemmeno i settimanali', () => {
    const righe = [t('2026-11-30', null), t('2026-11-30', 'B')];
    expect(turniCheValgono(righe, [piano('A', 'scelto', '2026-11-12T19:17'), piano('B', 'bozza', '2026-11-12T19:30')])).toEqual([]);
  });

  it('un turno a mano o pubblicato senza piano non nasconde le bozze del piano più recente, e non si conta due volte', () => {
    const r = (data: string, plan_id: string | null, employee_id: string, origine: string, stato: string) =>
      ({ data, plan_id, outlet_id: N, employee_id, origine, stato, chi: `${employee_id}/${plan_id ?? 'senza'}` });
    const righe = [
      r('2026-11-30', null, 'anna', 'manuale', 'bozza'),      // a mano, senza piano: conta sempre
      r('2026-11-30', 'A', 'anna', 'proposta', 'bozza'),      // stessa persona e giorno nel piano: non due volte
      r('2026-11-30', 'A', 'bea', 'proposta', 'bozza'),       // il piano in bozza conta in più
      r('2026-11-29', null, 'carla', 'proposta', 'pubblicato'), // pubblicato senza piano: conta sempre
    ];
    const out = turniCheValgono(righe, [piano('A', 'bozza', '2026-11-12T19:17')]);
    expect(out.map((x) => x.chi).sort()).toEqual(['anna/senza', 'bea/A', 'carla/senza']);
  });

  it('con una proposta settimanale in bozza senza piano, è lei che si vede: il piano in bozza non si aggiunge', () => {
    const r = (plan_id: string | null, employee_id: string, origine: string) =>
      ({ data: '2026-11-30', plan_id, outlet_id: N, employee_id, origine, stato: 'bozza', chi: `${employee_id}/${plan_id ?? 'senza'}` });
    const out = turniCheValgono([r(null, 'anna', 'proposta'), r('A', 'bea', 'proposta')], [piano('A', 'bozza', '2026-11-12T19:17')]);
    expect(out.map((x) => x.chi)).toEqual(['anna/senza']);
  });

  it('un turno con un piano che non si conosce (di un altro negozio non letto) non conta', () => {
    expect(turniCheValgono([t('2026-11-30', 'X')], [])).toEqual([]);
  });
});

describe('quota della settimana a cavallo, dal vivo', () => {
  const base = { oreSett: 30, giorniNelMese: 6, oreFerieFuori: 0 };
  it('Brugnato 30/11-6/12: 5 h gia\' lavorate lunedi\' in novembre lasciano 25 h a dicembre', () => {
    expect(quotaSettimanaDelMese({ ...base, salvata: 25, altroMeseHaTurni: true, oreTurniFuori: 5 })).toBe(25);
  });
  it('quota salvata vecchia (30 h, il lunedi\' pubblicato dopo): conta il dato di adesso, non la fotografia', () => {
    expect(quotaSettimanaDelMese({ ...base, salvata: 30, altroMeseHaTurni: true, oreTurniFuori: 5 })).toBe(25);
  });
  it('turni dell\'altro mese tolti dopo: le ore tornano a questo mese', () => {
    expect(quotaSettimanaDelMese({ ...base, salvata: 25, altroMeseHaTurni: true, oreTurniFuori: 0 })).toBe(30);
  });
  it('le ferie approvate nei giorni dell\'altro mese tolgono ore come i turni', () => {
    expect(quotaSettimanaDelMese({ ...base, salvata: 30, altroMeseHaTurni: true, oreTurniFuori: 0, oreFerieFuori: 5 })).toBe(25);
  });
  it('altro mese ancora senza turni: vale la quota salvata del pezzo di settimana', () => {
    expect(quotaSettimanaDelMese({ ...base, giorniNelMese: 2, salvata: 9, altroMeseHaTurni: false, oreTurniFuori: 0 })).toBe(9);
  });
  it('senza quota salvata e senza turni dell\'altro mese: in proporzione ai giorni', () => {
    expect(quotaSettimanaDelMese({ ...base, giorniNelMese: 1, salvata: null, altroMeseHaTurni: false, oreTurniFuori: 0 })).toBeCloseTo(30 / 7);
  });
  it('settimana intera: la quota salvata, mai toccata', () => {
    expect(quotaSettimanaDelMese({ ...base, giorniNelMese: 7, salvata: 28, altroMeseHaTurni: true, oreTurniFuori: 5 })).toBe(28);
  });
  it('mai sotto zero', () => {
    expect(quotaSettimanaDelMese({ ...base, salvata: 25, altroMeseHaTurni: true, oreTurniFuori: 32 })).toBe(0);
  });
});

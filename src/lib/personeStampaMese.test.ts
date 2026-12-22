import { describe, expect, it } from 'vitest';
import { personeDelFoglio } from './personeStampaMese';

type Args = Parameters<typeof personeDelFoglio>;
const scheda = (id: string, extra: object = {}) => ({
  id, nome: 'Anna', cognome: id, outlet_id: 'N', contratto_tipo: 'indeterminato', ore_settimanali: 30, is_active: true,
  data_assunzione: '2025-01-01', data_cessazione: null, scadenza_td: null, ...extra,
}) as unknown as Args[0][number];
const settimana = (dal: number) => Array.from({ length: 7 }, (_, i) => `2026-12-${String(dal + i).padStart(2, '0')}`);
const schede = [scheda('Verdi'), scheda('Nuova', { data_assunzione: '2026-12-16' }), scheda('Uscita', { data_cessazione: '2026-12-09' }), scheda('Altrove', { outlet_id: 'M' })];
const nomi = (date: string[], turni: string[] = []) => personeDelFoglio(schede, [], 'N', date, (id, d) => turni.includes(`${id} ${d}`)).map((p) => p.scheda.id);

describe('le persone di ogni foglio del PDF del mese (Patrizio, 22/12/2026)', () => {
  it('chi e\' assunta a meta\' mese c\'e\' dalla sua settimana, chi esce sparisce dopo', () => {
    expect(nomi(settimana(7))).toEqual(['Uscita', 'Verdi']);
    expect(nomi(settimana(14))).toEqual(['Nuova', 'Verdi']);
    expect(nomi(settimana(21))).toEqual(['Nuova', 'Verdi']);
  });
  it('i giorni prima dell\'assunzione hanno il motivo, non il riposo', () => {
    const nuova = personeDelFoglio(schede, [], 'N', settimana(14), () => false)[0];
    expect(nuova.assenze).toEqual({ '2026-12-14': 'non ancora assunta', '2026-12-15': 'non ancora assunta' });
    expect(nuova.ore).toBe(30);
  });
  it('chi ha un turno salvato qui resta sul foglio anche se e\' di un altro negozio', () => {
    const f = personeDelFoglio(schede, [], 'N', settimana(21), (id, d) => id === 'Altrove' && d === '2026-12-22');
    expect(f.map((p) => p.scheda.id)).toEqual(['Altrove', 'Nuova', 'Verdi']);
    expect(f[0].assenze['2026-12-22']).toBeUndefined();
    expect(f[0].assenze['2026-12-23']).toBe('in un altro negozio');
  });
});

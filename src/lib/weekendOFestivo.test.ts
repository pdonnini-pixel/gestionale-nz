import { describe, it, expect } from 'vitest';
import { weekendOFestivo } from './ottimizzaTurni';

describe('weekend e festivi: lavorano tutti (01/12/2026)', () => {
  it("l'Immacolata vale come un sabato, il giorno dopo no", () => {
    expect(weekendOFestivo('2026-12-08')).toBe(true); // martedì, Immacolata
    expect(weekendOFestivo('2026-12-09')).toBe(false);
    expect(weekendOFestivo('2026-12-05')).toBe(true); // sabato
    expect(weekendOFestivo('2026-12-06')).toBe(true); // domenica
    expect(weekendOFestivo('2026-12-25')).toBe(true); // Natale, venerdì
  });
});

import { describe, expect, it } from 'vitest';
import { nomeAziendaPulito, pivaPulita, stessaAzienda } from './stessaAzienda';

describe('stessaAzienda', () => {
  it('riconosce i nomi veri di NZ e Zago', () => {
    expect(stessaAzienda('NEW ZAGO SRL', 'New Zago')).toBe(true);
    expect(stessaAzienda('ZAGO SRL', 'Zago S.R.L.')).toBe(true);
  });
  it('New Zago non è Zago', () => {
    expect(stessaAzienda('ZAGO SRL', 'New Zago')).toBe(false);
    expect(stessaAzienda('NEW ZAGO SRL', 'Zago S.R.L.')).toBe(false);
  });
  it('nome mancante: non si sa', () => {
    expect(stessaAzienda(null, 'New Zago')).toBeNull();
    expect(nomeAziendaPulito('Zago S.R.L.')).toBe('ZAGO');
  });
  it('P.IVA con o senza IT', () => {
    expect(pivaPulita('IT 07362100484')).toBe('07362100484');
  });
});

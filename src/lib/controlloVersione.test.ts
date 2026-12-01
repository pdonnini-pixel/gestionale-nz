import { describe, it, expect } from 'vitest';
import { commitDaHtml, controlloScaduto, eVersioneNuova, CONTROLLO_VALIDO_MS } from './controlloVersione';

describe('controllo della versione (01/12/2026)', () => {
  it('legge il commit dal meta di index.html, con attributi in qualsiasi ordine', () => {
    expect(commitDaHtml('<head><meta name="app-commit" content="4eb7539"></head>')).toBe('4eb7539');
    expect(commitDaHtml("<meta content='abc' name='app-commit' />")).toBe('abc');
    expect(commitDaHtml('<meta name="description" content="x">')).toBeNull();
    expect(commitDaHtml('<meta name="app-commit" content="">')).toBeNull();
  });
  it('versione nuova solo con due commit veri e diversi', () => {
    expect(eVersioneNuova('aaa', 'bbb')).toBe(true);
    expect(eVersioneNuova('aaa', 'aaa')).toBe(false);
    expect(eVersioneNuova('dev', 'bbb')).toBe(false);
    expect(eVersioneNuova('aaa', null)).toBe(false);
    expect(eVersioneNuova(null, 'bbb')).toBe(false);
  });
  it('il controllo scade dopo CONTROLLO_VALIDO_MS', () => {
    expect(controlloScaduto(null, 1000)).toBe(true);
    expect(controlloScaduto(1000, 1000 + CONTROLLO_VALIDO_MS)).toBe(false);
    expect(controlloScaduto(1000, 1001 + CONTROLLO_VALIDO_MS)).toBe(true);
  });
});

import { describe, it, expect } from 'vitest';
import { parseElenco, confrontaElenco, badgeScadenza, outletDaFiliale, dataDalNomeFile, proteggiCambiamentiOperatore, valoriDaAggiornare, type DipendenteConfronto } from './elencoDipendenti';

const HEADER = ['Mtr', 'Cognome', 'Nome', 'Codice fiscale', 'Data\nassunzione', 'Qualifica', 'Livello', 'Natura rapporto', '%\npart time', 'Filiale', 'Scadenza\nTD', 'Durata\nin mesi', 'Proroghe', 'Proroghe\ndisponibili', 'Mesi disponibili\nsenza causale', 'Mesi disponibili\ncon causale', 'Stato'];

const matrix = [
  HEADER,
  [1, 'GALLO', 'MASSIMO', 'GLLMSM72S12D612X', null, null, null, null, null, 'LOC PIAN DI RONA - REGGELLO'],
  [6, 'ROSSI', 'ANNA', 'RSSNNA00A41D612X', new Date(2024, 6, 4), 'Impiegato', '4 Livello', 'Tempo indeterminato', 0.875, 'VALDICHIANA VILLAGE'],
  [43, 'BIANCHI', 'SARA', 'BNCSRA78E47E463C', new Date(2025, 6, 8), 'Impiegato', '4 Livello', 'Tempo determinato', 0.75, 'BRUGNATO', new Date(2027, 0, 31), 18.83, 3, 1, 0, 5.17, 'Prorogabile/Riassumibile'],
  [105, 'VERDI', 'LUCA', 'VRDLCU05T16D612I', new Date(2026, 9, 1), 'Operaio', '4 Livello', 'Tempo determinato', 0.6, 'LOC PIAN DI RONA - REGGELLO', new Date(2026, 11, 31), 3, 0, 4, 9, 21, 'Prorogabile/Riassumibile'],
  [102, 'NUOVA', 'GIORGIA', 'NVOGRG00B44B157A', new Date(2026, 8, 14), 'Impiegato', '4 Livello', 'Tempo determinato', 0.5, 'FRANCIACORTA VILLAGE', new Date(2026, 11, 13), 3, 0, 4, 9, 21, 'Prorogabile/Riassumibile'],
];

const dip = (p: Partial<DipendenteConfronto>): DipendenteConfronto => ({
  id: p.id || 'x', matricola: null, cognome: null, nome: null, codice_fiscale: null, data_assunzione: null, qualifica: null, livello: null,
  contratto_tipo: null, part_time_pct: null, filiale: null, scadenza_td: null, durata_mesi: null, proroghe: null, proroghe_disponibili: null,
  mesi_disp_senza_causale: null, mesi_disp_con_causale: null, stato_td: null, is_active: true, ...p,
});

describe('parseElenco', () => {
  it('legge intestazioni con a capo, matricola a 7 cifre, part time e date', () => {
    const { righe, errore } = parseElenco(matrix);
    expect(errore).toBeNull();
    expect(righe).toHaveLength(5);
    const rossi = righe.find((r) => r.cognome === 'ROSSI')!;
    expect(rossi.matricola).toBe('0000006');
    expect(rossi.partTimePct).toBe(87.5);
    expect(rossi.tipo).toBe('indeterminato');
    expect(rossi.scadenza).toBeNull();
    const bianchi = righe.find((r) => r.cognome === 'BIANCHI')!;
    expect(bianchi.scadenza).toBe('2027-01-31');
    expect(bianchi.durataMesi).toBe(18.83);
  });
  it('full time = null', () => {
    const { righe } = parseElenco([HEADER, [3, 'A', 'B', 'AAAAAA00A00A000A', new Date(2024, 5, 10), 'Impiegato', '2 Livello', 'Tempo indeterminato', 1, 'X']]);
    expect(righe[0].partTimePct).toBeNull();
  });
  it('file sbagliato: errore leggibile', () => {
    expect(parseElenco([['a', 'b']]).errore).toMatch(/intestazione/);
  });
});

describe('confrontaElenco', () => {
  const { righe } = parseElenco(matrix);
  const db = [
    dip({ id: 'g', matricola: '0000001', codice_fiscale: 'GLLMSM72S12D612X', contratto_tipo: 'amministratore' }),
    dip({ id: 'r', matricola: '0000006', codice_fiscale: 'RSSNNA00A41D612X', data_assunzione: '2024-07-04', qualifica: 'Impiegato', livello: '4 Livello', contratto_tipo: 'indeterminato', part_time_pct: null, filiale: 'VALDICHIANA VILLAGE' }),
    dip({ id: 'b', matricola: '0000043', codice_fiscale: null, data_assunzione: '2025-07-08', qualifica: 'Impiegato', livello: '4 Livello', contratto_tipo: 'determinato', part_time_pct: '75', filiale: 'BRUGNATO', scadenza_td: '2027-01-31', durata_mesi: '18.8', proroghe: 2, proroghe_disponibili: 2, mesi_disp_senza_causale: '0', mesi_disp_con_causale: '5.2', stato_td: 'Prorogabile/Riassumibile' }),
    dip({ id: 'v', matricola: '0000090', codice_fiscale: 'VRDLCU05T16D612I', data_assunzione: '2026-06-15', contratto_tipo: 'a_chiamata' }),
    dip({ id: 'm', matricola: '0000058', codice_fiscale: 'MLEFNC99B44C858X', contratto_tipo: 'determinato', scadenza_td: '2026-09-05' }),
  ];
  const esito = confrontaElenco(righe, db);
  it('aggiorna il part time e i contatori, aggancia per matricola chi non ha codice fiscale', () => {
    const rossi = esito.aggiornati.find((a) => a.dip.id === 'r')!;
    expect(rossi.differenze.map((d) => d.campo)).toEqual(['part_time_pct']);
    const bianchi = esito.aggiornati.find((a) => a.dip.id === 'b')!;
    expect(bianchi.differenze.map((d) => d.campo)).toEqual(['codice_fiscale', 'durata_mesi', 'proroghe', 'proroghe_disponibili', 'mesi_disp_con_causale']);
  });
  it('matricola nuova con assunzione successiva = nuovo rapporto', () => {
    expect(esito.nuoviRapporti.map((n) => n.dip.id)).toEqual(['v']);
  });
  it('nuovi, mancanti e amministratore', () => {
    expect(esito.nuovi.map((n) => n.cognome)).toEqual(['NUOVA']);
    expect(esito.mancanti.map((m) => m.id)).toEqual(['m']);
    expect(esito.invariati).toBe(1); // l'amministratore, senza dati da allineare
  });
});

describe('proteggiCambiamentiOperatore (497)', () => {
  const { righe } = parseElenco(matrix);
  const db = [
    dip({ id: 'r', matricola: '0000006', codice_fiscale: 'RSSNNA00A41D612X', data_assunzione: '2024-07-04', qualifica: 'Impiegato', livello: '4 Livello', contratto_tipo: 'indeterminato', part_time_pct: '75', filiale: 'VALDICHIANA VILLAGE' }),
  ];
  const grezzo = confrontaElenco(righe, db);
  const cambio = [{ employee_id: 'r', tipo: 'cambio_orario', ore_settimanali: 30, created_at: '2026-11-30T15:40:21Z' }];
  it('un elenco più vecchio del cambio d’orario non rimette le ore di prima', () => {
    const e = proteggiCambiamentiOperatore(grezzo, cambio, '2026-11-01');
    expect(e.aggiornati.find((a) => a.dip.id === 'r')).toBeUndefined();
    expect(e.protetti?.map((p) => p.dip.id)).toEqual(['r']);
    expect(e.invariati).toBe(grezzo.invariati + 1);
  });
  it('un elenco dello stesso giorno del cambio non lo tocca', () => {
    expect(proteggiCambiamentiOperatore(grezzo, cambio, '2026-11-30').protetti).toHaveLength(1);
  });
  it('un elenco più recente vale: è il nuovo contratto dello studio', () => {
    const e = proteggiCambiamentiOperatore(grezzo, cambio, '2026-12-05');
    expect(e.aggiornati.find((a) => a.dip.id === 'r')?.differenze.map((d) => d.campo)).toEqual(['part_time_pct']);
  });
  it('una proroga che cambia il contratto protegge anche il contratto', () => {
    const g = confrontaElenco(righe, [{ ...db[0], contratto_tipo: 'determinato', part_time_pct: null }]);
    const e = proteggiCambiamentiOperatore(g, [{ employee_id: 'r', tipo: 'proroga', contratto_tipo: 'determinato', created_at: '2026-11-30T10:00:00Z' }], '2026-11-01');
    expect(e.protetti?.[0].differenze.map((d) => d.campo)).toContain('contratto_tipo');
  });
  it('i campi protetti non si scrivono', () => {
    const v = valoriDaAggiornare(righe[1], ['part_time_pct', 'ore_settimanali']);
    expect('part_time_pct' in v).toBe(false);
    expect('ore_settimanali' in v).toBe(false);
    expect(v.livello).toBe('4 Livello');
  });
});

describe('badgeScadenza', () => {
  const sett = ['2026-09-01', '2026-09-30'] as const;
  it('scaduto se la scadenza è già passata', () => {
    expect(badgeScadenza('2026-09-05', 'determinato', ...sett, '2026-10-01')).toEqual({ testo: 'scaduto il 05/09/2026', tono: 'rosso' });
  });
  it('in scadenza nel mese se non ancora passata', () => {
    expect(badgeScadenza('2026-09-23', 'determinato', ...sett, '2026-09-10')).toEqual({ testo: 'scade il 23/09/2026', tono: 'ambra' });
  });
  it('niente badge per scadenze oltre il mese o per gli indeterminati', () => {
    expect(badgeScadenza('2027-01-31', 'determinato', ...sett, '2026-10-01')).toBeNull();
    expect(badgeScadenza('2026-09-05', 'indeterminato', ...sett, '2026-10-01')).toBeNull();
  });
});

describe('outletDaFiliale e data dal nome', () => {
  const outlets = [{ id: '1', name: 'FRANCIACORTA' }, { id: '2', name: 'SEDE / MAGAZZINO', payroll_filiali: ['PIAN DI RONA'] }];
  it('riconosce la sede dalle filiali paghe e gli outlet dal nome', () => {
    expect(outletDaFiliale('LOC PIAN DI RONA - REGGELLO', outlets)?.id).toBe('2');
    expect(outletDaFiliale('FRANCIACORTA VILLAGE', outlets)?.id).toBe('1');
    expect(outletDaFiliale('MILANO', outlets)).toBeNull();
  });
  it('data del file', () => {
    expect(dataDalNomeFile('Elenco_dipendenti_01_10_2026.xlsx')).toBe('2026-10-01');
  });
});

describe('elenco del 17/12/2026: tempo pieno a 0, contratto intermittente, amministratore, filiale di Roma', () => {
  const m = [
    HEADER,
    [1, 'GALLO', 'MASSIMO', 'GLLMSM72S12D612X', new Date(2024, 5, 8), null, null, 'Amministratore', 0, 'LOC PIAN DI RONA - REGGELLO'],
    [28, 'PIENA', 'ELISA', 'PNILSE97H41D612N', new Date(2025, 4, 6), 'Impiegato', '2 Livello', 'Tempo indeterminato', 0, 'BARBERINO OUTLET'],
    [123, 'CHIAMATA', 'VANESSA', 'CHMVNS90A41H501X', new Date(2026, 11, 16), 'Impiegato', '4 Livello', 'Intermittente senza obbligo disponib.', 0, 'ROMA OUTLET VILLAGE', new Date(2026, 11, 16)],
  ];
  const { righe } = parseElenco(m);
  const riga = (c: string) => righe.find((r) => r.cognome === c)!;

  it('lo 0 nella colonna del part time è il tempo pieno: 40 ore, non 0', () => {
    expect(riga('PIENA').partTimePct).toBeNull();
    expect(valoriDaAggiornare(riga('PIENA')).ore_settimanali).toBe(40);
    expect(confrontaElenco([riga('PIENA')], [dip({ id: 'p', codice_fiscale: 'PNILSE97H41D612N', matricola: '0000028', data_assunzione: '2025-05-06', qualifica: 'Impiegato', livello: '2 Livello', contratto_tipo: 'indeterminato', filiale: 'BARBERINO OUTLET' })]).invariati).toBe(1);
  });

  it('l\'intermittente è il contratto a chiamata, senza part time né ore', () => {
    const r = riga('CHIAMATA');
    expect(r.tipo).toBe('a_chiamata');
    expect(r.partTimePct).toBeNull();
    expect(r.scadenza).toBeNull();
    expect(valoriDaAggiornare(r).ore_settimanali).toBeNull();
  });

  it('l\'amministratore non si allinea e non risulta fra i mancanti', () => {
    expect(riga('GALLO').tipo).toBe('amministratore');
    const e = confrontaElenco([riga('GALLO')], [dip({ id: 'g', codice_fiscale: 'GLLMSM72S12D612X', contratto_tipo: 'amministratore', qualifica: 'Amministratore' })]);
    expect(e.aggiornati).toHaveLength(0);
    expect(e.nuovi).toHaveLength(0);
    expect(e.mancanti).toHaveLength(0);
  });

  it('ROMA OUTLET VILLAGE va a ROMA SORATTE; una parola in comune con più negozi non decide', () => {
    const negozi = [{ id: 'r', name: 'ROMA SORATTE' }, { id: 'b', name: 'BARBERINO' }, { id: 's', name: 'SEDE / MAGAZZINO', payroll_filiali: ['PIAN DI RONA'] }];
    expect(outletDaFiliale('ROMA OUTLET VILLAGE', negozi)?.id).toBe('r');
    expect(outletDaFiliale('BARBERINO OUTLET', negozi)?.id).toBe('b');
    expect(outletDaFiliale('LOC PIAN DI RONA - REGGELLO', negozi)?.id).toBe('s');
    expect(outletDaFiliale('ROMA EST', [...negozi, { id: 'r2', name: 'ROMA EST' }])?.id).toBe('r2');
    expect(outletDaFiliale('ROMA CENTRO', [...negozi, { id: 'r3', name: 'ROMA TIBURTINA' }])).toBeNull();
    expect(outletDaFiliale('OUTLET VILLAGE', negozi)).toBeNull();
  });
});

import { describe, it, expect } from 'vitest';
import { REGOLE_DEFAULT, oreDaLavorare, type GiornoPiano } from './turni';
import {
  avvisiDelGiro, avvisiFerie, avvisiSaldo, conModifiche, contestoConProposte, costruisciContesto, oreProposte, propostaInParole, senzaTurniInFerie, differenze, inOrdine, livelloDi, oreDisponibiliSettimana,
  oreMancantiSettimana, oreSettimanaIntera, pausaDelTurno, straordinarioAMezzore, personeMancanti, sottoModaDelGiorno, versoTurno, type ContestoGiro, type TurnoGiro,
} from './giroTurni';

// Il giro del piano turni (03/12/2026): il contesto fotografato all'invio deve bastare alla pagina
// del negozio per calcolare gli avvisi, e la copia della referente si confronta giorno per giorno.

const R = { ...REGOLE_DEFAULT, pausaMinuti: 30, pausaLungaMinuti: 30 };
const giorno = (data: string, extra: Partial<GiornoPiano> = {}): GiornoPiano => ({
  data, giorno: 1, chiuso: false, apre: 600, chiude: 1200, fabbisogno: new Array(20).fill(1), nota: null, speciale: false, ...extra,
});
const t = (employee_id: string, data: string, inizio: string, fine: string, pausa_minuti = 0): TurnoGiro => ({ employee_id, data, inizio, fine, pausa_minuti });

// dicembre 2026: martedì 1 - giovedì 31; la settimana dal 30/11 ha il lunedì a novembre
const DICEMBRE = Array.from({ length: 31 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`);

function contesto(extra: Partial<ContestoGiro> = {}): ContestoGiro {
  return costruisciContesto({
    mese: '2026-12',
    dateMese: DICEMBRE,
    giorniBase: DICEMBRE.map((d) => giorno(d)),
    atteso: new Map(),
    extra: new Map(),
    regole: R,
    persone: [
      { id: 'anna', nome: 'Anna', oreSett: 40, nonDisponibile: new Set(['2026-12-10']), ferieOre: new Map([['2026-12-10', 6.67]]), trasfOre: new Map() },
      { id: 'bea', nome: 'Bea', oreSett: 24, nonDisponibile: new Set(), ferieOre: new Map(), trasfOre: new Map() },
    ],
    oreFuoriMese: new Map([['anna', new Map([['2026-11-30', 8]])]]),
    guida: { responsabile: 'anna', vice: 'bea' },
    giornoLibero: new Map(),
    lunediPrima: [],
    fonte: 'fasce',
    ...extra,
  } as Parameters<typeof costruisciContesto>[0]) as ContestoGiro;
}

describe('il contesto del giro', () => {
  it('sta tutto in JSON e tiene solo i giorni del mese', () => {
    const ctx = contesto();
    const copia = JSON.parse(JSON.stringify(ctx)) as ContestoGiro;
    expect(copia).toEqual(ctx);
    expect(ctx.giorni.map((g) => g.data)).toEqual(DICEMBRE);
    expect(ctx.persone[0].nonDisponibile).toEqual(['2026-12-10']);
    expect(ctx.persone[0].oreFuori).toEqual({ '2026-11-30': 8 });
  });

  it('ore della settimana: contratto meno ferie e ore già fatte nei giorni dell\'altro mese', () => {
    const ctx = contesto();
    const anna = ctx.persone[0];
    expect(oreDisponibiliSettimana(anna, '2026-11-30', DICEMBRE)).toBe(32); // 40 - 8 del lunedì 30/11
    expect(oreDisponibiliSettimana(anna, '2026-12-07', DICEMBRE)).toBe(33.5); // 40 - 6,67 di ferie
  });

  it('un giorno a negozio chiuso toglie la sua quota (ore settimanali / 6), come nel piano del mese', () => {
    // Barberino, 1° gennaio 2027 chiuso (Lilian, 22/12/2026): la pagina chiedeva 35 ore invece di 29,17
    const ctx = contesto({ giorniBase: DICEMBRE.map((d) => giorno(d, d === '2026-12-25' ? { chiuso: true } : {})) } as Partial<ContestoGiro>);
    const bea = ctx.persone[1];
    expect(oreDisponibiliSettimana(bea, '2026-12-21', DICEMBRE)).toBe(24); // senza il contesto, come prima
    expect(oreDisponibiliSettimana(bea, '2026-12-21', DICEMBRE, ctx)).toBe(20); // 24 - 24/6
    expect(oreDisponibiliSettimana(bea, '2026-12-14', DICEMBRE, ctx)).toBe(24); // settimana tutta aperta
    // con 20 ore di turni la settimana di Natale e' in linea: niente «mancano»
    const turni = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'].map((d) => ({ ...versoTurno(t('bea', d, '10:00', '15:00')) }));
    expect(oreMancantiSettimana(bea, turni, '2026-12-21', DICEMBRE, ctx)).toBe(0);
    expect(oreMancantiSettimana(bea, turni, '2026-12-21', DICEMBRE)).toBe(4);
    // una ferie gia' registrata nel giorno chiuso non si toglie due volte
    const conFerie = { ...bea, ferieOre: { '2026-12-25': 4 } };
    expect(oreDisponibiliSettimana(conFerie, '2026-12-21', DICEMBRE, ctx)).toBe(20);
    // il giorno chiuso dell'altro mese nella settimana a cavallo (giro di dicembre, 1° gennaio chiuso)
    const dic = contesto({ giorniBase: [...DICEMBRE, '2027-01-01', '2027-01-02', '2027-01-03']
      .map((d) => giorno(d, d === '2027-01-01' ? { chiuso: true } : {})) } as Partial<ContestoGiro>);
    expect(dic.chiusiFuori).toEqual(['2027-01-01']);
    expect(oreDisponibiliSettimana(dic.persone[1], '2026-12-28', DICEMBRE, dic)).toBe(20); // 24 - 24/6
    // in Sede vale la regola sua (festeOre, /5), non questa
    expect(oreDisponibiliSettimana(bea, '2026-12-21', DICEMBRE, { ...ctx, regole: { ...ctx.regole, ufficio: true } })).toBe(24);
  });
});

describe('le ore della settimana intera (22/12/2026, stessi numeri della pagina dell\'HR)', () => {
  it('settimana di Capodanno a Barberino: ore dell\'altro mese, festivo gia\' pagato e straordinario', () => {
    // Clementi, 35 ore: 13,5 a dicembre, 16 a gennaio, il 1° gennaio chiuso
    const GENNAIO = Array.from({ length: 31 }, (_, i) => `2027-01-${String(i + 1).padStart(2, '0')}`);
    const ctx = costruisciContesto({
      mese: '2027-01', dateMese: GENNAIO,
      giorniBase: ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', ...GENNAIO].map((d) => giorno(d, d === '2027-01-01' ? { chiuso: true } : {})),
      atteso: new Map(), extra: new Map(), regole: R,
      persone: [{ id: 'cla', nome: 'Clementi', oreSett: 35, nonDisponibile: new Set(['2027-01-01']), ferieOre: new Map(), trasfOre: new Map() }],
      oreFuoriMese: new Map([['cla', new Map([['2026-12-28', 8], ['2026-12-30', 5.5]])]]),
      guida: { responsabile: 'cla', vice: null }, giornoLibero: new Map(), lunediPrima: [], fonte: 'fasce',
      turniFuori: [
        { employee_id: 'cla', data: '2026-12-28', inizio: '10:00:00', fine: '18:30:00', pausa_minuti: 30 },
        { employee_id: 'altra', data: '2026-12-29', inizio: '10:00:00', fine: '18:30:00', pausa_minuti: 30 },
        { employee_id: 'cla', data: '2027-01-02', inizio: '11:00:00', fine: '20:00:00', pausa_minuti: 30 },
      ],
    });
    // solo i turni dell'altro mese, solo delle persone del giro, con gli orari corti
    expect(ctx.turniFuori).toEqual([{ employee_id: 'cla', data: '2026-12-28', inizio: '10:00', fine: '18:30', pausa_minuti: 30 }]);
    const turni = [t('cla', '2027-01-02', '11:00', '20:00', 30), t('cla', '2027-01-03', '11:00', '19:00', 30)];
    const ore = oreSettimanaIntera(ctx, turni, '2026-12-28', 'cla');
    expect(ore.fatte).toBe(29.5);
    expect(ore.fuori).toBe(13.5);
    expect(ore.contratto).toBe(35);
    expect(ore.chiuse).toBeCloseTo(5.5, 5);
    expect(ore.dovute).toBe(29.5); // 29 h 10' alla mezz'ora superiore: in linea, nessun minuto «in più»
    // il computer del negozio senza PIN ha solo id e nome: nessun errore, niente ore
    const ridotto = { ...ctx, persone: ctx.persone.map((p) => ({ id: p.id, nome: p.nome })) } as unknown as ContestoGiro;
    expect(oreSettimanaIntera(ridotto, turni, '2026-12-28', 'cla')).toEqual({ fatte: 16, fuori: 0, assenze: 0, dovute: 0, chiuse: 0, arrotondamento: 0, fuoriServizio: 0, contratto: null });
    // una ferie il 31/12 (altro mese) entra nel totale e nelle ore dovute, come nella pagina dell'HR
    const conFerie = { ...ctx, persone: ctx.persone.map((p) => ({ ...p, ferieOre: { '2026-12-31': 5 } })) };
    const f = oreSettimanaIntera(conFerie, turni, '2026-12-28', 'cla');
    expect(f.fatte).toBe(34.5);
    expect(f.assenze).toBe(5);
    expect(f.dovute).toBe(29.5);
  });
});

describe('settimana con un festivo chiuso: ore dovute alla mezz\'ora superiore (Patrizio, 22/12/2026)', () => {
  // Barberino, 28/12-3/1, 1° gennaio chiuso: [contratto, ore in turno, dovute, straordinario]
  it.each([
    ['Clementi', 35, 29.5, 29.5, 0],
    ['Manescalchi', 40, 39, 33.5, 5.5],
    ['Pampaloni', 20, 23, 17, 6],
    ['Suzzi', 35, 30, 29.5, 0.5],
  ])('%s: nessun minuto avanza e lo straordinario resta quello di prima', (_nome, contratto, fatte, dovute, straord) => {
    const esatte = contratto * 5 / 6;
    expect(oreDaLavorare(esatte)).toBe(dovute);
    expect(straordinarioAMezzore(fatte - dovute)).toBe(straord);
    expect(straordinarioAMezzore(fatte - esatte)).toBe(straord);
    expect(fatte - straord - dovute).toBe(0);
  });
  it('gia\' sulla mezz\'ora non cambia, e la Sede resta esatta', () => {
    expect(oreDaLavorare(36 * 5 / 6)).toBe(30);
    expect(oreDaLavorare(28 * 4 / 6)).toBe(19); // 18 h 40', due giorni chiusi
    expect(oreDaLavorare(0)).toBe(0);
    expect(oreDaLavorare(22.4, { ufficio: true })).toBe(22.4);
  });
});

describe('il sotto MODA della referente: solo persone intere (22/12/2026)', () => {
  it('le frazioni non si segnalano, una persona o piu\' si', () => {
    // 10-20, un turno 10-20; MODA chiede 1,3 persone tutto il giorno e 2,2 dalle 17 alle 18
    const esatto = Array.from({ length: 20 }, (_, i) => (i === 14 || i === 15 ? 2.2 : 1.3));
    const g = giorno('2026-12-05', { fabbisogno: esatto.map((x) => Math.round(x)), esatto });
    const turni = [versoTurno(t('anna', '2026-12-05', '10:00', '20:00'))];
    expect(personeMancanti(g, turni)).toEqual({ quanto: 'manca 1 persona', fasce: ['17-18'] });
    // con 3,1 persone chieste dalle 17 alle 18 ne mancano 2
    const g2 = giorno('2026-12-05', { esatto: esatto.map((x) => (x > 2 ? 3.1 : x)), fabbisogno: esatto.map((x) => (x > 2 ? 3 : 1)) });
    expect(personeMancanti(g2, turni)).toEqual({ quanto: 'mancano fino a 2 persone', fasce: ['17-18'] });
    // nel giro della referente solo l'ora dove manca una persona; per l'HR anche le frazioni
    const ctx = contesto({ giorni: [g] } as Partial<ContestoGiro>);
    const conInteri = { ...ctx, giorni: [g] };
    const ref = avvisiDelGiro(conInteri, [t('anna', '2026-12-05', '10:00', '20:00')], { sottoModaPersoneIntere: true }).filter((a) => a.regola === 'sotto_moda');
    expect(ref.map((a) => a.testo)).toEqual(['sabato 5: sotto MODA, manca 1 persona 17-18']);
    const hr = avvisiDelGiro(conInteri, [t('anna', '2026-12-05', '10:00', '20:00')]).filter((a) => a.regola === 'sotto_moda');
    expect(hr[0].testo).toContain('10-20');
    // solo frazioni: alla referente niente
    const g3 = giorno('2026-12-05', { esatto: new Array(20).fill(1.3), fabbisogno: new Array(20).fill(1) });
    expect(avvisiDelGiro({ ...ctx, giorni: [g3] }, [t('anna', '2026-12-05', '10:00', '20:00')], { sottoModaPersoneIntere: true }).some((a) => a.regola === 'sotto_moda')).toBe(false);
  });
});

describe('lo straordinario a mezz\'ore (22/12/2026)', () => {
  it('per difetto, come quello salvato sui turni', () => {
    expect(straordinarioAMezzore(5 + 2 / 3)).toBe(5.5); // Manescalchi, 5 h 40'
    expect(straordinarioAMezzore(6 + 1 / 3)).toBe(6); // Pampaloni, 6 h 20'
    expect(straordinarioAMezzore(5 / 6)).toBe(0.5); // Suzzi, 50'
    expect(straordinarioAMezzore(1 / 3)).toBe(0); // Clementi, 20': restano «in più»
    expect(straordinarioAMezzore(1.5)).toBe(1.5);
    expect(straordinarioAMezzore(-2)).toBe(0);
  });
});

describe('gli avvisi del giro', () => {
  it('negozio senza nessuno, una persona sola e straordinario', () => {
    const ctx = contesto();
    const turni = [
      t('anna', '2026-12-01', '10:00', '16:00'),
      t('anna', '2026-12-02', '10:00', '18:30', 30), t('bea', '2026-12-02', '11:30', '20:00', 30),
      t('anna', '2026-12-03', '10:00', '18:30', 30), t('bea', '2026-12-03', '11:30', '20:00', 30),
      t('anna', '2026-12-04', '10:00', '18:30', 30), t('bea', '2026-12-04', '11:30', '20:00', 30),
      t('anna', '2026-12-05', '10:00', '18:30', 30), t('bea', '2026-12-05', '11:30', '20:00', 30),
    ];
    const avvisi = avvisiDelGiro(ctx, turni);
    expect(avvisi.some((a) => a.regola === 'scoperto' && a.data === '2026-12-01' && a.testo.includes('16:00-20:00'))).toBe(true);
    expect(avvisi.some((a) => a.regola === 'una_sola' && a.data === '2026-12-01')).toBe(true);
    // Anna: 6 + 4 x 8 = 38 ore su 32 disponibili
    expect(avvisi.some((a) => a.regola === 'straordinario' && a.employeeId === 'anna' && a.testo.includes('6 h'))).toBe(true);
    // Bea: 4 x 8 = 32 su 24
    expect(avvisi.some((a) => a.regola === 'straordinario' && a.employeeId === 'bea')).toBe(true);
  });

  it('le ferie approvate durante il giro', () => {
    const ctx = contesto();
    const turni = [t('bea', '2026-12-09', '10:00', '16:00')];
    const a = avvisiFerie(ctx, turni, [{ employee_id: 'bea', data: '2026-12-09', tipo: 'giornata', ore: 4 }], [t('anna', '2026-12-10', '10:00', '18:30', 30)]);
    expect(a.map((x) => x.employeeId)).toEqual(['anna', 'bea']);
    expect(a[0].testo).toContain('tolto');
    expect(a[1].testo).toContain('in ferie ma ha un turno');
  });
});

describe('ore, MODA e riposo preferito (Patrizio, 04/12/2026)', () => {
  it('sotto MODA come lo scrive il piano dell\'HR: ore, persone e orari', () => {
    const g = giorno('2026-12-01', { fabbisogno: [...new Array(4).fill(2), ...new Array(16).fill(1)] });
    const sm = sottoModaDelGiorno(g, [versoTurno(t('anna', '2026-12-01', '10:00', '20:00'))]);
    expect(sm.ore).toBe(2);
    expect(sm.fasce).toEqual(['10-12']);
    expect(sm.quanto).toBe('fino a 1 persona in più');
  });

  it('un 40 ore non chiude a 39 e mezza', () => {
    const ctx = contesto();
    const bea = ctx.persone[1];
    // settimana 7-13/12: 3 turni da 8 ore = 24, poi uno da 7,5
    const piena = ['08', '09', '11'].map((d) => versoTurno(t('bea', `2026-12-${d}`, '10:00', '18:30', 30)));
    expect(oreMancantiSettimana(bea, piena, '2026-12-07', DICEMBRE)).toBe(0);
    const corta = [...piena.slice(0, 2), versoTurno(t('bea', '2026-12-11', '10:00', '18:00', 30))];
    expect(oreMancantiSettimana(bea, corta, '2026-12-07', DICEMBRE)).toBe(0.5);
    const avvisi = avvisiDelGiro(ctx, corta.map((x) => ({ employee_id: x.employeeId, data: x.data, inizio: x.inizio, fine: x.fine, pausa_minuti: x.pausaMinuti })));
    const ore = avvisi.find((a) => a.regola === 'ore_contratto' && a.employeeId === 'bea');
    expect(ore?.testo).toContain("mancano 30'");
    expect(livelloDi(ore!)).toBe('grave');
    expect(inOrdine(avvisi)[0].regola).not.toBe('giorno_libero');
  });

  it('pezzo di settimana con l\'altro mese non ancora pianificato: niente avviso', () => {
    const ctx = contesto();
    // Bea non ha ore il lunedì 30/11 (altro mese): il resto della settimana resta a novembre
    expect(oreMancantiSettimana(ctx.persone[1], [], '2026-11-30', DICEMBRE)).toBe(0);
  });

  it('riposo preferito: facoltativo se la persona ha già un altro riposo nella settimana', () => {
    const ctx = contesto({ riposi: { preferiti: new Map([['bea', [2]]]), mai: new Map() } } as unknown as Partial<ContestoGiro>);
    const turni = ['08', '09', '10', '11'].map((d) => t('bea', `2026-12-${d}`, '10:00', '18:30', 30))
      .concat(['07', '08', '09', '10', '11'].map((d) => t('anna', `2026-12-${d}`, '10:00', '18:30', 30)));
    const pref = avvisiDelGiro(ctx, turni).find((a) => a.regola === 'giorno_libero' && a.employeeId === 'bea');
    expect(pref?.testo).toContain('riposo preferito');
    expect(livelloDi(pref!)).toBe('facoltativo');
  });
});

describe('le modifiche della referente', () => {
  const azienda = [t('anna', '2026-12-01', '10:00', '18:30', 30), t('bea', '2026-12-01', '11:30', '20:00', 30), t('bea', '2026-12-02', '10:00', '16:00')];

  it('una per giorno e persona: cambio, riposo e turno nuovo', () => {
    const copia = [t('anna', '2026-12-01', '10:00', '18:30', 30), t('bea', '2026-12-01', '12:00', '20:00', 30), t('anna', '2026-12-02', '10:00', '16:00')];
    const d = differenze(azienda, copia);
    expect(d.map((x) => [x.employee_id, x.data, x.prima?.inizio ?? null, x.dopo?.inizio ?? null])).toEqual([
      ['bea', '2026-12-01', '11:30', '12:00'],
      ['anna', '2026-12-02', null, '10:00'],
      ['bea', '2026-12-02', '10:00', null],
    ]);
  });

  it('nessuna differenza se la copia è uguale, anche con gli orari scritti con i secondi', () => {
    expect(differenze(azienda, azienda.map((x) => ({ ...x, inizio: `${x.inizio}:00`, fine: `${x.fine}:00` })))).toEqual([]);
  });

  it('come diventa il piano con le modifiche approvate', () => {
    const r = conModifiche(azienda, [
      { employee_id: 'bea', data: '2026-12-02', dopo: null },
      { employee_id: 'anna', data: '2026-12-02', dopo: { inizio: '10:00', fine: '16:00', pausa_minuti: 0 } },
    ]);
    expect(r.filter((x) => x.data === '2026-12-02').map((x) => x.employee_id)).toEqual(['anna']);
    expect(r).toHaveLength(3);
  });

  it('la pausa del turno scritto a mano segue le regole del negozio', () => {
    expect(pausaDelTurno('10:00', '16:00', R)).toBe(0);
    expect(pausaDelTurno('10:00', '18:30', R)).toBe(30);
  });
});

// Ferie e permessi proposti dalla referente (21/12/2026, migration 600)
describe('le proposte di ferie e permessi della referente', () => {
  it('il permesso toglie le sue ore dal contratto della settimana, la giornata rende la persona non disponibile', () => {
    const ctx = contestoConProposte(contesto(), [
      { employee_id: 'bea', data: '2026-12-15', tipo: 'ore', ore: 2 },
      { employee_id: 'bea', data: '2026-12-16', tipo: 'giornata', ore: 4 },
    ]);
    const bea = ctx.persone.find((p) => p.id === 'bea')!;
    expect(oreDisponibiliSettimana(bea, '2026-12-14', DICEMBRE)).toBe(18); // 24 - 2 - 4
    expect(bea.nonDisponibile).toEqual(['2026-12-16']);
    expect(bea.ferieOre).toEqual({ '2026-12-15': 2, '2026-12-16': 4 });
  });

  it('il permesso chiude le ore di contratto che mancano: niente più avviso rosso', () => {
    // Bea 24 h: tre turni da 6 ore lavorate = 18, mancano 6
    const turni = ['2026-12-15', '2026-12-16', '2026-12-17'].map((d) => t('bea', d, '10:00', '16:00'));
    const prima = avvisiDelGiro(contesto(), turni).filter((a) => a.regola === 'ore_contratto' && a.employeeId === 'bea' && a.settimana === '2026-12-14');
    expect(prima).toHaveLength(1);
    const ctx = contestoConProposte(contesto(), [{ employee_id: 'bea', data: '2026-12-18', tipo: 'ore', ore: 6 }]);
    const dopo = avvisiDelGiro(ctx, turni).filter((a) => a.regola === 'ore_contratto' && a.employeeId === 'bea' && a.settimana === '2026-12-14');
    expect(dopo).toHaveLength(0);
  });

  it('le proposte rifiutate non contano', () => {
    const ctx = contestoConProposte(contesto(), [{ employee_id: 'bea', data: '2026-12-15', tipo: 'ore', ore: 2, decisione: 'rifiutata' }]);
    expect(ctx.persone.find((p) => p.id === 'bea')!.ferieOre).toEqual({});
    expect(oreProposte([{ employee_id: 'bea', data: '2026-12-15', tipo: 'ore', ore: 2, decisione: 'rifiutata' }], 'bea')).toEqual({ ferie: 0, permessi: 0 });
  });

  it('avviso rosso se il saldo non basta, o se non è nel tabulato; niente se basta', () => {
    const ctx = contesto();
    const proposte = [{ employee_id: 'bea', data: '2026-12-15', tipo: 'ore' as const, ore: 3 }, { employee_id: 'anna', data: '2026-12-16', tipo: 'giornata' as const, ore: 6.67 }];
    const a = avvisiSaldo(ctx, proposte, [{ employee_id: 'bea', ferie: 10, permessi: 2 }]);
    expect(a.map((x) => x.employeeId).sort()).toEqual(['anna', 'bea']);
    expect(a.every((x) => livelloDi(x) === 'grave')).toBe(true);
    expect(a.find((x) => x.employeeId === 'bea')!.testo).toContain('mancano 1 h');
    expect(a.find((x) => x.employeeId === 'anna')!.testo).toContain('non è nel tabulato');
    expect(avvisiSaldo(ctx, proposte, [{ employee_id: 'bea', ferie: 0, permessi: 5 }, { employee_id: 'anna', ferie: 20, permessi: 0 }])).toEqual([]);
  });

  it('il turno di una giornata di ferie proposta non si conta; con la proposta rifiutata sì', () => {
    const turni = [t('bea', '2026-12-16', '10:00', '16:00'), t('bea', '2026-12-17', '10:00', '16:00')];
    expect(senzaTurniInFerie(turni, [{ employee_id: 'bea', data: '2026-12-16', tipo: 'giornata', ore: 4 }]).map((x) => x.data)).toEqual(['2026-12-17']);
    expect(senzaTurniInFerie(turni, [{ employee_id: 'bea', data: '2026-12-16', tipo: 'giornata', ore: 4, decisione: 'rifiutata' }])).toHaveLength(2);
    expect(senzaTurniInFerie(turni, [{ employee_id: 'bea', data: '2026-12-16', tipo: 'ore', ore: 2 }])).toHaveLength(2);
  });

  it('come si legge una proposta', () => {
    expect(propostaInParole({ tipo: 'ore', ore: 2 })).toBe('permesso 2 h');
    expect(propostaInParole({ tipo: 'giornata', ore: 4 })).toBe('ferie (4 h)');
  });
});

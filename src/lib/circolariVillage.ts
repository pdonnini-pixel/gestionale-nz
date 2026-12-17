// Calendari promozionali dei village caricati dalla circolare (Patrizio, 02/12/2026, migration 525).
//
// Il village manda una circolare con le promozioni del semestre e le scadenze di allestimento.
// Si carica il PDF; la lettura la fa la Edge Function `leggi-circolare-village` e qui si decide,
// con funzioni pure, cosa diventa ogni riga. Le decisioni di Patrizio:
//
//  1. Ogni promozione nasce «come un sabato», con ferie e permessi liberi e senza straordinari.
//     Se il controllo MODA dell'anno prima la trova di almeno il 30% sopra gli stessi giorni delle
//     settimane vicine (SOGLIA_PROMOZIONE_FORTE), blocca ferie e permessi e ammette straordinari.
//  2. Il giorno prima di una scadenza di allestimento una persona in più per 4 ore la mattina
//     (il motore è in serviziNegozio.ts; qui si calcola solo il giorno).
//  3. Una circolare nuova dello stesso village, con stesso nome e date vicine, aggiorna l'evento
//     nato dalla circolare di prima, ma solo se nessuno l'ha toccato. Altrimenti resta una proposta.
//  4. Le ferie già approvate restano: Approvazioni le segnala già oggi.
//  5. Non si sovrascrive niente. Una circolare vale solo per il suo negozio; i giorni già coperti
//     da un evento (anche «tutti i negozi», come l'Immacolata) restano a quell'evento e la
//     promozione prende solo gli altri giorni; se li copre tutti non nasce nessuna riga, si
//     registra solo che anche la circolare lo annuncia. Così due eventi uguali non si vedono mai.
//
// Il piano lo applica in una sola transazione `circolare_village_carica` (database), che
// ricontrolla ogni sovrapposizione. Test in circolariVillage.test.ts.

import type { ControlloModa } from './eventiTurni';
import { regoleDiPartenza } from './eventiTurni';
import type { RegoleEvento, RegoleTurni } from './turni';

/** Sopra questa percentuale sulle settimane vicine la promozione blocca ferie e ammette straordinari (Patrizio, 02/12/2026). */
export const SOGLIA_PROMOZIONE_FORTE = 30;
/** Una promozione di una circolare nuova è «la stessa» di una di prima se il nome torna e le date stanno entro questi giorni. */
export const GIORNI_STESSA_PROMOZIONE = 21;

// ── Cosa arriva dalla lettura del PDF ───────────────────────────────────

export interface PromozioneLetta { nome: string; descrizione: string | null; dal: string; al: string }
export interface AllestimentoLetto { descrizione: string; scadenza: string }
export interface LetturaCircolare {
  village: string;
  numero: string;
  data_circolare: string | null;
  oggetto: string | null;
  promozioni: PromozioneLetta[];
  allestimenti: AllestimentoLetto[];
}

// ── Cosa c'è già nel database ───────────────────────────────────────────

export interface EventoEsistente {
  id: string;
  nome: string;
  data_dal: string;
  data_al: string;
  outlet_ids: string[] | null;
  promozione_id?: string | null;
  modificato_a_mano?: boolean | null;
}
export interface PromozionePrima {
  id: string;
  outlet_id: string;
  nome: string;
  data_dal: string;
  data_al: string;
  event_ids: string[];
}
export interface AllestimentoPrima {
  id: string;
  outlet_id: string;
  descrizione: string;
  scadenza: string;
  circolare_id: string | null;
  modificato_a_mano: boolean | null;
}

// ── Il piano da mandare al database ─────────────────────────────────────

export interface EventoPiano {
  id?: string;
  nome: string;
  data_dal: string;
  data_al: string;
  tipo: 'giorno' | 'periodo';
  regole: RegoleEvento | null;
  regole_origine: 'sabato';
  blocca_ferie: boolean;
  straordinari: boolean;
  nota: string;
  controllo_moda: ControlloModa | null;
}
export type EsitoPromozione = 'creata' | 'unita' | 'gia_presente' | 'invariata' | 'aggiornata' | 'proposta';
export interface PromozionePiano {
  nome: string;
  descrizione: string | null;
  dal: string;
  al: string;
  esito: EsitoPromozione;
  forte: boolean;
  controllo_moda: ControlloModa | null;
  nota: string | null;
  evento_esistente_id: string | null;
  aggiorna_promozione_id: string | null;
  collegati: string[];
  nuovi: EventoPiano[];
  aggiorna: EventoPiano[];
}
export interface AllestimentoPiano { descrizione: string; scadenza: string; giorno: string; aggiorna_id: string | null }
export interface RigaRiepilogo { testo: string; tipo: 'ok' | 'avviso' }
export interface PianoCircolare {
  carico: {
    outlet_id: string; village: string; numero: string; data_circolare: string | null; oggetto: string | null; nome_file: string | null;
    promozioni: PromozionePiano[]; allestimenti: AllestimentoPiano[];
  };
  riepilogo: RigaRiepilogo[];
}

// ── Date ────────────────────────────────────────────────────────────────

const giorno = (d: string): Date => new Date(`${d}T00:00:00Z`);
const iso = (d: Date): string => d.toISOString().slice(0, 10);
export const piuGiorni = (d: string, n: number): string => { const x = giorno(d); x.setUTCDate(x.getUTCDate() + n); return iso(x); };
const giorniFra = (a: string, b: string): number => Math.round((giorno(b).getTime() - giorno(a).getTime()) / 86_400_000);
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const dataValida = (d: unknown): d is string => typeof d === 'string' && DATA.test(d) && !Number.isNaN(giorno(d).getTime()) && iso(giorno(d)) === d;
/** «28/01» o «28/01 – 31/01» */
export function dateBrevi(dal: string, al: string): string {
  const b = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  return dal === al ? b(dal) : `${b(dal)} – ${b(al)}`;
}

// ── Nomi ────────────────────────────────────────────────────────────────

/** Minuscolo, senza accenti, solo lettere e numeri separati da uno spazio. */
export function normalizza(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Due nomi di promozione sono lo stesso? Uguali dopo la pulizia, oppure uno dentro l'altro (almeno 6 lettere). */
export function stessoNome(a: string, b: string): boolean {
  const x = normalizza(a);
  const y = normalizza(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [corto, lungo] = x.length <= y.length ? [x, y] : [y, x];
  return corto.length >= 6 && ` ${lungo} `.includes(` ${corto} `);
}

const PAROLE_GENERICHE = new Set(['outlet', 'village', 'designer', 'shopping', 'center', 'centre', 'mall', 'sede', 'magazzino', 'the', 'di', 'del', 'della']);

/** Le parole che distinguono un nome (del negozio o del suo centro), senza quelle generiche. */
function paroleDistintive(nome: string | null | undefined): string[] {
  return normalizza(nome ?? '').split(' ').filter((p) => p.length >= 3 && !PAROLE_GENERICHE.has(p));
}

/** Il nome del negozio compare nel nome del village: tutte le parole, oppure la più lunga se ha almeno 6 lettere. */
function nomeNelVillage(v: string, nome: string): boolean {
  const parole = paroleDistintive(nome);
  if (!parole.length) return false;
  if (parole.every((p) => v.includes(` ${p} `))) return true;
  const lunga = [...parole].sort((a, b) => b.length - a.length)[0];
  return lunga.length >= 6 && v.includes(` ${lunga} `);
}

/** Il centro commerciale compare nel nome del village: tutte le sue parole distintive, senza scorciatoie. */
function centroNelVillage(v: string, centro: string | null | undefined): boolean {
  const parole = paroleDistintive(centro);
  return parole.length > 0 && parole.every((p) => v.includes(` ${p} `));
}

/**
 * Il negozio del village scritto nella circolare: quello il cui nome compare nel nome del village
 * (tutte le parole, oppure la parola più lunga se ha almeno 6 lettere: «Roma Soratte» con
 * «Soratte Outlet»). Se il nome non trova nessun negozio, si prova il nome del centro commerciale
 * (`outlets.mall_name`), che deve comparire per intero: «ROMA SORATTE» è in «Roma Outlet Village»
 * (Patrizio, 17/12/2026, circolare 12.2026 non riconosciuta). Il centro viene solo dopo il nome,
 * così un nome che già funzionava non cambia esito («McArthurGlen Barberino» non attira le altre
 * circolari McArthurGlen). Null se non torna nessuno, o se ne tornano due.
 */
export function negozioDelVillage<N extends { id: string; nome: string; centro?: string | null }>(village: string, negozi: N[]): N | null {
  const v = ` ${normalizza(village)} `;
  const perNome = negozi.filter((n) => nomeNelVillage(v, n.nome));
  if (perNome.length) return perNome.length === 1 ? perNome[0] : null;
  const perCentro = negozi.filter((n) => centroNelVillage(v, n.centro));
  return perCentro.length === 1 ? perCentro[0] : null;
}

// ── Sovrapposizioni ─────────────────────────────────────────────────────

/** Gli eventi che valgono per il negozio: quelli suoi e quelli per tutti i negozi. */
export function eventiPerNegozio<E extends Pick<EventoEsistente, 'outlet_ids'>>(eventi: E[], outletId: string): E[] {
  return eventi.filter((e) => !e.outlet_ids || e.outlet_ids.length === 0 || e.outlet_ids.includes(outletId));
}

const siToccano = (a: { data_dal: string; data_al: string }, dal: string, al: string) => a.data_dal <= al && a.data_al >= dal;

/** I pezzi continui di giorni fra `dal` e `al` che nessun evento copre. */
export function giorniLiberi(dal: string, al: string, coperti: { data_dal: string; data_al: string }[]): { dal: string; al: string }[] {
  const out: { dal: string; al: string }[] = [];
  let inizio: string | null = null;
  for (let d = dal; d <= al; d = piuGiorni(d, 1)) {
    const preso = coperti.some((c) => c.data_dal <= d && d <= c.data_al);
    if (!preso && inizio === null) inizio = d;
    if (preso && inizio !== null) { out.push({ dal: inizio, al: piuGiorni(d, -1) }); inizio = null; }
  }
  if (inizio !== null) out.push({ dal: inizio, al });
  return out;
}

// ── Regole ──────────────────────────────────────────────────────────────

/** La promozione è forte? Solo con dati MODA dell'anno prima e almeno +30% sulle settimane vicine. */
export function promozioneForte(c: ControlloModa | null): boolean {
  return !!c && c.esito !== 'senza_dati' && c.scostamentoPct != null && c.scostamentoPct >= SOGLIA_PROMOZIONE_FORTE;
}

/**
 * Le regole di un periodo nato da una circolare: «come un sabato» (le scelte del negozio nei
 * giorni caldi), con ferie e permessi liberi e senza straordinari; se la promozione è forte,
 * ferie e permessi bloccati e straordinari ammessi. Mai fasce: sono fabbisogno.
 */
export function regoleDellaPromozione(regoleNegozio: RegoleTurni, forte: boolean): RegoleEvento {
  // «come un sabato» non copia le fasce: restano quelle del negozio (e il database le toglie comunque)
  return { ...regoleDiPartenza('sabato', regoleNegozio), ferie: !forte, permessi: !forte, straordinari: forte };
}

// ── Il piano ────────────────────────────────────────────────────────────

export interface IngressoPiano {
  outletId: string;
  nomeFile: string | null;
  lettura: LetturaCircolare;
  /** gli eventi dell'azienda che toccano le date della circolare */
  eventi: EventoEsistente[];
  /** le promozioni delle circolari di prima per questo negozio, dalla più recente */
  promozioniPrima: PromozionePrima[];
  allestimentiPrima: AllestimentoPrima[];
  regoleNegozio: RegoleTurni;
  /** il controllo MODA di un periodo (null se il negozio non ha ingressi) */
  controllo: (dal: string, al: string) => ControlloModa | null;
}

/**
 * Le righe lette che hanno senso: date vere, fine dopo l'inizio, al massimo due mesi, in un
 * arco ragionevole dalla data della circolare. Le altre si scartano e si dice quali.
 */
export function promozioniValide(l: LetturaCircolare): { buone: PromozioneLetta[]; scartate: PromozioneLetta[] } {
  const rif = dataValida(l.data_circolare) ? l.data_circolare : null;
  const buone: PromozioneLetta[] = [];
  const scartate: PromozioneLetta[] = [];
  for (const p of l.promozioni) {
    const ok = !!p.nome?.trim() && dataValida(p.dal) && dataValida(p.al) && p.al >= p.dal && giorniFra(p.dal, p.al) <= 62
      && (!rif || (giorniFra(rif, p.dal) >= -31 && giorniFra(rif, p.dal) <= 550));
    (ok ? buone : scartate).push(p);
  }
  return { buone, scartate };
}

export function pianoCircolare(ing: IngressoPiano): PianoCircolare {
  const { outletId, lettura: l } = ing;
  const riepilogo: RigaRiepilogo[] = [];
  const intestazione = `Circolare ${l.numero} ${l.village}`;
  // gli eventi del negozio, a cui si aggiungono quelli che il piano crea man mano: due promozioni
  // della stessa circolare non si sovrappongono mai fra loro
  const delNegozio: (EventoEsistente & { nuovo?: boolean })[] = eventiPerNegozio(ing.eventi, outletId);
  const promozioni: PromozionePiano[] = [];
  const { buone, scartate } = promozioniValide(l);
  for (const p of scartate) riepilogo.push({ tipo: 'avviso', testo: `«${p.nome || 'senza nome'}»: date non leggibili (${p.dal} – ${p.al}), non caricata. Inseriscila a mano negli eventi.` });

  for (const p of buone) {
    const controllo = ing.controllo(p.dal, p.al);
    const forte = promozioneForte(controllo);
    const moda = !controllo || controllo.esito === 'senza_dati'
      ? 'nessun ingresso MODA dell’anno prima da confrontare'
      : `MODA dell’anno prima ${controllo.scostamentoPct! > 0 ? '+' : ''}${controllo.scostamentoPct!.toLocaleString('it-IT')}% sulle settimane vicine`;
    const comportamento = forte ? 'ferie e permessi bloccati, straordinari ammessi' : 'come un sabato, ferie e permessi liberi';
    const evento = (dal: string, al: string, extra = ''): EventoPiano => ({
      nome: p.nome.trim(),
      data_dal: dal,
      data_al: al,
      tipo: dal === al ? 'giorno' : 'periodo',
      // un giorno singolo vale come un sabato, ma ferie e permessi si scrivono lo stesso: senza, il
      // database lo tratterebbe come giorno speciale e seguirebbe la scelta del negozio sui festivi
      regole: dal === al ? { ferie: !forte, permessi: !forte } : regoleDellaPromozione(ing.regoleNegozio, forte),
      regole_origine: 'sabato',
      blocca_ferie: forte,
      straordinari: forte,
      nota: `${intestazione}${p.descrizione ? `: ${p.descrizione}` : ''}${extra}`.slice(0, 500),
      controllo_moda: controllo,
    });
    const base = { nome: p.nome.trim(), descrizione: p.descrizione, dal: p.dal, al: p.al, forte, controllo_moda: controllo };
    const etichetta = `«${p.nome.trim()}» (${dateBrevi(p.dal, p.al)})`;

    // È una promozione già arrivata con una circolare di prima?
    const prima = ing.promozioniPrima.find((x) => x.outlet_id === outletId && x.event_ids.length > 0
      && stessoNome(x.nome, p.nome) && Math.abs(giorniFra(x.data_dal, p.dal)) <= GIORNI_STESSA_PROMOZIONE);
    if (prima) {
      const suoi = delNegozio.filter((e) => prima.event_ids.includes(e.id));
      if (prima.data_dal === p.dal && prima.data_al === p.al) {
        promozioni.push({ ...base, esito: 'invariata', nota: null, evento_esistente_id: null, aggiorna_promozione_id: prima.id, collegati: suoi.map((e) => e.id), nuovi: [], aggiorna: [] });
        riepilogo.push({ tipo: 'ok', testo: `${etichetta}: già caricata, date invariate.` });
        continue;
      }
      const altri = delNegozio.filter((e) => !prima.event_ids.includes(e.id));
      const pezzi = giorniLiberi(p.dal, p.al, altri.filter((e) => siToccano(e, p.dal, p.al)));
      const toccato = suoi.length !== prima.event_ids.length || suoi.some((e) => e.modificato_a_mano || !e.promozione_id);
      if (toccato || pezzi.length === 0 || pezzi.length !== suoi.length) {
        const motivo = toccato ? 'l’evento era stato cambiato o tolto a mano' : 'le date nuove si incrociano in modo diverso con altri eventi';
        promozioni.push({ ...base, esito: 'proposta', nota: `Prima ${dateBrevi(prima.data_dal, prima.data_al)}, ora ${dateBrevi(p.dal, p.al)}: non applicato perché ${motivo}.`, evento_esistente_id: null, aggiorna_promozione_id: prima.id, collegati: suoi.map((e) => e.id), nuovi: [], aggiorna: [] });
        riepilogo.push({ tipo: 'avviso', testo: `${etichetta}: prima era ${dateBrevi(prima.data_dal, prima.data_al)}. Non l’ho cambiata perché ${motivo}: se va spostata, aprila negli eventi.` });
        continue;
      }
      const ordinati = [...suoi].sort((a, b) => a.data_dal.localeCompare(b.data_dal));
      const aggiorna = pezzi.map((x, i) => ({ ...evento(x.dal, x.al), id: ordinati[i].id }));
      for (const a of aggiorna) {
        const e = delNegozio.find((x) => x.id === a.id);
        if (e) { e.data_dal = a.data_dal; e.data_al = a.data_al; }
      }
      promozioni.push({ ...base, esito: 'aggiornata', nota: `Prima ${dateBrevi(prima.data_dal, prima.data_al)}.`, evento_esistente_id: null, aggiorna_promozione_id: prima.id, collegati: [], nuovi: [], aggiorna });
      riepilogo.push({ tipo: 'ok', testo: `${etichetta}: date aggiornate (prima ${dateBrevi(prima.data_dal, prima.data_al)}), ${comportamento}.` });
      continue;
    }

    // Promozione nuova: i giorni coperti da un evento che c'è già restano a quell'evento.
    const coprono = delNegozio.filter((e) => siToccano(e, p.dal, p.al)).sort((a, b) => a.data_dal.localeCompare(b.data_dal));
    const pezzi = giorniLiberi(p.dal, p.al, coprono);
    // gli eventi che il piano sta creando ora non hanno ancora un id: non si collegano
    const esistentiVeri = coprono.filter((e) => !e.nuovo);
    if (!pezzi.length) {
      promozioni.push({ ...base, esito: 'gia_presente', nota: `Giorni già coperti da «${coprono.map((e) => e.nome).join('», «')}».`, evento_esistente_id: esistentiVeri[0]?.id ?? null, aggiorna_promozione_id: null, collegati: esistentiVeri.map((e) => e.id), nuovi: [], aggiorna: [] });
      riepilogo.push({ tipo: 'ok', testo: `${etichetta}: c’è già «${coprono.map((e) => e.nome).join('», «')}» in quei giorni. Non ho creato un doppione, ho solo annotato che anche la circolare la annuncia.` });
      continue;
    }
    const unione = coprono.length
      ? ` · ${coprono.map((e) => `${dateBrevi(e.data_dal > p.dal ? e.data_dal : p.dal, e.data_al < p.al ? e.data_al : p.al)} restano a «${e.nome}»`).join(', ')}`
      : '';
    const parti = pezzi.length > 1 ? (i: number) => ` · parte ${i + 1} di ${pezzi.length}` : () => '';
    const nuovi = pezzi.map((x, i) => evento(x.dal, x.al, `${unione}${parti(i)}`));
    for (const n of nuovi) delNegozio.push({ id: `nuovo-${delNegozio.length}`, nome: n.nome, data_dal: n.data_dal, data_al: n.data_al, outlet_ids: [outletId], nuovo: true });
    promozioni.push({
      ...base,
      esito: coprono.length ? 'unita' : 'creata',
      nota: coprono.length ? `Unita a «${coprono.map((e) => e.nome).join('», «')}», che resta com’è.` : null,
      evento_esistente_id: esistentiVeri[0]?.id ?? null,
      aggiorna_promozione_id: null,
      collegati: esistentiVeri.map((e) => e.id),
      nuovi,
      aggiorna: [],
    });
    riepilogo.push({
      tipo: 'ok',
      testo: coprono.length
        ? `${etichetta}: aggiunta su ${pezzi.map((x) => dateBrevi(x.dal, x.al)).join(' e ')}; ${coprono.map((e) => `«${e.nome}»`).join(', ')} resta com’è. ${comportamento} (${moda}).`
        : `${etichetta}: aggiunta, ${comportamento} (${moda}).`,
    });
  }

  // Allestimenti: il giorno prima della scadenza, una persona in più.
  const allestimenti: AllestimentoPiano[] = [];
  for (const a of l.allestimenti) {
    const rif = dataValida(l.data_circolare) ? l.data_circolare : null;
    if (!a.descrizione?.trim() || !dataValida(a.scadenza) || (rif && (giorniFra(rif, a.scadenza) < -31 || giorniFra(rif, a.scadenza) > 550))) {
      riepilogo.push({ tipo: 'avviso', testo: `Allestimento «${a.descrizione || 'senza nome'}»: data non leggibile, non caricato.` });
      continue;
    }
    const giornoPrima = piuGiorni(a.scadenza, -1);
    const testo = `Allestimento «${a.descrizione.trim()}» entro il ${dateBrevi(a.scadenza, a.scadenza)}`;
    const prima = ing.allestimentiPrima.find((x) => x.outlet_id === outletId && stessoNome(x.descrizione, a.descrizione)
      && Math.abs(giorniFra(x.scadenza, a.scadenza)) <= GIORNI_STESSA_PROMOZIONE);
    if (prima && prima.scadenza === a.scadenza) {
      riepilogo.push({ tipo: 'ok', testo: `${testo}: già caricato.` });
      continue;
    }
    if (prima && (prima.modificato_a_mano || !prima.circolare_id)) {
      riepilogo.push({ tipo: 'avviso', testo: `${testo}: prima era il ${dateBrevi(prima.scadenza, prima.scadenza)} ed era stato cambiato a mano, non l’ho toccato.` });
      continue;
    }
    allestimenti.push({ descrizione: a.descrizione.trim(), scadenza: a.scadenza, giorno: giornoPrima, aggiorna_id: prima?.id ?? null });
    riepilogo.push({ tipo: 'ok', testo: `${testo}: ${prima ? 'data aggiornata, ' : ''}il ${dateBrevi(giornoPrima, giornoPrima)} una persona in più per 4 ore la mattina.` });
  }

  return {
    carico: {
      outlet_id: outletId, village: l.village.trim(), numero: l.numero.trim(), data_circolare: dataValida(l.data_circolare) ? l.data_circolare : null,
      oggetto: l.oggetto, nome_file: ing.nomeFile, promozioni, allestimenti,
    },
    riepilogo,
  };
}

/**
 * La lettura che arriva dalla Edge Function, controllata campo per campo: si tiene solo quello
 * che ha la forma giusta. Il calendario commerciale annuale (Valmontone, 14/12/2026) non ha un
 * numero: vale il titolo («Marketing Retail Calendar 2027»), che serve anche a non caricarlo due
 * volte. Il village può mancare (village = ''): chi carica usa il negozio della pagina.
 * Null se mancano sia il numero sia il titolo.
 */
export function letturaDaRisposta(x: unknown): LetturaCircolare | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  const s = (v: unknown, max = 300): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
  const village = s(o.village, 120) ?? '';
  const numero = s(o.numero, 30) ?? s(o.titolo, 30);
  if (!numero) return null;
  const promozioni = (Array.isArray(o.promozioni) ? o.promozioni : [])
    .map((p) => (p && typeof p === 'object' ? (p as Record<string, unknown>) : {}))
    .map((p) => ({ nome: s(p.nome, 120) ?? '', descrizione: s(p.descrizione), dal: s(p.dal, 10) ?? '', al: s(p.al, 10) ?? s(p.dal, 10) ?? '' }))
    .filter((p) => p.nome);
  const allestimenti = (Array.isArray(o.allestimenti) ? o.allestimenti : [])
    .map((a) => (a && typeof a === 'object' ? (a as Record<string, unknown>) : {}))
    .map((a) => ({ descrizione: s(a.descrizione, 200) ?? '', scadenza: s(a.scadenza, 10) ?? '' }))
    .filter((a) => a.descrizione);
  return { village, numero, data_circolare: s(o.data_circolare, 10), oggetto: s(o.oggetto), promozioni, allestimenti };
}

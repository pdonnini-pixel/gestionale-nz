// Regole della categorizzazione dei movimenti bancari (pagina AI Categorie).
//
// Modulo puro: lo usano la Edge Function ai-categorize e i test Vitest
// (src/lib/aiCategorieRegole.test.ts). Niente import da Deno o da Supabase.
//
// Rifatte il 04/12/2026 dopo la verifica sui dati di NZ: il motore cercava le
// parole chiave dentro qualunque parola e dentro il testo fisso della banca,
// quindi «commissioni 0,00» (scritto su ogni addebito) mandava tutto in
// «Commissioni carte», «dis-pos-izione» faceva scattare «pos», «data
// contabil-e» faceva scattare «Consulenze contabili». E ignorava la fattura
// collegata al pagamento, che è la fonte vera della categoria.
//
// Ordine delle fonti (catena di CLAUDE.md, «niente liste da compilare a mano»):
//   1. la fattura collegata al pagamento (categoria della fattura, poi del fornitore);
//   2. le regole apprese dalle conferme;
//   3. le parole chiave delle categorie, a parola intera, sul testo ripulito
//      (descrizione e controparte insieme: il beneficiario di un addebito SDD
//      è già lì dentro, non serve un passo a parte).
// Una parola chiave da sola non arriva mai alla soglia della conferma in blocco.

export const SOGLIA_PROPOSTA = 0.65;
/** Da qui in su la pagina permette «Conferma tutti». */
export const SOGLIA_CONFERMA_BLOCCO = 0.85;
export const CONF_FATTURA = 0.95;
/** Pagamento di più fatture con categorie diverse: si propone la prevalente. */
export const CONF_FATTURA_MISTA = 0.8;
export const CONF_PAROLA_LUNGA = 0.7;
export const CONF_PAROLA_CORTA = 0.65;

export type MetodoProposta = 'fattura' | 'learned' | 'keyword' | 'pattern';

export interface CategoriaRegole {
  id: string;
  name: string;
  matching_keywords?: string[] | null;
}

export interface RegolaAppresa {
  rule_type: string;
  counterpart_pattern?: string | null;
  description_pattern?: string | null;
  amount_min?: number | string | null;
  amount_max?: number | string | null;
  category_id: string;
  confidence?: number | string | null;
  times_confirmed?: number | null;
}

/** Categoria che arriva dalla fattura (o dalle fatture) pagate dal movimento. */
export interface CategoriaDaFattura {
  categoryId: string;
  importo: number;
}

export interface MovimentoDaCategorizzare {
  description?: string | null;
  counterpart?: string | null;
  amount: number;
  type: string;
  fatture?: CategoriaDaFattura[];
}

export interface Proposta {
  categoryId: string;
  categoryName: string;
  confidence: number;
  method: MetodoProposta;
  matchedOn: string;
}

/**
 * Parole chiave che da sole non dicono niente sul costo: «pos» compare in
 * ogni pagamento fatto con la carta in un negozio (e dentro «disposizione»),
 * «carte» e «carta» in ogni saldo della carta di credito, «canone» nei canoni
 * bancari come negli affitti, «f24» in ogni delega di imposte e contributi
 * (su NZ è fra le parole di «Consulenze del lavoro», ma l'F24 non paga mai il
 * consulente). Restano nelle categorie ma il motore le salta.
 */
export const PAROLE_AMBIGUE = new Set(['pos', 'carte', 'carta', 'canone', 'canoni', 'f24']);

/**
 * Saldo della carta di credito aziendale, ricarica della prepagata, giroconto
 * fra conti: dal testo non si capisce che cosa è stato comprato, quindi nessuna
 * proposta. Attenzione: non sono da escludere dai report. Le singole spese delle
 * carte (card_transactions, vista Carte di Prima Nota) non hanno categoria e non
 * entrano nel Conto Economico per cassa né in Margini per Categoria (04/12/2026),
 * quindi lì il costo passa solo dal saldo e la categoria la sceglie una persona.
 */
const GIROCONTO = [
  /ricarica\s+carta/,
  /\bgiro\s?conto\b/,
  /direct\s+issuing/,
  /utilizzo\s+carte\s+di\s+credito/,
  /addebito\s+carta\s+(di\s+)?credito/,
  /add\.?\s*diretto\s+carta\s+credito/,
];

/** Testo fisso della banca che non descrive il costo e va tolto prima di cercare. */
// Un importo con i decimali («0,00», «1,75», «1.042,37», «-1259.04»): un numero
// di riferimento senza decimali non è testo fisso e non si toglie.
const IMP = String.raw`-?\d+(?:\.\d{3})*[.,]\d{2}(?!\d)`;
const TESTO_BANCA: RegExp[] = [
  new RegExp(String.raw`\bcommission[ei]\s*:?\s*(eur\s*)?${IMP}`, 'g'),
  new RegExp(String.raw`\bspese\s*:?\s*(eur\s*)?${IMP}`, 'g'),
  new RegExp(String.raw`\bcomm\.?\s*bon\.?\s*${IMP}`, 'g'),
  /data\s+(contabile|valuta|inserimento|accettazione|esecuzione|regolamento)\s*:?\s*[\d/.-]*/g,
  /\bcodice\s+causale\s*:?\s*\d*/g,
  new RegExp(String.raw`\bimporto\s*:?\s*(eur\s*)?${IMP}`, 'g'),
];

export function normalizza(testo: string | null | undefined): string {
  return (testo || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function testoPulito(testo: string | null | undefined): string {
  let t = normalizza(testo);
  for (const re of TESTO_BANCA) t = t.replace(re, ' ');
  return t.replace(/\s+/g, ' ').trim();
}

export function eGiroconto(descrizione: string | null | undefined, controparte?: string | null): boolean {
  const t = normalizza(`${descrizione || ''} ${controparte || ''}`);
  return GIROCONTO.some(re => re.test(t));
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * La parola chiave deve cominciare all'inizio di una parola. Le chiavi lunghe
 * possono essere radici («contabil», «puliz»); quelle fino a 4 lettere devono
 * essere parole intere («eni» non trova «treni» né «denim», «tim» non trova
 * «settimo»).
 */
export function trovaParola(testo: string, parola: string): boolean {
  const p = normalizza(parola);
  if (!p) return false;
  const fine = p.length <= 4 ? '(?![a-z0-9])' : '';
  return new RegExp(`(^|[^a-z0-9])${escapeRe(p)}${fine}`).test(testo);
}

function confidenzaRegola(r: RegolaAppresa): number {
  // Una regola nasce da una sola conferma: vale 0,80 e sale di 0,05 per ogni
  // conferma in più, fino a 0,95. Alla conferma in blocco (0,85) arriva solo
  // una regola confermata almeno due volte.
  const base = Math.min(Number(r.confidence ?? 0.8) || 0.8, 0.8);
  const extra = 0.05 * Math.max(0, (r.times_confirmed ?? 1) - 1);
  return Math.round(Math.min(0.95, base + extra) * 100) / 100;
}

function propostaDaFatture(fatture: CategoriaDaFattura[], nomi: Map<string, string>): Proposta | null {
  const perCategoria = new Map<string, number>();
  for (const f of fatture) {
    if (!f.categoryId || !nomi.has(f.categoryId)) continue;
    perCategoria.set(f.categoryId, (perCategoria.get(f.categoryId) || 0) + Math.abs(Number(f.importo) || 0));
  }
  if (perCategoria.size === 0) return null;
  const ordinate = [...perCategoria.entries()].sort((a, b) => b[1] - a[1]);
  const [categoryId] = ordinate[0];
  const mista = ordinate.length > 1;
  return {
    categoryId,
    categoryName: nomi.get(categoryId) || '',
    confidence: mista ? CONF_FATTURA_MISTA : CONF_FATTURA,
    method: 'fattura',
    matchedOn: mista ? 'fattura collegata (categorie diverse, la prevalente)' : 'fattura collegata',
  };
}

export function categorizzaMovimento(
  mov: MovimentoDaCategorizzare,
  categorie: CategoriaRegole[],
  regole: RegolaAppresa[],
): Proposta | null {
  // Un incasso non è mai un costo.
  if (mov.type === 'entrata') return null;

  const nomi = new Map(categorie.map(c => [c.id, c.name]));

  // 1. La fattura collegata comanda su tutto.
  if (mov.fatture && mov.fatture.length > 0) {
    const daFattura = propostaDaFatture(mov.fatture, nomi);
    if (daFattura) return daFattura;
  }

  // Saldo carta, ricariche, giroconti: nessuna categoria di costo.
  if (eGiroconto(mov.description, mov.counterpart)) return null;

  const desc = testoPulito(mov.description);
  const contro = testoPulito(mov.counterpart);
  const tutto = `${desc} ${contro}`.trim();
  const trovate: Proposta[] = [];

  // 2. Regole apprese dalle conferme.
  for (const r of regole) {
    if (!nomi.has(r.category_id)) continue;
    const cp = normalizza(r.counterpart_pattern);
    const dp = normalizza(r.description_pattern);
    let ok = false;
    if (r.rule_type === 'counterpart') ok = cp.length >= 4 && trovaParola(contro, cp);
    else if (r.rule_type === 'description_pattern') ok = dp.length >= 4 && trovaParola(desc, dp);
    else if (r.rule_type === 'combined') {
      if (cp.length >= 4 || dp.length >= 4) {
        ok = (cp.length < 4 || trovaParola(contro, cp)) && (dp.length < 4 || trovaParola(desc, dp));
      }
    } else if (r.rule_type === 'amount_range') {
      // Una fascia d'importo senza limiti prenderebbe tutto: si salta.
      if (r.amount_min == null && r.amount_max == null) continue;
      const a = Math.abs(Number(mov.amount));
      ok = a >= Number(r.amount_min ?? -Infinity) && a <= Number(r.amount_max ?? Infinity);
    }
    if (ok) {
      trovate.push({
        categoryId: r.category_id,
        categoryName: nomi.get(r.category_id) || '',
        confidence: confidenzaRegola(r),
        method: 'learned',
        matchedOn: `regola ${r.rule_type} (confermata ${r.times_confirmed ?? 1} volte)`,
      });
    }
  }

  // 3. Parole chiave delle categorie, a parola intera, sul testo ripulito.
  for (const c of categorie) {
    if (trovate.some(t => t.categoryId === c.id)) continue;
    for (const kw of c.matching_keywords || []) {
      const k = normalizza(kw);
      if (!k || PAROLE_AMBIGUE.has(k)) continue;
      if (trovaParola(tutto, k)) {
        trovate.push({
          categoryId: c.id,
          categoryName: c.name,
          confidence: k.length > 5 ? CONF_PAROLA_LUNGA : CONF_PAROLA_CORTA,
          method: 'keyword',
          matchedOn: `parola chiave «${kw}»`,
        });
        break;
      }
    }
  }

  if (trovate.length === 0) return null;
  trovate.sort((a, b) => b.confidence - a.confidence);
  const [prima, seconda] = trovate;
  // Due categorie diverse alla pari: il testo non decide, meglio nessuna proposta.
  if (seconda && seconda.categoryId !== prima.categoryId && seconda.confidence === prima.confidence) {
    return null;
  }
  return prima.confidence >= SOGLIA_PROPOSTA ? prima : null;
}

import type { SupabaseClient } from '@supabase/supabase-js';
// «Piano del mese»: i turni di un negozio per un mese intero, in piu' varianti
// da confrontare (Patrizio, 20/10/2026).
//
// Ogni variante ha la sua regola per i sabati e le domeniche liberi (nessuno,
// solo sabati, solo domeniche, sabato o domenica). Il fabbisogno viene dal
// traffico MODA del negozio (pianoMensile.ts): le ore di chi c'e' si
// distribuiscono come gli ingressi. La responsabile HR sceglie la variante
// che vale; le altre restano bozze. Quando arrivano i cedolini del mese il
// piano si chiude e resta com'era, per la riprova.
//
// «Simulazione» (Patrizio, 20/10/2026): ore di contratto ipotetiche e
// straordinari ammessi, senza toccare l'organico, sul fabbisogno fisso di
// «Regole e orari». Si confronta con gli altri piani ma non si sceglie.
// Si possono aggiungere persone nuove (non ancora assunte): non hanno una
// scheda, quindi i loro turni e i loro liberi restano nel riepilogo del piano.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, FlaskConical, Lock, Plus, Send, Trash2, Undo2 } from 'lucide-react';
import { caricaGiorniLiberi, caricaCoppiePrima, caricaLunediPrima, caricaSaldoPreferiti, guidaDelNegozio, caricaRiposi, caricaEventi, caricaAbilitazioni, chiaviDelNegozio, type GiornoLibero, type RiposiPersone, type Abilitazione } from '../lib/regoleNuoveDb';
import { eventoDaRiga } from '../lib/eventiTurni';
import { riallineaStraordinariForti } from '../lib/straordinariDb';
import { guidaConRipiego } from '../lib/guidaNegozio';
import { supabase } from '../lib/supabase';
import { useAuth } from '../hooks/useAuth';
import { useToast } from './Toast';
import { useConferma } from './ui/Conferma';
import EditorTurno from './EditorTurno';
import { Modal } from './ui/Modal';
import { personaAllaData, nomePersona, oggiRoma } from '../lib/organico';
import { caricaDisponibilita, caricaGiorniFerie, caricaStoricoNegozio, puoLavorareIl, MESI_STORICO_PROPRIO, negozioESede, type DatiOrganico } from '../lib/organicoDati';
import { fasceDelle, fasciaIl, testoAccordo, type Accordo } from '../lib/accordiOrario';
import { avvisiMossa as avvisiDellaMossa, esitoMossa, giornoEsteso, mossePossibili, type ContestoSpostamenti, type MossaTurno } from '../lib/spostaTurni';
import { eseguiMossaSuShifts } from '../lib/spostaTurniDb';
import SpostaTurnoModal from './SpostaTurnoModal';
import { caricaTrasferte, copertureVerso, doveTrasferta, orePerData, oreTrasferta, type Trasferta } from '../lib/trasferte';
import {
  NOMI_GIORNO_BREVI, costruisciGiorni, opzioniGiorni, regoleDaRiga, regoleDellaSede, giorniDellaSettimana, giornoIso, lunediDi, oreLavorate, contoSettimana, oreDaLavorare, oreSottoModa, oreEMinuti, mezzoraGiu, colonnaOreSettimana, eventiDelNegozio, eventiDelGiorno, personeInPiu,
  REGOLE_DEFAULT, minuti, copertura, mancanza, type EventoNegozio, type GiornoPiano, type RegoleTurni, type Turno,
} from '../lib/turni';
import { turniCheValgono, quotaSettimanaDelMese, type PianoDelMese } from '../lib/turniFuoriMese';
import { cambiaBlocco, ferieDellaFotografia, fotografaSettimana, giorniBloccati, lunediBloccati, riposiDellaFotografia, turniDellaFotografia, type FerieFotografata, type RiposoFotografato, type TurnoFotografato } from '../lib/settimaneBloccate';
import { chiHaChiuso } from '../lib/lunediFisso';
import {
  quadroPersona, scegliGiorni, rifinisciProposte, misuraPiano, maturaIlMese, messaggioDopoModifica, quotaDelMese, inBassaStagione, type StagioneFerie, type VoceFerie, type GiornoFerieEsistente, type PropostaFerie, type RateoPersona, type RestoFerie,
} from '../lib/ferieInLinea';
import {
  caricaRatei, caricaGiorniConVoce, eProposta, salvaProposte, togliProposteDelPiano, togliProposta, spostaProposta, approvaProposta, puoDecidereFerie, riscriviTurniProposti, type GiornoFerieDb,
} from '../lib/ferieInLineaDb';
import { caricaRegoleFerie } from '../lib/regoleNuoveDb';
import { aperturaConPulizie } from '../lib/serviziNegozio';
import { caricaServizi } from '../lib/serviziNegozioDb';
import { esitoRichiesta, regoleFerieDaRiga, type EventoFerie, type RegoleFerie } from '../lib/ferieRegole';
import { festivitaItaliane } from '../lib/ferieRichiesta';
import FerieInLinea, { type RigaFerieInLinea } from './FerieInLinea';
import GiroReferente from './GiroReferente';
import { costruisciContesto, straordinarioAMezzore, type ContestoGiro } from '../lib/giroTurni';
import { caricaGiroDelPiano, type AssenzaGiro, type Giro, type ModificaGiro } from '../lib/giroTurniDb';
import {
  pianificaMese, proponiFerie, oreFerieGiorno, suggerisciFinestre, trafficoAtteso, tipoDelGiorno, ETICHETTE_REGOLA, NOMI_MESE,
  type EsitoPianoMese, type SettimanaPiano, type FeriaProposta, type FinestraSuggerita, type PersonaPiano, type RegolaWeekend,
  contrattoDellaSettimana, servizioNellaSettimana,
} from '../lib/pianoMensile';

type Props = {
  companyId: string;
  outletId: string;
  nomeNegozio: string;
  dati: DatiOrganico;
  puoScrivere: boolean;
};

type Piano = {
  id: string; nome: string; mese: string; regola_weekend: RegolaWeekend; stato: 'bozza' | 'scelto'; simulazione: boolean;
  riepilogo: Riepilogo; created_by?: string | null; created_by_nome: string | null; scelto_da_nome: string | null; scelto_il: string | null; created_at: string;
};
/** «Angelini (settimana del 30/11), …»: chi resta senza il riposo di legge */
const testoSenzaRiposo = (x: { nome: string; lunedi: string }[]) =>
  x.map((r) => `${r.nome} (settimana del ${Number(r.lunedi.slice(8))}/${Number(r.lunedi.slice(5, 7))})`).join(', ');

type Riepilogo = {
  oreScoperte?: number; oreRiserva?: number; straordinario?: number; fonte?: string; turni?: number;
  /** ore in cui il negozio resta senza nessuno (piani calcolati dal 30/10/2026; fino all'11/11/2026 contavano anche le pause) */
  oreVuote?: number;
  /** chi resta senza il giorno di riposo di legge, e in quale settimana (piani calcolati dal 12/11/2026) */
  senzaRiposo?: { nome: string; lunedi: string }[];
  persone?: EsitoPianoMese['persone'];
  /** il mese settimana per settimana (piani calcolati dal 28/10/2026) */
  settimane?: SettimanaPiano[];
  /** calendario senza ferie e permessi: l'organico pieno, le ferie si inseriscono dopo dal calendario */
  senzaFerie?: boolean;
  /**
   * I turni sono stati rifatti da chi non gestisce i turni (HR, migration 411): i numeri qui sopra
   * sono quelli di prima, perché il riepilogo lo scrive solo chi gestisce i turni. Lo mette e lo
   * toglie il database; sparisce al primo «Ricalcola il mese» di chi gestisce i turni.
   */
  daRicalcolare?: boolean;
  /**
   * Settimane bloccate, per lunedì (Patrizio, 30/11/2026): i loro turni e le loro proposte di ferie
   * restano come sono, «Ricalcola il mese» e i ricalcoli automatici rifanno solo le altre.
   * Vedi src/lib/settimaneBloccate.ts.
   */
  settimaneBloccate?: string[];
  /**
   * Turni e proposte di ferie da rifare da capo (Patrizio, 30/11/2026: «ricancella tutti i turni in
   * modo che si riproducano»): chi gestisce i turni apre il piano e il mese si ricalcola da solo,
   * proposte di ferie comprese. Sparisce a ricalcolo fatto.
   */
  daRifare?: boolean;
  /**
   * Ferie e permessi in linea con il mese (Patrizio, 14/11/2026): cosa ha proposto il sistema alla
   * creazione del piano e quanto costa in copertura. `senza` e `con` sono lo stesso mese calcolato
   * senza e con le proposte.
   */
  ferieInLinea?: {
    oreProposte: number; giornate: number;
    resti: { nome: string; employeeId: string; ore: number; motivo: RestoFerie['motivo'] }[];
    senza: { scoperte: number; straordinario: number }; con: { scoperte: number; straordinario: number };
    /** chi non ha ancora una riga nel tabulato delle paghe: nessuna proposta */
    senzaTabulato: string[];
  };
  ipotesi?: {
    persone: { nome: string; oggi: number | null; ipotesi: number | null; soloWeekend: boolean; straordinari?: number }[];
    /** solo nelle prime simulazioni: un tetto uguale per tutti */
    straordinariSettimana?: number;
    nuove?: { id: string; nome: string; ore: number | null; soloWeekend: boolean; dal: string; straordinari?: number }[];
    /** ferie tolte per prova nella simulazione */
    ferieTolte?: { nome: string; data: string }[];
  };
  /** per ogni giorno del mese: apertura e persone che MODA chiede in ogni mezz'ora (senza tetto) */
  /** esatto: le persone che MODA chiede senza arrotondare (dal 29/10/2026; i piani creati prima non lo hanno) */
  bisogno?: Record<string, { apre: number; chiude: number; esigenza: number[]; esatto?: number[]; minimo?: number[] }>;
  /** turni e liberi delle persone nuove di una simulazione (non hanno una scheda) */
  turniNuove?: { employee_id: string; data: string; inizio: string; fine: string; pausa_minuti: number }[];
  liberiNuove?: { employee_id: string; data: string }[];
};
/** Persona nuova ipotetica: vive solo nella simulazione. */
type NuovaPersona = { id: string; nome: string; ore: string; soloWeekend: boolean; dal: string; straord: string };
/** Le ipotesi di una simulazione: ore per persona (vuoto = come oggi), solo weekend, straordinari ammessi. */
/** `straord`: ore di straordinario che la persona puo' fare a settimana (vuoto = non ne fa). */
type Simulazione = {
  ore: Record<string, string>; soloWeekend: Record<string, boolean>; straord: Record<string, string>; perTutti: string; nuove: NuovaPersona[];
  /** ferie tolte per prova (chiavi «persona|data»): la richiesta vera non cambia */
  ferieTolte?: string[];
};
type GiornoFerie = { employee_id: string; data: string; ore: number; tipo: string; stato_richiesta: string; stato_giorno: string };
/** I dati del mese per calcolare un piano, caricati una volta. */
type BaseMese = {
  tutte: string[]; giorni: GiornoPiano[]; regole: RegoleTurni; atteso: Map<string, number[]>; extra: Map<string, number>;
  senzaLiberi: Set<string>; saldi: Map<string, number>; storicoWeekend: Map<string, number>; ferie: GiornoFerie[]; fonte: string;
  /** chi ha chiuso le domeniche dell'altro mese (lunedì fisso, 27/11/2026) */
  chiusiDomenicaPrima: Map<string, Set<string>>;
  /** ore dei turni veri nei giorni dell'altro mese delle settimane a cavallo, per persona e data */
  oreFuoriMese: Map<string, Map<string, number>>;
  /** giorno libero fisso di ognuno (migration 395) e se la tabella c'e' */
  giorniLiberi: Map<string, GiornoLibero>; haGiorniLiberi: boolean;
  /** giorni di riposo preferiti e vietati di ognuna (12/11/2026, migration 405) */
  riposi: RiposiPersone;
  /** coppie dei feriali nelle tre settimane prima del mese */
  coppiePrima: Map<string, number>;
  lunediPrima: string[];
  /** giorni preferiti già avuti nelle settimane prima: chi chiede lo stesso giorno gira (22/12/2026) */
  prefSaldo: Map<string, number>;
  /** chi puo' aprire e chi puo' chiudere (migration 418); null dove le colonne mancano */
  abilitazioni: Map<string, Abilitazione> | null;
  /** eventi e regole del negozio per sapere in quali giorni si possono proporre ferie e permessi («Ferie del negozio») */
  eventiFerie: EventoFerie[];
  regoleFerie: RegoleFerie | null;
  /**
   * Settimane bloccate da rimettere uguali nel piano che si sta creando (01/12/2026, migration 501):
   * i loro turni sono fissi per il motore e nei loro giorni il motore non scrive niente.
   */
  bloccate?: { lunedi: string[]; giorni: Set<string>; turni: TurnoDb[]; ferie: FerieFotografata[]; riposi: RiposoFotografato[] };
};
const ID_NUOVA = 'nuova-';
type TurnoDb = { id: string; employee_id: string; data: string; inizio: string; fine: string; pausa_minuti: number; stato: string; origine: string; straordinario?: boolean; ore_straordinario?: number; straordinario_a_mano?: boolean | null; straordinario_motivo?: string | null };

// Nel weekend lavorano tutti, in tutti i negozi (Patrizio, 11/11/2026): il piano del
// mese ha una sola variante. Le rotazioni di sabati e domeniche liberi restano nel
// motore per i piani gia' salvati, ma non si propongono piu'.
const REGOLE: RegolaWeekend[] = ['nessuno'];
// Nei turni contano solo i giorni di ferie approvati (Patrizio, 30/11/2026, sostituisce il
// «prendile in considerazione» del 20/10 per quelle in attesa): l'arancione in sospeso riceve
// un turno normale, il verde approvato è ferie, il rosso rifiutato è un giorno lavorato. Quando
// un giorno viene approvato su un turno già proposto il piano del mese ricalcola quella settimana.
const STATI_FERIE_APPROVATE = ['approvata', 'approvata_parziale', 'chiusa'];
const GIORNI_FERIE_VALIDI = ['approvato'];
/** Straordinario del piano a mezz'ore per persona: i piani creati prima del 22/12/2026 hanno salvato anche i minuti. */
const straordinarioDelPiano = (r: Riepilogo): number =>
  r.persone ? Object.values(r.persone).reduce((a, x) => a + straordinarioAMezzore(x.straordinario ?? 0), 0) : r.straordinario ?? 0;
const t5 = (t: string) => t.slice(0, 5);
// Due decimali: con la pausa da 10 minuti un turno vale 7,83 ore, e a un decimale i conti non tornerebbero.
const fmt = (n: number | undefined) => (n ?? 0).toLocaleString('it-IT', { maximumFractionDigits: 2 });

const NOMI_GIORNI_LUNGHI = ['', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica'];
function testoGiorni(giorni: number[]): string {
  const g = [...giorni].sort();
  return g.length === 7 ? 'tutti i giorni' : g.map((x) => NOMI_GIORNI_LUNGHI[x]).join(', ').replace(/, ([^,]*)$/, ' e $1');
}

function meseSuccessivo(mese: string, delta: number): string {
  const [a, m] = mese.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}
function dateDelMese(mese: string): string[] {
  const [a, m] = mese.split('-').map(Number);
  const n = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${mese}-${String(i + 1).padStart(2, '0')}`);
}

// Il mese scelto resta quando si cambia negozio o la pagina si ricarica dopo un
// salvataggio (Patrizio, 02/11/2026: sceglieva novembre e tornava a dicembre).
let ultimoMeseScelto: string | null = null;

export default function PianiMensili({ companyId, outletId, nomeNegozio, dati, puoScrivere }: Props) {
  // Prima della data di apertura il negozio e' chiuso: nessun turno.
  const apertura = dati.negozi.find((n) => n.id === outletId)?.opening_date ?? null;
  // la Sede è un ufficio (Patrizio, 18/12/2026): festivi chiusi, settimana di 5 giorni, niente MODA
  const sede = negozioESede(dati.negozi.find((n) => n.id === outletId));
  const nomeNegozioDi = (id: string) => { const n = dati.negozi.find((x) => x.id === id); return n ? (n.name ?? n.code ?? 'negozio') : 'altro negozio'; };
  const { toast } = useToast();
  const { profile } = useAuth();
  // il piano che vale per il mese lo toglie o lo sostituisce solo chi l'ha creato, oppure un Super Advisor
  // (Patrizio, 23/12/2026, migration 610: il database lo controlla comunque)
  const puoToccareScelto = (p: Piano) => p.created_by === profile?.id || profile?.role === 'super_advisor';
  const chiNonPuo = (p: Piano, cosa: string) =>
    `«${p.nome}» è il piano che vale per il mese e l'ha creato ${p.created_by_nome ?? "un'altra persona"}: ${cosa} solo chi l'ha creato, oppure un Super Advisor.`;
  // conferme dentro il gestionale, non del browser (Patrizio, 26/11/2026)
  const { conferma } = useConferma();
  // ?mese=AAAA-MM nell'indirizzo (il link della mail del giro, 04/12/2026) vince sull'ultimo mese visto
  const [mese, setMese] = useState(() => {
    const dalLink = new URLSearchParams(window.location.search).get('mese');
    return dalLink && /^\d{4}-\d{2}$/.test(dalLink) ? dalLink : ultimoMeseScelto ?? meseSuccessivo(oggiRoma().slice(0, 7), 1);
  });
  useEffect(() => { ultimoMeseScelto = mese; }, [mese]);
  const [piani, setPiani] = useState<Piano[]>([]);
  const [eHr, setEHr] = useState(false);
  const [chiuso, setChiuso] = useState(false);
  // Straordinario scritto a mano (migration 408): dove la colonna manca non si legge, non si scrive e non si ricalcola.
  const [ha408, setHa408] = useState(false);
  useEffect(() => {
    let vivo = true;
    supabase.from('shifts').select('straordinario_a_mano' as never).limit(1).then((r) => { if (vivo) setHa408(!r.error); });
    return () => { vivo = false; };
  }, [companyId]);
  const [aperto, setAperto] = useState<string | null>(null);
  const [versione, setVersione] = useState(0);
  // Il giro del piano scelto con la referente (03/12/2026, migration 531): null = nessun giro o 531 assente.
  // undefined = non ancora letto (o lettura non riuscita): i turni restano fermi finché non si sa.
  const [giroPiano, setGiroPiano] = useState<{ giro: Giro; modifiche: ModificaGiro[]; assenze: AssenzaGiro[] } | null | undefined>(undefined);
  const [turniPiano, setTurniPiano] = useState<TurnoDb[]>([]);
  const [liberiPiano, setLiberiPiano] = useState<{ employee_id: string; data: string }[]>([]);
  const [lavoro, setLavoro] = useState<string | null>(null);
  const [caricamento, setCaricamento] = useState(true);
  const [sim, setSim] = useState<Simulazione | null>(null);
  const [simRegola, setSimRegola] = useState<RegolaWeekend>('nessuno');
  const [ferieRegistrate, setFerieMese] = useState<{ employee_id: string; data: string; ore: number; tipo: string; creato_il: string; id: string; request_id: string; stato_richiesta: string; proposta?: boolean }[]>([]);
  // Ferie e permessi in linea con il mese (Patrizio, 14/11/2026; migration 411): i ratei del tabulato
  // delle paghe e tutti i giorni di ferie con la voce. Dove la 411 manca non si propone niente.
  const [ha411, setHa411] = useState(false);
  // chi può decidere le ferie (anche l'elenco HR con un profilo di sola lettura) approva, sposta e toglie le proposte
  const [decideFerie, setDecideFerie] = useState(false);
  const [ratei, setRatei] = useState<{ disponibile: boolean; ratei: RateoPersona[] }>({ disponibile: false, ratei: [] });
  const [giorniVoce, setGiorniVoce] = useState<GiornoFerieDb[]>([]);
  const [giorniMax, setGiorniMax] = useState(6);
  // Giorni in cui ognuno puo' lavorare (employee_availability): valgono per piani e simulazioni.
  const [disponibilita, setDisponibilita] = useState<Map<string, Accordo>>(new Map());
  // Trasferte delle settimane del mese (tutta l'azienda): lavoro fuori dal negozio.
  const [trasferte, setTrasferte] = useState<Trasferta[]>([]);
  // alta e bassa stagione del negozio per le ferie proposte (495); vuote dove la tabella manca
  const [stagioni, setStagioni] = useState<StagioneFerie[]>([]);
  // I turni che valgono nei giorni dell'altro mese delle settimane a cavallo (Patrizio, 30/11/2026:
  // «i giorni di novembre non li vedo»): in grigio, in sola lettura, come nel piano settimanale.
  // tutti i negozi: le ore lavorate altrove nei giorni dell'altro mese tolgono ore alla settimana come nel motore
  const [turniAltroMese, setTurniAltroMese] = useState<{ employee_id: string; outlet_id: string; data: string; inizio: string; fine: string; pausa_minuti: number }[]>([]);
  // false se turni, piani o ferie dell'altro mese non si leggono: allora vale la quota salvata nel piano
  const [altroMeseLetto, setAltroMeseLetto] = useState(false);
  // ferie e permessi approvati nei giorni dell'altro mese delle settimane a cavallo: tolgono ore alla settimana (30/11/2026)
  const [ferieAltroMese, setFerieAltroMese] = useState<{ employee_id: string; data: string; ore: number; tipo: string }[]>([]);
  // Modifica a mano di un turno dal calendario del mese (solo HR).
  const [editorMese, setEditorMese] = useState<{ employeeId: string; data: string; turno: TurnoDb | null } | null>(null);
  // Giorni di riposo preferiti di ognuna (employee_riposi), per scrivere «riposo preferito» o «riposo aziendale» (01/12/2026)
  const [riposiPreferiti, setRiposiPreferiti] = useState<Map<string, number[]>>(new Map());
  useEffect(() => {
    let vivo = true;
    if (!companyId) return;
    caricaRiposi(companyId).then((r) => { if (vivo) setRiposiPreferiti(r.preferiti); }).catch(() => undefined);
    return () => { vivo = false; };
  }, [companyId]);
  // Spostare un turno trascinandolo su un'altra casella (Patrizio, 29/10/2026).
  const [trascinato, setTrascinato] = useState<string | null>(null);
  const [mossa, setMossa] = useState<{ turno: TurnoDb; versoId: string; versoData: string } | null>(null);
  const [regolePiano, setRegolePiano] = useState<RegoleTurni>(REGOLE_DEFAULT);
  const [giorniForti, setGiorniForti] = useState<Set<string>>(new Set());
  // Proposta di ferie per le ore di contratto che restano non usate.
  // Dove mettere le ore che avanzano: le finestre migliori del mese (traffico MODA).
  const [dove, setDove] = useState<{ employeeId: string; nome: string; ore: number; finestre: FinestraSuggerita[] | null; residui?: Record<string, number> } | null>(null);
  const [proposta, setProposta] = useState<{ employeeId: string; nome: string; ore: number; giorni: FeriaProposta[] } | null>(null);
  // i giorni a negozio chiuso delle settimane intere del mese (anche dell'altro mese): il loro
  // contratto e' gia' pagato, come in contrattoIntero del motore e nel giro (22/12/2026)
  const [chiusiSettimane, setChiusiSettimane] = useState<Set<string>>(new Set());
  const [giorniApertura, setGiorniApertura] = useState<Map<string, { apre: number; chiude: number; chiuso: boolean; chiusura?: { dalle: number; alle: number }; speciale?: boolean; evento?: string | null }>>(new Map());
  // eventi e giorni speciali del calendario: chi ha «anche i giorni speciali» lavora anche fuori dai suoi giorni (494)
  const specialeIl = (d: string) => { const g = giorniApertura.get(d); return !!g && (!!g.speciale || !!g.evento); };

  const dateMese = useMemo(() => dateDelMese(mese), [mese]);

  const carica = useCallback(async () => {
    setCaricamento(true);
    const settimaneMese = [...new Set(dateMese.map(lunediDi))].flatMap(giorniDellaSettimana);
    const [p, hr, ch, disp, tr, df] = await Promise.all([
      supabase.from('shift_plans').select('*').eq('company_id', companyId).eq('outlet_id', outletId).eq('mese', `${mese}-01`).order('created_at'),
      supabase.rpc('organico_e_hr'),
      supabase.rpc('turni_mese_chiuso', { p_company: companyId, p_data: `${mese}-01` }),
      caricaDisponibilita(companyId).catch(() => new Map<string, Accordo>()),
      caricaTrasferte(companyId, settimaneMese[0], settimaneMese[settimaneMese.length - 1]).catch(() => [] as Trasferta[]),
      puoDecidereFerie().catch(() => false),
    ]);
    setDecideFerie(df);
    setDisponibilita(disp);
    setStagioni(await caricaStagioni());
    setTrasferte(tr);
    const fuoriDate = settimaneMese.filter((d) => !d.startsWith(mese));
    if (fuoriDate.length) {
      const [tf, pf, ff] = await Promise.all([
        supabase.from('shifts').select('employee_id, data, inizio, fine, pausa_minuti, plan_id, outlet_id, origine, stato')
          .eq('company_id', companyId).in('data', fuoriDate).neq('stato', 'annullato'),
        supabase.from('shift_plans').select('id, outlet_id, mese, stato, simulazione, created_at').eq('company_id', companyId)
          .in('mese', [...new Set(fuoriDate.map((d) => `${d.slice(0, 7)}-01`))]),
        caricaGiorniFerie(companyId, fuoriDate[0], fuoriDate[fuoriDate.length - 1]).catch(() => null),
      ]);
      setFerieAltroMese((ff ?? []).filter((x) => fuoriDate.includes(x.data) && STATI_FERIE_APPROVATE.includes(x.stato_richiesta) && GIORNI_FERIE_VALIDI.includes(x.stato_giorno))
        .map((x) => ({ employee_id: x.employee_id, data: x.data, ore: Number(x.ore), tipo: x.tipo })));
      // se non si leggono resta vuoto: e' solo da vedere, il conto delle ore lo fa il calcolo del piano
      setTurniAltroMese(tf.error || pf.error ? [] : turniCheValgono(
        (tf.data as unknown as { employee_id: string; data: string; inizio: string; fine: string; pausa_minuti: number | null; plan_id: string | null; outlet_id: string; origine: string | null; stato: string | null }[]) ?? [],
        (pf.data as PianoDelMese[] | null) ?? [],
      ).map((x) => ({ employee_id: x.employee_id, outlet_id: x.outlet_id, data: x.data, inizio: x.inizio.slice(0, 5), fine: x.fine.slice(0, 5), pausa_minuti: x.pausa_minuti ?? 0 })));
      setAltroMeseLetto(!tf.error && !pf.error && ff != null);
    } else { setTurniAltroMese([]); setFerieAltroMese([]); setAltroMeseLetto(false); }
    if (p.error) toast({ type: 'error', message: `Piani non caricati: ${p.error.message}` });
    const lista = ((p.data as Piano[]) ?? []);
    setPiani(lista);
    setEHr(!!hr.data);
    setChiuso(!!ch.data);
    setAperto((a) => (a && lista.some((x) => x.id === a) ? a : lista.find((x) => x.stato === 'scelto')?.id ?? null));
    setCaricamento(false);
  }, [companyId, outletId, mese, toast, dateMese, versione]);
  useEffect(() => { carica(); }, [carica]);

  useEffect(() => {
    if (!aperto) { setTurniPiano([]); setLiberiPiano([]); return; }
    let vivo = true;
    void (async () => {
      const [t, l] = await Promise.all([
        supabase.from('shifts').select(`id, employee_id, data, inizio, fine, pausa_minuti, stato, origine, straordinario, ore_straordinario${ha408 ? ', straordinario_a_mano, straordinario_motivo' : ''}` as never).eq('plan_id', aperto).neq('stato', 'annullato'),
        supabase.from('shift_plan_weekend_off').select('employee_id, data').eq('plan_id', aperto),
      ]);
      if (!vivo) return;
      // Prima i turni: devono comparire anche se le ferie tardano o non arrivano.
      setTurniPiano(((t.data as unknown as TurnoDb[]) ?? []).map((x) => ({ ...x, inizio: t5(x.inizio), fine: t5(x.fine) })));
      setLiberiPiano((l.data as { employee_id: string; data: string }[]) ?? []);
      // Ferie e permessi del mese (approvati o in attesa), per vederli nelle caselle.
      try {
        // per il residuo servono tutti i giorni dopo la data del saldo delle paghe
        const rt = await caricaRatei(companyId);
        const gv = await caricaGiorniConVoce(companyId, dalSaldo(rt.ratei), dateMese[dateMese.length - 1]);
        if (!vivo) return;
        setHa411(gv.ha411);
        setRatei(rt);
        setGiorniVoce(gv.giorni);
        // le proposte di questo piano (bozze del sistema) si vedono nel calendario come le ferie, distinte;
        // le voci dello stesso giorno (ferie a ore e permesso) stanno in una casella sola
        const proposte = new Map<string, GiornoFerieDb[]>();
        for (const g of gv.giorni) if (eProposta(g) && g.plan_id === aperto && g.data >= dateMese[0]) proposte.set(g.request_id, [...(proposte.get(g.request_id) ?? []), g]);
        const fe = [
          ...gv.giorni.filter((x) => x.data >= dateMese[0]).map((x) => ({ ...x, proposta: false })),
          ...[...proposte.values()].map((gg) => ({
            ...gg[0], ore: gg.reduce((a, x) => a + x.ore, 0), tipo: gg.some((x) => x.tipo === 'giornata') ? 'giornata' : 'ore',
            stato_richiesta: 'inviata', stato_giorno: 'richiesto', proposta: true,
          })),
        ];
        const [rr, oo, sp] = await Promise.all([
          supabase.from('outlet_shift_rules').select('*').eq('outlet_id', outletId).maybeSingle(),
          supabase.from('outlet_opening_hours').select('*').eq('outlet_id', outletId),
          supabase.from('outlet_special_days').select('*').eq('outlet_id', outletId).gte('data', lunediDi(dateMese[0])).lte('data', giorniDellaSettimana(lunediDi(dateMese[dateMese.length - 1]))[6]),
        ]);
        if (!vivo) return;
        const regoleQui = regoleDellaSede(regoleDaRiga(rr.data as Parameters<typeof regoleDaRiga>[0]), sede);
        setRegolePiano(regoleQui);
        // i giorni in cui lo straordinario e' ammesso (giorni caldi ed eventi): servono a
        // ricalcolarlo dopo una modifica a mano (Patrizio, 12/11/2026); solo dove ci sono i giorni caldi
        let forti = new Set<string>();
        if (regoleQui.giorniPieni) {
          try {
            const ev = await caricaEventi(companyId, dateMese[0], dateMese[dateMese.length - 1]);
            forti = new Set(costruisciGiorni(dateMese,
              (oo.data as { giorno: number; chiuso: boolean; apre: string | null; chiude: string | null }[]) ?? [], [],
              (sp.data as { data: string; chiuso: boolean; apre: string | null; chiude: string | null; persone_extra: number; nota: string | null }[]) ?? [],
              eventiDelNegozio(ev.righe.map(eventoDaRiga) as EventoNegozio[], outletId), apertura, opzioniGiorni(regoleQui))
              .filter((g) => !g.chiuso && (g.straordinariCaldo || g.straordinari)).map((g) => g.data));
          } catch { /* senza eventi non si ricalcola */ }
        }
        if (!vivo) return;
        setGiorniForti(forti);
        // nei giorni delle pulizie prima dell'apertura (migration 468) il turno puo' cominciare prima
        // se la lettura non riesce l'editor resta sull'orario di apertura (i turni delle 9 si rifiutano, non si perdono)
        const serviziQui = await caricaServizi(outletId, dateMese[0], dateMese[dateMese.length - 1]).catch(() => null);
        if (!vivo) return;
        {
          const dateSett = [...new Set(dateMese.map(lunediDi))].flatMap(giorniDellaSettimana);
          setChiusiSettimane(new Set(costruisciGiorni(dateSett,
            (oo.data as { giorno: number; chiuso: boolean; apre: string | null; chiude: string | null }[]) ?? [], [],
            (sp.data as { data: string; chiuso: boolean; apre: string | null; chiude: string | null; persone_extra: number; nota: string | null }[]) ?? [], [], apertura, opzioniGiorni(regoleQui))
            .filter((g) => g.chiuso).map((g) => g.data)));
        }
        setGiorniApertura(new Map(costruisciGiorni(dateMese,
          (oo.data as { giorno: number; chiuso: boolean; apre: string | null; chiude: string | null }[]) ?? [], [],
          (sp.data as { data: string; chiuso: boolean; apre: string | null; chiude: string | null; persone_extra: number; nota: string | null }[]) ?? [], [], apertura, opzioniGiorni(regoleQui))
          .map((g) => [g.data, { apre: g.chiuso ? g.apre : aperturaConPulizie(g.data, g.apre, serviziQui), chiude: g.chiude, chiuso: g.chiuso, ...(g.chiusura ? { chiusura: g.chiusura } : {}) }])));
        setFerieMese(fe.filter((x) => STATI_FERIE_APPROVATE.includes(x.stato_richiesta) && GIORNI_FERIE_VALIDI.includes(x.stato_giorno)));
        setGiorniMax(regoleQui.giorniLavoroMax);
      } catch { setFerieMese([]); setGiorniVoce([]); }
    })();
    return () => { vivo = false; };
  }, [aperto, versione, companyId, outletId, dateMese, ha408, sede]);

  // Chi lavora in questo negozio nel mese.
  const persone = useMemo(() => dati.schede
    .map((s) => ({ scheda: s, perGiorno: dateMese.map((d) => personaAllaData(s, dati.eventi, d)) }))
    .filter((x) => x.perGiorno.some((p) => p.outletId === outletId && p.stato === 'in_servizio'))
    .sort((a, b) => nomePersona(a.scheda).localeCompare(nomePersona(b.scheda), 'it')), [dati, dateMese, outletId]);

  // Ferie e permessi approvati valgono le ore scritte nel piano ferie (Patrizio,
  // 28/10/2026); solo se mancano, la giornata vale ore settimanali / 6.
  const ferieTutte = useMemo(() => {
    const oreSett = new Map(persone.map(({ scheda, perGiorno }) => [scheda.id, perGiorno.find((p) => p.outletId === outletId && p.stato === 'in_servizio')?.ore ?? null]));
    return ferieRegistrate.map((x) => ({ ...x, ore: oreFerieGiorno(x.tipo, Number(x.ore), oreSett.get(x.employee_id) ?? null, regolePiano) }));
  }, [ferieRegistrate, persone, outletId, regolePiano]);

  const oreOggi = (perGiorno: ReturnType<typeof personaAllaData>[]) => perGiorno.find((p) => p.outletId === outletId && p.stato === 'in_servizio')?.ore ?? null;
  const numero = (v: string | undefined) => {
    const n = Number(String(v ?? '').replace(',', '.'));
    return v != null && v.trim() !== '' && Number.isFinite(n) && n >= 0 ? n : null;
  };

  // I dati del mese per calcolare un piano: si caricano una volta e servono sia
  // per creare le varianti sia per la prova delle ferie (Patrizio, 28/10/2026).
  const caricaBase = async (): Promise<BaseMese | null> => {
    // Settimane intere che toccano il mese.
    const settimane = [...new Set(dateMese.map(lunediDi))];
    const tutte = settimane.flatMap(giorniDellaSettimana);
    const [o, f, s, r, ev, tr, fe, sl, storico, fuori] = await Promise.all([
      supabase.from('outlet_opening_hours').select('*').eq('outlet_id', outletId),
      supabase.from('outlet_staffing_needs').select('giorno, dalle, alle, persone, origine').eq('outlet_id', outletId),
      supabase.from('outlet_special_days').select('*').eq('outlet_id', outletId).gte('data', tutte[0]).lte('data', tutte[tutte.length - 1]),
      supabase.from('outlet_shift_rules').select('*').eq('outlet_id', outletId).maybeSingle(),
      // eventi, con le regole dei periodi speciali dove ci sono (migration 405)
      caricaEventi(companyId, tutte[0], tutte[tutte.length - 1]),
      caricaStoricoNegozio(companyId, outletId),
      // anche i giorni dell'altro mese nelle settimane a cavallo: tolgono ore alla settimana
      caricaGiorniFerie(companyId, tutte[0], tutte[tutte.length - 1]),
      supabase.from('v_leave_disponibilita').select('employee_id, residuo_disponibile').eq('company_id', companyId),
      // Sabati e domeniche liberi dei piani scelti prima di questo mese: lo storico della rotazione.
      supabase.from('shift_plan_weekend_off').select('employee_id, data, shift_plans!inner(stato, outlet_id, mese)').eq('company_id', companyId).lt('data', `${mese}-01`),
      // Settimana intera anche a cavallo di due mesi (Patrizio, 28/10/2026): i
      // turni veri dei giorni dell'altro mese (piano scelto, piano settimanale,
      // turni a mano, in qualunque negozio) tolgono ore alla settimana.
      supabase.from('shifts').select('employee_id, data, inizio, fine, pausa_minuti, plan_id, outlet_id, origine, stato').eq('company_id', companyId)
        .in('data', tutte.filter((d) => !d.startsWith(mese))).neq('stato', 'annullato'),
    ]);
    const orari = (o.data as { giorno: number; chiuso: boolean; apre: string | null; chiude: string | null }[]) ?? [];
    if (!orari.length) { toast({ type: 'error', message: `Mancano gli orari di ${nomeNegozio}: inseriscili in «Orari e calendario».` }); return null; }
    const eventi = eventiDelNegozio(ev.righe.map(eventoDaRiga) as EventoNegozio[], outletId);
    // scarico merce e pulizie prima dell'apertura (migration 468): dove le tabelle mancano, niente
    let servizi: Awaited<ReturnType<typeof caricaServizi>> = null;
    try { servizi = await caricaServizi(outletId, tutte[0], tutte[tutte.length - 1]); }
    catch (e) { toast({ type: 'error', message: `Piano non calcolato: ${e instanceof Error ? e.message : 'errore'}. Riprova fra poco.` }); return null; }
    const regole = { ...regoleDellaSede(regoleDaRiga(r.data as Parameters<typeof regoleDaRiga>[0]), sede), servizi };
    // le scelte del negozio sui giorni caldi (12/11/2026): dove sono spente i giorni restano quelli di prima
    const giorni = costruisciGiorni(tutte, orari, (f.data as { giorno: number; dalle: string; alle: string; persone: number; origine: string }[]) ?? [],
      (s.data as { data: string; chiuso: boolean; apre: string | null; chiude: string | null; persone_extra: number; nota: string | null }[]) ?? [], eventi, apertura, opzioniGiorni(regole));

    // Traffico: quello del negozio; se non ne ha (negozio nuovo), quello del negozio di
    // riferimento delle regole, altrimenti la media degli altri (caricaStoricoNegozio).
    const st = tr.storico;
    const nomeRif = tr.riferimentoId ? nomeNegozioDi(tr.riferimentoId) : '';
    const atteso = new Map<string, number[]>();
    const fonti = new Set<string>();
    for (const d of tutte) {
      // la Sede è un ufficio: il traffico MODA dei negozi non c'entra, comandano le fasce (18/12/2026)
      const a = sede ? null : trafficoAtteso(st, d);
      if (a) { atteso.set(d, a.ore); if (d.startsWith(mese)) fonti.add(a.fonte); }
    }
    // Persone in piu' degli eventi e dei giorni speciali («Giorni chiusi e orari diversi»), sopra MODA.
    const extra = personeInPiu(tutte, (s.data as { data: string; persone_extra: number }[]) ?? [], eventi);
    const senzaLiberi = new Set(tutte.filter((d) => eventiDelGiorno(eventi, d).some((e) => e.blocca_ferie)));

    const saldi = new Map<string, number>();
    for (const x of ((sl.data as { employee_id: string | null; residuo_disponibile: number | null }[]) ?? [])) {
      if (x.employee_id) saldi.set(x.employee_id, (saldi.get(x.employee_id) ?? 0) + Number(x.residuo_disponibile ?? 0));
    }
    const storicoWeekend = new Map<string, number>();
    for (const x of ((storico.data as unknown as { employee_id: string; data: string; shift_plans: { stato: string; outlet_id: string } | { stato: string; outlet_id: string }[] }[]) ?? [])) {
      const pl = Array.isArray(x.shift_plans) ? x.shift_plans[0] : x.shift_plans;
      // solo sabati e domeniche: i riposi infrasettimanali scelti a mano non contano nella rotazione
      if (pl?.stato === 'scelto' && giornoIso(x.data) >= 6) storicoWeekend.set(x.employee_id, (storicoWeekend.get(x.employee_id) ?? 0) + 1);
    }
    const oreFuoriMese = new Map<string, Map<string, number>>();
    // Quali turni dell'altro mese contano: del piano scelto; senza piano scelto quelli settimanali
    // o, se non ce ne sono, quelli del piano piu' recente anche in bozza (12/11/2026: dicembre
    // creato prima di scegliere novembre non vedeva il lunedi' 30/11 appena pianificato).
    const mesiFuori = [...new Set(tutte.filter((d) => !d.startsWith(mese)).map((d) => `${d.slice(0, 7)}-01`))];
    const pianiFuori = mesiFuori.length
      ? await supabase.from('shift_plans').select('id, outlet_id, mese, stato, simulazione, created_at').eq('company_id', companyId).in('mese', mesiFuori)
      : { data: [] as PianoDelMese[], error: null };
    // Senza i turni e i piani dell'altro mese la settimana a cavallo si conterebbe alla cieca
    // (riposo di legge, ore di contratto): meglio nessun piano che un piano sbagliato.
    if (fuori.error || pianiFuori.error) {
      throw new Error(`non riesco a leggere i turni dei giorni dell'altro mese (${(fuori.error ?? pianiFuori.error)?.message ?? 'errore'}): riprova fra poco`);
    }
    const righeFuori = (fuori.data as unknown as { employee_id: string; data: string; inizio: string; fine: string; pausa_minuti: number; plan_id: string | null; outlet_id: string; origine: string | null; stato: string | null }[]) ?? [];
    const valgonoFuori = turniCheValgono(righeFuori, (pianiFuori.data as PianoDelMese[] | null) ?? []);
    // chi ha chiuso le domeniche dell'altro mese in questo negozio: non apre il lunedì fisso dopo (27/11/2026)
    const chiusiDomenicaPrima = new Map(tutte.filter((d) => !d.startsWith(mese) && giornoIso(d) === 7)
      .map((d) => [d, chiHaChiuso(valgonoFuori.filter((x) => x.outlet_id === outletId).map((x) => ({ employeeId: x.employee_id, data: x.data, fine: x.fine.slice(0, 5) })), d)]));
    for (const x of valgonoFuori) {
      const m = oreFuoriMese.get(x.employee_id) ?? new Map<string, number>();
      m.set(x.data, (m.get(x.data) ?? 0) + oreLavorate({ inizio: x.inizio.slice(0, 5), fine: x.fine.slice(0, 5), pausaMinuti: x.pausa_minuti ?? 0 }));
      oreFuoriMese.set(x.employee_id, m);
    }
    const [gl, coppiePrima, lunediPrima, riposi, rf, abilitazioni, prefSaldo] = await Promise.all([caricaGiorniLiberi(companyId), caricaCoppiePrima(companyId, outletId, `${mese}-01`),
      regole.lunediDue ? caricaLunediPrima(companyId, outletId, `${mese}-01`) : Promise.resolve([] as string[]),
      caricaRiposi(companyId).catch((): RiposiPersone => ({ preferiti: new Map(), mai: new Map(), disponibile: false })),
      caricaRegoleFerie(outletId).catch(() => ({ riga: null, disponibile: false })),
      // chi puo' aprire e chiudere (16/11/2026): null dove le colonne mancano, e la regola resta spenta
      caricaAbilitazioni(companyId).catch((): Map<string, Abilitazione> | null => null),
      caricaSaldoPreferiti(companyId, outletId, `${mese}-01`)]);
    // eventi del negozio come li legge la scheda 7: la voce scritta sull'evento comanda
    const eventiFerie: EventoFerie[] = ev.righe.filter((x) => { const ids = x.outlet_ids as string[] | null; return !Array.isArray(ids) || !ids.length || ids.includes(outletId); })
      .map((x) => {
        const reg = (x.regole && typeof x.regole === 'object' ? x.regole : {}) as { ferie?: unknown; permessi?: unknown };
        return {
          nome: String(x.nome ?? ''), data_dal: String(x.data_dal ?? ''), data_al: String(x.data_al ?? x.data_dal ?? ''), blocca_ferie: !!x.blocca_ferie,
          tipo: x.tipo === 'giorno' || x.tipo === 'periodo' ? x.tipo : null,
          ferie: typeof reg.ferie === 'boolean' ? reg.ferie : null, permessi: typeof reg.permessi === 'boolean' ? reg.permessi : null,
        };
      });
    return {
      tutte, giorni, regole, atteso, extra, senzaLiberi, saldi, storicoWeekend, oreFuoriMese, chiusiDomenicaPrima,
      eventiFerie, regoleFerie: rf.riga ? regoleFerieDaRiga(rf.riga as Parameters<typeof regoleFerieDaRiga>[0]) : null,
      giorniLiberi: gl.mappa, haGiorniLiberi: gl.disponibile, coppiePrima, lunediPrima, prefSaldo, riposi, abilitazioni,
      ferie: fe.filter((x) => STATI_FERIE_APPROVATE.includes(x.stato_richiesta) && GIORNI_FERIE_VALIDI.includes(x.stato_giorno)),
      fonte: atteso.size
        ? `${tr.fonte === 'propria' ? 'traffico MODA del negozio' : tr.fonte === 'riferimento' ? `traffico MODA di ${nomeRif} (negozio di riferimento: questo ${tr.storicoCorto ? `ha meno di ${MESI_STORICO_PROPRIO} mesi di traffico suo` : 'non ha storico'})` : 'media degli altri negozi (questo non ha storico)'}: ${[...fonti].join(', ')}; ${regole.sogliaFeriali === regole.sogliaWeekend ? `${regole.sogliaFeriali} ingressi per addetto` : `${regole.sogliaFeriali} ingressi per addetto nei feriali, ${regole.sogliaWeekend} nel weekend`} (soglia provvisoria)`
        : 'nessun traffico: fabbisogno di «Fabbisogno e traffico»',
    };
  };

  // Il piano di una regola sui dati del mese: le ipotesi della simulazione e le
  // ferie tolte per prova (chiavi «persona|data») cambiano solo il calcolo.
  // Nelle settimane a cavallo le trasferte dei giorni dell'altro mese sono ore gia' lavorate.
  const conTrasferteFuori = (base: Map<string, Map<string, number>>) => {
    const out = new Map([...base].map(([k, v]) => [k, new Map(v)]));
    for (const t of trasferte.filter((x) => !x.data.startsWith(mese))) {
      const m = out.get(t.employeeId) ?? new Map<string, number>();
      m.set(t.data, (m.get(t.data) ?? 0) + oreTrasferta(t));
      out.set(t.employeeId, m);
    }
    return out;
  };
  // Regole dell'11 e del 12/11/2026 per il motore: giorno libero, lunedi' con responsabile o vice,
  // coppie a rotazione; dove il negozio ha i giorni caldi, responsabile e vice con la scelta
  // provvisoria (piu' ore di contratto, poi anzianita') e i riposi preferiti e vietati di ognuna.
  const nuoveDelNegozio = (b: BaseMese, regole: RegoleTurni, personePiano: PersonaPiano[]) => {
    const negozio = dati.negozi.find((n) => n.id === outletId);
    const aTurnazione = regole.riposiMinSettimana != null;
    // dal 01/12/2026 in tutti i negozi solo i giorni liberi decisi a mano: quello scelto dal sistema non e' fisso
    const manuali = new Map([...b.giorniLiberi].filter(([, g]) => g.origine === 'manuale').map(([id, g]) => [id, g.giorno]));
    const preferiti = new Map(b.riposi.preferiti);
    if (aTurnazione) for (const [id, g] of manuali) if (g >= 1 && g <= 5) preferiti.set(id, [...new Set([...(preferiti.get(id) ?? []), g])]);
    const g = regole.giorniPieni
      ? guidaConRipiego(negozio?.referente_employee_id ?? null, negozio?.vice_referente_employee_id ?? null,
        personePiano.filter((p) => (p.oreSettimana ?? 0) > 0 && !p.id.startsWith(ID_NUOVA))
          .map((p) => ({ id: p.id, ore: p.oreSettimana ?? 0, assunta: dati.schede.find((x) => x.id === p.id)?.data_assunzione ?? null })))
      : { responsabile: negozio?.referente_employee_id ?? null, vice: negozio?.vice_referente_employee_id ?? null };
    return {
      giornoLibero: aTurnazione ? new Map<string, number>() : manuali,
      guida: regole.giorniPieni ? (g.responsabile && g.vice ? [g.responsabile, g.vice] : []) : guidaDelNegozio(negozio),
      responsabile: g.responsabile,
      vice: g.vice,
      coppiePrima: b.coppiePrima,
      lunediPrima: b.lunediPrima,
      prefSaldo: b.prefSaldo,
      // chi puo' aprire e chiudere: le persone in forza (le nuove della simulazione non sono abilitate)
      chiavi: chiaviDelNegozio(personePiano.filter((p) => (p.oreSettimana ?? 0) > 0).map((p) => p.id), b.abilitazioni,
        // come il piano settimanale: responsabile e vice, anche se ce n'e' una sola
        [g.responsabile, g.vice].filter((x): x is string => !!x)),
      ...(preferiti.size || b.riposi.mai.size ? { riposi: { preferiti, mai: b.riposi.mai } } : {}),
    };
  };
  // Il contesto del mese per gli avvisi della referente: si fotografa quando il piano parte per il negozio,
  // perché il computer del negozio non legge orari, traffico, ferie e regole (03/12/2026).
  const contestoDelGiro = async (): Promise<ContestoGiro | null> => {
    const b = await caricaBase();
    if (!b) return null;
    const { tutte, regole } = b;
    const speciale = (x: string) => b.giorni.some((g) => g.data === x && (g.speciale || !!g.evento));
    const righe = persone.map(({ scheda, perGiorno }) => {
      const oreSett = oreOggi(perGiorno);
      const suoFerie = b.ferie.filter((x) => x.employee_id === scheda.id);
      const nonDisponibile = new Set([
        ...dateMese.filter((d, i) => perGiorno[i].outletId !== outletId || perGiorno[i].stato !== 'in_servizio'),
        ...suoFerie.filter((x) => x.tipo === 'giornata').map((x) => x.data),
        ...tutte.filter((d) => !puoLavorareIl(disponibilita, scheda.id, d, speciale)),
        ...trasferte.filter((x) => x.employeeId === scheda.id).map((x) => x.data),
      ]);
      const ferieOre = suoFerie.reduce((m, x) => m.set(x.data, (m.get(x.data) ?? 0) + oreFerieGiorno(x.tipo, Number(x.ore), oreSett, regole)), new Map<string, number>());
      return {
        giro: { id: scheda.id, nome: nomePersona(scheda), oreSett, nonDisponibile, ferieOre, trasfOre: orePerData(trasferte.filter((x) => x.data.startsWith(mese)), scheda.id),
          fuoriServizio: dateMese.filter((d, i) => perGiorno[i].outletId !== outletId || perGiorno[i].stato !== 'in_servizio') },
        piano: { id: scheda.id, oreSettimana: oreSett, nonDisponibile, oreFerie: ferieOre } as PersonaPiano,
      };
    });
    const nuove = nuoveDelNegozio(b, regole, righe.map((r) => r.piano));
    return costruisciContesto({
      mese, dateMese, giorniBase: b.giorni, atteso: b.atteso, extra: b.extra, regole,
      persone: righe.map((r) => r.giro), oreFuoriMese: conTrasferteFuori(b.oreFuoriMese),
      guida: { responsabile: nuove.responsabile, vice: nuove.vice }, giornoLibero: nuove.giornoLibero,
      riposi: nuove.riposi, lunediPrima: nuove.lunediPrima, chiavi: nuove.chiavi, fonte: b.fonte,
      // i turni dell'altro mese nelle settimane a cavallo, per vederli in grigio nel giro (22/12/2026)
      turniFuori: altroMeseLetto ? turniAltroMese.filter((x) => x.outlet_id === outletId) : undefined,
    });
  };
  const calcolaPiano = (b: BaseMese, regola: RegolaWeekend, ipotesi?: Simulazione, ferieTolte?: Set<string>,
    opz?: { ferieInPiu?: GiornoFerie[]; fermi?: TurnoDb[] }) => {
    const tolte = new Set([...(ferieTolte ?? []), ...(ipotesi?.ferieTolte ?? [])]);
    const ferieOk = [...b.ferie.filter((x) => !tolte.has(`${x.employee_id}|${x.data}`)), ...(opz?.ferieInPiu ?? [])];
    const { tutte, regole } = b;
    // Turni che il ricalcolo non tocca (messi a mano o pubblicati): per la persona sono ore già
    // fatte in un giorno che non è più libero, per il negozio sono presenza.
    const fermi = opz?.fermi ?? b.bloccate?.turni ?? [];
    const oreFermi = (id: string) => {
      const m = new Map<string, number>();
      for (const t of fermi.filter((x) => x.employee_id === id)) m.set(t.data, (m.get(t.data) ?? 0) + oreLavorate({ inizio: t.inizio, fine: t.fine, pausaMinuti: t.pausa_minuti ?? 0 }));
      return m;
    };

      const personePiano: PersonaPiano[] = persone.map(({ scheda, perGiorno }) => {
        // In simulazione le ore scritte sostituiscono quelle del contratto; vuoto = come oggi.
        const oreSett = (ipotesi ? numero(ipotesi.ore[scheda.id]) : null) ?? oreOggi(perGiorno);
        const suoFerie = ferieOk.filter((x) => x.employee_id === scheda.id);
        const soloWeekend = !!ipotesi?.soloWeekend[scheda.id];
        return {
          id: scheda.id,
          oreSettimana: oreSett,
          nonDisponibile: new Set([
            ...dateMese.filter((d, i) => perGiorno[i].outletId !== outletId || perGiorno[i].stato !== 'in_servizio'),
            ...suoFerie.filter((x) => x.tipo === 'giornata').map((x) => x.data),
            ...fermi.filter((x) => x.employee_id === scheda.id).map((x) => x.data),
            ...(soloWeekend ? tutte.filter((d) => ![0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay())) : []),
            // i giorni in cui non e' disponibile (es. Falchi: solo sabato e domenica)
            ...tutte.filter((d) => !puoLavorareIl(disponibilita, scheda.id, d, (x) => b.giorni.some((g) => g.data === x && (g.speciale || !!g.evento)))),
            // i giorni in trasferta
            ...trasferte.filter((x) => x.employeeId === scheda.id).map((x) => x.data),
          ]),
          // più voci nello stesso giorno (ferie a ore e permesso) si sommano
          oreFerie: suoFerie.reduce((m, x) => m.set(x.data, (m.get(x.data) ?? 0) + oreFerieGiorno(x.tipo, Number(x.ore), oreSett, regole)), new Map<string, number>()),
          // Chi entra o esce a meta' mese conta solo i giorni con il contratto.
          inServizio: new Set(dateMese.filter((d, i) => perGiorno[i].outletId === outletId && perGiorno[i].stato === 'in_servizio')),
          saldoOre: b.saldi.get(scheda.id) ?? 0,
          // accordi della scheda: le fasce orarie in cui puo' lavorare
          fasce: fasceDelle(disponibilita, scheda.id, tutte),
          // trasferte: ore di lavoro fuori dal negozio, il giorno non e' libero per un turno qui
          oreTrasferta: (() => {
            const m = orePerData(trasferte.filter((x) => x.data.startsWith(mese)), scheda.id);
            for (const [d, h] of oreFermi(scheda.id)) if (d.startsWith(mese)) m.set(d, (m.get(d) ?? 0) + h);
            return m;
          })(),
        };
      });
      // Persone nuove della simulazione: dal giorno indicato, ore scritte (vuoto = a chiamata).
      for (const n of ipotesi?.nuove ?? []) {
        const dal = n.dal || dateMese[0];
        personePiano.push({
          id: n.id,
          oreSettimana: numero(n.ore),
          nonDisponibile: new Set(tutte.filter((d) => d < dal
            || (n.soloWeekend && ![0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay())))),
          oreFerie: new Map(),
          inServizio: new Set(dateMese.filter((d) => d >= dal)),
          saldoOre: 0,
        });
      }
      // Anche la simulazione segue la regola di sempre (Patrizio, 20/10/2026):
      // fabbisogno dal traffico MODA e dalle persone che ci sono, mai da obiettivi.
      // Straordinari: la disponibilita' del singolo, vuoto = non ne fa.
      const straordinariPersona = new Map<string, number>([
        ...persone.map(({ scheda }) => [scheda.id, numero(ipotesi?.straord[scheda.id]) ?? 0] as [string, number]),
        ...(ipotesi?.nuove ?? []).map((n) => [n.id, numero(n.straord) ?? 0] as [string, number]),
      ]);
      const esito = pianificaMese({
        mese, giorni: b.giorni, persone: personePiano, regola, storicoWeekend: b.storicoWeekend, atteso: b.atteso, extra: b.extra, senzaLiberi: b.senzaLiberi, regole,
        straordinariPersona: ipotesi ? straordinariPersona : undefined,
        oreFuoriMese: conTrasferteFuori(b.oreFuoriMese),
        chiusiDomenicaPrima: b.chiusiDomenicaPrima,
        // le trasferte verso questo negozio segnate «coprono il negozio»
        fissi: [...copertureVerso(trasferte, outletId),
          ...fermi.map((t): Turno => ({ employeeId: t.employee_id, data: t.data, inizio: t.inizio, fine: t.fine, pausaMinuti: t.pausa_minuti ?? 0 }))],
        // regole dell'11/11/2026: giorno libero fisso, lunedi' con responsabile o vice, coppie a rotazione
        nuove: nuoveDelNegozio(b, regole, personePiano),
      });
      return { esito, straordinariPersona, tolte, personePiano };
  };

  // ── Ferie e permessi in linea con il mese (Patrizio, 14/11/2026) ──
  // Il primo giorno da leggere per i residui: il giorno dopo il saldo più vecchio delle paghe.
  const dalSaldo = (lista: RateoPersona[]) => {
    const saldi = lista.map((r) => r.saldoAllaData).filter((x): x is string => !!x).sort();
    return saldi.length && saldi[0] < dateMese[0] ? saldi[0] : dateMese[0];
  };
  const caricaStagioni = async (): Promise<StagioneFerie[]> => {
    const st = await (supabase as unknown as SupabaseClient).from('outlet_ferie_stagioni').select('dal, al, tipo').eq('outlet_id', outletId);
    return st.error ? [] : ((st.data as StagioneFerie[] | null) ?? []);
  };
  const giorniInServizio = (perGiorno: ReturnType<typeof personaAllaData>[]) => perGiorno.filter((x) => x.stato === 'in_servizio').length;
  const esistentiDa = (giorni: GiornoFerieDb[], planId: string | null): GiornoFerieEsistente[] => giorni.flatMap((g) => {
    const stato: GiornoFerieEsistente['stato'] | null = eProposta(g) ? (planId && g.plan_id === planId ? 'proposta' : null)
      : ['approvata', 'approvata_parziale', 'chiusa'].includes(g.stato_richiesta) && g.stato_giorno === 'approvato' ? 'approvato'
        : g.stato_richiesta === 'inviata' && g.stato_giorno === 'richiesto' ? 'in_attesa' : null;
    return stato ? [{ employeeId: g.employee_id, data: g.data, voce: g.voce, ore: g.ore, stato }] : [];
  });
  // I giorni in cui a una persona si può proporre una giornata di ferie o un permesso: dopo oggi,
  // feriali non festivi, mai nei giorni caldi né negli eventi, e dove la scheda 7 del negozio li ammette.
  const giornoPerProposta = (b: BaseMese, pp: PersonaPiano, d: string, cosa: 'ferie' | 'permessi') => {
    const g = b.giorni.find((x) => x.data === d);
    return !!g && d > oggiRoma() && d.startsWith(mese) && giornoIso(d) <= 5 && !g.chiuso && !g.caldo && !g.evento && !g.speciale
      && !festivitaItaliane(Number(d.slice(0, 4)))[d]
      && !!pp.inServizio?.has(d) && !pp.nonDisponibile.has(d) && !pp.oreFerie.get(d)
      && esitoRichiesta(d, cosa, b.eventiFerie, b.regoleFerie).ammessa;
  };
  /**
   * Le proposte del sistema per il mese: per ogni persona quello che matura nel mese meno quello
   * che è già chiesto o approvato (dall'app e dal gestionale), messo nei giorni più tranquilli.
   * Il piano si rifà senza e con le proposte: quelle che lasciano il negozio sotto le persone
   * minime, con una persona sola o qualcuno senza riposo si tolgono. null = non si propone
   * (la 411 non c'è, il tabulato delle paghe non si legge, mese chiuso).
   */
  // bloccati: giorni delle settimane bloccate (30/11/2026). Le proposte del piano che vi restano contano
  // come già proposte, così la quota di chi le ha non si propone due volte, e lì non ne nascono di nuove.
  const proponiInLinea = async (b: BaseMese, regola: RegolaWeekend, bloccati: Set<string> = b.bloccate?.giorni ?? new Set()) => {
    const rt = await caricaRatei(companyId);
    if (!rt.disponibile) return null;
    const gv = await caricaGiorniConVoce(companyId, dalSaldo(rt.ratei), dateMese[dateMese.length - 1]);
    if (!gv.ha411) return null;
    const pianoId = pianoAperto?.id ?? null;
    const tenute = new Set(pianoId && bloccati.size ? gv.giorni.filter((g) => eProposta(g) && g.plan_id === pianoId && bloccati.has(g.data)).map((g) => g.request_id) : []);
    const esistenti = [
      ...esistentiDa(gv.giorni, null),
      ...esistentiDa(gv.giorni.filter((g) => tenute.has(g.request_id)), pianoId),
      // le proposte delle settimane bloccate che tornano col piano nuovo (01/12/2026): contano già nella quota
      ...(b.bloccate?.ferie ?? []).map((f): GiornoFerieEsistente => ({ employeeId: f.employeeId, data: f.data, voce: f.voce as VoceFerie, ore: f.ore, stato: 'proposta' })),
    ];
    // alta e bassa stagione del negozio (495): dove la tabella manca non si propone niente
    const stagioni = await caricaStagioni();
    // Solo ferie, e solo dove il negozio ha scritto la bassa stagione (Patrizio, 30/11/2026: «non proporre i
    // permessi ma solo le ferie e solo dopo aver messo i mesi di alta e bassa stagione; finché i mesi non sono
    // specificati valgono solo le ferie richieste»). Senza bassa stagione la quota è 0: nessuna proposta.
    const quotaStagione = quotaDelMese(stagioni, mese) ?? 0;
    // in alta stagione niente proposte, anche dove il negozio non ha scritto periodi di bassa
    const inStagione = (d: string) => inBassaStagione(stagioni, d);
    const base = calcolaPiano(b, regola);
    const pp = new Map(base.personePiano.map((x) => [x.id, x]));
    const senzaTabulato: string[] = [];
    const daProporre = persone.flatMap(({ scheda, perGiorno }) => {
      const oreSett = oreOggi(perGiorno);
      if (!oreSett) return [];
      const suoi = rt.ratei.filter((r) => r.employeeId === scheda.id);
      if (!suoi.length) { senzaTabulato.push(nomePersona(scheda)); return []; }
      const quadro = quadroPersona({ ratei: suoi, giorni: esistenti.filter((g) => g.employeeId === scheda.id), mese, maturaIlMese: maturaIlMese(giorniInServizio(perGiorno)), quotaStagione })
        .map((q) => (q.voce === 'F01' ? q : { ...q, daProporre: 0 }));
      const oreGiornata = Math.round(oreFerieGiorno('giornata', 0, oreSett, b.regole) * 100) / 100;
      // solo giornate intere di ferie (30/11/2026): l'avanzo sotto la giornata non diventa una proposta a ore, resta da godere
      const giornateIntere = (ore: number) => (oreGiornata > 0 ? Math.floor((ore + 1e-6) / oreGiornata) * oreGiornata : 0);
      return [{ id: scheda.id, oreGiornata, daProporre: Object.fromEntries(quadro.map((q) => [q.voce, q.voce === 'F01' ? giornateIntere(q.daProporre) : 0])) }];
    });
    const negozio = dati.negozi.find((n) => n.id === outletId);
    const guida = [negozio?.referente_employee_id, negozio?.vice_referente_employee_id].filter((x): x is string => !!x);
    const ingressi = (d: string) => (b.atteso.get(d) ?? []).reduce((a, x) => a + x, 0);
    const misura = (e: EsitoPianoMese) => misuraPiano(e.giorni, e.turni, mese, e.senzaRiposo ?? []);
    const prima = misura(base.esito);
    const scelta = scegliGiorni({
      persone: daProporre,
      // il lunedì una fra responsabile e vice è in negozio: a loro il lunedì non si propone
      giorniPerGiornata: (id) => dateMese.filter((d) => giornoPerProposta(b, pp.get(id)!, d, 'ferie') && inStagione(d) && !bloccati.has(d) && !(giornoIso(d) === 1 && guida.includes(id))),
      // il permesso a ore va in un giorno in cui la persona ha un turno abbastanza lungo da accorciare
      giorniPerPermesso: (id) => dateMese.filter((d) => giornoPerProposta(b, pp.get(id)!, d, 'permessi') && inStagione(d) && !bloccati.has(d)
        && base.esito.turni.some((t) => t.employeeId === id && t.data === d && oreLavorate(t) >= b.regole.turnoMinOre + 2)),
      ingressi,
      postiLiberi: (d) => {
        // una settimana che è già sotto le persone minime non regge altre assenze
        if ((prima.sottoMinimo.get(lunediDi(d)) ?? 0) > 0.25) return 0;
        const g = b.giorni.find((x) => x.data === d);
        const disponibili = base.personePiano.filter((x) => x.oreSettimana && x.inServizio?.has(d) && !x.nonDisponibile.has(d)).length;
        return disponibili - Math.max(2, ...(g?.minimo ?? [1]));
      },
    });
    const comeFerie = (lista: PropostaFerie[]): GiornoFerie[] => lista.map((x) => ({ employee_id: x.employeeId, data: x.data, ore: x.ore, tipo: x.tipo, stato_richiesta: 'inviata', stato_giorno: 'richiesto' }));
    const rif = rifinisciProposte({
      proposte: scelta.proposte, prima,
      misura: (lista) => misura(lista.length ? calcolaPiano(b, regola, undefined, undefined, { ferieInPiu: comeFerie(lista) }).esito : base.esito),
    });
    const resti: RestoFerie[] = [...scelta.resti, ...rif.tolte.map((x): RestoFerie => ({ employeeId: x.employeeId, voce: x.voce, ore: x.ore, motivo: 'sotto_il_minimo' }))];
    const con = rif.proposte.length ? calcolaPiano(b, regola, undefined, undefined, { ferieInPiu: comeFerie(rif.proposte) }) : base;
    return { proposte: rif.proposte, resti, base, con, senzaTabulato };
  };

  // senzaFerie (Patrizio, 28/10/2026): il calendario dell'organico pieno, come se
  // nessuno avesse ferie o permessi; le ferie si inseriscono poi dal calendario.
  const creaPiano = async (regola: RegolaWeekend, ipotesi?: Simulazione, senzaFerie = false, senzaProposte = false) => {
    setLavoro(ipotesi ? 'simulazione' : `${senzaFerie ? 'senza-' : ''}${regola}`);
    try {
      const b0 = await caricaBase();
      if (!b0) return;
      // Le settimane bloccate del mese tornano uguali (Patrizio, 01/12/2026): anche dopo «Togli il piano».
      const bloccate = ipotesi ? null : await caricaSettimaneBloccate();
      const b: BaseMese = bloccate?.lunedi.length ? { ...b0, bloccate } : b0;
      const giorniFermi = b.bloccate?.giorni ?? new Set<string>();
      // Ferie e permessi in linea con il mese: solo nel piano vero «con ferie e permessi».
      const inLinea = !ipotesi && !senzaFerie && !chiuso && !senzaProposte ? await proponiInLinea(b, regola).catch((e: unknown) => {
        // niente silenzio: il piano nasce lo stesso, ma senza le proposte, e si dice perché
        toast({ type: 'warning', duration: 15000, message: `Le proposte di ferie non sono state calcolate (${e instanceof Error ? e.message : 'errore nella lettura dei dati'}): il piano viene creato senza. Per averle togli il piano e ricrealo.` });
        return null;
      }) : null;
      const { esito, straordinariPersona, tolte } = inLinea ? { ...inLinea.con, tolte: new Set<string>() }
        : calcolaPiano(b, regola, ipotesi, senzaFerie ? new Set(b.ferie.map((x) => `${x.employee_id}|${x.data}`)) : undefined);
      const straordDi = (e: EsitoPianoMese) => Object.values(e.persone).reduce((a, x) => a + x.straordinario, 0);
      const riepilogo: Riepilogo = {
        oreScoperte: esito.oreScoperte,
        oreVuote: esito.giorni.filter((g) => !g.chiuso && g.data.startsWith(mese))
          .reduce((a, g) => a + copertura(g, esito.turni).filter((c) => c < 1).length / 2, 0),
        oreRiserva: esito.oreRiserva,
        straordinario: Object.values(esito.persone).reduce((a, p) => a + p.straordinario, 0),
        fonte: b.fonte,
        turni: esito.turni.filter((t) => !giorniFermi.has(t.data)).length + (b.bloccate?.turni.length ?? 0),
        ...(esito.senzaRiposo?.length ? { senzaRiposo: esito.senzaRiposo.map((x) => ({ nome: nomePersona(dati.schede.find((q) => q.id === x.employeeId) ?? { nome: '', cognome: '' }), lunedi: x.lunedi })) } : {}),
        ...(senzaFerie ? { senzaFerie: true } : {}),
        ...(inLinea ? {
          ferieInLinea: {
            oreProposte: inLinea.proposte.reduce((a, x) => a + x.ore, 0), giornate: inLinea.proposte.filter((x) => x.tipo === 'giornata').length,
            resti: inLinea.resti.filter((x) => x.motivo !== 'meno_di_mezzora').map((x) => ({ employeeId: x.employeeId, nome: nomeDi(x.employeeId), ore: x.ore, motivo: x.motivo })),
            senza: { scoperte: inLinea.base.esito.oreScoperte, straordinario: straordDi(inLinea.base.esito) },
            con: { scoperte: esito.oreScoperte, straordinario: straordDi(esito) },
            senzaTabulato: inLinea.senzaTabulato,
          },
        } : {}),
        settimane: esito.settimane,
        persone: esito.persone,
        ...(b.bloccate?.lunedi.length ? { settimaneBloccate: b.bloccate.lunedi } : {}),
        // «In negozio»: le persone necessarie a organico pieno (mai piu' di quelle in servizio)
        bisogno: bisognoDelMese(esito),
        ...(ipotesi ? {
          ipotesi: {
            persone: persone.map(({ scheda, perGiorno }) => ({
              nome: nomePersona(scheda), oggi: oreOggi(perGiorno), ipotesi: numero(ipotesi.ore[scheda.id]), soloWeekend: !!ipotesi.soloWeekend[scheda.id],
              straordinari: straordinariPersona.get(scheda.id) ?? 0,
            })),
            ferieTolte: b.ferie.filter((x) => tolte.has(`${x.employee_id}|${x.data}`))
              .map((x) => ({ nome: nomePersona(persone.find((q) => q.scheda.id === x.employee_id)?.scheda ?? { nome: '', cognome: '' }), data: x.data })),
            nuove: ipotesi.nuove.map((n, i) => ({
              id: n.id, nome: n.nome.trim() || `Persona nuova ${i + 1}`, ore: numero(n.ore), soloWeekend: n.soloWeekend, dal: n.dal || dateMese[0],
              straordinari: straordinariPersona.get(n.id) ?? 0,
            })),
          },
          turniNuove: esito.turni.filter((t) => t.employeeId.startsWith(ID_NUOVA))
            .map((t) => ({ employee_id: t.employeeId, data: t.data, inizio: t.inizio, fine: t.fine, pausa_minuti: t.pausaMinuti })),
          liberiNuove: [...esito.weekendLiberi].flatMap(([data, ids]) => ids.filter((id) => id.startsWith(ID_NUOVA)).map((id) => ({ employee_id: id, data }))),
        } : {}),
      };
      const nome = `${ipotesi ? 'Simulazione · ' : ''}${NOMI_MESE[Number(mese.slice(5))].replace(/^./, (c) => c.toUpperCase())} ${mese.slice(0, 4)} · ${senzaFerie ? 'senza ferie · ' : ''}${ETICHETTE_REGOLA[regola]}`;
      const { data: pianoNuovo, error: e1 } = await supabase.from('shift_plans').insert([{
        company_id: companyId, outlet_id: outletId, mese: `${mese}-01`, nome, regola_weekend: regola, riepilogo, simulazione: !!ipotesi,
      }]).select('id').single();
      if (e1) throw e1;
      const planId = (pianoNuovo as { id: string }).id;
      // Le proposte di ferie e permessi: bozze legate al piano, da approvare, spostare o togliere. Si salvano
      // prima dei turni: se non si salvano (il profilo non scrive le richieste di ferie) il piano si rifà
      // senza proposte, così i turni non tengono conto di ferie che non esistono.
      // le proposte delle settimane bloccate tornano anche loro (01/12/2026), tranne nel piano rifatto senza proposte
      const proposteTenute: PropostaFerie[] = ipotesi || senzaFerie || senzaProposte || chiuso ? []
        : (b.bloccate?.ferie ?? []).map((f) => ({ employeeId: f.employeeId, data: f.data, voce: f.voce as VoceFerie, tipo: f.tipo, ore: f.ore }));
      const proposteDaSalvare = [...(inLinea?.proposte ?? []).filter((x) => !giorniFermi.has(x.data)), ...proposteTenute];
      if (proposteDaSalvare.length) {
        try {
          const { data: u } = await supabase.auth.getUser();
          await salvaProposte({
            companyId, planId, outletCode: dati.negozi.find((n) => n.id === outletId)?.code ?? null,
            titolo: `Proposta del piano di ${NOMI_MESE[Number(mese.slice(5))]} ${mese.slice(0, 4)}`,
            proposte: proposteDaSalvare, utenteId: u.user?.id ?? null, utenteNome: null,
          });
          if (inLinea?.proposte.length) toast({ type: 'success', duration: 12000, message: `Ferie proposte dal sistema: ${fmt(riepilogo.ferieInLinea?.oreProposte)} ore. Sono proposte: si approvano, si spostano o si tolgono nel riquadro «Ferie proposte».` });
        } catch (e) {
          // le proposte salvate a metà si tolgono prima del piano: se non si tolgono il piano resta, così
          // le si vede e le si toglie dal riquadro, invece di lasciarle senza piano
          try { await togliProposteDelPiano(planId); } catch (e2) {
            toast({ type: 'error', duration: 20000, message: `Alcune proposte di ferie sono rimaste salvate e non si sono tolte (${e2 instanceof Error ? e2.message : 'errore'}): apri il piano e toglile dal riquadro «Ferie proposte», poi togli il piano e ricrealo.` });
            setVersione((v) => v + 1);
            return;
          }
          await supabase.from('shift_plans').delete().eq('id', planId);
          toast({ type: 'warning', duration: 15000, message: `Le proposte di ferie e permessi non si sono salvate (${e instanceof Error ? e.message : 'errore'}): il piano viene creato senza. Le può far nascere chi può scrivere le richieste di ferie.` });
          await creaPiano(regola, ipotesi, senzaFerie, true);
          return;
        }
      }
      // nei giorni delle settimane bloccate valgono solo i turni della fotografia
      const turniVeri = esito.turni.filter((t) => !t.employeeId.startsWith(ID_NUOVA) && !giorniFermi.has(t.data));
      if (b.bloccate?.turni.length) {
        const { error } = await supabase.from('shifts').insert(b.bloccate.turni.map((t) => ({
          company_id: companyId, outlet_id: outletId, employee_id: t.employee_id, data: t.data, inizio: t.inizio, fine: t.fine,
          pausa_minuti: t.pausa_minuti ?? 0, origine: t.origine === 'manuale' ? 'manuale' : 'proposta', stato: 'bozza', plan_id: planId,
          straordinario: !!t.straordinario, ore_straordinario: Number(t.ore_straordinario ?? 0),
          ...(ha408 ? { straordinario_a_mano: t.straordinario_a_mano ?? null, straordinario_motivo: t.straordinario_motivo ?? null } : {}),
        })) as never);
        if (error) throw error;
      }
      if (turniVeri.length) {
        const { error } = await supabase.from('shifts').insert(turniVeri.map((t: Turno) => ({
          company_id: companyId, outlet_id: outletId, employee_id: t.employeeId, data: t.data, inizio: t.inizio, fine: t.fine,
          pausa_minuti: t.pausaMinuti, origine: 'proposta', stato: 'bozza', plan_id: planId,
          // lo straordinario dei giorni caldi, a ore e mezz'ore; le stesse chiavi su tutte le righe (colonne NOT NULL)
          straordinario: (esito.straordinariTurni?.get(t) ?? 0) > 0, ore_straordinario: esito.straordinariTurni?.get(t) ?? 0,
        })));
        if (error) throw error;
      }
      const liberi = [
        ...[...esito.weekendLiberi].filter(([data]) => !giorniFermi.has(data)).flatMap(([data, ids]) => ids.filter((id) => !id.startsWith(ID_NUOVA)).map((id) => ({ plan_id: planId, company_id: companyId, employee_id: id, data }))),
        // i riposi delle settimane bloccate tornano com'erano
        ...(b.bloccate?.riposi ?? []).map((x) => ({ plan_id: planId, company_id: companyId, employee_id: x.employee_id, data: x.data })),
      ];
      if (liberi.length) {
        const { error } = await supabase.from('shift_plan_weekend_off').insert(liberi);
        if (error) throw error;
      }
      if (riepilogo.senzaRiposo?.length) {
        toast({ type: 'error', duration: 15000, message: `Attenzione: senza giorno di riposo ${testoSenzaRiposo(riepilogo.senzaRiposo)}. A toglierlo sono turni messi a mano, pubblicati o dell'altro mese: il sistema non li tocca, sistemali tu.` });
      }
      if (b.bloccate?.lunedi.length) {
        const n = b.bloccate.lunedi.length;
        toast({ type: 'success', duration: 12000, message: `${n === 1 ? 'La settimana bloccata' : `Le ${n} settimane bloccate`} (${b.bloccate.lunedi.map((l) => `dal ${Number(l.slice(8))}/${Number(l.slice(5, 7))}`).join(', ')}) ${n === 1 ? 'è tornata uguale' : 'sono tornate uguali'}: ${b.bloccate.turni.length} turni rimessi com'erano, e ${n === 1 ? 'resta bloccata' : 'restano bloccate'}.` });
      }
      toast({ type: 'success', message: `${ipotesi ? 'Simulazione' : 'Piano'} creat${ipotesi ? 'a' : 'o'}: ${turniVeri.length + (b.bloccate?.turni.length ?? 0)} turni, ${fmt(esito.oreScoperte)} ore sotto MODA nel mese${riepilogo.straordinario ? `, ${oreEMinuti(riepilogo.straordinario)} di straordinario` : ''}.` });
      // Il giorno libero scelto dal sistema non si salva piu' (01/12/2026): non e' fisso, lo decide la turnazione.
      // Si lavora sul mese e si pubblica settimana per settimana (Patrizio, 11/11/2026): il primo
      // piano vero del mese diventa quello che vale, cosi' le sue settimane si aprono nel piano
      // settimanale. Alle ragazze non arriva niente finche' la settimana non si pubblica.
      // Non se il mese ha gia' turni fatti dal piano settimanale: sceglierlo li toglierebbe dalla
      // vista e dai turni ufficiali. E solo dove c'e' la migration 395 (del piano scelto vale solo
      // il pubblicato): altrove le bozze arriverebbero subito alle persone.
      let sceltoDaSolo = false;
      if (!ipotesi && b.haGiorniLiberi && !piani.some((x) => !x.simulazione && x.stato === 'scelto')) {
        const gia = await supabase.from('shifts').select('id', { count: 'exact', head: true })
          .eq('outlet_id', outletId).is('plan_id', null).neq('stato', 'annullato').gte('data', dateMese[0]).lte('data', dateMese[dateMese.length - 1]);
        if (!gia.error && (gia.count ?? 0) === 0) {
          const sc = await supabase.rpc('turni_scegli_piano', { p_plan_id: planId });
          sceltoDaSolo = !sc.error;
        } else if (!gia.error) {
          toast({ type: 'warning', duration: 12000, message: `Il mese ha già ${gia.count} turni fatti dal piano settimanale: il piano nuovo resta in bozza. Se deve valere lui, premi «Scegli questo» (i turni settimanali non si vedranno più nel piano settimanale).` });
        }
      }
      if (sceltoDaSolo) toast({ type: 'success', message: 'È il piano che vale per il mese: le sue settimane si aprono nel piano settimanale, da pubblicare una alla volta.' });
      if (ipotesi) setSim(null);
      await carica();
      setAperto(planId);
    } catch (e) {
      toast({ type: 'error', message: e instanceof Error ? e.message : 'Piano non creato.' });
    } finally {
      setLavoro(null);
    }
  };


  const scegli = async (id: string) => {
    const attuale = piani.find((x) => x.stato === 'scelto' && !x.simulazione && x.id !== id);
    if (attuale && !puoToccareScelto(attuale)) { toast({ type: 'error', duration: 12000, message: chiNonPuo(attuale, 'lo sostituisce con un altro') }); return; }
    if (attuale && !(await conferma({ titolo: 'Cambiare il piano che vale?', testo: <>Adesso vale «{attuale.nome}»{attuale.created_by_nome ? <>, creato da {attuale.created_by_nome}</> : null}. Scegliendo questo, quello torna in bozza.</>, ok: 'Scegli questo' }))) return;
    setLavoro(id);
    const { error } = await supabase.rpc('turni_scegli_piano', { p_plan_id: id });
    setLavoro(null);
    if (error) { toast({ type: 'error', message: error.message }); return; }
    toast({ type: 'success', message: 'Piano scelto: è quello che vale per il mese.' });
    carica();
  };

  // Un piano si toglie intero, anche con turni messi a mano o segnati straordinario
  // (Patrizio, 21/10/2026), finche' non ha turni pubblicati: quelli il negozio li ha gia' visti.
  const togli = async (p: Piano) => {
    setLavoro(p.id);
    try {
      // prima di cancellare qualsiasi cosa si rilegge il piano dal database: se nel frattempo e' diventato
      // quello che vale, il controllo deve scattare adesso, non dopo aver tolto i turni (migration 610)
      const ora = await supabase.from('shift_plans').select('stato, simulazione, created_by').eq('id', p.id).maybeSingle();
      if (ora.error) throw ora.error;
      if (ora.data) {
        const vero = { ...p, stato: ora.data.stato as Piano['stato'], simulazione: !!ora.data.simulazione, created_by: ora.data.created_by as string | null };
        if (vero.stato === 'scelto' && !vero.simulazione && !puoToccareScelto(vero)) {
          toast({ type: 'error', duration: 12000, message: chiNonPuo(vero, 'lo toglie') });
          return;
        }
      }
      // prima di cancellare qualsiasi cosa: un piano nel giro con la referente non si toglie (migration 531)
      const giro = await caricaGiroDelPiano(p.id);
      if (giro && !giro.giro.prova && ['alla_referente', 'all_azienda', 'da_pubblicare'].includes(giro.giro.stato)) {
        toast({ type: 'error', duration: 10000, message: `«${p.nome}» è nel giro con la referente: apri il piano e premi «Ritira il giro», poi toglilo.` });
        return;
      }
      const pub = await supabase.from('shifts').select('id', { count: 'exact', head: true }).eq('plan_id', p.id).eq('stato', 'pubblicato');
      if (pub.error) throw pub.error;
      if ((pub.count ?? 0) > 0) {
        // Il pulsante «Ritira la pubblicazione» riporta in bozza solo i giorni da oggi in poi: se restano
        // pubblicati giorni passati (mese in corso) il piano non si toglie, e lo si dice.
        const futuri = await supabase.from('shifts').select('id', { count: 'exact', head: true })
          .eq('plan_id', p.id).eq('stato', 'pubblicato').gte('data', oggiRoma());
        if (futuri.error) throw futuri.error;
        const passati = (pub.count ?? 0) - (futuri.count ?? 0);
        toast({ type: 'error', duration: 12000, message: passati > 0
          ? `«${p.nome}» ha ${passati} turni pubblicati in giorni già passati, che valgono per le timbrature: il piano non si toglie. Per rifare i giorni da oggi in poi apri il piano, premi «Ritira la pubblicazione» e poi «Ricalcola il mese», oppure cambia i turni dal calendario.`
          : `«${p.nome}» ha ${pub.count} turni già pubblicati al negozio: non si toglie. Apri il piano e premi «Ritira la pubblicazione», poi toglilo; oppure cambia i turni dal calendario.` });
        return;
      }
      const cosa = p.simulazione ? 'la simulazione' : p.stato === 'scelto' ? 'il piano che vale per il mese' : 'la bozza';
      if (!(await conferma({ titolo: `Togliere ${cosa}?`, testo: <>«{p.nome}»: spariscono tutti i suoi turni, anche quelli messi a mano. Il piano si può rifare.{!p.simulazione && lunediBloccati(p.riepilogo?.settimaneBloccate).length > 0 && <> Le settimane bloccate restano salvate: nel piano che ricrei tornano uguali e bloccate.</>}</>, ok: 'Togli il piano', pericolo: true }))) return;
      // Le settimane bloccate tornano uguali nel piano rifatto (01/12/2026): prima di toccare qualunque cosa si riscrive
      // la loro fotografia con i turni e le proposte di ferie di adesso (anche quelli cambiati a mano dopo il blocco).
      // Se non si salva, ci si ferma con il piano intero. Dove la tabella non c'è (Made) il blocco sparisce come prima.
      const bloccateQui = p.simulazione ? [] : lunediBloccati(p.riepilogo?.settimaneBloccate);
      let bloccateSalvate = 0;
      for (const lun of bloccateQui) {
        try { if (await salvaFotografia(p.id, lun)) bloccateSalvate += 1; } catch (e) {
          throw new Error(`La settimana bloccata dal ${Number(lun.slice(8))}/${Number(lun.slice(5, 7))} non si è salvata (${e instanceof Error ? e.message : 'errore'}): il piano resta com'era. Riprova.`);
        }
      }
      // le proposte di ferie del piano ancora da decidere spariscono con lui; quelle approvate sono ferie vere e restano.
      // Per prime: se non si tolgono ci si ferma qui, con il piano e i suoi turni ancora interi, e nessuna
      // proposta resta senza piano (la 411 non la lascerebbe approvare).
      if (ha411) {
        try { await togliProposteDelPiano(p.id); } catch (e) {
          throw new Error(`Le proposte di ferie del piano non si sono tolte (${e instanceof Error ? e.message : 'errore'}): il piano resta com'era. Riprova, oppure toglile una per una dal riquadro «Ferie proposte».`);
        }
      }
      const a = await supabase.from('shifts').delete().eq('plan_id', p.id).neq('stato', 'pubblicato');
      if (a.error) throw a.error;
      const b = await supabase.from('shift_plan_weekend_off').delete().eq('plan_id', p.id);
      if (b.error) throw b.error;
      const c = await supabase.from('shift_plans').delete().eq('id', p.id);
      if (c.error) throw c.error;
      if (aperto === p.id) setAperto(null);
      toast({ type: 'success', message: `Tolto «${p.nome}».${bloccateSalvate ? ` ${bloccateSalvate === 1 ? 'La settimana bloccata è salvata e tornerà uguale' : `Le ${bloccateSalvate} settimane bloccate sono salvate e torneranno uguali`} nel piano che ricrei.` : ''}` });
      await carica();
    } catch (e) {
      toast({ type: 'error', message: e instanceof Error ? e.message : 'Piano non tolto.' });
    } finally {
      setLavoro(null);
    }
  };

  const pubblica = async (p: Piano) => {
    setLavoro(p.id);
    const { error } = await supabase.from('shifts').update({ stato: 'pubblicato' }).eq('plan_id', p.id).eq('stato', 'bozza');
    setLavoro(null);
    if (error) { toast({ type: 'error', message: error.message }); return; }
    toast({ type: 'success', message: `Turni di ${NOMI_MESE[Number(mese.slice(5))]} pubblicati per ${nomeNegozio}.` });
    setVersione((v) => v + 1);
  };

  // Ritira la pubblicazione (Patrizio, 30/11/2026): i turni pubblicati del piano tornano in bozza, cosi'
  // il piano si puo' poi togliere o rifare. Solo da oggi in poi: i giorni passati restano pubblicati,
  // perche' su quelli valgono le timbrature. Ogni turno ritirato resta nel registro dei turni pubblicati
  // tolti (424) e chi lo aveva riceve l'avviso che il turno e' tolto (466). Mese chiuso: lo blocca il database.
  const ritiraPubblicazione = async (p: Piano) => {
    const oggi = oggiRoma();
    setLavoro(p.id);
    try {
      const pub = await supabase.from('shifts').select('id', { count: 'exact', head: true })
        .eq('plan_id', p.id).eq('stato', 'pubblicato').gte('data', oggi);
      if (pub.error) throw pub.error;
      const n = pub.count ?? 0;
      if (n === 0) {
        toast({ type: 'info', message: 'Non ci sono turni pubblicati da oggi in poi da ritirare: quelli dei giorni passati restano, ci sono le timbrature.' });
        return;
      }
      if (!(await conferma({
        titolo: `Ritirare la pubblicazione di ${n} turni?`,
        testo: <>I turni di «{p.nome}» da oggi in poi tornano in bozza: spariscono dall'app delle persone del negozio, che ricevono l'avviso che il turno è tolto. I giorni già passati restano pubblicati. Dopo potrai cambiarli e ripubblicarli, oppure togliere il piano e rifarlo.</>,
        ok: 'Ritira la pubblicazione', pericolo: true,
      }))) return;
      const { error, count } = await supabase.from('shifts').update({ stato: 'bozza' }, { count: 'exact' })
        .eq('plan_id', p.id).eq('stato', 'pubblicato').gte('data', oggi);
      if (error) throw error;
      toast({ type: 'success', message: `${count ?? n} turni tornati in bozza: il negozio non li vede più finché non ripubblichi.` });
      setVersione((v) => v + 1);
    } catch (e) {
      toast({ type: 'error', message: e instanceof Error ? e.message : 'Pubblicazione non ritirata.' });
    } finally {
      setLavoro(null);
    }
  };

  const pianoAperto = piani.find((p) => p.id === aperto) ?? null;
  // Le ferie approvate contano sempre, anche nei calendari «senza ferie» creati prima del 30/11/2026
  // (Patrizio: niente più piano con e senza ferie): si vedono tutte.
  const ferieMese = ferieTutte;
  const varianti = piani.filter((p) => !p.simulazione);
  // Giro con la referente: mentre il piano e' da lei o aspetta la decisione i turni non si cambiano da qui.
  useEffect(() => {
    let vivo = true;
    if (!pianoAperto || pianoAperto.simulazione) { setGiroPiano(null); return; }
    setGiroPiano(undefined);
    caricaGiroDelPiano(pianoAperto.id).then((g) => { if (vivo) setGiroPiano(g); }).catch((e) => {
      if (!vivo) return;
      setGiroPiano(undefined);
      toast({ type: 'error', message: `${e instanceof Error ? e.message : 'Non riesco a leggere il giro con la referente.'} I turni restano fermi finché non si legge: ricarica la pagina.` });
    });
    return () => { vivo = false; };
  }, [pianoAperto?.id, pianoAperto?.stato, pianoAperto?.simulazione, versione]); // eslint-disable-line react-hooks/exhaustive-deps
  // un giro di prova (migration 533) non blocca niente: i turni e il piano restano come sempre
  const giroVero = !!giroPiano && !giroPiano.giro.prova;
  const giroGira = giroPiano === undefined || (giroVero && ['alla_referente', 'all_azienda', 'da_pubblicare'].includes(giroPiano!.giro.stato));
  const giroFermo = giroPiano === undefined || (giroVero && ['alla_referente', 'all_azienda'].includes(giroPiano!.giro.stato));
  // Mettere e togliere turni a mano dal calendario: la responsabile HR, a mese aperto, fuori dal giro con la referente.
  const puoModificare = eHr && puoScrivere && !chiuso && !giroFermo;
  // Ore da lavorare dal vivo: contratto del mese meno le ferie e i permessi di
  // adesso (una proposta di ferie appena inviata abbassa subito le ore non usate).
  const daLavorareOra = (employeeId: string): number | null => {
    const r = pianoAperto?.riepilogo.persone?.[employeeId];
    if (!r || r.riserva) return null;
    // La somma delle settimane, ognuna gia' alla mezz'ora: il totale del mese torna con le righe qui sopra,
    // anche nei piani creati prima dell'arrotondamento (22/12/2026).
    const oreSett = oreOggi(persone.find((x) => x.scheda.id === employeeId)?.perGiorno ?? []);
    if (r.settimane && oreSett != null) {
      // le ferie che superano il contratto di una settimana si tolgono dalle altre, come nel motore
      const conti = [...new Set(dateMese.map(lunediDi))].map((l) => contrattoEChiuse(employeeId, l, oreSett));
      return oreDaLavorare(conti.reduce((a, c) => a + (c ? c.quota - c.oltre : 0), 0), regolePiano);
    }
    const ferieOra = ferieMese.filter((x) => x.employee_id === employeeId).reduce((a, x) => a + x.ore, 0);
    // le trasferte di adesso: ore di lavoro gia' fatte fuori dal negozio
    const trasferteOra = trasferte.filter((x) => x.employeeId === employeeId && x.data.startsWith(mese)).reduce((a, x) => a + oreTrasferta(x), 0);
    // Contratto del mese meno le ferie e le trasferte di adesso.
    if (r.contrattoMese != null) return Math.max(0, r.contrattoMese - ferieOra - trasferteOra);
    if (r.ferie == null) return r.contratto;
    return Math.max(0, r.contratto + r.ferie - ferieOra);
  };

  // ── Spostare, scambiare, affiancare i turni (Patrizio, 29/10/2026) ──
  // Dal calendario: si trascina la casella su un'altra persona o un altro giorno
  // della stessa settimana; dalla finestra del turno: «Dai questo turno a…» e
  // «Metti anche a…». I turni toccati diventano «messi a mano».
  const nomeDi = (id: string) => nomePersona(dati.schede.find((x) => x.id === id) ?? { nome: '', cognome: '' });
  const inServizioIl = (id: string, d: string) => {
    const p = persone.find((x) => x.scheda.id === id);
    const k = dateMese.indexOf(d);
    return !!p && k >= 0 && p.perGiorno[k].outletId === outletId && p.perGiorno[k].stato === 'in_servizio';
  };
  const contestoMosse: ContestoSpostamenti = {
    turni: turniPiano,
    nomeDi,
    inServizio: inServizioIl,
    inFerie: (id, d) => ferieMese.some((x) => x.employee_id === id && x.data === d && x.tipo === 'giornata'),
    inTrasferta: (id, d) => trasferte.some((x) => x.employeeId === id && x.data === d),
    puoLavorare: (id, d) => puoLavorareIl(disponibilita, id, d, specialeIl),
    fascia: (id, d) => fasciaIl(disponibilita, id, d),
    giorniMax,
    apertura: (d) => giorniApertura.get(d),
    coperture: trasferte.filter((x) => x.copreDestinazione && x.destinazioneOutletId === outletId).map((x) => ({ employee_id: x.employeeId, data: x.data, inizio: x.inizio, fine: x.fine })),
    settimanaDi: (d) => giorniDellaSettimana(lunediDi(d)),
  };
  const avvisiMossa = (m: MossaTurno, t: TurnoDb, versoId: string, versoData: string, ore?: { inizio: string; fine: string }) =>
    avvisiDellaMossa(contestoMosse, m, t, versoId, versoData, ore);
  const eseguiMossa = async (m: MossaTurno, t: TurnoDb, versoId: string, versoData: string, ore?: { inizio: string; fine: string; pausa_minuti: number }): Promise<string | null> => {
    try {
      await eseguiMossaSuShifts({ companyId, outletId, planDi: () => pianoAperto?.id ?? null, turni: turniPiano, mossa: m, turno: t, versoId, versoData, ore });
      return esitoMossa(contestoMosse, m, t, versoId, versoData);
    } catch (e) {
      toast({ type: 'error', message: e instanceof Error ? e.message : 'Turno non spostato.' });
      return null;
    }
  };

  // Ore da contratto di una settimana, dal vivo (Patrizio, 28/10/2026: «ore da
  // contratto» e «ore programmate», nient'altro): quelle della settimana (nelle
  // settimane a cavallo la parte di questo mese) meno ferie, permessi e trasferte
  // di adesso nei giorni del mese.
  // Le ore che i giorni a negozio chiuso della settimana tolgono al contratto (il festivo e' gia'
  // pagato): stesso conto di contrattoIntero nel motore e nel giro (Patrizio, 22/12/2026:
  // la referente e l'HR vedevano numeri diversi per la settimana di Capodanno).
  // Una ferie registrata in un giorno chiuso non si toglie una seconda volta (come nel motore e nel giro).
  // Queste sono le ore esatte: si arrotonda una volta sola, alla fine (`contoSettimana`).
  // Chi e' assunto o cessa a meta' mese ha il contratto solo nei giorni in cui e' in servizio, come nel motore.
  // Ferie, trasferte e turni dei giorni non in servizio non si tolgono: quei giorni non sono nel contratto.
  const servizioDi = (id: string) => servizioNellaSettimana(dateMese, (d) => inServizioIl(id, d));
  const contrattoSettimana = (id: string, lun: string, oreSett: number) =>
    contrattoDellaSettimana(oreSett, giorniDellaSettimana(lun), chiusiSettimane, regolePiano, servizioDi(id));
  const oreDaFare = (id: string, lun: string, oreSett: number): number => {
    const c = contrattoSettimana(id, lun, oreSett);
    return c.contratto - c.chiuse;
  };
  const contrattoSettimanaOra = (employeeId: string, lun: string, oreSett: number | null): number | null =>
    contrattoEChiuse(employeeId, lun, oreSett)?.quota ?? null;
  // La quota della settimana e le ore di festivo o chiusura che ha gia' tolto: si mostrano solo quando
  // sono davvero dentro la quota (rifatta dal vivo, o salvata dal motore con lo stesso sconto), cosi'
  // «da contratto» non cresce quando vale una quota salvata diversa (revisore, 22/12/2026).
  const contrattoEChiuse = (employeeId: string, lun: string, oreSett: number | null): { quota: number; chiuse: number; chiuseSettimana: number; assenzeFuori: number; arrotondamento: number; fuoriServizio: number; oltre: number } | null => {
    const r = pianoAperto?.riepilogo.persone?.[employeeId];
    if (oreSett == null || r?.riserva) return null;
    const settimana = giorniDellaSettimana(lun);
    const giorni = settimana.filter((d) => d.startsWith(mese));
    // Nelle settimane a cavallo la quota si rifà dal vivo con i turni e le ferie dei giorni
    // dell'altro mese (30/11/2026): quella salvata nel piano può essere vecchia.
    const fuori = settimana.filter((d) => !d.startsWith(mese));
    const { contratto, chiuse } = contrattoSettimana(employeeId, lun, oreSett);
    // Le settimane intere si leggono dai dati di adesso, come piano settimanale e giro; la quota salvata serve
    // ai pezzi di settimana con l'altro mese ancora da fare e alle simulazioni.
    const salvata = giorni.length >= 7 && !pianoAperto?.simulazione ? null : r?.settimane?.[lun];
    // le trasferte dei giorni dell'altro mese contano come lavoro gia' fatto, come nel motore (conTrasferteFuori)
    const altroMeseHaTurni = altroMeseLetto && (turniAltroMese.some((x) => fuori.includes(x.data)) || trasferte.some((x) => fuori.includes(x.data)));
    const fuoriQui = fuori.filter(servizioDi(employeeId));
    const trasfFuori = trasferte.filter((x) => x.employeeId === employeeId && fuoriQui.includes(x.data)).reduce((a, x) => a + oreTrasferta(x), 0);
    const ferieFuori = ferieAltroMese.filter((x) => x.employee_id === employeeId && fuoriQui.includes(x.data) && !chiusiSettimane.has(x.data))
      .reduce((a, x) => a + oreFerieGiorno(x.tipo, x.ore, oreSett, regolePiano), 0);
    // una simulazione prova ore di contratto diverse da quelle vere: li' vale la quota che ha salvato
    const dalVivo = altroMeseHaTurni && !(pianoAperto?.simulazione && salvata != null);
    const dentro = chiuse > 0 && (giorni.length >= 7
      ? salvata == null || Math.abs(salvata - (contratto - chiuse)) < 0.05
      : dalVivo);
    const lorde = quotaSettimanaDelMese({
      oreSett: contratto - chiuse, salvata, giorniNelMese: giorni.length,
      altroMeseHaTurni: dalVivo,
      oreTurniFuori: turniAltroMese.filter((x) => x.employee_id === employeeId && fuoriQui.includes(x.data))
        .reduce((a, x) => a + oreLavorate({ inizio: x.inizio, fine: x.fine, pausaMinuti: x.pausa_minuti }), 0)
        + trasfFuori,
      oreFerieFuori: ferieFuori,
    });
    const assenze = assenzeSettimanaOra(employeeId, lun);
    const conto = contoSettimana(lorde + (dentro ? chiuse : 0), dentro ? chiuse : 0, assenze,
      // un pezzo di settimana con l'altro mese ancora da fare vale quello che c'e' nei turni: non si arrotonda
      giorni.length < 7 && !altroMeseHaTurni ? { ufficio: true } : regolePiano);
    // ferie e trasferte dei giorni dell'altro mese: gia' tolte dalla quota rifatta dal vivo, si mostrano nel
    // Totale come fa il giro della referente (revisore, 22/12/2026)
    const live = giorni.length < 7 && dalVivo;
    return { quota: conto.resto, chiuse: conto.chiuse, chiuseSettimana: chiuse, assenzeFuori: live ? ferieFuori + trasfFuori : 0, arrotondamento: conto.arrotondamento,
      fuoriServizio: giorni.length >= 7 || live ? oreSett - contratto : 0, oltre: Math.max(0, assenze - lorde) };
  };

  // Ferie, permessi e trasferte della settimana nei giorni di questo mese (Patrizio, 01/12/2026: «devi partire
  // dall'orario settimanale sempre, scalare le ore o i giorni di ferie, ma sempre 30 sono»): si mostrano dentro il
  // totale, contro il contratto pieno, e non tolte dal contratto. Lo scarto non cambia.
  const assenzeSettimanaOra = (employeeId: string, lun: string): number => {
    const giorni = giorniDellaSettimana(lun).filter((d) => d.startsWith(mese) && inServizioIl(employeeId, d));
    return ferieMese.filter((x) => x.employee_id === employeeId && giorni.includes(x.data) && !chiusiSettimane.has(x.data)).reduce((a, x) => a + x.ore, 0)
      + trasferte.filter((x) => x.employeeId === employeeId && giorni.includes(x.data)).reduce((a, x) => a + oreTrasferta(x), 0);
  };

  // Dopo una modifica a mano ai turni del piano lo straordinario «giorno forte» si ricalcola
  // e si riscrive (Patrizio, 12/11/2026). In un pezzo di settimana che finisce nel mese dopo
  // e' straordinario solo quello che supera la settimana intera.
  // Solo la settimana del turno toccato e solo le persone toccate (in una mossa fra due, tutte
  // e due); mai lo straordinario scritto a mano, mai un mese chiuso, niente dove manca la
  // colonna della 408. Quello che non arriva in fondo resta in attesa e si riprova al salvataggio dopo.
  const daRicalcolare = useRef(new Map<string, Set<string>>());
  const riallineaStraordinari = async (tocchi: { employeeId: string; data: string }[]) => {
    if (!pianoAperto || !ha408 || chiuso || !regolePiano.giorniPieni || !giorniForti.size) return;
    for (const x of tocchi) {
      if (!x.data.startsWith(mese)) continue;
      const chiave = `${pianoAperto.id}|${lunediDi(x.data)}`;
      daRicalcolare.current.set(chiave, (daRicalcolare.current.get(chiave) ?? new Set<string>()).add(x.employeeId));
    }
    const nonTorna = new Set<string>();
    for (const [chiave, inAttesa] of [...daRicalcolare.current]) {
      const [piano, lun] = chiave.split('|');
      if (piano !== pianoAperto.id) continue;
      const settimana = giorniDellaSettimana(lun);
      const date = settimana.filter((d) => d.startsWith(mese));
      if (!date.some((d) => giorniForti.has(d))) { daRicalcolare.current.delete(chiave); continue; }
      const inCoda = date.length < 7 && settimana[0].startsWith(mese);
      const contratto = new Map<string, number>();
      for (const p of persone) {
        if (!inAttesa.has(p.scheda.id)) continue;
        const oreSett = oreOggi(p.perGiorno);
        const quota = contrattoSettimanaOra(p.scheda.id, lun, oreSett);
        if (quota == null || oreSett == null) continue;
        contratto.set(p.scheda.id, inCoda ? Math.max(quota, oreDaLavorare(oreDaFare(p.scheda.id, lun, oreSett) - assenzeSettimanaOra(p.scheda.id, lun), regolePiano)) : quota);
      }
      try {
        const esito = await riallineaStraordinariForti({ companyId, outletId, date, persone: [...inAttesa], planDi: () => pianoAperto.id, contratto, giorniForti });
        daRicalcolare.current.delete(chiave);
        esito.nonTorna.forEach((id) => nonTorna.add(id));
      } catch (e) {
        toast({ type: 'error', message: e instanceof Error ? e.message : 'Lo straordinario dei giorni forti non è stato ricalcolato: si riprova al prossimo salvataggio.' });
      }
    }
    if (nonTorna.size) toast({ type: 'warning', message: `Straordinario da controllare a mano per ${[...nonTorna].map(nomeDi).join(', ')}: una parte della settimana è in un mese chiuso e lì i turni non si riscrivono.` });
  };

  // ── Ricalcolo dopo una modifica a ferie e permessi (Patrizio, 14/11/2026) ──
  // «se lo modifica cancellando e spostando il sistema ricalcola tutto il mese se necessario».
  // Si rifanno solo i turni proposti dal sistema ancora in bozza, nelle settimane toccate o in
  // tutto il mese: i turni messi a mano e quelli pubblicati restano fermi e contano come ore
  // già fatte. Mai su un mese chiuso.
  // Il blocco sopravvive al piano (Patrizio, 01/12/2026, migration 501): la tabella shift_settimane_bloccate tiene
  // per negozio, mese e lunedì la fotografia dei turni. Dove la tabella non c'è (Made) si torna a prima, senza errori.
  const tabellaBloccate = () => (supabase as unknown as SupabaseClient).from('shift_settimane_bloccate');
  const senzaTabella = (e: { code?: string; message?: string } | null) => !!e && (e.code === '42P01' || e.code === 'PGRST205' || /shift_settimane_bloccate/.test(e.message ?? ''));
  const caricaSettimaneBloccate = async (): Promise<BaseMese['bloccate'] | null> => {
    // i riposi (505) dove la colonna non c'è ancora si leggono come nessuno
    const leggi = (campi: string) => tabellaBloccate().select(campi).eq('outlet_id', outletId).eq('mese', `${mese}-01`);
    let r = await leggi('lunedi, turni, ferie, riposi');
    if (r.error && /riposi/.test(r.error.message ?? '')) r = await leggi('lunedi, turni, ferie');
    const { data, error } = r;
    if (error) { if (senzaTabella(error)) return null; throw error; }
    const righe = (data as unknown as { lunedi: string; turni: unknown; ferie: unknown; riposi?: unknown }[] | null) ?? [];
    const lunedi = lunediBloccati(righe.map((r) => r.lunedi));
    const turni: TurnoDb[] = righe.flatMap((r) => turniDellaFotografia(r.turni, r.lunedi, mese))
      .map((t: TurnoFotografato, i) => ({ id: `bloccato-${i}`, stato: 'bozza', ...t }));
    const ferie = righe.flatMap((r) => ferieDellaFotografia(r.ferie, r.lunedi, mese));
    const riposi = righe.flatMap((x) => riposiDellaFotografia(x.riposi, x.lunedi, mese));
    return { lunedi, giorni: giorniBloccati(lunedi), turni, ferie, riposi };
  };
  /** Scrive (o riscrive) la fotografia della settimana bloccata con i turni del piano di adesso. false = tabella assente. */
  const salvaFotografia = async (planId: string, lun: string): Promise<boolean> => {
    const v = await supabase.from('shifts').select(`employee_id, data, inizio, fine, pausa_minuti, stato, origine, straordinario, ore_straordinario${ha408 ? ', straordinario_a_mano, straordinario_motivo' : ''}` as never)
      .eq('plan_id', planId).neq('stato', 'annullato');
    if (v.error) throw v.error;
    const turni = fotografaSettimana((v.data as unknown as TurnoDb[]) ?? [], lun, mese);
    // le proposte di ferie del sistema ancora da decidere in quei giorni, così tornano anche loro
    const giorniSett = giorniDellaSettimana(lunediDi(lun)).filter((d) => d.startsWith(mese));
    const gv = giorniSett.length ? await caricaGiorniConVoce(companyId, giorniSett[0], giorniSett[giorniSett.length - 1]) : { ha411: false, giorni: [] };
    const ferie: FerieFotografata[] = gv.giorni.filter((g) => eProposta(g) && g.plan_id === planId && giorniSett.includes(g.data))
      .map((g) => ({ employeeId: g.employee_id, data: g.data, voce: g.voce, tipo: g.tipo === 'ore' ? 'ore' : 'giornata', ore: Number(g.ore) }));
    // i riposi scelti (anche a mano) della settimana: tornano anche loro (01/12/2026, 505)
    const wo = await supabase.from('shift_plan_weekend_off').select('employee_id, data').eq('plan_id', planId);
    if (wo.error) throw wo.error;
    const riposi = riposiDellaFotografia(wo.data ?? [], lun, mese);
    const { data: u } = await supabase.auth.getUser();
    const { error } = await tabellaBloccate().upsert({
      company_id: companyId, outlet_id: outletId, mese: `${mese}-01`, lunedi: lunediDi(lun), turni, ferie, riposi,
      bloccata_da: u.user?.id ?? null, aggiornata_il: new Date().toISOString(),
    }, { onConflict: 'outlet_id,mese,lunedi' });
    if (error) { if (senzaTabella(error)) return false; throw error; }
    return true;
  };
  const togliFotografia = async (lun: string) => {
    const { error } = await tabellaBloccate().delete().eq('outlet_id', outletId).eq('mese', `${mese}-01`).eq('lunedi', lunediDi(lun));
    if (error && !senzaTabella(error)) throw error;
  };

  // Settimane bloccate (Patrizio, 30/11/2026): si leggono e si scrivono sul piano adesso, non dallo stato della pagina.
  const giorniBloccatiOra = async (): Promise<Set<string>> => {
    if (!pianoAperto) return new Set();
    const { data, error } = await supabase.from('shift_plans').select('riepilogo').eq('id', pianoAperto.id).maybeSingle();
    if (error) throw error;
    return giorniBloccati((data as { riepilogo: Riepilogo | null } | null)?.riepilogo?.settimaneBloccate);
  };
  const bloccaSettimana = (lun: string, blocca: boolean) => conLavoro(async () => {
    if (!pianoAperto) return null;
    const { data, error } = await supabase.from('shift_plans').select('riepilogo').eq('id', pianoAperto.id).maybeSingle();
    if (error) throw error;
    const r = ((data as { riepilogo: Riepilogo | null } | null)?.riepilogo ?? {}) as Riepilogo;
    const nuove = cambiaBlocco(r.settimaneBloccate, lun, blocca);
    // prima la fotografia, che resta anche se il piano si toglie; poi il riepilogo del piano
    const salvata = blocca ? await salvaFotografia(pianoAperto.id, lun) : (await togliFotografia(lun), false);
    const up = await supabase.from('shift_plans').update({ riepilogo: { ...r, settimaneBloccate: nuove.length ? nuove : undefined } } as never)
      .eq('id', pianoAperto.id).select('id');
    const nonScritto = up.error ?? (!(up.data as unknown[] | null)?.length ? new Error('Il tuo profilo non può cambiare questo piano.') : null);
    if (nonScritto) {
      // il blocco non è entrato nel piano: niente fotografia orfana che tornerebbe da sola nel piano rifatto
      if (salvata) await togliFotografia(lun).catch(() => undefined);
      throw nonScritto;
    }
    const quando = `dal ${Number(lun.slice(8))}/${Number(lun.slice(5, 7))}`;
    return blocca
      ? `Settimana ${quando} bloccata: «Ricalcola il mese» rifà le altre settimane e lascia questa com'è${salvata ? ', e se togli il piano e lo ricrei torna uguale' : ''}. Puoi sempre cambiare i turni a mano.`
      : `Settimana ${quando} sbloccata: al prossimo «Ricalcola il mese» il sistema può rifare i suoi turni proposti.`;
  });

  // «In negozio»: le persone necessarie a organico pieno (mai piu' di quelle in servizio), giorno per giorno
  const bisognoDelMese = (esito: EsitoPianoMese): Riepilogo['bisogno'] => Object.fromEntries(esito.necessari.filter((g) => !g.chiuso && g.data.startsWith(mese))
    .map((g) => [g.data, { apre: g.apre, chiude: g.chiude, esigenza: g.fabbisogno, esatto: g.esatto?.map((x) => Math.round(x * 100) / 100), minimo: g.minimo }]));
  const ricalcola = async (cosa: string[] | 'mese', base?: BaseMese, extra?: Partial<Riepilogo>): Promise<boolean> => {
    if (!pianoAperto || pianoAperto.simulazione) return false;
    if (chiuso) { toast({ type: 'warning', message: 'Il mese è chiuso: i turni non si ricalcolano.' }); return false; }
    const b = base ?? await caricaBase();
    if (!b) return false;
    const [gv, vivi, ora] = await Promise.all([
      caricaGiorniConVoce(companyId, dateMese[0], dateMese[dateMese.length - 1]),
      supabase.from('shifts').select('id, employee_id, data, inizio, fine, pausa_minuti, stato, origine').eq('plan_id', pianoAperto.id).neq('stato', 'annullato'),
      // le settimane bloccate si rileggono adesso: chi ha appena bloccato non deve vedersi rifare la settimana
      supabase.from('shift_plans').select('riepilogo').eq('id', pianoAperto.id).maybeSingle(),
    ]);
    if (vivi.error) throw vivi.error;
    if (ora.error) throw ora.error;
    const bloccateOra = lunediBloccati((ora.data as { riepilogo: Riepilogo | null } | null)?.riepilogo?.settimaneBloccate);
    const bloccati = giorniBloccati(bloccateOra);
    const turniVivi = ((vivi.data as unknown as TurnoDb[]) ?? []).map((x) => ({ ...x, inizio: t5(x.inizio), fine: t5(x.fine) }));
    // nelle settimane bloccate tutti i turni restano come sono, anche quelli proposti
    const fermi = turniVivi.filter((t) => t.origine === 'manuale' || t.stato === 'pubblicato' || bloccati.has(t.data));
    const proposteVive: GiornoFerie[] = gv.giorni.filter((g) => eProposta(g) && g.plan_id === pianoAperto.id)
      .map((g) => ({ employee_id: g.employee_id, data: g.data, ore: g.ore, tipo: g.tipo, stato_richiesta: 'inviata', stato_giorno: 'richiesto' }));
    // le ferie approvate contano sempre, anche nei calendari «senza ferie» di prima (30/11/2026)
    const { esito } = calcolaPiano(b, pianoAperto.regola_weekend, undefined, undefined, { ferieInPiu: proposteVive, fermi });
    // Chi non gestisce i turni (HR con un profilo di sola lettura) li fa rifare solo da oggi in poi:
    // lo vuole il database (turni_proposti_riscrivi) e i giorni passati restano com'erano.
    const daOggi = oggiRoma();
    const date = new Set((cosa === 'mese' ? dateMese : cosa.flatMap(giorniDellaSettimana).filter((d) => dateMese.includes(d)))
      .filter((d) => (puoScrivere || d >= daOggi) && !bloccati.has(d)));
    if (!date.size) return true;
    const vecchi = turniVivi.filter((t) => t.origine === 'proposta' && t.stato === 'bozza' && date.has(t.data)).map((t) => t.id);
    const nuovi = esito.turni.filter((t) => date.has(t.data) && !t.employeeId.startsWith(ID_NUOVA));
    // il riepilogo del piano segue il ricalcolo; le ore dei turni fermi tornano fra quelle di contratto e in turno
    const oreFerme = (id: string) => fermi.filter((t) => t.employee_id === id && t.data.startsWith(mese)).reduce((a, t) => a + oreLavorate({ inizio: t.inizio, fine: t.fine, pausaMinuti: t.pausa_minuti ?? 0 }), 0);
    const riepilogo: Riepilogo = {
      ...pianoAperto.riepilogo,
      settimaneBloccate: bloccateOra.length ? bloccateOra : undefined,
      // chi gestisce i turni riscrive i numeri: il segnale «da ricalcolare» lasciato dall'HR sparisce
      daRicalcolare: undefined,
      oreScoperte: esito.oreScoperte,
      oreVuote: esito.giorni.filter((g) => !g.chiuso && g.data.startsWith(mese)).reduce((a, g) => a + copertura(g, [...esito.turni, ...fermi.map((t): Turno => ({ employeeId: t.employee_id, data: t.data, inizio: t.inizio, fine: t.fine, pausaMinuti: t.pausa_minuti ?? 0 }))]).filter((c) => c < 1).length / 2, 0),
      straordinario: Object.values(esito.persone).reduce((a, x) => a + x.straordinario, 0),
      settimane: esito.settimane,
      // anche il fabbisogno giorno per giorno: fino al 18/12/2026 restava quello della creazione del piano,
      // e dopo un cambio d'orario o di calendario la riga «In negozio» segnava «scoperto» un giorno chiuso
      bisogno: bisognoDelMese(esito),
      persone: Object.fromEntries(Object.entries(esito.persone).map(([id, x]) => {
        const h = oreFerme(id);
        return [id, h ? { ...x, contratto: x.contratto + h, pianificate: x.pianificate + h, trasferte: Math.max(0, (x.trasferte ?? 0) - h) } : x];
      })),
      senzaRiposo: esito.senzaRiposo?.length ? esito.senzaRiposo.map((x) => ({ nome: nomeDi(x.employeeId), lunedi: x.lunedi })) : undefined,
      ...extra,
    };
    // Con un profilo che i turni non li gestisce un elenco vuoto non si scrive (svuoterebbe quei giorni):
    // se non c'era niente da togliere non c'è niente da fare, altrimenti serve chi gestisce i turni.
    if (!puoScrivere && !nuovi.length) {
      if (!vecchi.length) return true;
      throw new Error('in quei giorni non resta nessun turno proposto: li rifà chi gestisce i turni con «Ricalcola il mese»');
    }
    // Prima la funzione del database (411): toglie i turni di prima e scrive quelli nuovi in un colpo solo, e
    // vale anche per chi decide le ferie con un profilo che i turni non li scrive. Dove manca, o se rifiuta
    // un elenco che chi gestisce i turni può comunque scrivere, restano le scritture dirette di prima.
    const scritto = await riscriviTurniProposti({
      planId: pianoAperto.id, date: [...date].sort(),
      turni: nuovi.map((t) => ({ employee_id: t.employeeId, data: t.data, inizio: t.inizio, fine: t.fine, pausa_minuti: t.pausaMinuti, ore_straordinario: esito.straordinariTurni?.get(t) ?? 0 })),
      riepilogo,
    });
    if (scritto.esito === 'fatto') return true;
    if (!puoScrivere) {
      throw new Error(scritto.esito === 'rifiutata' ? scritto.motivo : 'con il tuo profilo i turni li rifà chi li gestisce: chiedi di premere «Ricalcola il mese»');
    }
    if (vecchi.length) {
      const del = await supabase.from('shifts').delete().in('id', vecchi);
      if (del.error) throw new Error(`i turni di prima non si sono tolti: ${del.error.message}`);
    }
    if (nuovi.length) {
      const ins = await supabase.from('shifts').insert(nuovi.map((t) => ({
        company_id: companyId, outlet_id: outletId, employee_id: t.employeeId, data: t.data, inizio: t.inizio, fine: t.fine,
        pausa_minuti: t.pausaMinuti, origine: 'proposta', stato: 'bozza', plan_id: pianoAperto.id,
        straordinario: (esito.straordinariTurni?.get(t) ?? 0) > 0, ore_straordinario: esito.straordinariTurni?.get(t) ?? 0,
      })));
      if (ins.error) throw new Error(`i turni vecchi sono tolti ma quelli nuovi non si sono salvati: ${ins.error.message}`);
    }
    // se il riepilogo non si salva i turni sono comunque giusti: resta quello di prima
    await supabase.from('shift_plans').update({ riepilogo } as never).eq('id', pianoAperto.id);
    return true;
  };
  const conLavoro = async (fai: () => Promise<string | null>) => {
    setLavoro('ferie-in-linea');
    try {
      const msg = await fai();
      if (msg) toast({ type: 'success', message: msg });
    } catch (e) {
      toast({ type: 'error', duration: 12000, message: e instanceof Error ? e.message : 'Non riuscito.' });
    } finally {
      setLavoro(null);
      setVersione((v) => v + 1);
    }
  };
  // La proposta è già tolta o spostata: i turni si rifanno adesso. Il messaggio dice sempre com'è finita,
  // perché le due scritture (proposta, turni) non sono una sola.
  const dopoLaModifica = async (cosa: 'tolta' | 'spostata', settimane: string[], base?: BaseMese): Promise<string | null> => {
    if (!settimane.length) return `Proposta ${cosa}.`;
    let fatto: boolean;
    try { fatto = await ricalcola(settimane, base); } catch (e) {
      throw new Error(messaggioDopoModifica(cosa, 'errore', e instanceof Error ? e.message : undefined));
    }
    // ricalcola ha già detto perché non ha rifatto i turni (mese chiuso): qui si dice che la proposta è cambiata
    return messaggioDopoModifica(cosa, fatto ? 'fatto' : 'non_fatto');
  };
  const propostaDi = (requestId: string) => giorniVoce.filter((g) => g.request_id === requestId && eProposta(g));
  const approvaUna = (requestId: string) => conLavoro(async () => {
    const g = propostaDi(requestId)[0];
    await approvaProposta(requestId);
    return `Approvata${g ? ` per ${nomeDi(g.employee_id).split(' ')[0]}` : ''}: ora è una richiesta vera, consuma il saldo e la persona la vede nell'app.`;
  });
  const approvaTutte = () => conLavoro(async () => {
    const ids = [...new Set(giorniVoce.filter((g) => eProposta(g) && g.plan_id === aperto).map((g) => g.request_id))];
    const no: string[] = [];
    for (const id of ids) {
      try { await approvaProposta(id); } catch (e) { const g = propostaDi(id)[0]; no.push(`${g ? nomeDi(g.employee_id) : 'una proposta'}: ${e instanceof Error ? e.message : 'non approvata'}`); }
    }
    if (no.length) toast({ type: 'warning', duration: 15000, message: `Non approvate: ${no.join('; ')}` });
    return ids.length - no.length ? `${ids.length - no.length} proposte approvate.` : null;
  });
  const togliUna = (requestId: string) => conLavoro(async () => {
    const g = propostaDi(requestId)[0];
    await togliProposta(requestId);
    return dopoLaModifica('tolta', g ? [lunediDi(g.data)] : []);
  });
  const spostaUna = (requestId: string, nuova: string) => conLavoro(async () => {
    const gg = propostaDi(requestId);
    if (!gg.length) return null;
    const b = await caricaBase();
    if (!b) return null;
    // il giorno nuovo deve essere ammesso: mai un giorno caldo o un evento, e come dice la scheda 7 del negozio
    const giornoNuovo = b.giorni.find((x) => x.data === nuova);
    const bloccatiOra = giorniBloccati(pianoAperto?.riepilogo.settimaneBloccate);
    if (bloccatiOra.has(nuova)) throw new Error('Quella settimana è bloccata: sbloccala prima di spostarci una proposta.');
    if (gg.some((x) => bloccatiOra.has(x.data))) throw new Error('La proposta è in una settimana bloccata: sbloccala prima di spostarla.');
    if (!giornoNuovo || giornoNuovo.chiuso || giornoNuovo.caldo || giornoNuovo.evento) throw new Error('In quel giorno non si propongono ferie né permessi: è chiuso, è un giorno caldo o c\'è un evento.');
    const esito = esitoRichiesta(nuova, gg.some((x) => x.tipo === 'giornata') ? 'ferie' : 'permessi', b.eventiFerie, b.regoleFerie);
    if (!esito.ammessa) throw new Error(esito.motivo);
    if (gg.some((x) => x.tipo === 'giornata') && giornoIso(nuova) === 1 && guidaNegozio.includes(gg[0].employee_id)) throw new Error('Il lunedì una fra referente e vice referente è in negozio: a loro una giornata di ferie di lunedì non si propone.');
    await spostaProposta(requestId, nuova);
    return dopoLaModifica('spostata', [...new Set([lunediDi(gg[0].data), lunediDi(nuova)])], b);
  });
  // «Ricalcola il mese» rifà anche le proposte di ferie e permessi (Patrizio, 30/11/2026): quando il sistema
  // propone una turnazione tiene conto delle ferie da smaltire, con le stagioni del negozio. Le bozze del
  // piano si tolgono e si rifanno; le ferie approvate e quelle chieste dalle persone non si toccano.
  const ricalcolaMese = () => conLavoro(async () => {
    let fatto: boolean;
    let testoProposte = '';
    try {
      const b = await caricaBase();
      if (!b || !pianoAperto) return null;
      // un calendario «senza ferie» di prima diventa un piano normale: le ferie approvate contano e le proposte nascono
      let extra: Partial<Riepilogo> = { daRifare: undefined, senzaFerie: undefined };
      if (!pianoAperto.simulazione && !chiuso && decideFerie) {
        const bloccati = await giorniBloccatiOra();
        const inLinea = await proponiInLinea(b, pianoAperto.regola_weekend, bloccati).catch((e: unknown) => {
          // le proposte di prima restano: si rifanno solo i turni, e si dice perché
          toast({ type: 'warning', duration: 15000, message: `Le proposte di ferie non sono state rifatte (${e instanceof Error ? e.message : 'errore'}): restano quelle di prima.` });
          return null;
        });
        if (inLinea) {
          // settimane bloccate: le loro proposte restano, e lì non ne nascono di nuove
          inLinea.proposte = inLinea.proposte.filter((x) => !bloccati.has(x.data));
          await togliProposteDelPiano(pianoAperto.id, bloccati);
          if (inLinea.proposte.length) {
            const { data: u } = await supabase.auth.getUser();
            await salvaProposte({
              companyId, planId: pianoAperto.id, outletCode: dati.negozi.find((n) => n.id === outletId)?.code ?? null,
              titolo: `Proposta del piano di ${NOMI_MESE[Number(mese.slice(5))]} ${mese.slice(0, 4)}`,
              proposte: inLinea.proposte, utenteId: u.user?.id ?? null, utenteNome: null,
            });
          }
          const straordDi = (e: EsitoPianoMese) => Object.values(e.persone).reduce((a, x) => a + x.straordinario, 0);
          extra = {
            ...extra,
            ferieInLinea: {
              oreProposte: inLinea.proposte.reduce((a, x) => a + x.ore, 0), giornate: inLinea.proposte.filter((x) => x.tipo === 'giornata').length,
              resti: inLinea.resti.filter((x) => x.motivo !== 'meno_di_mezzora').map((x) => ({ employeeId: x.employeeId, nome: nomeDi(x.employeeId), ore: x.ore, motivo: x.motivo })),
              senza: { scoperte: inLinea.base.esito.oreScoperte, straordinario: straordDi(inLinea.base.esito) },
              con: { scoperte: inLinea.con.esito.oreScoperte, straordinario: straordDi(inLinea.con.esito) },
              senzaTabulato: inLinea.senzaTabulato,
            },
          };
          testoProposte = ` Proposte di ferie rifatte: ${fmt(inLinea.proposte.reduce((a, x) => a + x.ore, 0))} ore.`;
        }
      }
      fatto = await ricalcola('mese', b, extra);
    } catch (e) {
      throw new Error(`Il mese non è stato ricalcolato (${e instanceof Error ? e.message : 'errore'}): premi di nuovo «Ricalcola il mese».`);
    }
    const nBloccate = lunediBloccati(pianoAperto?.riepilogo.settimaneBloccate).length;
    return fatto ? `Mese ricalcolato con le ferie approvate di adesso.${testoProposte} I turni messi a mano e quelli pubblicati non sono stati toccati${nBloccate ? `, e nemmeno ${nBloccate === 1 ? 'la settimana bloccata' : `le ${nBloccate} settimane bloccate`}` : ''}.` : null;
  });

  // Il piano si rimette in pari da solo (Patrizio, 30/11/2026), quando lo apre chi gestisce i turni:
  // - piano segnato «da rifare»: si ricalcola tutto il mese, proposte di ferie comprese;
  // - un giorno di ferie approvato dopo la creazione cade su un turno proposto: si ricalcola quella settimana.
  // Una volta per piano e per stato dei dati, così non gira in tondo.
  const giaRimesso = useRef(new Set<string>());
  useEffect(() => {
    if (!pianoAperto || pianoAperto.simulazione || chiuso || !puoModificare || lavoro || caricamento) return;
    if (pianoAperto.riepilogo.daRifare) {
      const k = `rifare|${pianoAperto.id}`;
      if (giaRimesso.current.has(k)) return;
      giaRimesso.current.add(k);
      void ricalcolaMese();
      return;
    }
    const bloccatiQui = giorniBloccati(pianoAperto.riepilogo.settimaneBloccate);
    const inConflitto = turniPiano.filter((t) => t.origine === 'proposta' && t.stato === 'bozza' && t.data >= oggiRoma() && !bloccatiQui.has(t.data)
      && ferieRegistrate.some((f) => f.employee_id === t.employee_id && f.data === t.data && f.tipo === 'giornata'));
    if (!inConflitto.length) return;
    const settimane = [...new Set(inConflitto.map((t) => lunediDi(t.data)))].sort();
    // la chiave è persona e giorno, non l'id del turno (che cambia a ogni ricalcolo): lo stesso conflitto non riparte
    const k = `ferie|${pianoAperto.id}|${inConflitto.map((t) => `${t.employee_id}|${t.data}`).sort().join(',')}`;
    if (giaRimesso.current.has(k)) return;
    giaRimesso.current.add(k);
    void conLavoro(async () => {
      const fatto = await ricalcola(settimane);
      return fatto ? `Ferie approvate dopo la creazione del piano: ricalcolate le settimane ${settimane.map((d) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`).join(', ')}.` : null;
    });
  });

  // Il riquadro «Ferie proposte»: dal vivo, con le ferie e le proposte di adesso.
  const mostraInLinea = !!pianoAperto && !pianoAperto.simulazione && ha411 && ratei.disponibile;
  const oggi = oggiRoma();
  const guidaNegozio = (() => { const n = dati.negozi.find((x) => x.id === outletId); return [n?.referente_employee_id, n?.vice_referente_employee_id].filter((x): x is string => !!x); })();
  const righeInLinea: RigaFerieInLinea[] = !mostraInLinea ? [] : persone.map(({ scheda, perGiorno }) => {
    const oreSett = oreOggi(perGiorno);
    const suoi = ratei.ratei.filter((r) => r.employeeId === scheda.id);
    const base = { id: scheda.id, nome: nomePersona(scheda) };
    if (!oreSett) return { ...base, senza: 'chiamata' as const, voci: [], proposte: [] };
    if (!suoi.length) return { ...base, senza: 'tabulato' as const, voci: [], proposte: [] };
    const voci = quadroPersona({ ratei: suoi, giorni: esistentiDa(giorniVoce, aperto).filter((g) => g.employeeId === scheda.id), mese, maturaIlMese: maturaIlMese(giorniInServizio(perGiorno)), quotaStagione: quotaDelMese(stagioni, mese) ?? 0 })
      .map((q) => (q.voce === 'F01' ? q : { ...q, daProporre: 0 }));
    const gruppi = new Map<string, GiornoFerieDb[]>();
    for (const g of giorniVoce) if (g.employee_id === scheda.id && eProposta(g) && g.plan_id === aperto) gruppi.set(g.request_id, [...(gruppi.get(g.request_id) ?? []), g]);
    const proposteRiga = [...gruppi.entries()].map(([requestId, gg]) => {
      const giornata = gg.some((x) => x.tipo === 'giornata');
      return {
        requestId, data: gg[0].data, tipo: giornata ? 'giornata' as const : 'ore' as const, ore: gg.reduce((a, x) => a + x.ore, 0),
        // dove si può spostare: dopo oggi, feriale non festivo, in servizio, negozio aperto, non un giorno forte,
        // senza altre ferie; per una giornata anche senza un turno messo a mano o pubblicato. Il resto lo controlla lo spostamento.
        giorniPossibili: dateMese.filter((d) => d > oggi && d !== gg[0].data && giornoIso(d) <= 5 && !festivitaItaliane(Number(d.slice(0, 4)))[d]
          && inServizioIl(scheda.id, d) && !(giorniApertura.get(d)?.chiuso ?? false) && !giorniForti.has(d) && puoLavorareIl(disponibilita, scheda.id, d, specialeIl)
          && !ferieMese.some((x) => x.employee_id === scheda.id && x.data === d)
          && !(giornata && turniPiano.some((t) => t.employee_id === scheda.id && t.data === d && (t.origine === 'manuale' || t.stato === 'pubblicato')))
          // il lunedì una fra responsabile e vice è in negozio: a loro una giornata di lunedì non si propone
          && !(giornata && giornoIso(d) === 1 && guidaNegozio.includes(scheda.id))),
      };
    }).sort((a, b) => a.data.localeCompare(b.data));
    return { ...base, voci, proposte: proposteRiga };
  });

  // Un giorno in cui la persona puo' ricevere un turno o una proposta di ferie:
  // in servizio qui, disponibile, negozio aperto, senza turno, libero o ferie.
  const giornoSenzaImpegni = (employeeId: string, d: string) => {
    const pers = persone.find((x) => x.scheda.id === employeeId);
    const k = dateMese.indexOf(d);
    return !!pers && k >= 0 && pers.perGiorno[k].outletId === outletId && pers.perGiorno[k].stato === 'in_servizio'
      && puoLavorareIl(disponibilita, employeeId, d, specialeIl) && !(giorniApertura.get(d)?.chiuso ?? false)
      && !turniPiano.some((x) => x.employee_id === employeeId && x.data === d)
      && !liberiPiano.some((x) => x.employee_id === employeeId && x.data === d)
      && !ferieMese.some((x) => x.employee_id === employeeId && x.data === d)
      && !trasferte.some((x) => x.employeeId === employeeId && x.data === d);
  };

  // residui: per lunedi' della settimana, le ore di contratto che restano in quella
  // settimana (Patrizio, 10/11/2026): le proposte non le superano mai.
  const apriDove = async (employeeId: string, nome: string, ore: number, residui?: Record<string, number>) => {
    setDove({ employeeId, nome, ore, finestre: null, residui });
    try {
      const [tr, oo, sp, ev] = await Promise.all([
        caricaStoricoNegozio(companyId, outletId),
        supabase.from('outlet_opening_hours').select('*').eq('outlet_id', outletId),
        supabase.from('outlet_special_days').select('*').eq('outlet_id', outletId).gte('data', dateMese[0]).lte('data', dateMese[dateMese.length - 1]),
        supabase.from('outlet_events').select('nome, data_dal, data_al, outlet_ids, persone_extra, blocca_ferie, straordinari').eq('company_id', companyId).lte('data_dal', dateMese[dateMese.length - 1]).gte('data_al', dateMese[0]),
      ]);
      const st = tr.storico;
      const atteso = new Map<string, number[]>();
      for (const d of dateMese) { const a = sede ? null : trafficoAtteso(st, d); if (a) atteso.set(d, a.ore); }
      const giorni = costruisciGiorni(dateMese,
        (oo.data as { giorno: number; chiuso: boolean; apre: string | null; chiude: string | null }[]) ?? [], [],
        (sp.data as { data: string; chiuso: boolean; apre: string | null; chiude: string | null; persone_extra: number; nota: string | null }[]) ?? [],
        eventiDelNegozio((ev.data as EventoNegozio[]) ?? [], outletId), apertura, opzioniGiorni(regolePiano));
      const finestre = suggerisciFinestre({
        giorni, atteso, regole: regolePiano, ore,
        turni: turniPiano.map((t) => ({ employeeId: t.employee_id, data: t.data, inizio: t.inizio, fine: t.fine, pausaMinuti: t.pausa_minuti })),
        // un giorno in piu' solo se la settimana ha ancora giorni di lavoro
        possibile: (d) => giornoSenzaImpegni(employeeId, d)
          && turniPiano.filter((x) => x.employee_id === employeeId && giorniDellaSettimana(lunediDi(d)).includes(x.data)).length < giorniMax,
        oreSettimana: residui ? (d) => residui[lunediDi(d)] ?? 0 : undefined,
      });
      setDove({ employeeId, nome, ore, finestre, residui });
    } catch (e) {
      toast({ type: 'error', message: e instanceof Error ? e.message : 'Suggerimenti non calcolati.' });
      setDove(null);
    }
  };

  const aggiungiFinestra = async (f: FinestraSuggerita, straordinario: boolean) => {
    if (!dove || !pianoAperto) return;
    setLavoro('dove');
    const { error } = await supabase.from('shifts').insert([{
      company_id: companyId, outlet_id: outletId, employee_id: dove.employeeId, data: f.data, inizio: f.inizio, fine: f.fine,
      pausa_minuti: f.pausaMinuti, origine: 'manuale', stato: 'bozza', plan_id: pianoAperto.id, straordinario, ore_straordinario: straordinario ? f.ore : 0,
      // deciso da chi sta lavorando al piano: il ricalcolo non lo tocca (408; dove la colonna manca non si scrive)
      ...(ha408 ? { straordinario_a_mano: straordinario } : {}),
    }]);
    setLavoro(null);
    if (error) { toast({ type: 'error', message: error.message }); return; }
    toast({ type: 'success', message: `Turno aggiunto a ${dove.nome} come ${straordinario ? 'straordinario' : 'ore di contratto'}: il riepilogo è aggiornato.` });
    const aggiunto = { employeeId: dove.employeeId, data: f.data };
    setDove(null);
    await riallineaStraordinari([aggiunto]);
    setVersione((v) => v + 1);
  };

  // perSettimana: per lunedi', le ore che mancano in quella settimana (le proposte restano li').
  // Mai sul riposo (Lilian, 22/12/2026): la giornata va in un feriale libero solo se nella
  // settimana resta un altro giorno senza turno e senza ferie; i riposi preferiti per ultimi.
  const apriProposta = (employeeId: string, nome: string, oreSett: number | null, ore: number, perSettimana?: Record<string, number>) => {
    if (!oreSett) return;
    const pers = persone.find((x) => x.scheda.id === employeeId);
    // libero = riposo vero: in servizio in questo negozio, negozio aperto, niente trasferta
    // (un festivo chiuso ha gia' tolto la sua quota dal contratto: non e' il riposo)
    const inServizio = (d: string) => {
      const k = dateMese.indexOf(d);
      return !!pers && k >= 0 && pers.perGiorno[k].stato === 'in_servizio' && pers.perGiorno[k].outletId === outletId
        && !(giorniApertura.get(d)?.chiuso ?? false) && !trasferte.some((x) => x.employeeId === employeeId && x.data === d);
    };
    const haTurno = (d: string) => turniPiano.some((x) => x.employee_id === employeeId && x.data === d);
    const giorni = proponiFerie({
      ore, oreSettimana: oreSett, date: dateMese, perSettimana,
      possibile: (d) => giornoSenzaImpegni(employeeId, d),
      liberoIl: (d) => inServizio(d) && !haTurno(d)
        && !ferieMese.some((x) => x.employee_id === employeeId && x.data === d && x.tipo !== 'ore'),
      lavoraIl: haTurno,
      preferito: (d) => !!riposiPreferiti.get(employeeId)?.includes(giornoIso(d)),
    });
    if (!giorni.length) { toast({ type: 'warning', message: `Per ${nome} non ci sono giorni feriali liberi in cui proporre ferie: aggiungi le ore nel calendario.` }); return; }
    setProposta({ employeeId, nome, ore, giorni });
  };

  const inviaProposta = async () => {
    if (!proposta) return;
    setLavoro('proposta');
    try {
      const { data: u } = await supabase.auth.getUser();
      const negozio = dati.negozi.find((n) => n.id === outletId);
      // Responsabile e vice non in ferie insieme di lunedi' (migration 393): si chiede prima,
      // cosi' non resta una richiesta inviata senza giorni. Dove la funzione manca si prosegue.
      const interi = proposta.giorni.filter((g) => g.tipo === 'giornata').map((g) => g.data);
      if (interi.length) {
        const { data: motivo, error: errMotivo } = await supabase.rpc('ferie_lunedi_motivo' as never, { p_employee_id: proposta.employeeId, p_date: interi } as never);
        if (!errMotivo && typeof motivo === 'string' && motivo) throw new Error(motivo);
      }
      const { data, error } = await supabase.from('leave_requests').insert({
        company_id: companyId, employee_id: proposta.employeeId, outlet_code: negozio?.code ?? null,
        stato: 'inviata', origine: 'gestionale', titolo: 'Proposta dal piano del mese',
        note_dipendente: `Ore di contratto non usate nel piano di ${NOMI_MESE[Number(mese.slice(5))]} ${mese.slice(0, 4)}: ${fmt(proposta.ore)} h. Proposta della responsabile HR, da concordare con la dipendente prima di approvarla.`,
        compilata_da: u.user?.id ?? null, inviata_il: new Date().toISOString(),
      }).select('id').single();
      if (error) throw error;
      const requestId = (data as { id: string }).id;
      const { error: e2 } = await supabase.from('leave_request_days').insert(proposta.giorni.map((g) => ({
        company_id: companyId, request_id: requestId, data: g.data, voce: g.voce, tipo: g.tipo, ore: g.ore,
        nota: 'Proposta dal piano del mese',
      })));
      if (e2) throw e2;
      toast({ type: 'success', message: `Proposta inviata per ${proposta.nome}: la trovi in Approvazioni ferie, da approvare dopo averne parlato con lei.` });
      setProposta(null);
      setVersione((v) => v + 1);
    } catch (e) {
      toast({ type: 'error', message: e instanceof Error ? e.message : 'Proposta non inviata.' });
    } finally {
      setLavoro(null);
    }
  };
  const pianoScelto = varianti.find((p) => p.stato === 'scelto') ?? null;
  // Due gruppi di varianti: la proposta con ferie e permessi e il calendario
  // dell'organico pieno, senza ferie (Patrizio, 28/10/2026).
  const variantiCon = varianti.filter((p) => !p.riepilogo.senzaFerie);
  const variantiSenza = varianti.filter((p) => p.riepilogo.senzaFerie);
  const regoleMancanti = REGOLE.filter((r) => !variantiCon.some((p) => p.regola_weekend === r));
  const regoleMancantiSenza = REGOLE.filter((r) => !variantiSenza.some((p) => p.regola_weekend === r));
  // La variante consigliata (Patrizio, 30/10/2026): prima quella che non lascia
  // mai il negozio vuoto; a parita' quella con meno ore sotto MODA.
  const consigliataDi = (lista: Piano[]): Piano | null => lista.filter((p) => !p.simulazione).reduce<Piano | null>((m, p) => {
    if (!m) return p;
    const [v, s] = [p.riepilogo.oreVuote ?? 0, p.riepilogo.oreScoperte ?? 0];
    const [vm, sm] = [m.riepilogo.oreVuote ?? 0, m.riepilogo.oreScoperte ?? 0];
    return v < vm - 1e-9 || (Math.abs(v - vm) <= 1e-9 && s < sm - 1e-9) ? p : m;
  }, null);
  const consigliataCon = consigliataDi(variantiCon);
  // La simulazione vuota: ore di oggi, chi lavora solo nel weekend lo resta.
  const simulazioneVuota = (): Simulazione => ({
    ore: {}, straord: {}, perTutti: '', nuove: [],
    soloWeekend: Object.fromEntries(persone.map(({ scheda }) => [scheda.id, (disponibilita.get(scheda.id)?.giorni ?? []).join(',') === '6,7'])),
  });

  // Prova delle ferie (Patrizio, 28/10/2026): si spengono giorni di ferie e si
  // vede subito quante ore scoperte si recuperano, settimana per settimana, in
  // ogni variante. E' solo un calcolo: le richieste di ferie non cambiano.
  const [ferieTolte, setFerieTolte] = useState<Set<string>>(new Set());
  const [prova, setProva] = useState<{ calcolo: boolean; prima: Partial<Record<RegolaWeekend, SettimanaPiano[]>>; dopo: Partial<Record<RegolaWeekend, SettimanaPiano[]>> } | null>(null);
  const baseProva = useRef<{ base: BaseMese; prima: Partial<Record<RegolaWeekend, SettimanaPiano[]>> } | null>(null);
  useEffect(() => { setFerieTolte(new Set()); }, [mese, outletId]);
  useEffect(() => { baseProva.current = null; }, [mese, outletId, piani]);
  const regoleVarianti = variantiCon.map((p) => p.regola_weekend).join(',');
  useEffect(() => {
    if (!ferieTolte.size) { setProva(null); return; }
    let vivo = true;
    setProva((x) => ({ prima: x?.prima ?? {}, dopo: x?.dopo ?? {}, calcolo: true }));
    const t = setTimeout(async () => {
      try {
        if (!baseProva.current) {
          const b = await caricaBase();
          if (!b || !vivo) return;
          baseProva.current = { base: b, prima: {} };
        }
        const { base, prima } = baseProva.current;
        const dopo: Partial<Record<RegolaWeekend, SettimanaPiano[]>> = {};
        for (const r of regoleVarianti.split(',').filter(Boolean) as RegolaWeekend[]) {
          prima[r] ??= calcolaPiano(base, r).esito.settimane;
          dopo[r] = calcolaPiano(base, r, undefined, ferieTolte).esito.settimane;
          await new Promise((ok) => setTimeout(ok, 0));
          if (!vivo) return;
        }
        setProva({ calcolo: false, prima: { ...prima }, dopo });
      } catch (e) {
        if (vivo) { setProva(null); toast({ type: 'error', message: e instanceof Error ? e.message : 'Prova non calcolata.' }); }
      }
    }, 350);
    return () => { vivo = false; clearTimeout(t); };
    // caricaBase e calcolaPiano leggono lo stato del mese: basta ricalcolare quando cambiano le ferie spente o le varianti
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ferieTolte, regoleVarianti]);
  const scoperteDi = (w?: SettimanaPiano[]) => (w ?? []).reduce((a, x) => a + x.scoperte, 0);
  // Il riquadro delle ore: la variante aperta, altrimenti quella con meno ore scoperte.
  const pianoOre = [pianoAperto, consigliataCon, ...piani]
    .find((p) => p?.riepilogo.settimane?.length) ?? null;
  // Il piano del mese (una sola variante dall'11/11/2026): si crea quello che manca.
  const creaVarianti = async () => { for (const r of regoleMancanti) await creaPiano(r); };
  const creaVariantiSenza = async () => { for (const r of regoleMancantiSenza) await creaPiano(r, undefined, true); };
  const bozzeAperto = turniPiano.filter((t) => t.stato === 'bozza').length;
  const pubblicatiDaOggi = turniPiano.filter((t) => t.stato === 'pubblicato' && t.data >= oggiRoma()).length;

  return (
    <div className="space-y-5">
      {/* Testata: mese, stato del mese e le due azioni. */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4 min-w-0">
          {/* Il mese si vede bene (Patrizio, 22/12/2026: aprendo il giro non era chiaro che fosse dicembre e non gennaio) */}
          <div className={`flex items-center rounded-xl border-2 ${chiuso ? 'border-slate-400 bg-slate-100' : 'border-blue-500 bg-blue-50'}`}>
            <button type="button" aria-label="Mese prima" onClick={() => setMese((m) => meseSuccessivo(m, -1))} className="p-2.5 rounded-l-xl hover:bg-white"><ChevronLeft size={20} /></button>
            <span className={`flex items-center gap-2 px-3 py-1.5 text-xl font-bold min-w-[190px] justify-center capitalize ${chiuso ? 'text-slate-700' : 'text-blue-900'}`}>
              <CalendarDays size={22} className="shrink-0" />{NOMI_MESE[Number(mese.slice(5))]} {mese.slice(0, 4)}
              {chiuso && <Lock size={16} className="shrink-0" aria-label="mese chiuso" />}
            </span>
            <button type="button" aria-label="Mese dopo" onClick={() => setMese((m) => meseSuccessivo(m, 1))} className="p-2.5 rounded-r-xl hover:bg-white"><ChevronRight size={20} /></button>
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-slate-900 leading-tight">Turni di {nomeNegozio.charAt(0) + nomeNegozio.slice(1).toLowerCase()}</h2>
            <p className="text-sm text-slate-500">
              {chiuso ? 'Mese chiuso: sono arrivati i cedolini, il piano resta com\'era per la riprova.'
                : pianoScelto ? `Vale il piano «${ETICHETTE_REGOLA[pianoScelto.regola_weekend]}»${pianoScelto.scelto_da_nome ? `, scelto da ${pianoScelto.scelto_da_nome}` : ''}.`
                  : varianti.length ? `${varianti.length === 1 ? 'Una variante' : `${varianti.length} varianti`} da confrontare: ${eHr ? 'scegli tu quella che vale' : 'quella che vale la sceglie la responsabile HR'}.`
                    : 'Ancora nessun piano per questo mese.'}
            </p>
          </div>
        </div>
        {chiuso ? (
          <span className="inline-flex items-center gap-1.5 text-sm text-slate-600 px-3 py-2 rounded-lg bg-slate-100"><Lock size={14} /> Mese chiuso</span>
        ) : puoScrivere && (
          <div className="flex flex-wrap gap-2">
            {regoleMancanti.length > 0 && (
              <button type="button" onClick={creaVarianti} disabled={!!lavoro}
                className="inline-flex items-center gap-1.5 text-sm px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-50">
                <Plus size={15} /> {lavoro && lavoro !== 'simulazione' && !lavoro.startsWith('disp-') && !lavoro.startsWith('senza-') ? 'Calcolo il piano…' : 'Crea il piano del mese'}
              </button>
            )}
            {/* un solo pulsante (Patrizio, 30/11/2026): le ferie approvate entrano sempre, le proposte nascono sempre */}
            <button type="button" onClick={() => setSim(sim ? null : simulazioneVuota())} disabled={!!lavoro}
              className={`inline-flex items-center gap-1.5 text-sm px-4 py-2 rounded-lg border font-semibold disabled:opacity-50 ${sim ? 'bg-violet-600 border-violet-600 text-white' : 'border-violet-300 bg-violet-50 text-violet-900 hover:bg-violet-100'}`}>
              <FlaskConical size={15} /> {sim ? 'Chiudi la simulazione' : 'Simulazione'}
            </button>
          </div>
        )}
      </section>

      {/* Chi lavora nel mese, con ore e giorni in cui può lavorare. */}
      <section className="bg-white border border-slate-200 rounded-xl">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3">
          <h3 className="text-sm font-semibold text-slate-800">Chi lavora a {NOMI_MESE[Number(mese.slice(5))]}</h3>
          <span className="text-xs text-slate-500">Gli accordi di ognuno (giorni e fasce orarie) si cambiano nella scheda del dipendente, riquadro «Quando lavora e riposi», o qui nei Turni in «Persone».</span>
        </div>
        <div className="flex flex-wrap gap-2 px-4 py-3">
          {persone.map(({ scheda, perGiorno }) => {
            const ore = oreOggi(perGiorno);
            const a = disponibilita.get(scheda.id);
            return (
              <span key={scheda.id} className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 pl-3 pr-2 py-1 text-sm">
                <span className="font-medium text-slate-800">{nomePersona(scheda)}</span>
                <span className="text-xs text-slate-500">{ore == null ? 'a chiamata' : `${fmt(ore)} h/sett.`}</span>
                {a && <span className="text-[11px] font-semibold rounded-full bg-amber-100 text-amber-900 px-2 py-0.5" title={a.nota ?? undefined}>{testoAccordo(a)}</span>}
              </span>
            );
          })}
          {!persone.length && <span className="text-sm text-slate-400">Nessuno in servizio in questo negozio nel mese.</span>}
        </div>
      </section>

      {sim && puoScrivere && !chiuso && (
        <section className="rounded-xl border border-violet-200 bg-violet-50/40 p-4 space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-violet-900 flex items-center gap-1.5"><FlaskConical size={15} /> Simulazione per {nomeNegozio}</h3>
            <p className="text-xs text-slate-600">Scrivi le ore a settimana che vuoi provare (vuoto = come oggi) e, per ognuno, quante ore di straordinario può fare a settimana (vuoto = non ne fa). Puoi aggiungere persone nuove, che esistono solo nella simulazione. L'organico non cambia. Come i piani veri, la simulazione distribuisce le ore di chi c'è (con le ore che scrivi qui) come gli ingressi MODA del negozio, sempre almeno una persona, con le stesse regole: turno minimo di 4 ore, durata delle pause, giorni di lavoro, sabati e domeniche liberi. Si confronta con gli altri piani, ma non si sceglie né si pubblica.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="pr-4 py-1">Persona</th><th className="pr-4 py-1 text-right">Oggi</th><th className="pr-4 py-1">Ore da provare</th><th className="pr-4 py-1">Solo sabato e domenica</th><th className="py-1">Straordinari (ore a settimana)</th>
                </tr>
              </thead>
              <tbody>
                {persone.map(({ scheda, perGiorno }) => {
                  const oggi = oreOggi(perGiorno);
                  return (
                    <tr key={scheda.id}>
                      <td className="pr-4 py-1 font-medium text-slate-800">{nomePersona(scheda)}
                        {disponibilita.get(scheda.id) && <span className="block text-[11px] font-normal text-slate-500">{testoAccordo(disponibilita.get(scheda.id)!)}</span>}
                      </td>
                      <td className="pr-4 py-1 text-right tabular-nums text-slate-600">{oggi == null ? 'a chiamata' : `${fmt(oggi)} h`}</td>
                      <td className="pr-4 py-1">
                        <input type="text" inputMode="decimal" aria-label={`Ore da provare per ${nomePersona(scheda)}`} placeholder={oggi == null ? 'a chiamata' : String(oggi)}
                          value={sim.ore[scheda.id] ?? ''} onChange={(e) => setSim({ ...sim, ore: { ...sim.ore, [scheda.id]: e.target.value } })}
                          className="w-24 px-2 py-1 rounded border border-slate-300 bg-white text-right" />
                      </td>
                      <td className="pr-4 py-1">
                        <input type="checkbox" aria-label={`${nomePersona(scheda)} solo sabato e domenica`} checked={!!sim.soloWeekend[scheda.id]}
                          onChange={(e) => setSim({ ...sim, soloWeekend: { ...sim.soloWeekend, [scheda.id]: e.target.checked } })} />
                      </td>
                      <td className="py-1">
                        <input type="text" inputMode="decimal" aria-label={`Straordinari a settimana per ${nomePersona(scheda)}`} placeholder="non ne fa"
                          value={sim.straord[scheda.id] ?? ''} onChange={(e) => setSim({ ...sim, straord: { ...sim.straord, [scheda.id]: e.target.value } })}
                          className="w-24 px-2 py-1 rounded border border-slate-300 bg-white text-right" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Persone nuove da provare</p>
            {sim.nuove.map((n, i) => {
              const cambia = (x: Partial<NuovaPersona>) => setSim({ ...sim, nuove: sim.nuove.map((y) => (y.id === n.id ? { ...y, ...x } : y)) });
              return (
                <div key={n.id} className="flex flex-wrap items-end gap-2 text-sm">
                  <label className="text-slate-700">Nome
                    <input type="text" value={n.nome} placeholder={`Persona nuova ${i + 1}`} onChange={(e) => cambia({ nome: e.target.value })}
                      className="block mt-1 w-40 px-2 py-1 rounded border border-slate-300 bg-white" />
                  </label>
                  <label className="text-slate-700">Ore a settimana
                    <input type="text" inputMode="decimal" value={n.ore} placeholder="a chiamata" onChange={(e) => cambia({ ore: e.target.value })}
                      className="block mt-1 w-24 px-2 py-1 rounded border border-slate-300 bg-white text-right" />
                  </label>
                  <label className="text-slate-700">Dal
                    <input type="date" value={n.dal} min={dateMese[0]} max={dateMese[dateMese.length - 1]} onChange={(e) => cambia({ dal: e.target.value })}
                      className="block mt-1 px-2 py-1 rounded border border-slate-300 bg-white" />
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-slate-700 pb-1.5">
                    <input type="checkbox" checked={n.soloWeekend} onChange={(e) => cambia({ soloWeekend: e.target.checked })} /> solo sabato e domenica
                  </label>
                  <label className="text-slate-700">Straordinari a settimana
                    <input type="text" inputMode="decimal" value={n.straord} placeholder="non ne fa" onChange={(e) => cambia({ straord: e.target.value })}
                      className="block mt-1 w-24 px-2 py-1 rounded border border-slate-300 bg-white text-right" />
                  </label>
                  <button type="button" aria-label="Togli questa persona" onClick={() => setSim({ ...sim, nuove: sim.nuove.filter((y) => y.id !== n.id) })}
                    className="p-1.5 mb-0.5 rounded hover:bg-violet-100"><Trash2 size={14} /></button>
                </div>
              );
            })}
            <button type="button" onClick={() => setSim({ ...sim, nuove: [...sim.nuove, { id: `${ID_NUOVA}${Date.now()}`, nome: '', ore: '', soloWeekend: false, dal: dateMese[0], straord: '' }] })}
              className="inline-flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-lg border border-violet-300 bg-white text-violet-900 hover:bg-violet-100">
              <Plus size={14} /> Aggiungi una persona nuova
            </button>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="text-sm text-slate-700">Stessi straordinari a tutti
              <div className="flex gap-1 mt-1">
                <input type="text" inputMode="decimal" aria-label="Ore di straordinario a settimana da mettere a tutti" value={sim.perTutti} placeholder="ore"
                  onChange={(e) => setSim({ ...sim, perTutti: e.target.value })} className="w-20 px-2 py-1 rounded border border-slate-300 bg-white text-right" />
                <button type="button" onClick={() => setSim({
                  ...sim,
                  straord: Object.fromEntries(persone.map(({ scheda }) => [scheda.id, sim.perTutti])),
                  nuove: sim.nuove.map((n) => ({ ...n, straord: sim.perTutti })),
                })} className="px-2 py-1 rounded border border-violet-300 bg-white text-violet-900 hover:bg-violet-100">Metti a tutti</button>
              </div>
            </div>
            <label className="text-sm text-slate-700">Sabati e domeniche liberi
              <select value={simRegola} onChange={(e) => setSimRegola(e.target.value as RegolaWeekend)} className="block mt-1 px-2 py-1 rounded border border-slate-300 bg-white">
                {REGOLE.map((r) => <option key={r} value={r}>{ETICHETTE_REGOLA[r]}</option>)}
              </select>
            </label>
            <button type="button" onClick={() => creaPiano(simRegola, sim)} disabled={!!lavoro}
              className="text-sm px-3 py-2 rounded-lg bg-violet-600 text-white font-semibold hover:bg-violet-700 disabled:opacity-50">
              {lavoro === 'simulazione' ? 'Calcolo…' : 'Calcola la simulazione'}
            </button>
          </div>
        </section>
      )}

      {/* Ferie del mese da spegnere per prova (Patrizio, 28/10/2026). */}
      {variantiCon.length > 0 && ferieTutte.length > 0 && !chiuso && (
        <section className="bg-white border border-slate-200 rounded-xl px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-800">Ferie e permessi del mese: prova a spegnerli</h3>
              <p className="text-xs text-slate-500">Clicca un giorno per spegnerlo o riaccenderlo: le ore sotto MODA si ricalcolano subito in ogni variante. È una prova, le richieste di ferie non cambiano.</p>
            </div>
            {ferieTolte.size > 0 && (
              <div className="flex gap-2">
                <button type="button" onClick={() => setFerieTolte(new Set())} className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50">Riaccendi tutte</button>
                {puoScrivere && (
                  <button type="button" disabled={!!lavoro}
                    onClick={() => creaPiano(consigliataCon?.regola_weekend ?? 'nessuno', { ...simulazioneVuota(), ferieTolte: [...ferieTolte] })}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-50">
                    <FlaskConical size={13} /> Salva come simulazione
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="mt-2 space-y-1.5">
            {persone.filter(({ scheda }) => ferieTutte.some((x) => x.employee_id === scheda.id)).map(({ scheda }) => {
              const suoi = ferieTutte.filter((x) => x.employee_id === scheda.id).sort((a, b) => a.data.localeCompare(b.data));
              return (
                <div key={scheda.id} className="flex flex-wrap items-center gap-1.5 text-sm">
                  <span className="w-44 font-medium text-slate-800 truncate">{nomePersona(scheda)}</span>
                  {suoi.map((x) => {
                    const chiave = `${x.employee_id}|${x.data}`;
                    const spenta = ferieTolte.has(chiave);
                    const g = new Date(`${x.data}T00:00:00Z`).getUTCDay() || 7;
                    return (
                      <button key={chiave} type="button" aria-pressed={!spenta}
                        title={`${x.tipo === 'ore' ? `Permesso di ${fmt(x.ore)} h` : x.tipo === 'giornata' ? 'Giornata di ferie' : 'Mezza giornata di ferie'} (${fmt(x.ore)} h): ${spenta ? 'spenta nella prova' : 'conta nel piano'}`}
                        onClick={() => setFerieTolte((set) => { const n = new Set(set); if (n.has(chiave)) n.delete(chiave); else n.add(chiave); return n; })}
                        className={`text-xs px-2 py-1 rounded-md border tabular-nums ${spenta ? 'bg-white border-slate-300 text-slate-400 line-through' : 'bg-amber-100 border-amber-300 text-amber-900'}`}>
                        {NOMI_GIORNO_BREVI[g]} {Number(x.data.slice(8))}{x.tipo === 'ore' ? ` · ${fmt(x.ore)} h` : x.tipo === 'giornata' ? '' : ' · ½'}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
          {prova && (
            <p className="mt-2 text-xs text-amber-900">
              {prova.calcolo ? 'Ricalcolo le varianti…' : `${ferieTolte.size === 1 ? 'Un giorno spento' : `${ferieTolte.size} giorni spenti`}: il risultato è nelle schede qui sotto e nel riquadro delle ore.`}
            </p>
          )}
        </section>
      )}

      {caricamento ? <div className="text-slate-400 py-6 text-center">Caricamento…</div> : !piani.length ? (
        <section className="bg-white border border-dashed border-slate-300 rounded-xl px-6 py-10 text-center">
          <CalendarDays size={28} className="mx-auto text-slate-400" />
          <h3 className="mt-2 text-base font-semibold text-slate-800">Nessun piano per {NOMI_MESE[Number(mese.slice(5))]}</h3>
          <p className="mt-1 text-sm text-slate-500 max-w-xl mx-auto">
            «Crea il piano del mese» prepara i turni di tutto il mese, con sabato e domenica lavorati da tutti, sul traffico MODA di {nomeNegozio.charAt(0) + nomeNegozio.slice(1).toLowerCase()} e sulle ore di chi lavora. Poi le settimane si aprono nel piano settimanale, dove si ritoccano e si pubblicano una alla volta.
          </p>
        </section>
      ) : (
        <section className="space-y-4">
          {[
            { chiave: 'con', titolo: 'Piano del mese', nota: 'il calendario calcolato con le ferie approvate di adesso', lista: [...variantiCon, ...piani.filter((x) => x.simulazione)] },
            { chiave: 'senza', titolo: 'Senza ferie e permessi: organico pieno', nota: 'tutte al lavoro; scelto il calendario, le ferie si inseriscono cliccando la casella', lista: variantiSenza },
          ].filter((gr) => gr.lista.length > 0).map((gr, _i, gruppi) => (
          <div key={gr.chiave}>
            {(gruppi.length > 1 || gr.chiave === 'senza') && (
              <h3 className="mb-2 text-sm font-semibold text-slate-800">{gr.titolo} <span className="font-normal text-slate-500">· {gr.nota}</span></h3>
            )}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {gr.lista.map((p) => {
              const pp = Object.values(p.riepilogo.persone ?? {}).filter((x) => !x.riserva);
              const liberi = pp.map((x) => x.weekendLiberi);
              const scoperte = p.riepilogo.oreScoperte ?? 0;
              const delGruppo = gr.lista.filter((x) => !x.simulazione);
              const migliore = !p.simulazione && delGruppo.length > 1 && consigliataDi(delGruppo)?.id === p.id;
              const vuote = p.riepilogo.oreVuote ?? 0;
              const selezionato = aperto === p.id;
              return (
                <div key={p.id} role="button" tabIndex={0} onClick={() => setAperto(p.id)} onKeyDown={(e) => { if (e.key === 'Enter') setAperto(p.id); }}
                  className={`relative cursor-pointer rounded-xl border bg-white p-4 transition-shadow hover:shadow-md ${selezionato ? 'ring-2 ring-blue-600 border-blue-600' : p.stato === 'scelto' ? 'border-emerald-400' : p.simulazione ? 'border-violet-300' : 'border-slate-200'}`}>
                  <div className="flex items-start justify-between gap-2">
                    <span className={`text-[11px] font-semibold uppercase tracking-wide rounded-full px-2 py-0.5 ${p.stato === 'scelto' ? 'bg-emerald-100 text-emerald-800' : p.simulazione ? 'bg-violet-100 text-violet-800' : 'bg-slate-100 text-slate-600'}`}>
                      {p.stato === 'scelto' ? 'Vale questo' : p.simulazione ? 'Simulazione' : 'Bozza'}
                    </span>
                    {migliore && <span className="text-[11px] font-semibold text-blue-700" title="Non lascia mai il negozio vuoto (o lo lascia meno delle altre) e, fra queste, ha meno ore sotto MODA">consigliata</span>}
                  </div>
                  <h4 className="mt-2 text-sm font-semibold text-slate-900 leading-snug first-letter:uppercase">{ETICHETTE_REGOLA[p.regola_weekend]}</h4>
                  {p.riepilogo.senzaFerie && <p className="text-xs text-blue-700 mt-0.5">senza ferie e permessi</p>}
                  {p.simulazione && p.riepilogo.ipotesi && (
                    <p className="text-xs text-violet-700 mt-0.5 line-clamp-2">
                      {[...p.riepilogo.ipotesi.persone.filter((x) => x.ipotesi != null).map((x) => `${x.nome.split(' ')[0]} ${fmt(x.ipotesi!)} h`),
                        ...(p.riepilogo.ipotesi.nuove ?? []).map((n) => `+ ${n.nome}`),
                        ...(p.riepilogo.ipotesi.ferieTolte?.length ? [`${p.riepilogo.ipotesi.ferieTolte.length} giorni di ferie spenti`] : [])].join(' · ') || 'ore di oggi'}
                    </p>
                  )}
                  <p className={`mt-3 text-2xl font-semibold tabular-nums ${scoperte > 0.25 ? 'text-red-700' : 'text-emerald-700'}`}>
                    {scoperte > 0.25 ? `${fmt(scoperte)} h` : 'Coperto'}
                    <span className="ml-1 text-xs font-normal text-slate-500">{scoperte > 0.25 ? 'ore sotto MODA' : 'tutto il mese'}</span>
                  </p>
                  {vuote > 0 && <p className="text-xs font-semibold text-red-700">{fmt(vuote)} h con il negozio vuoto: vedi la riga «In negozio»</p>}
                  {!!p.riepilogo.senzaRiposo?.length && <p className="text-xs font-semibold text-red-700">Senza giorno di riposo: {testoSenzaRiposo(p.riepilogo.senzaRiposo)}</p>}
                  {p.riepilogo.settimane?.length ? (() => {
                    // Le ore scoperte settimana per settimana, a colpo d'occhio.
                    const w = p.riepilogo.settimane;
                    const max = Math.max(...w.map((x) => x.scoperte));
                    const prima = prova?.prima[p.regola_weekend];
                    const dopo = prova?.dopo[p.regola_weekend];
                    return (
                      <div className="mt-2">
                        <div className="flex gap-1" aria-label="Ore scoperte per settimana">
                          {w.map((x) => (
                            <div key={x.lunedi} className="flex-1 min-w-0 text-center" title={`Settimana ${x.dal.slice(8)}/${x.dal.slice(5, 7)}-${x.al.slice(8)}/${x.al.slice(5, 7)}: ${fmt(x.scoperte)} h scoperte su ${fmt(x.necessarie)} necessarie`}>
                              <div className={`rounded text-[11px] font-semibold py-0.5 tabular-nums ${x.scoperte < 0.25 ? 'bg-emerald-50 text-emerald-700' : x.scoperte >= max - 1e-9 ? 'bg-red-600 text-white' : 'bg-red-50 text-red-800'}`}>{fmt(x.scoperte)}</div>
                              <div className="text-[10px] text-slate-400 mt-0.5 truncate">{Number(x.dal.slice(8))}{x.dal !== x.al ? `-${Number(x.al.slice(8))}` : ''}</div>
                            </div>
                          ))}
                        </div>
                        {prova && (
                          <p className="mt-1.5 text-xs rounded-md bg-amber-50 text-amber-900 px-2 py-1">
                            {prova.calcolo || !dopo || !prima ? 'Ricalcolo senza le ferie spente…'
                              : <>Senza le ferie spente: <b>{fmt(scoperteDi(dopo))} h</b> scoperte ({scoperteDi(prima) - scoperteDi(dopo) >= 0.25 ? `−${fmt(scoperteDi(prima) - scoperteDi(dopo))} h` : 'nessun recupero'})</>}
                          </p>
                        )}
                      </div>
                    );
                  })() : null}
                  <dl className="mt-2 grid grid-cols-3 gap-2 text-xs">
                    <div><dt className="text-slate-500">A chiamata</dt><dd className="font-semibold text-slate-800 tabular-nums">{fmt(p.riepilogo.oreRiserva)} h</dd></div>
                    <div><dt className="text-slate-500">Straordinari</dt><dd className="font-semibold text-slate-800 tabular-nums">{oreEMinuti(straordinarioDelPiano(p.riepilogo))}</dd></div>
                    <div><dt className="text-slate-500">Weekend liberi</dt><dd className="font-semibold text-slate-800">{liberi.length ? (Math.min(...liberi) === Math.max(...liberi) ? `${Math.min(...liberi)} a testa` : `${Math.min(...liberi)}-${Math.max(...liberi)} a testa`) : '-'}</dd></div>
                  </dl>
                  <div className="mt-3 flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                    {eHr && p.stato !== 'scelto' && !p.simulazione && !chiuso && (
                      <button type="button" onClick={() => scegli(p.id)} disabled={!!lavoro} className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50">Scegli questo</button>
                    )}
                    <span className="text-xs text-slate-500">{selezionato ? 'aperto sotto' : 'clicca per aprirlo'}</span>
                    {puoScrivere && !chiuso && (p.stato === 'bozza' || eHr) && !(giroGira && giroPiano?.giro.plan_id === p.id) && (
                      <button type="button" aria-label={p.simulazione ? 'Togli la simulazione' : p.stato === 'scelto' ? 'Togli il piano' : 'Togli la bozza'} title="Togli"
                        onClick={() => togli(p)} disabled={!!lavoro} className="ml-auto p-1.5 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-700"><Trash2 size={14} /></button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          </div>
          ))}
        </section>
      )}

      <details className="text-sm text-slate-600">
        <summary className="cursor-pointer text-xs font-semibold text-slate-500 hover:text-slate-700">Come si calcola il piano</summary>
        <div className="mt-2 rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-1 text-xs">
          <p>MODA comanda: le ore da contratto di tutte le persone del negozio, senza togliere ferie e permessi, si distribuiscono come entrano i clienti, e questo dice quante persone servono mezz'ora per mezz'ora. Le ore sotto MODA sono gli orari in cui i turni hanno meno persone di quelle che il traffico chiede, per le ferie o per le regole dei turni; spegnendo una ferie nella prova si vede quante se ne recuperano.</p>
          <p>Le ore di contratto di chi lavora nel negozio, meno ferie e permessi, si distribuiscono come gli ingressi registrati da MODA: più persone quando entra più gente, sempre almeno una. I giorni speciali (festivi, Black Friday, settimane di Natale) si riconoscono dal calendario; gli eventi del negozio si aggiungono dalla scheda «Eventi».</p>
          <p>Comanda l'orario del negozio: in ogni mezz'ora di apertura c'è almeno una persona, i giorni chiusi sono solo quelli del calendario (e quelli prima della data di apertura). MODA decide dove servono la seconda e la terza persona; se le ore non bastano, la riga «In negozio» lo segnala come personale mancante.</p>
          <p>Ogni turno dura almeno 4 ore (si cambia solo nelle regole del negozio). La pausa non è lavoro e non si paga: nessuna fino a 6 ore di lavoro comprese, 30 minuti oltre 6, un'ora da 8 (10-18 = 7 ore e mezza di lavoro, 10-19 = 8). La pausa ha solo la durata, non un orario: la si fa quando il negozio lo permette, quindi nel calcolo chi ha il turno conta in negozio per tutto il turno. Al massimo 6 giorni su 7. Chi è a chiamata copre solo i buchi che restano, nei giorni in cui può lavorare.</p>
        </div>
      </details>

      {/* Le ore del mese settimana per settimana (Patrizio, 28/10/2026): fra le schede delle varianti e il calendario. */}
      {pianoOre?.riepilogo.settimane && (() => {
        // Le ore da contratto con ogni persona alla mezz'ora superiore, come nel calendario qui sotto: il
        // piano le salva esatte (22/12/2026), senza questo la tabella direbbe «0,33 oltre» e il calendario «in linea».
        const mezzore = (lun: string) => Object.entries(pianoOre.riepilogo.persone ?? {}).reduce((a, [id, x]) => {
          // i pezzi di settimana si arrotondano solo se l'altro mese ha gia' i suoi turni, come nel calendario
          const fuori = giorniDellaSettimana(lun).filter((d) => !d.startsWith(mese));
          const n = (fuori.length && !turniAltroMese.some((t) => fuori.includes(t.data))) || x.riserva || x.settimane?.[lun] == null ? 0 : x.settimane[lun] - assenzeSettimanaOra(id, lun);
          return n > 0 ? a + oreDaLavorare(n, regolePiano) - n : a;
        }, 0);
        // Il piano che vale si legge dal vivo, con le stesse quote del calendario: ferie approvate, turni
        // dell'altro mese e turni a mano di adesso. Varianti e simulazioni restano come sono state salvate.
        const vivo = pianoOre.id === pianoAperto?.id && !pianoOre.simulazione && altroMeseLetto && turniPiano.length > 0;
        const w = pianoOre.riepilogo.settimane.map((x) => {
          if (!vivo) return { ...x, contratto: x.contratto + mezzore(x.lunedi) };
          const date = giorniDellaSettimana(x.lunedi).filter((d) => d.startsWith(mese));
          let contratto = 0, ferie = 0;
          for (const p of persone) {
            const c = contrattoEChiuse(p.scheda.id, x.lunedi, oreOggi(p.perGiorno));
            if (!c) continue;
            const via = assenzeSettimanaOra(p.scheda.id, x.lunedi);
            contratto += c.quota + via - c.oltre;
            ferie += via;
          }
          const pianificate = turniPiano.filter((t) => date.includes(t.data)).reduce((a, t) => a + oreLavorate({ inizio: t.inizio, fine: t.fine, pausaMinuti: t.pausa_minuti }), 0);
          // le ore sotto MODA con i turni di adesso, come la riga «In negozio» del calendario
          const bisogni = date.filter((d) => !giorniApertura.get(d)?.chiuso).map((d) => ({ d, b: pianoOre.riepilogo.bisogno?.[d] }));
          const scoperte = bisogni.some((y) => !y.b) ? x.scoperte : oreSottoModa(
            bisogni.map(({ d, b }): GiornoPiano => ({ data: d, giorno: 0, chiuso: false, apre: b!.apre, chiude: b!.chiude, fabbisogno: b!.esigenza, esatto: b!.esatto, minimo: b!.minimo, nota: null, speciale: false })),
            turniPiano.map((t) => ({ employeeId: t.employee_id, data: t.data, inizio: t.inizio, fine: t.fine, pausaMinuti: t.pausa_minuti ?? 0 }))
              .concat(copertureVerso(trasferte, outletId)));
          return { ...x, contratto, ferie, pianificate, scoperte };
        });
        const dopo = prova?.dopo[pianoOre.regola_weekend];
        const etichetta = (x: SettimanaPiano) => x.dal === x.al ? `${Number(x.dal.slice(8))}/${Number(x.dal.slice(5, 7))}` : `${Number(x.dal.slice(8))}-${Number(x.al.slice(8))}/${Number(x.al.slice(5, 7))}`;
        const peggiore = Math.max(...w.map((x) => x.scoperte));
        // Due conti che si sommano: necessarie = coperte + scoperte; nei turni = coperte + in piu'.
        const val = (x: SettimanaPiano, k: string): number => {
          if (k === 'coperte') return x.coperte ?? x.necessarie - x.scoperte;
          if (k === 'inPiu') return x.inPiu ?? Math.max(0, x.pianificate - (x.necessarie - x.scoperte));
          if (k === 'nonUsate') return x.nonUsate ?? Math.max(0, x.disponibili - x.pianificate);
          return Number(x[k as keyof SettimanaPiano]);
        };
        const tot = (k: string) => w.reduce((a, x) => a + val(x, k), 0);
        // Quattro righe, una logica sola (Patrizio, 28/10/2026): ore da contratto
        // piene, ore nei turni, quelle ancora da assegnare e le ore sotto MODA.
        const daAssegnare = (x: SettimanaPiano) => x.contratto - x.ferie - x.pianificate;
        const totFerie = tot('ferie');
        return (
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-800">Ore del mese, settimana per settimana</h3>
                <p className="text-xs text-slate-500">Variante «{ETICHETTE_REGOLA[pianoOre.regola_weekend]}»{pianoOre.simulazione ? ' (simulazione)' : ''}: cambia cliccando un'altra scheda. La settimana più rossa è dove intervenire, nel calendario qui sotto.</p>
              </div>
              {puoScrivere && !chiuso && (
                <button type="button" onClick={() => setSim(simulazioneVuota())} disabled={!!lavoro}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border border-violet-300 bg-violet-50 text-violet-900 hover:bg-violet-100 disabled:opacity-50">
                  <FlaskConical size={13} /> Prova ore di contratto diverse
                </button>
              )}
            </div>
            <div className="overflow-x-auto px-4 py-3">
              <table className="w-full text-sm tabular-nums">
                <thead>
                  <tr className="text-xs text-slate-500">
                    <th className="text-left font-medium py-1 pr-3">Settimana</th>
                    {w.map((x) => <th key={x.lunedi} className="text-right font-medium py-1 px-2 whitespace-nowrap">{etichetta(x)}</th>)}
                    <th className="text-right font-semibold py-1 pl-3 text-slate-700">Mese</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-t border-slate-100">
                    <td className="py-1.5 pr-3"><span className="font-semibold text-slate-800">Ore da contratto</span><span className="block text-[11px] text-slate-400">di tutte le persone del negozio, nessuna ferie tolta</span></td>
                    {w.map((x) => <td key={x.lunedi} className="text-right px-2 font-semibold text-slate-800">{fmt(x.contratto)}</td>)}
                    <td className="text-right pl-3 font-semibold text-slate-800">{fmt(tot('contratto'))}</td>
                  </tr>
                  {totFerie > 0.25 && (
                    <tr className="border-t border-slate-100">
                      <td className="py-1.5 pr-3 pl-4"><span className="text-slate-700">↳ di cui in ferie, permesso o trasferta</span><span className="block text-[11px] text-slate-400">già decise: quelle ore la persona non c'è</span></td>
                      {w.map((x) => <td key={x.lunedi} className="text-right px-2 text-amber-800">{fmt(x.ferie)}</td>)}
                      <td className="text-right pl-3 font-semibold text-amber-800">{fmt(totFerie)}</td>
                    </tr>
                  )}
                  <tr className="border-t border-slate-100">
                    <td className="py-1.5 pr-3"><span className="font-semibold text-slate-800">Ore nei turni</span><span className="block text-[11px] text-slate-400">pause escluse</span></td>
                    {w.map((x) => <td key={x.lunedi} className="text-right px-2 font-semibold text-slate-800">{fmt(x.pianificate)}</td>)}
                    <td className="text-right pl-3 font-semibold text-slate-800">{fmt(tot('pianificate'))}</td>
                  </tr>
                  <tr className="border-t border-slate-100">
                    <td className="py-1.5 pr-3"><span className="font-semibold text-slate-800">Ore ancora da assegnare</span><span className="block text-[11px] text-slate-400">ore da contratto né nei turni né in ferie: mettile dove i turni sono sotto MODA, oppure dalle come ferie o permesso. «oltre» = turni oltre il contratto: straordinario o da togliere</span></td>
                    {w.map((x) => {
                      const d = daAssegnare(x);
                      return <td key={x.lunedi} className={`text-right px-2 font-semibold ${Math.abs(d) <= 0.25 ? 'text-emerald-700' : d > 0 ? 'text-slate-800' : 'text-amber-800'}`}>{Math.abs(d) <= 0.25 ? '0' : d > 0 ? fmt(d) : `${fmt(-d)} oltre`}</td>;
                    })}
                    {(() => { const d = w.reduce((a, x) => a + daAssegnare(x), 0); return <td className={`text-right pl-3 font-semibold ${Math.abs(d) <= 0.25 ? 'text-emerald-700' : d > 0 ? 'text-slate-800' : 'text-amber-800'}`}>{Math.abs(d) <= 0.25 ? '0' : d > 0 ? fmt(d) : `${fmt(-d)} oltre`}</td>; })()}
                  </tr>
                  <tr className="border-t-2 border-slate-200">
                    <td className="py-1.5 pr-3"><span className="font-semibold text-red-800">Ore sotto MODA</span><span className="block text-[11px] text-slate-400">orari in cui i turni hanno meno persone di quelle che chiede il traffico (MODA); nel calendario sotto, riga «In negozio»</span></td>
                    {w.map((x) => (
                      <td key={x.lunedi} className="text-right px-2">
                        <span className={`inline-block min-w-[2.5rem] rounded px-1.5 py-0.5 font-semibold ${x.scoperte < 0.25 ? 'text-emerald-700' : x.scoperte >= peggiore - 1e-9 ? 'bg-red-600 text-white' : 'bg-red-50 text-red-800'}`}>{fmt(x.scoperte)}</span>
                      </td>
                    ))}
                    <td className="text-right pl-3 font-semibold text-red-800">{fmt(tot('scoperte'))}</td>
                  </tr>
                  {dopo && (
                    <tr className="border-t border-amber-200 bg-amber-50/60">
                      <td className="py-1.5 pr-3"><span className="font-semibold text-amber-900">Senza le ferie spente</span><span className="block text-[11px] text-amber-800">prova, le richieste non cambiano</span></td>
                      {dopo.map((x) => <td key={x.lunedi} className="text-right px-2 font-semibold text-amber-900">{fmt(x.scoperte)}</td>)}
                      <td className="text-right pl-3 font-semibold text-amber-900">{fmt(scoperteDi(dopo))}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        );
      })()}
      {!pianoOre && piani.length > 0 && (
        <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">Queste varianti sono state calcolate prima del 28/10/2026, senza il dettaglio per settimana: toglile con il cestino e ricreale per vedere le ore necessarie e scoperte settimana per settimana.</p>
      )}

      {mostraInLinea && pianoAperto && (
        <>
          <FerieInLinea righe={righeInLinea} nessunTabulato={ratei.ratei.length === 0} costo={pianoAperto.riepilogo.ferieInLinea} resti={pianoAperto.riepilogo.ferieInLinea?.resti}
            puoModificare={!chiuso && (puoModificare || (decideFerie && !giroFermo))} occupato={!!lavoro}
            onApprova={approvaUna} onApprovaTutte={approvaTutte} onSposta={spostaUna} onTogli={togliUna} onRicalcolaMese={ricalcolaMese} />
          {!pianoAperto.riepilogo.ferieInLinea && (
            <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
              Questo piano non ha ancora le proposte di ferie: nascono con «Ricalcola il mese», solo se il negozio ha scritto la bassa stagione.
            </p>
          )}
        </>
      )}

      {pianoAperto && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* Lo stato del piano, prima di tutto: vale o non vale. */}
          {pianoAperto.simulazione ? (
            <div className="px-4 py-3 bg-violet-50 border-b border-violet-200 text-sm text-violet-900 flex items-start gap-2">
              <FlaskConical size={16} className="mt-0.5 shrink-0" />
              <div><b>Simulazione.</b> Serve solo a confrontare: non vale, non si sceglie e non si pubblica. Le persone in viola esistono solo qui.</div>
            </div>
          ) : pianoAperto.stato === 'scelto' ? (
            <div className="px-4 py-3 bg-emerald-50 border-b border-emerald-200 text-sm text-emerald-900 flex items-start gap-2">
              <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
              <div>
                <b>Questo è il piano che vale per {NOMI_MESE[Number(mese.slice(5))]}.</b>
                {pianoAperto.scelto_da_nome ? ` Scelto da ${pianoAperto.scelto_da_nome}.` : ''}
                {' '}{bozzeAperto > 0 ? `${bozzeAperto} turni ancora da pubblicare: il negozio li vede dopo «Pubblica il mese».` : 'Tutti i turni sono pubblicati.'}
              </div>
            </div>
          ) : (
            <div className="px-4 py-3 bg-amber-50 border-b border-amber-200 text-sm text-amber-900 flex items-start gap-2">
              <CalendarDays size={16} className="mt-0.5 shrink-0" />
              <div><b>Bozza.</b> È una delle varianti da confrontare: non vale finché la responsabile HR non la sceglie con «Scegli questo».</div>
            </div>
          )}
          {puoScrivere && !pianoAperto.simulazione && (pianoAperto.stato === 'scelto' || (giroPiano && ['alla_referente', 'all_azienda', 'da_pubblicare'].includes(giroPiano.giro.stato))) && (
            <GiroReferente outletId={outletId} planId={pianoAperto.id} giro={giroPiano?.giro ?? null}
              turniPiano={turniPiano.map((t) => ({ employee_id: t.employee_id, data: t.data, inizio: t.inizio, fine: t.fine, pausa_minuti: t.pausa_minuti, stato: t.stato }))} modifiche={giroPiano?.modifiche ?? []} assenze={giroPiano?.assenze ?? []} pianoScelto={pianoAperto.stato === 'scelto'}
              puoAgire={eHr && puoScrivere && !chiuso} occupato={!!lavoro}
              meseChiuso={chiuso} puoRitirare={eHr && puoScrivere} nomeMese={`${NOMI_MESE[Number(mese.slice(5))]} ${mese.slice(0, 4)}`}
              contesto={async () => {
                try { return await contestoDelGiro(); }
                catch (e) { toast({ type: 'error', message: e instanceof Error ? e.message : 'Non riesco a preparare i dati del mese.' }); return null; }
              }}
              onCambiato={() => setVersione((v) => v + 1)}
              onApprovate={riallineaStraordinari} />
          )}
          <div className="flex flex-wrap items-start justify-between gap-3 p-4 border-b border-slate-100">
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-slate-900">{pianoAperto.nome}</h3>
              <p className="text-xs text-slate-500 mt-0.5">Fabbisogno da: {pianoAperto.riepilogo.fonte ?? '-'}</p>
              {pianoAperto.riepilogo.daRicalcolare && (
                <p className="text-xs text-amber-800 mt-1">
                  I turni sono stati rifatti dopo una modifica a ferie e permessi, ma i numeri del riepilogo (ore scoperte, straordinario, ore per persona) sono ancora quelli di prima e i turni rifatti sono senza straordinario: li aggiorna chi gestisce i turni con «Ricalcola il mese».
                </p>
              )}
              {pianoAperto.riepilogo.ipotesi && (
                <p className="text-xs text-violet-800 mt-1">
                  Ipotesi: {pianoAperto.riepilogo.ipotesi.persone.filter((x) => x.ipotesi != null || x.soloWeekend)
                    .map((x) => `${x.nome} ${x.ipotesi != null ? `${fmt(x.ipotesi)} h (oggi ${x.oggi == null ? 'a chiamata' : `${fmt(x.oggi)} h`})` : ''}${x.soloWeekend ? ' solo sabato e domenica' : ''}`).join(' · ') || 'ore di oggi'}
                  {(pianoAperto.riepilogo.ipotesi.nuove ?? []).map((n) => ` · nuova: ${n.nome} ${n.ore == null ? 'a chiamata' : `${fmt(n.ore)} h`} dal ${n.dal.slice(8)}/${n.dal.slice(5, 7)}${n.soloWeekend ? ', solo sabato e domenica' : ''}`).join('')}
                  {' · '}straordinari disponibili: {pianoAperto.riepilogo.ipotesi.straordinariSettimana != null
                    ? `${fmt(pianoAperto.riepilogo.ipotesi.straordinariSettimana)} h a settimana per tutti`
                    : [...pianoAperto.riepilogo.ipotesi.persone, ...(pianoAperto.riepilogo.ipotesi.nuove ?? [])].filter((x) => (x.straordinari ?? 0) > 0)
                      .map((x) => `${x.nome} ${fmt(x.straordinari)} h`).join(', ') || 'nessuno'}
                </p>
              )}
              <div className="flex flex-wrap gap-2 mt-2 text-xs">
                <span className={`px-2 py-1 rounded-md ${(pianoAperto.riepilogo.oreScoperte ?? 0) > 0.25 ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-800'}`}>
                  {(pianoAperto.riepilogo.oreScoperte ?? 0) > 0.25 ? `${fmt(pianoAperto.riepilogo.oreScoperte)} ore sotto MODA nel mese` : 'Turni in linea con MODA'}
                </span>
                {!!pianoAperto.riepilogo.senzaRiposo?.length && (
                  <span className="px-2 py-1 rounded-md bg-red-600 text-white font-semibold">
                    Senza giorno di riposo (per legge ne serve uno a settimana): {testoSenzaRiposo(pianoAperto.riepilogo.senzaRiposo)}
                  </span>
                )}
                {(pianoAperto.riepilogo.oreRiserva ?? 0) > 0 && <span className="px-2 py-1 rounded-md bg-slate-100 text-slate-700">{fmt(pianoAperto.riepilogo.oreRiserva)} ore a chiamata</span>}
                {straordinarioDelPiano(pianoAperto.riepilogo) > 0.25 && <span className="px-2 py-1 rounded-md bg-amber-50 text-amber-800">{oreEMinuti(straordinarioDelPiano(pianoAperto.riepilogo))} di straordinario</span>}
              </div>
            </div>
            {puoScrivere && pianoAperto.stato === 'scelto' && !pianoAperto.simulazione && bozzeAperto > 0 && !chiuso && !giroGira && (
              <button type="button" onClick={() => pubblica(pianoAperto)} disabled={!!lavoro}
                className="inline-flex items-center gap-1.5 text-sm px-3 py-2 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-50"><Send size={14} /> Pubblica il mese ({bozzeAperto})</button>
            )}
            {puoScrivere && !pianoAperto.simulazione && pubblicatiDaOggi > 0 && !chiuso && (
              <button type="button" onClick={() => ritiraPubblicazione(pianoAperto)} disabled={!!lavoro}
                title="I turni pubblicati da oggi in poi tornano in bozza: il negozio non li vede più finché non ripubblichi"
                className="inline-flex items-center gap-1.5 text-sm px-3 py-2 rounded-lg border border-red-300 bg-white text-red-700 font-semibold hover:bg-red-50 disabled:opacity-50"><Undo2 size={14} /> Ritira la pubblicazione ({pubblicatiDaOggi})</button>
            )}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 px-4 py-2 text-[11px] text-slate-600 border-b border-slate-100">
            <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-blue-600" /> turno pubblicato</span>
            <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-blue-100 border border-blue-300" /> turno in bozza</span>
            <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-emerald-100" /> riposo aziendale (scelto dal gestionale o a mano)</span>
            <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-slate-100 ring-1 ring-inset ring-slate-300" /> festivo / chiuso (il negozio o la Sede non sono aperti)</span>
            <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-emerald-100 ring-2 ring-inset ring-emerald-500" /> riposo preferito (giorno preferito salvato in «Persone»)</span>
            <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-amber-100" /> ferie o permesso</span>
            {mostraInLinea && <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded border border-dashed border-violet-400 bg-violet-50" /> proposta del sistema</span>}
            <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-slate-200" /> non in servizio in questo negozio</span>
            <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-red-600" /> In negozio: scoperto</span>
            <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-amber-100 border border-amber-300" /> In negozio: manca personale per MODA</span>
          </div>
          {(() => {
            // Le righe del piano: persone del negozio, poi le persone nuove della simulazione.
            const righe = [
              ...persone.map(({ scheda, perGiorno }) => ({
                id: scheda.id, nome: nomePersona(scheda), nuova: false,
                oreSett: oreOggi(perGiorno) as number | null,
                inServizio: (d: string) => { const k = dateMese.indexOf(d); return k >= 0 && perGiorno[k].outletId === outletId && perGiorno[k].stato === 'in_servizio'; },
                turni: turniPiano.filter((x) => x.employee_id === scheda.id).map((x) => ({ ...x, pubblicato: x.stato === 'pubblicato' })),
                liberi: new Set(liberiPiano.filter((x) => x.employee_id === scheda.id).map((x) => x.data)),
              })),
              ...(pianoAperto.riepilogo.ipotesi?.nuove ?? []).map((n) => ({
                id: n.id, nome: n.nome, nuova: true, oreSett: n.ore,
                inServizio: (d: string) => d >= n.dal && dateMese.includes(d),
                turni: (pianoAperto.riepilogo.turniNuove ?? []).filter((x) => x.employee_id === n.id).map((x) => ({ ...x, inizio: t5(x.inizio), fine: t5(x.fine), pubblicato: false })),
                liberi: new Set((pianoAperto.riepilogo.liberiNuove ?? []).filter((x) => x.employee_id === n.id).map((x) => x.data)),
              })),
            ];
            const ipot = pianoAperto.riepilogo.ipotesi?.persone;
            const oreDi = (t: { inizio: string; fine: string; pausa_minuti: number }) => oreLavorate({ inizio: t.inizio, fine: t.fine, pausaMinuti: t.pausa_minuti });
            // Ore anticipate (Patrizio, 02/11/2026): nelle settimane a cavallo di due mesi il
            // piano puo' usare qui ore della stessa settimana che toccherebbero all'altro mese,
            // per non lasciare il negozio scoperto. Non sono straordinario: valgono fino al
            // contratto dell'intera settimana, e al piano dell'altro mese restano meno ore.
            // Ore gia' nei turni dei giorni dell'altro mese della settimana: entrano nel Totale
            // della settimana intera (giorni in grigio compresi, come nelle stampe, 27/11/2026).
            const oreFuoriMese = (id: string, lun: string): number => {
              const fuori = giorniDellaSettimana(lun).filter((d) => !d.startsWith(mese));
              return turniAltroMese.filter((x) => x.employee_id === id && fuori.includes(x.data)).reduce((a, x) => a + oreDi(x), 0);
            };
            const anticipoSettimana = (id: string, lun: string, turni: { data: string; inizio: string; fine: string; pausa_minuti: number }[], oreSett: number | null): number => {
              if (oreSett == null) return 0;
              const qui = giorniDellaSettimana(lun).filter((d) => d.startsWith(mese));
              if (qui.length >= 7) return 0;
              const quota = contrattoSettimanaOra(id, lun, oreSett);
              if (quota == null) return 0;
              const prog = turni.filter((x) => qui.includes(x.data))
                .reduce((a, x) => a + oreDi(x) - ('ore_straordinario' in x ? Number(x.ore_straordinario ?? 0) : 0), 0);
              // Si anticipano solo le ore che l'altro mese non ha ancora usato (Patrizio, 30/11/2026:
              // Rossini, settimana 30/11-6/12, 5 h gia' lavorate lunedi' 30/11 in novembre e 3 h
              // oltre il contratto mostrate come «anticipate»). Se l'altro mese ha gia' i suoi turni
              // la quota e' gia' il contratto meno quelle ore: il resto e' «in piu'», come nelle
              // settimane intere.
              // Con la quota rifatta dal vivo (30/11/2026) se l'altro mese ha i suoi turni non resta
              // niente da anticipare: quota = contratto meno turni e ferie di quei giorni.
              const fuori = giorniDellaSettimana(lun).filter((d) => !d.startsWith(mese));
              if (altroMeseLetto && (turniAltroMese.some((x) => fuori.includes(x.data)) || trasferte.some((x) => fuori.includes(x.data)))) return 0;
              const giaFuori = turniAltroMese.filter((x) => x.employee_id === id && fuori.includes(x.data))
                .reduce((a, x) => a + oreDi(x), 0);
              return Math.max(0, Math.min(prog - quota, oreDaLavorare(oreDaFare(id, lun, oreSett) - assenzeSettimanaOra(id, lun), regolePiano) - quota - giaFuori));
            };
            const giornoCorto = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;
            const settimane = [...new Set(dateMese.map(lunediDi))];
            const bloccateSett = new Set(lunediBloccati(pianoAperto.riepilogo.settimaneBloccate));
            // Copertura del giorno (Patrizio, 21/10/2026): comanda l'orario del
            // negozio, mai una mezz'ora senza nessuno; MODA dice dove manca personale.
            const hhmmCorto = (m: number) => `${Math.floor(m / 60)}${m % 60 ? `:${String(m % 60).padStart(2, '0')}` : ''}`;
            const statoCopertura = (d: string): ReactNode => {
              const b = pianoAperto.riepilogo.bisogno?.[d];
              // un giorno chiuso non è mai «scoperto», anche se il piano ha ancora il fabbisogno di prima
              if (!b || !dateMese.includes(d) || giorniApertura.get(d)?.chiuso) return null;
              const tutti: Turno[] = [
                ...turniPiano.filter((x) => x.data === d),
                ...(pianoAperto.riepilogo.turniNuove ?? []).filter((x) => x.data === d),
              ].map((x) => ({ employeeId: x.employee_id, data: x.data, inizio: x.inizio.slice(0, 5), fine: x.fine.slice(0, 5), pausaMinuti: x.pausa_minuti ?? 0 }))
                // chi viene qui in trasferta e copre il negozio
                .concat(copertureVerso(trasferte.filter((x) => x.data === d), outletId));
              const n = Math.round((b.chiude - b.apre) / 30);
              const lorda = Array.from({ length: n }, (_, i) => {
                const t = b.apre + i * 30;
                return tutti.filter((x) => minuti(x.inizio) <= t && minuti(x.fine) > t).length;
              });
              const fasce = (cond: (i: number) => boolean) => {
                const out: string[] = [];
                for (let i = 0; i < n; i++) if (cond(i)) { let j = i; while (j < n && cond(j)) j++; out.push(`${hhmmCorto(b.apre + i * 30)}-${hhmmCorto(b.apre + j * 30)}`); i = j; }
                return out;
              };
              const vuote = fasce((i) => lorda[i] === 0);
              // Mai un giorno con una persona sola (Patrizio, 28/10/2026)
              const persone = new Set(tutti.map((x) => x.employeeId)).size;
              if (!vuote.length && persone === 1) return <span className="block rounded-md px-1 py-1 bg-amber-100 text-amber-900 text-[10px] font-semibold leading-tight" title="Se si ammala la mattina il negozio resta chiuso: aggiungi un collega">una persona sola</span>;
              if (vuote.length) return <span className="block rounded-md px-1 py-1 bg-red-600 text-white text-[10px] font-semibold leading-tight" title="Negozio senza nessuno in questi orari">scoperto {vuote.join(', ')}</span>;
              // Come nelle ore sotto MODA (Patrizio, 29/10/2026): si confronta con quello
              // che MODA chiede senza arrotondare. La pausa non toglie nessuno (11/11/2026).
              const serve = b.esatto ?? b.esigenza;
              const giorno: GiornoPiano = { data: d, giorno: 0, chiuso: false, apre: b.apre, chiude: b.chiude, fabbisogno: b.esigenza, esatto: b.esatto, minimo: b.minimo, nota: null, speciale: false };
              const cop = copertura(giorno, tutti);
              const manca = (i: number) => mancanza(serve[i] ?? 1, b.minimo?.[i], lorda[i], cop[i]);
              const oreSotto = Array.from({ length: n }, (_, i) => manca(i)).reduce((a, x) => a + x, 0) / 2;
              if (oreSotto >= 0.25) {
                // Quanto manca davvero (Patrizio, 30/11/2026): una frazione di persona si scrive come
                // frazione, non «fino a 1 persona», che faceva pensare a una persona intera.
                const massimo = Math.max(...Array.from({ length: n }, (_, i) => manca(i)));
                const mancano = Math.round(massimo);
                const quanto = massimo < 0.1 ? 'meno di 0,1 persone in più'
                  : massimo < 0.95
                  ? `${massimo.toLocaleString('it-IT', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} persone in più`
                  : `fino a ${mancano === 1 ? '1 persona' : `${mancano} persone`}`;
                const dove = fasce((i) => manca(i) > 0.01);
                return <span className="block rounded-md px-1 py-1 bg-amber-100 text-amber-900 text-[10px] font-semibold leading-tight" title="Sotto MODA: in questi orari il traffico chiede più persone di quelle che hanno il turno">sotto MODA {fmt(oreSotto)} h ({quanto}) {dove.join(', ')}</span>;
              }
              return <span className="block text-[10px] font-semibold text-emerald-700">coperto</span>;
            };
            // Si apre solo dove la persona puo' lavorare: in servizio, negozio aperto,
            // giorno disponibile e non in ferie per la giornata intera.
            const modificabile = (riga: (typeof righe)[number], d: string) => puoModificare && !riga.nuova && dateMese.includes(d)
              && riga.inServizio(d) && !(giorniApertura.get(d)?.chiuso ?? false)
              && puoLavorareIl(disponibilita, riga.id, d, specialeIl);
              // anche il giorno di ferie si apre: da li' si tolgono (Patrizio, 28/10/2026)
            const apriEditor = (riga: (typeof righe)[number], d: string) => {
              const t = turniPiano.find((x) => x.employee_id === riga.id && x.data === d) ?? null;
              // una giornata di ferie proposta si gestisce nel suo riquadro: ci si va
              if (!t && ferieMese.some((x) => x.employee_id === riga.id && x.data === d && x.proposta)) {
                document.getElementById('ferie-in-linea')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                return;
              }
              setEditorMese({ employeeId: riga.id, data: d, turno: t });
            };
            // Ogni giorno senza turno né ferie, con il negozio aperto e la persona in servizio, è un riposo
            // (Patrizio, 01/12/2026): «riposo preferito» se è un suo giorno preferito salvato, altrimenti
            // «riposo aziendale». Verde con la scritta nera, anche quando l'ha messo una persona a mano.
            const riposoDi = (riga: (typeof righe)[number], d: string): string | null => {
              if (!dateMese.includes(d) || riga.nuova || riga.turni.some((x) => x.data === d) || giorniApertura.get(d)?.chiuso) return null;
              if (ferieMese.some((x) => x.employee_id === riga.id && x.data === d) || trasferte.some((x) => x.employeeId === riga.id && x.data === d)) return null;
              if (!riga.liberi.has(d)) {
                if (!riga.inServizio(d) || !puoLavorareIl(disponibilita, riga.id, d, specialeIl)) return null;
                const bis = pianoAperto.riepilogo.bisogno;
                // negozio chiuso quel giorno; nei piani senza il fabbisogno salvato non si scrive niente
                if (!bis || !bis[d]) return null;
              }
              return riposiPreferiti.get(riga.id)?.includes(giornoIso(d)) ? 'riposo preferito' : 'riposo aziendale';
            };
            const cellaRiposo = (testo: string) => (
              <span className={`block rounded-md px-1 py-1.5 bg-emerald-100 text-black font-medium ${testo === 'riposo preferito' ? 'ring-2 ring-inset ring-emerald-500' : ''}`}>{testo}</span>
            );
            const casellaCliccabile = (riga: (typeof righe)[number], d: string): ReactNode => {
              const dentro = casella(riga, d);
              if (!modificabile(riga, d)) return dentro;
              const vuota = !riga.turni.some((x) => x.data === d);
              const suo = turniPiano.find((x) => x.employee_id === riga.id && x.data === d);
              return (
                <button type="button" onClick={() => apriEditor(riga, d)} title={vuota ? 'Aggiungi un turno' : 'Modifica il turno, oppure trascinalo su un\'altra persona o un altro giorno'}
                  draggable={!!suo && !riga.nuova}
                  onDragStart={(e) => { if (!suo) return; e.dataTransfer.setData('text/plain', suo.id); e.dataTransfer.effectAllowed = 'move'; setTrascinato(suo.id); }}
                  onDragEnd={() => setTrascinato(null)}
                  className={`group block w-full rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 ${suo && !riga.nuova ? 'cursor-grab active:cursor-grabbing' : ''}`}>
                  {vuota && !riga.liberi.has(d) && !ferieMese.some((x) => x.employee_id === riga.id && x.data === d) && !trasferte.some((x) => x.employeeId === riga.id && x.data === d)
                    ? (riposoDi(riga, d) ? cellaRiposo(riposoDi(riga, d)!) : <span className="block py-1.5 rounded-md text-slate-300 group-hover:bg-blue-50 group-hover:text-blue-600">+</span>) : dentro}
                </button>
              );
            };
            const casella = (riga: (typeof righe)[number], d: string): ReactNode => {
              if (!dateMese.includes(d)) {
                // giorno dell'altro mese: il turno che vale, in grigio e in sola lettura (30/11/2026)
                const fuori = turniAltroMese.filter((x) => x.employee_id === riga.id && x.data === d && x.outlet_id === outletId);
                if (!fuori.length) return <span className="block py-1.5 text-slate-200">·</span>;
                return (
                  <>
                    {fuori.map((x) => (
                      <span key={`${x.inizio}-${x.fine}`} title={`Turno dell'altro mese (${x.inizio}-${x.fine}): conta nelle ore della settimana, si cambia dal piano di quel mese`}
                        className="block rounded-md px-1 py-1 leading-tight bg-slate-100 text-slate-500">
                        <span className="block font-semibold tabular-nums">{x.inizio.replace(/:00$/, '')}–{x.fine.replace(/:00$/, '')}</span>
                        <span className="block text-[10px] opacity-80">{fmt(oreLavorate({ inizio: x.inizio, fine: x.fine, pausaMinuti: x.pausa_minuti }))} h{x.pausa_minuti ? ` · pausa ${x.pausa_minuti}'` : ''}</span>
                      </span>
                    ))}
                  </>
                );
              }
              const t = riga.turni.find((x) => x.data === d);
              const f = ferieMese.find((x) => x.employee_id === riga.id && x.data === d);
              const fTesto = f ? (f.proposta ? (f.tipo === 'giornata' ? 'ferie proposte' : `permesso proposto ${fmt(f.ore)} h`)
                : f.tipo === 'giornata' ? 'ferie' : f.tipo === 'ore' ? `permesso ${fmt(f.ore)} h` : 'mezza giornata di ferie') : '';
              const titoloProposta = 'Proposta del sistema, non ancora approvata: si approva, si sposta o si toglie nel riquadro «Ferie proposte»';
              if (t) {
                const ore = oreDi(t);
                return (
                  <>
                    <span title={`${t.inizio}-${t.fine}, ${fmt(ore)} ore${t.pausa_minuti ? ` con ${t.pausa_minuti}' di pausa` : ''}`}
                      className={`block rounded-md px-1 py-1 leading-tight ${riga.nuova ? 'bg-violet-100 text-violet-900' : 'ore_straordinario' in t && Number(t.ore_straordinario ?? 0) > 0 ? 'bg-amber-100 text-amber-950 ring-1 ring-inset ring-amber-400' : t.pubblicato ? 'bg-blue-600 text-white' : 'bg-blue-50 text-blue-900 ring-1 ring-inset ring-blue-200'}`}>
                      <span className="block font-semibold tabular-nums">{t.inizio.replace(/:00$/, '')}–{t.fine.replace(/:00$/, '')}</span>
                      <span className="block text-[10px] opacity-80">{fmt(ore)} h{t.pausa_minuti ? ` · pausa ${t.pausa_minuti}'` : ''}{'ore_straordinario' in t && Number(t.ore_straordinario ?? 0) > 0 ? ` · ${Number(t.ore_straordinario) >= ore - 1e-9 ? 'straord.' : `${oreEMinuti(Number(t.ore_straordinario))} straord.`}` : ''}</span>
                    </span>
                    {f && <span title={f.proposta ? titoloProposta : undefined} className={`block mt-0.5 text-[10px] ${f.proposta ? 'text-violet-700' : 'text-amber-800'}`}>{fTesto}</span>}
                  </>
                );
              }
              const tr = trasferte.find((x) => x.employeeId === riga.id && x.data === d);
              if (tr) {
                return (
                  <span title={`Trasferta ${tr.inizio}-${tr.fine}${tr.motivo ? `: ${tr.motivo}` : ''}`} className="block rounded-md px-1 py-1 bg-indigo-100 text-indigo-900 leading-tight">
                    <span className="block font-semibold">trasferta</span>
                    <span className="block text-[10px] truncate">{doveTrasferta(tr, nomeNegozioDi)} · {fmt(oreTrasferta(tr))} h</span>
                  </span>
                );
              }
              if (f?.proposta) return <span title={titoloProposta} className="block rounded-md px-1 py-1.5 border border-dashed border-violet-400 bg-violet-50 text-violet-900 font-medium">{fTesto}</span>;
              if (f) return <span className="block rounded-md px-1 py-1.5 bg-amber-100 text-amber-900 font-medium">{fTesto}</span>;
              // Giorno chiuso (calendario, festivo in Sede): non è un riposo, è chiuso (Patrizio, 18/12/2026:
              // «è una festa nazionale, non è un riposo aziendale»)
              if (giorniApertura.get(d)?.chiuso) return <span className="block rounded-md px-1 py-1.5 bg-slate-100 text-slate-500 font-medium">{festivitaItaliane(Number(d.slice(0, 4)))[d] ? 'festivo' : 'chiuso'}</span>;
              if (riga.liberi.has(d)) return cellaRiposo(riposoDi(riga, d) ?? 'riposo aziendale');
              if (!riga.inServizio(d)) return <span className="block rounded-md py-1.5 bg-slate-100 text-slate-400" title="Non in servizio in questo negozio">non in servizio</span>;
              if (!riga.nuova && !puoLavorareIl(disponibilita, riga.id, d, specialeIl)) return <span className="block py-1.5 text-[10px] text-slate-400">non disponibile</span>;
              const rp = riposoDi(riga, d);
              return rp ? cellaRiposo(rp) : <span className="block py-1.5 text-slate-300">–</span>;
            };
            return (
              <>
                {/* Il mese settimana per settimana, una sotto l'altra. */}
                <div className="p-4 space-y-5">
                  {settimane.map((lun) => {
                    const giorniSett = giorniDellaSettimana(lun);
                    const nelMese = giorniSett.filter((d) => dateMese.includes(d));
                    return (
                      <div key={lun}>
                        <div className="flex flex-wrap items-start justify-between gap-2 mb-1.5">
                          <h4 className="text-sm font-semibold text-slate-700">
                            Settimana dal {giornoCorto(giorniSett[0])} al {giornoCorto(giorniSett[giorniSett.length - 1])}
                            {bloccateSett.has(lun) && <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-white align-middle"><Lock size={10} /> bloccata</span>}
                            {nelMese.length < 7 && <span className="ml-2 text-xs font-normal text-slate-500">i giorni in grigio sono dell'altro mese: si vedono e contano nelle ore della settimana, si cambiano dal piano di quel mese</span>}
                          </h4>
                          {/* Blocca la settimana (Patrizio, 30/11/2026): il ricalcolo del mese la lascia com'è */}
                          {puoModificare && !pianoAperto.simulazione && (
                            <button type="button" disabled={!!lavoro} onClick={() => void bloccaSettimana(lun, !bloccateSett.has(lun))}
                              title={bloccateSett.has(lun)
                                ? 'Al prossimo «Ricalcola il mese» il sistema potrà rifare i turni proposti di questa settimana'
                                : '«Ricalcola il mese» rifà le altre settimane e lascia questa com\'è, turni e proposte di ferie compresi. I turni si cambiano sempre a mano.'}
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium disabled:opacity-50 ${bloccateSett.has(lun) ? 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50' : 'border-slate-800 bg-slate-800 text-white hover:bg-slate-700'}`}>
                              <Lock size={12} /> {bloccateSett.has(lun) ? 'Sblocca la settimana' : 'Blocca la settimana'}
                            </button>
                          )}
                        </div>
                        <div className="overflow-x-auto rounded-lg border border-slate-200">
                          <table className="w-full text-xs border-separate border-spacing-0">
                            <thead>
                              <tr className="text-slate-500">
                                <th className="sticky left-0 z-10 px-3 py-2 text-left bg-slate-50 border-b border-slate-200 font-semibold w-[170px] min-w-[150px]">Persona</th>
                                {giorniSett.map((d) => {
                                  const gs = new Date(`${d}T00:00:00Z`).getUTCDay() || 7;
                                  const t = tipoDelGiorno(d);
                                  const speciale = dateMese.includes(d) && !['feriale', 'venerdi', 'sabato', 'domenica'].includes(t.tipo);
                                  return (
                                    <th key={d} title={t.nome ?? undefined} className={`px-1 py-2 text-center border-b border-slate-200 min-w-[78px] font-medium ${gs >= 6 ? 'bg-slate-100' : 'bg-slate-50'} ${dateMese.includes(d) ? '' : 'opacity-40'}`}>
                                      <span className="block text-[10px] uppercase tracking-wide">{NOMI_GIORNO_BREVI[gs]}</span>
                                      <span className="block text-sm font-semibold text-slate-800">{Number(d.slice(8))}</span>
                                      {speciale && <span className="block text-[10px] font-semibold text-red-700 truncate">{t.nome}</span>}
                                    </th>
                                  );
                                })}
                                <th className="px-2 py-2 text-right bg-slate-100 border-b border-l border-slate-200 font-semibold min-w-[96px]">
                                  <span className="block text-[10px] uppercase tracking-wide">Totale</span>
                                  <span className="block text-[10px] font-normal normal-case">ore della settimana</span>
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {righe.map((riga) => {
                                // Ore da contratto e ore programmate della settimana (Patrizio, 28/10/2026):
                                // lo straordinario concordato resta fuori dalle programmate e si conta a parte.
                                const suoiSett = riga.turni.filter((x) => nelMese.includes(x.data));
                                const straordSett = suoiSett.reduce((a, x) => a + ('ore_straordinario' in x ? Number(x.ore_straordinario ?? 0) : 0), 0);
                                const programmate = suoiSett.reduce((a, x) => a + oreDi(x), 0) - straordSett;
                                const daContratto = riga.nuova ? null : contrattoSettimanaOra(riga.id, lun, riga.oreSett);
                                const anticipate = riga.nuova ? 0 : anticipoSettimana(riga.id, lun, riga.turni, riga.oreSett);
                                const fuoriSett = riga.nuova || daContratto == null ? 0 : oreFuoriMese(riga.id, lun);
                                const assenze = riga.nuova || daContratto == null ? 0 : assenzeSettimanaOra(riga.id, lun);
                                const ce = riga.nuova || daContratto == null ? null : contrattoEChiuse(riga.id, lun, riga.oreSett);
                                // il festivo gia' pagato si conta nel totale anche nei pezzi di settimana con l'altro mese da fare,
                                // come nel giro della referente (revisore, 23/12/2026)
                                const chiuseSett = ce ? (ce.chiuse > 0 ? ce.chiuse : ce.chiuseSettimana) : 0;
                                const assenzeFuori = ce?.assenzeFuori ?? 0;
                                const scarto = daContratto == null ? 0 : programmate - daContratto - anticipate;
                                // Il totale della settimana intera (Patrizio, 23/12/2026): lavorate, anche nell'altro mese,
                                // piu' ferie e festivo gia' pagato, straordinario compreso, solo a mezz'ore, contro il contratto
                                // pieno della settimana («35 h di 35 h», «45 h 30' di 40 h»); mai 10 o 20 minuti.
                                const col = colonnaOreSettimana({ lavorate: programmate + straordSett + fuoriSett, assenze: assenze + assenzeFuori, chiuse: chiuseSett, fuoriServizio: ce?.fuoriServizio ?? 0 });
                                const totaleSett = col.totale;
                                const ferieSett = col.ferie;
                                const scartoMostrato = scarto > 0 ? mezzoraGiu(scarto) : -mezzoraGiu(-scarto + 0.499);
                                return (
                                  <tr key={riga.id} className={riga.nuova ? 'bg-violet-50/40' : ''}>
                                    <td className={`sticky left-0 z-10 px-3 py-1.5 border-b border-slate-100 ${riga.nuova ? 'text-violet-900 bg-violet-50' : 'text-slate-900 bg-white'} font-medium`}>
                                      {riga.nome}
                                      {riga.nuova && <span className="block text-[10px] font-normal text-violet-700">nuova, solo simulazione</span>}
                                      {daContratto != null ? (
                                        <span className="block text-[11px] font-normal tabular-nums" title={nelMese.length < 7 ? `Settimana a cavallo del mese: ${fmt(riga.oreSett ?? 0)} h in tutta la settimana, qui la parte di questo mese` : undefined}>
                                          <span className="text-slate-600">{oreEMinuti(totaleSett)} di {oreEMinuti(riga.oreSett ?? 0)}</span>{' '}
                                          {Math.abs(scarto) <= 0.25 ? <span className="text-emerald-700 font-semibold">in linea</span>
                                            : scarto < 0 ? <span className="text-slate-700 font-semibold">{oreEMinuti(-scartoMostrato)} da assegnare</span>
                                              : scartoMostrato > 0 ? <span className="text-amber-800 font-semibold">{oreEMinuti(scartoMostrato)} in più</span> : <span className="text-emerald-700 font-semibold">in linea</span>}
                                          {anticipate > 0.25 && <span className="block text-blue-800" title="Ore della stessa settimana che toccherebbero all'altro mese, usate qui per coprire il negozio: non sono straordinario">+ {oreEMinuti(mezzoraGiu(anticipate))} anticipate</span>}
                                          {straordSett > 0.25 && <span className="block text-amber-800">+ {oreEMinuti(straordSett)} straordinario</span>}
                                        </span>
                                      ) : !riga.nuova && <span className="block text-[11px] font-normal text-slate-500">{fmt(programmate + straordSett)} h, a chiamata</span>}
                                    </td>
                                    {giorniSett.map((d) => {
                                      const gs = new Date(`${d}T00:00:00Z`).getUTCDay() || 7;
                                      // casella di arrivo di un turno trascinato: stessa settimana, giorno aperto
                                      const t0 = trascinato ? turniPiano.find((x) => x.id === trascinato) : null;
                                      const accetta = !!t0 && puoModificare && !riga.nuova && dateMese.includes(d) && !(giorniApertura.get(d)?.chiuso ?? false)
                                        && lunediDi(d) === lunediDi(t0.data) && !(t0.employee_id === riga.id && t0.data === d)
                                        && mossePossibili(turniPiano.some((x) => x.employee_id === riga.id && x.data === d), t0.employee_id === riga.id).length > 0;
                                      return (
                                        <td key={d}
                                          onDragOver={(e) => { if (accetta) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; } }}
                                          onDrop={(e) => { if (!accetta || !t0) return; e.preventDefault(); setTrascinato(null); setMossa({ turno: t0, versoId: riga.id, versoData: d }); }}
                                          className={`px-1 py-1.5 text-center border-b border-slate-100 ${accetta ? 'bg-blue-50 outline-2 outline-dashed outline-blue-300 -outline-offset-2' : gs >= 6 ? 'bg-slate-50/60' : ''}`}>{casellaCliccabile(riga, d)}</td>
                                      );
                                    })}
                                    {/* Totale della settimana intera, giorni dell'altro mese compresi (27/11/2026) */}
                                    <td className="px-2 py-1.5 text-right align-top border-b border-l border-slate-100 bg-slate-50/60 tabular-nums">
                                      {daContratto != null ? (
                                        <>
                                          <span className={`block text-sm font-semibold ${straordSett > 0.25 ? 'text-amber-800' : 'text-slate-900'}`}>{oreEMinuti(totaleSett)} di {oreEMinuti(riga.oreSett ?? 0)}</span>
                                          {ferieSett > 0.25 && <span className="block text-[10px] text-slate-500">di cui {oreEMinuti(ferieSett)} di ferie, permessi o trasferte</span>}
                                          {fuoriSett > 0.25 && <span className="block text-[10px] text-slate-500">di cui {oreEMinuti(fuoriSett)} nell'altro mese</span>}
                                          {col.festivo > 0.25 && <span className="block text-[10px] text-slate-500">di cui {oreEMinuti(col.festivo)} di festivo o chiusura, già pagate</span>}
                                          {col.nonInServizio > 0.25 && <span className="block text-[10px] text-slate-500">{oreEMinuti(col.nonInServizio)} di giorni non in servizio</span>}
                                          {straordSett > 0.25 && <span className="block mt-0.5 rounded bg-amber-100 px-1 text-[10px] font-semibold text-amber-900">{oreEMinuti(straordSett)} di straordinario</span>}
                                          {Math.abs(scarto) <= 0.25 || scartoMostrato === 0 ? (straordSett > 0.25 ? null : <span className="block text-[10px] text-emerald-700 font-semibold">in linea</span>)
                                            : scarto < 0 ? <span className="block text-[10px] text-slate-700 font-semibold">{oreEMinuti(-scartoMostrato)} da assegnare</span>
                                              : <span className="block text-[10px] text-amber-800 font-semibold">{oreEMinuti(scartoMostrato)} in più</span>}
                                        </>
                                      ) : <span className="block text-sm font-semibold text-slate-900">{oreEMinuti(mezzoraGiu(programmate + straordSett + fuoriSett))}{!riga.nuova && <span className="block text-[10px] font-normal text-slate-500">a chiamata</span>}</span>}
                                      {anticipate > 0.25 && <span className="block text-[10px] text-blue-800">+ {oreEMinuti(mezzoraGiu(anticipate))} anticipate</span>}
                                    </td>
                                  </tr>
                                );
                              })}
                              <tr className="bg-slate-50/70">
                                <td className="sticky left-0 z-10 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600">In negozio</td>
                                {giorniSett.map((d) => <td key={d} className="px-1 py-1.5 text-center align-top">{statoCopertura(d)}</td>)}
                                <td className="px-2 py-1.5 text-right align-top border-l border-slate-200 tabular-nums" title="Ore nei turni di tutte le persone in questa settimana, pause escluse">
                                  {(() => {
                                    const tutti = righe.flatMap((r) => r.turni.filter((x) => nelMese.includes(x.data)));
                                    const straord = tutti.reduce((a, x) => a + ('ore_straordinario' in x ? Number(x.ore_straordinario ?? 0) : 0), 0);
                                    const ore = tutti.reduce((a, x) => a + oreDi(x), 0) - straord;
                                    return (
                                      <>
                                        <span className="block text-sm font-semibold text-slate-900">{fmt(ore)} h</span>
                                        <span className="block text-[10px] text-slate-500">tutto il negozio</span>
                                        {straord > 0.25 && <span className="block text-[10px] text-amber-800">+ {oreEMinuti(straord)} straord.</span>}
                                      </>
                                    );
                                  })()}
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Il conto delle ore del mese, persona per persona. */}
                <div className="px-4 pb-4">
                  <h4 className="text-sm font-semibold text-slate-800">Ore del mese, persona per persona</h4>
                  <p className="text-xs text-slate-500 mb-2">
                    Due numeri e la differenza. <b>Ore da contratto</b> = le ore a settimana di ogni settimana del mese (nelle settimane a cavallo di due mesi, la parte di questo mese) meno ferie, permessi e trasferte.
                    <b> Ore programmate</b> = ore dei turni di questo piano, senza lo straordinario concordato, che si conta a parte. Se le programmate sono meno, la differenza sono ore ancora da assegnare (in un turno dove i turni sono sotto MODA, oppure come ferie o permesso); se sono di più, decidi se sono straordinario o se toglierle.
                  </p>
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs uppercase tracking-wide text-slate-500 bg-slate-50 border-b border-slate-200">
                          <th className="px-3 py-2">Persona</th>
                          <th className="px-3 py-2 text-right">Ore a settimana</th>
                          <th className="px-3 py-2">Ferie, permessi e trasferte</th>
                          <th className="px-3 py-2 text-right">Ore da contratto</th>
                          <th className="px-3 py-2 text-right">Ore programmate</th>
                          <th className="px-3 py-2">Differenza</th>
                        </tr>
                      </thead>
                      <tbody>
                        {righe.map((riga) => {
                          const r = pianoAperto.riepilogo.persone?.[riga.id];
                          const fatte = riga.turni.reduce((a, x) => a + oreDi(x), 0);
                          const segnate = riga.turni.reduce((a, x) => a + ('ore_straordinario' in x ? Number(x.ore_straordinario ?? 0) : 0), 0);
                          // le ore anticipate nelle settimane a cavallo non sono «in più»: si dicono a parte
                          const anticipate = riga.nuova ? 0 : settimane.reduce((a, l) => a + anticipoSettimana(riga.id, l, riga.turni, riga.oreSett), 0);
                          const ordinarie = fatte - segnate;
                          const perContratto = ordinarie - anticipate;
                          const suoFerie = ferieMese.filter((x) => x.employee_id === riga.id).sort((a, b) => a.data.localeCompare(b.data));
                          const oreFerie = suoFerie.reduce((a, x) => a + x.ore, 0);
                          const daLavorare = riga.nuova ? (r && !r.riserva ? r.contratto : null) : daLavorareOra(riga.id);
                          const ipo = ipot?.find((x) => x.nome === riga.nome);
                          const giorniFerie = suoFerie.filter((x) => x.tipo !== 'ore');
                          const permessi = suoFerie.filter((x) => x.tipo === 'ore');
                          // Il contratto vale settimana per settimana (Patrizio, 02/11/2026: Manescalchi
                          // «1 h da assegnare» nella settimana e 0,5 nel mese): le ore che mancano in una
                          // settimana non si compensano con quelle in più di un'altra, quindi si sommano a
                          // parte. Le ore segnate straordinario e quelle anticipate restano fuori.
                          const perSettimana = riga.nuova || daLavorare == null ? null : settimane.map((l) => {
                            const qui = giorniDellaSettimana(l).filter((d) => d.startsWith(mese));
                            const prog = riga.turni.filter((x) => qui.includes(x.data))
                              .reduce((a, x) => a + oreDi(x) - ('ore_straordinario' in x ? Number(x.ore_straordinario ?? 0) : 0), 0)
                              - anticipoSettimana(riga.id, l, riga.turni, riga.oreSett);
                            return prog - (contrattoSettimanaOra(riga.id, l, riga.oreSett) ?? 0);
                          });
                          const nonUsate = perSettimana ? perSettimana.reduce((a, d) => a + Math.max(0, -d), 0)
                            : daLavorare != null ? Math.max(0, daLavorare - perContratto) : 0;
                          // Programmate oltre il contratto: non sono straordinario finche' non si decide.
                          const inPiu = perSettimana ? perSettimana.reduce((a, d) => a + Math.max(0, d), 0)
                            : daLavorare != null ? Math.max(0, perContratto - daLavorare) : 0;
                          const suoTrMese = trasferte.filter((x) => x.employeeId === riga.id && x.data.startsWith(mese)).reduce((a, x) => a + oreTrasferta(x), 0);
                          // le ferie in un giorno chiuso non contano: quel giorno l'ha gia' tolto il festivo
                          const viaMese = settimane.reduce((a, l) => a + assenzeSettimanaOra(riga.id, l), 0);
                          const lordo = r?.contrattoMese != null && !r.riserva && daLavorare != null ? daLavorare + viaMese : null;
                          return (
                            <tr key={riga.id} className={`border-b border-slate-100 align-top ${riga.nuova ? 'bg-violet-50/40' : ''}`}>
                              <td className="px-3 py-2 font-medium text-slate-900">{riga.nome}
                                {r?.riserva && <span className="block text-xs font-normal text-slate-500">a chiamata: solo dove manca qualcuno</span>}
                                {ipo?.ipotesi != null && <span className="block text-xs font-normal text-violet-700">simulazione: {fmt(ipo.ipotesi)} h invece di {ipo.oggi == null ? 'a chiamata' : `${fmt(ipo.oggi)} h`}</span>}
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums">{riga.oreSett == null ? '–' : `${fmt(ipo?.ipotesi ?? riga.oreSett)} h`}</td>
                              <td className="px-3 py-2 text-xs text-slate-700">
                                {oreFerie > 0.25 ? (
                                  <>
                                    <span className="font-semibold text-amber-800">{fmt(oreFerie)} h</span>
                                    {giorniFerie.length > 0 && <span className="block">ferie: {giorniFerie.map((x) => giornoCorto(x.data)).join(', ')}</span>}
                                    {permessi.length > 0 && <span className="block">permessi: {permessi.map((x) => `${giornoCorto(x.data)} (${fmt(x.ore)} h)`).join(', ')}</span>}
                                  </>
                                ) : <span className="text-slate-400">nessuna</span>}
                                {(() => {
                                  const suoTr = trasferte.filter((x) => x.employeeId === riga.id && x.data.startsWith(mese));
                                  return suoTr.length > 0 && <span className="block mt-0.5 text-indigo-800">trasferte: {fmt(suoTr.reduce((a, x) => a + oreTrasferta(x), 0))} h ({suoTr.map((x) => giornoCorto(x.data)).join(', ')})</span>;
                                })()}
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums">
                                <span className="font-semibold">{daLavorare != null ? `${fmt(daLavorare)} h` : '–'}</span>
                                {daLavorare != null && lordo != null && viaMese > 0.25 && !riga.nuova && (
                                  <span className="block text-xs font-normal text-slate-500">{fmt(lordo)} meno {fmt(viaMese)} di {suoTrMese > 0.25 && oreFerie > 0.25 ? 'ferie e trasferte' : suoTrMese > 0.25 ? 'trasferte' : 'ferie'}</span>
                                )}
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums">
                                <span className="font-semibold">{fmt(ordinarie)} h</span>
                                {segnate > 0.25 && <span className="block text-xs text-amber-800">+ {oreEMinuti(segnate)} straordinario</span>}
                              </td>
                              <td className="px-3 py-2 text-xs">
                                {daLavorare == null ? (fatte > 0 ? <span className="text-slate-600">chiamata per i buchi</span> : <span className="text-slate-400">non chiamata</span>) : (
                                  <>
                                    {nonUsate > 0.25 ? (
                                      <span className="block text-slate-700"><b>{fmt(nonUsate)} h ancora da assegnare</b>
                                        <span className="block text-slate-500">{(r?.settimanePiene ?? 0) > 0
                                          ? `in ${r?.settimanePiene === 1 ? 'una settimana ha' : `${r?.settimanePiene} settimane ha`} già ${giorniMax} giorni di lavoro: le ore che restano non entrano in un altro giorno`
                                          : 'al negozio non servivano: il traffico di quei giorni era già coperto'}</span>
                                        {puoModificare && !pianoAperto.simulazione && !riga.nuova && nonUsate >= 1 && (
                                          <span className="mt-1.5 flex flex-wrap gap-1.5">
                                            <button type="button" onClick={() => apriDove(riga.id, riga.nome, nonUsate,
                                              perSettimana ? Object.fromEntries(settimane.map((l, i) => [l, Math.max(0, -perSettimana[i])])) : undefined)}
                                              className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg bg-blue-600 text-white hover:bg-blue-700">
                                              Dove metterle
                                            </button>
                                            <button type="button" onClick={() => apriProposta(riga.id, riga.nome, riga.oreSett, nonUsate,
                                              perSettimana ? Object.fromEntries(settimane.map((l, i) => [l, Math.max(0, -perSettimana[i])])) : undefined)}
                                              className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 hover:bg-amber-200">
                                              Proponi ferie per {fmt(nonUsate)} h
                                            </button>
                                          </span>
                                        )}
                                        {puoModificare && <span className="block mt-1 text-blue-700">oppure clicca una casella del calendario per aggiungere ore</span>}
                                      </span>
                                    ) : null}
                                    {inPiu > 0.25 ? (
                                      <span className={`block text-amber-800 ${nonUsate > 0.25 ? 'mt-1' : ''}`}><b>{fmt(inPiu)} h in più del contratto</b>{nonUsate > 0.25 && ' in altre settimane'}
                                        <span className="block">decidi se sono straordinario (apri il turno e segnalo) oppure se le togli</span>
                                      </span>
                                    ) : nonUsate <= 0.25 && <span className="block text-emerald-700 font-medium">In linea con il contratto</span>}
                                    {anticipate > 0.25 && <span className="block mt-1 text-blue-800">{fmt(anticipate)} h anticipate nella settimana a cavallo del mese: sono ore della stessa settimana che toccherebbero all'altro mese, non straordinario; al piano dell'altro mese ne restano meno</span>}
                                    {segnate > 0.25 && <span className="block mt-1 text-amber-800">Straordinario concordato: {fmt(segnate)} h, a parte</span>}
                                  </>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            );
          })()}
          <p className="px-4 py-2 text-xs text-slate-500">Il dettaglio della settimana, con la durata delle pause e la copertura ora per ora, è nel «Piano settimanale»: per i mesi con un piano scelto mostra i turni di quel piano.</p>
        </section>
      )}
      {dove && (
        <Modal open onClose={() => setDove(null)} title={`Dove mettere le ore di ${dove.nome}`}>
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              Restano <b>{fmt(dove.ore)} ore</b>. Queste sono le finestre del mese con più ingressi MODA per persona già in negozio, nei giorni in cui {dove.nome.split(' ')[0]} può lavorare e non ha un turno,
              solo nelle settimane in cui ha ancora ore di contratto e mai più di quelle che restano in quella settimana: il contratto vale settimana per settimana.
              Scegli se aggiungerle come <b>ore di contratto</b> del mese (riducono le ore non usate) o come <b>straordinario</b> (si contano a parte).
            </p>
            {dove.residui && (
              <ul className="text-xs text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                {Object.entries(dove.residui).filter(([, h]) => h > 0.25).map(([l, h]) => (
                  <li key={l}>settimana dal {Number(l.slice(8))}/{Number(l.slice(5, 7))}: <b>{fmt(h)} h</b>{h < regolePiano.turnoMinOre - 1e-9 ? ' (meno del turno minimo)' : ''}</li>
                ))}
              </ul>
            )}
            {dove.finestre == null ? <p className="text-sm text-slate-400">Calcolo sul traffico MODA…</p>
              : !dove.finestre.length ? (
                <p className="text-sm text-slate-500">
                  {dove.residui
                    ? `Nessun turno possibile senza superare il contratto della settimana: dove restano ore sono meno del turno minimo di ${fmt(regolePiano.turnoMinOre)} h, oppure non c'è un giorno libero in cui ${dove.nome.split(' ')[0]} possa lavorare. Queste ore si danno come ferie o permesso, oppure si allunga un turno che c'è già in quella settimana cliccando la casella.`
                    : 'Nessun giorno libero adatto in questo mese.'}
                </p>
              ) : (
                <ul className="space-y-2">
                  {dove.finestre.map((f, k) => {
                    const t = tipoDelGiorno(f.data);
                    const speciale = !['feriale', 'venerdi', 'sabato', 'domenica'].includes(t.tipo);
                    return (
                      <li key={f.data} className={`rounded-lg border p-3 ${k === 0 ? 'border-blue-300 bg-blue-50/40' : 'border-slate-200'}`}>
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="font-semibold text-slate-900 capitalize">
                            {new Date(`${f.data}T00:00:00Z`).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}
                            {speciale && <span className="ml-2 text-xs font-semibold text-red-700 normal-case">{t.nome}</span>}
                            {k === 0 && <span className="ml-2 text-xs font-semibold text-blue-700 normal-case">la migliore</span>}
                          </span>
                          <span className="text-sm text-slate-700 tabular-nums">{f.inizio}–{f.fine} · <b>{fmt(f.ore)} h</b></span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">circa {fmt(f.ingressiPerPersona)} ingressi l'ora per persona in negozio
                          {dove.residui && ` · in quella settimana restano ${fmt(dove.residui[lunediDi(f.data)] ?? 0)} h di contratto`}</p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <button type="button" disabled={lavoro === 'dove'} onClick={() => aggiungiFinestra(f, false)}
                            className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50">Aggiungi come ore di contratto</button>
                          <button type="button" disabled={lavoro === 'dove'} onClick={() => aggiungiFinestra(f, true)}
                            className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-amber-500 text-white hover:bg-amber-600 disabled:opacity-50">Aggiungi come straordinario</button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            <p className="text-xs text-slate-500">Il turno si aggiunge in bozza al piano e si può poi spostare cliccando la casella del calendario.</p>
          </div>
        </Modal>
      )}
      {proposta && (
        <Modal open onClose={() => setProposta(null)} title={`Ferie proposte a ${proposta.nome}`}>
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              Nel piano restano <b>{fmt(proposta.ore)} ore di contratto non usate</b>. Invece di pagarle senza lavoro, si propongono nella settimana in cui mancano:
              giornate intere di ferie nei feriali in cui non lavora, mai nel suo riposo, e per il resto un permesso a ore (in un giorno in cui lavora il turno resta com'è).
            </p>
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {proposta.giorni.map((g) => (
                <li key={g.data} className="flex items-center justify-between px-3 py-2 text-sm">
                  <span className="font-medium text-slate-800 capitalize">{new Date(`${g.data}T00:00:00Z`).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}</span>
                  <span className="text-slate-600">{g.tipo === 'giornata' ? 'ferie, giornata intera' : 'permesso'} · <b className="tabular-nums">{fmt(g.ore)} h</b></span>
                </li>
              ))}
            </ul>
            {(() => {
              const fuori = Math.round((proposta.ore - proposta.giorni.reduce((a, g) => a + g.ore, 0)) * 100) / 100;
              return fuori >= 0.5 && <p className="text-xs text-amber-800">{fmt(fuori)} h non trovano un giorno senza togliere il riposo: mettile in un turno dal calendario.</p>;
            })()}
            <p className="text-xs text-slate-500">Diventa una richiesta di ferie «in attesa»: si approva o si respinge in Approvazioni ferie, dopo averne parlato con la dipendente. Le ore escono dal suo saldo solo se approvata.</p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setProposta(null)} className="min-h-[40px] px-4 rounded-lg border border-slate-300 text-sm">Annulla</button>
              <button type="button" onClick={inviaProposta} disabled={lavoro === 'proposta'} className="min-h-[40px] px-4 rounded-lg bg-amber-600 text-white text-sm font-semibold hover:bg-amber-700 disabled:opacity-50">
                {lavoro === 'proposta' ? 'Invio…' : 'Invia la proposta'}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {mossa && pianoAperto && (
        <SpostaTurnoModal turno={mossa.turno} versoId={mossa.versoId} versoData={mossa.versoData}
          arrivo={turniPiano.find((x) => x.employee_id === mossa.versoId && x.data === mossa.versoData && x.id !== mossa.turno.id) ?? null}
          nomeDi={nomeDi}
          avvisi={(m) => avvisiMossa(m, mossa.turno, mossa.versoId, mossa.versoData)}
          esegui={async (m) => { const msg = await eseguiMossa(m, mossa.turno, mossa.versoId, mossa.versoData); if (msg) { await riallineaStraordinari([{ employeeId: mossa.turno.employee_id, data: mossa.turno.data }, { employeeId: mossa.turno.employee_id, data: mossa.versoData }, { employeeId: mossa.versoId, data: mossa.versoData }, { employeeId: mossa.versoId, data: mossa.turno.data }]); setVersione((v) => v + 1); toast({ type: 'success', message: msg }); } return !!msg; }}
          onClose={() => setMossa(null)} />
      )}
      {editorMese && pianoAperto && (() => {
        const altri = turniPiano.filter((x) => x.employee_id === editorMese.employeeId && x.id !== editorMese.turno?.id);
        const ore = (x: TurnoDb) => oreLavorate({ inizio: x.inizio, fine: x.fine, pausaMinuti: x.pausa_minuti });
        const g = giorniApertura.get(editorMese.data);
        return (
          <EditorTurno
            companyId={companyId} outletId={outletId} employeeId={editorMese.employeeId} data={editorMese.data} turno={editorMese.turno}
            planId={pianoAperto.id}
            nome={nomePersona(dati.schede.find((x) => x.id === editorMese.employeeId) ?? { nome: '', cognome: '' })}
            apre={g?.apre ?? 600} chiude={g?.chiude ?? 1200} chiusura={g?.chiusura} regole={regolePiano} conAMano={ha408} conMotivo={ha408} giornoForte={giorniForti.has(editorMese.data)}
            conto={(() => {
              const lun = lunediDi(editorMese.data);
              const giorniSett = giorniDellaSettimana(lun).filter((d) => d.startsWith(mese));
              const altriSett = altri.filter((x) => giorniSett.includes(x.data));
              const oreSett = oreOggi(persone.find((x) => x.scheda.id === editorMese.employeeId)?.perGiorno ?? []);
              const breve = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;
              return {
                daLavorare: daLavorareOra(editorMese.employeeId),
                ordinarieAltri: altri.reduce((a, x) => a + ore(x) - Number(x.ore_straordinario ?? 0), 0),
                straordinarioAltri: altri.reduce((a, x) => a + Number(x.ore_straordinario ?? 0), 0),
                settimana: {
                  daLavorare: contrattoSettimanaOra(editorMese.employeeId, lun, oreSett),
                  ordinarieAltri: altriSett.reduce((a, x) => a + ore(x) - Number(x.ore_straordinario ?? 0), 0),
                  straordinarioAltri: altriSett.reduce((a, x) => a + Number(x.ore_straordinario ?? 0), 0),
                  etichetta: `dal ${breve(giorniSett[0])} al ${breve(giorniSett[giorniSett.length - 1])}`,
                },
              };
            })()}
            ferie={(() => {
              const oreSett = oreOggi(persone.find((x) => x.scheda.id === editorMese.employeeId)?.perGiorno ?? []);
              return oreSett == null ? undefined : {
                oreSettimana: oreSett, outletCode: dati.negozi.find((n) => n.id === outletId)?.code ?? null,
                giaInFerie: ferieMese.some((x) => x.employee_id === editorMese.employeeId && x.data === editorMese.data && x.tipo === 'giornata' && !x.proposta),
                esistente: (() => {
                  const f = ferieMese.find((x) => x.employee_id === editorMese.employeeId && x.data === editorMese.data && !x.proposta);
                  return f ? {
                    id: f.id, requestId: f.request_id, statoRichiesta: f.stato_richiesta,
                    testo: f.tipo === 'giornata' ? `Giornata di ferie (${fmt(f.ore)} h)` : f.tipo === 'mezza_giornata' ? `Mezza giornata di ferie (${fmt(f.ore)} h)` : `Permesso di ${fmt(f.ore)} h`,
                  } : null;
                })(),
              };
            })()}
            passaggio={editorMese.turno ? (() => {
              const t = editorMese.turno!;
              return {
                colleghi: persone.map((x) => ({ id: x.scheda.id, nome: nomePersona(x.scheda) })),
                haTurno: (id: string) => turniPiano.some((x) => x.employee_id === id && x.data === editorMese.data),
                avvisi: (m: MossaTurno, versoId: string, ore: { inizio: string; fine: string }) => avvisiMossa(m, t, versoId, editorMese.data, ore),
                esegui: (m: MossaTurno, versoId: string, ore: { inizio: string; fine: string; pausa_minuti: number }) => {
                  // la collega che riceve o affianca il turno: anche a lei si ricalcola lo straordinario
                  if (pianoAperto) {
                    const chiave = `${pianoAperto.id}|${lunediDi(editorMese.data)}`;
                    daRicalcolare.current.set(chiave, (daRicalcolare.current.get(chiave) ?? new Set<string>()).add(versoId));
                  }
                  return eseguiMossa(m, t, versoId, editorMese.data, ore);
                },
              };
            })() : undefined}
            trasferta={{
              negozi: dati.negozi.filter((n) => n.is_active !== false).map((n) => ({ id: n.id, nome: nomeNegozioDi(n.id) })),
              esistente: trasferte.find((x) => x.employeeId === editorMese.employeeId && x.data === editorMese.data) ?? null,
            }}
            riposo={{ attivo: liberiPiano.some((x) => x.employee_id === editorMese.employeeId && x.data === editorMese.data) }}
            onClose={() => setEditorMese(null)}
            onSalvato={async (msg, cosa) => {
              // ferie o permesso messi o tolti dalla finestra: i turni della settimana si ricalcolano (14/11/2026)
              if (cosa?.ferie && ha411 && !pianoAperto.simulazione && !chiuso) {
                try { await ricalcola([lunediDi(editorMese.data)]); } catch (e) { toast({ type: 'error', message: `Ferie salvate, ma i turni della settimana non si sono ricalcolati (${e instanceof Error ? e.message : 'errore'}): premi «Ricalcola il mese».` }); }
              }
              // straordinario tolto a mano: «le tolgo e basta», gli altri turni si ricalcolano alla prossima modifica (25/11/2026)
              if (!cosa?.senzaRicalcoloStraordinari) await riallineaStraordinari([{ employeeId: editorMese.employeeId, data: editorMese.data }]);
              setEditorMese(null); setVersione((v) => v + 1); toast({ type: 'success', message: msg ?? 'Turno salvato: il riepilogo delle ore è aggiornato.' }); }}
          />
        );
      })()}
    </div>
  );
}

// «Circolari dei village» (Patrizio, 02/12/2026, migration 525).
// Si trascina il PDF della circolare (calendario promozionale e scadenze di allestimento) e il
// gestionale fa tutto da solo, secondo la regola fissa dei caricamenti: legge, decide, salva e
// alla fine dice che è finito. Chiede una conferma solo se la circolare cambia le date di eventi
// nati da una circolare di prima. Gli eventi già presenti non si toccano mai (circolariVillage.ts).
// Sotto, gli allestimenti in arrivo del negozio: il giorno della persona in più si può spostare.

import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, FileText, Loader2, TriangleAlert, Upload } from 'lucide-react';
import { useToast } from './Toast';
import { formattaDataBreve, oggiRoma } from '../lib/organico';
import { controlloModaPeriodo } from '../lib/eventiTurni';
import { negozioDelVillage, pianoCircolare, promozioniValide, type LetturaCircolare, type PianoCircolare, type RigaRiepilogo } from '../lib/circolariVillage';
import {
  CircolareErrore, aggiornaAllestimento, applicaPiano, caricaAllestimenti, circolariDisponibili, datiPerPiano, leggiCircolare, type AllestimentoRiga,
} from '../lib/circolariVillageDb';

type Props = {
  companyId: string;
  outletId: string;
  nomeNegozio: string;
  /** centro = nome del centro commerciale (outlets.mall_name), usato anche per riconoscere il village */
  negozi: { id: string; nome: string; centro?: string | null }[];
  puoScrivere: boolean;
  /** dopo ogni circolare salvata: la pagina ricarica gli eventi */
  onCaricata?: () => void;
};

type Stato = 'attesa' | 'leggo' | 'salvo' | 'conferma' | 'fatto' | 'errore';
type Voce = {
  id: number;
  file: File;
  stato: Stato;
  messaggio: string | null;
  righe: RigaRiepilogo[];
  lettura?: LetturaCircolare;
  negozio?: { id: string; nome: string };
};

const inputCls = 'min-h-[36px] rounded-lg border border-slate-300 px-2 text-sm disabled:bg-slate-50 disabled:text-slate-500';

/** Il primo e l'ultimo giorno toccati dalla circolare (promozioni valide e scadenze). */
function arcoDate(l: LetturaCircolare): { dal: string; al: string } | null {
  const date = [
    ...promozioniValide(l).buone.flatMap((p) => [p.dal, p.al]),
    ...l.allestimenti.map((a) => a.scadenza).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)),
  ].sort();
  return date.length ? { dal: date[0], al: date[date.length - 1] } : null;
}

export default function CaricaCircolareVillage({ companyId, outletId, nomeNegozio, negozi, puoScrivere, onCaricata }: Props) {
  const { toast } = useToast();
  const [disponibile, setDisponibile] = useState<boolean | null>(null);
  const [voci, setVoci] = useState<Voce[]>([]);
  const [sopra, setSopra] = useState(false);
  const [allestimenti, setAllestimenti] = useState<AllestimentoRiga[]>([]);
  const coda = useRef<Voce[]>([]);
  const lavoro = useRef(false);
  const contatore = useRef(0);
  const input = useRef<HTMLInputElement>(null);

  const ricaricaAllestimenti = useCallback(async () => {
    setAllestimenti(await caricaAllestimenti(outletId, oggiRoma()));
  }, [outletId]);

  useEffect(() => {
    let vivo = true;
    circolariDisponibili().then((ok) => { if (vivo) setDisponibile(ok); });
    ricaricaAllestimenti();
    return () => { vivo = false; };
  }, [ricaricaAllestimenti]);

  const cambia = (id: number, patch: Partial<Voce>) => setVoci((vs) => vs.map((v) => (v.id === id ? { ...v, ...patch } : v)));

  /** Calcola il piano sui dati di adesso (anche alla conferma: nel frattempo può essere cambiato qualcosa). */
  const calcolaPiano = useCallback(async (lettura: LetturaCircolare, negozio: { id: string }, nomeFile: string): Promise<PianoCircolare> => {
    const arco = arcoDate(lettura);
    if (!arco) throw new CircolareErrore('Nella circolare non trovo promozioni o scadenze con date leggibili.');
    const dati = await datiPerPiano(companyId, negozio.id, arco.dal, arco.al);
    return pianoCircolare({
      outletId: negozio.id,
      nomeFile,
      lettura,
      eventi: dati.eventi,
      promozioniPrima: dati.promozioniPrima,
      allestimentiPrima: dati.allestimentiPrima,
      regoleNegozio: dati.regoleNegozio,
      controllo: (dal, al) => (dati.ingressi.size ? controlloModaPeriodo(dati.ingressi, dal, al) : null),
    });
  }, [companyId]);

  const salva = useCallback(async (v: Voce, piano: PianoCircolare, negozio: { id: string; nome: string }) => {
    cambia(v.id, { stato: 'salvo' });
    const esito = await applicaPiano(piano);
    const altroNegozio = negozio.id !== outletId ? [{ tipo: 'ok' as const, testo: `È la circolare di ${negozio.nome}: l’ho caricata su ${negozio.nome}.` }] : [];
    if (esito.giaCaricata) {
      cambia(v.id, { stato: 'fatto', messaggio: `Circolare ${piano.carico.numero} già caricata${esito.il ? ` il ${formattaDataBreve(esito.il)}` : ''}: niente da fare.`, righe: altroNegozio });
      return;
    }
    cambia(v.id, { stato: 'fatto', messaggio: `Circolare ${piano.carico.numero} di ${piano.carico.village} salvata.`, righe: [...altroNegozio, ...piano.riepilogo] });
    onCaricata?.();
    if (negozio.id === outletId) ricaricaAllestimenti();
  }, [onCaricata, outletId, ricaricaAllestimenti]);

  /** Un file fino in fondo: legge, riconosce il negozio, decide, salva (o si ferma per la conferma). */
  const lavora = useCallback(async (v: Voce) => {
    try {
      cambia(v.id, { stato: 'leggo', messaggio: null });
      const letta = await leggiCircolare(v.file);
      // Il calendario annuale (Valmontone) può non scrivere il village: vale il negozio della pagina.
      const senzaVillage = !letta.village.trim();
      const lettura = senzaVillage ? { ...letta, village: nomeNegozio } : letta;
      const negozio = senzaVillage ? { id: outletId, nome: nomeNegozio } : negozioDelVillage(lettura.village, negozi);
      if (!negozio) throw new CircolareErrore(`Non riconosco «${lettura.village}» fra i negozi: la circolare non è stata caricata.`);
      const piano = await calcolaPiano(lettura, negozio, v.file.name);
      // conferma solo se cambia le date di qualcosa che c'è già (nato da una circolare di prima)
      if (senzaVillage) piano.riepilogo.unshift({ tipo: 'ok', testo: `Il documento non scrive il nome del village: l’ho caricato su ${nomeNegozio}, il negozio della pagina.` });
      // Una circolare vera (numero «N/AAAA») ha sempre il village in intestazione: se non si legge,
      // prima di metterla sul negozio della pagina si chiede (revisore sicurezza, 14/12/2026).
      const circolareSenzaVillage = senzaVillage && /^\d+\s*\/\s*\d{4}$/.test(lettura.numero.trim());
      if (circolareSenzaVillage) {
        cambia(v.id, { stato: 'conferma', lettura, negozio, messaggio: `Circolare ${lettura.numero}: non leggo il nome del village. La carico su ${nomeNegozio}?`, righe: piano.riepilogo });
        return;
      }
      const cambiaQualcosa = piano.carico.promozioni.some((p) => p.aggiorna.length > 0) || piano.carico.allestimenti.some((a) => a.aggiorna_id);
      if (cambiaQualcosa) {
        cambia(v.id, { stato: 'conferma', lettura, negozio, messaggio: `Circolare ${lettura.numero} di ${lettura.village}: cambia le date di eventi caricati con una circolare di prima.`, righe: piano.riepilogo });
        return;
      }
      await salva(v, piano, negozio);
    } catch (e) {
      cambia(v.id, { stato: 'errore', messaggio: e instanceof Error ? e.message : 'Errore' });
    }
  }, [calcolaPiano, negozi, nomeNegozio, outletId, salva]);

  const avanti = useCallback(async () => {
    if (lavoro.current) return;
    lavoro.current = true;
    try {
      while (coda.current.length) await lavora(coda.current.shift()!);
    } finally {
      lavoro.current = false;
    }
  }, [lavora]);

  const aggiungi = (files: FileList | File[] | null) => {
    const nuovi = Array.from(files ?? []).map((file) => ({ id: ++contatore.current, file, stato: 'attesa' as Stato, messaggio: null, righe: [] }));
    if (!nuovi.length) return;
    setVoci((vs) => [...vs.filter((x) => x.stato !== 'fatto' || vs.some((y) => y.stato !== 'fatto')), ...nuovi]);
    coda.current.push(...nuovi);
    avanti();
  };

  const conferma = async (v: Voce) => {
    if (!v.lettura || !v.negozio) return;
    try {
      const piano = await calcolaPiano(v.lettura, v.negozio, v.file.name);
      await salva(v, piano, v.negozio);
    } catch (e) {
      cambia(v.id, { stato: 'errore', messaggio: e instanceof Error ? e.message : 'Errore' });
    }
  };

  const sposta = async (a: AllestimentoRiga, valori: { giorno?: string; annullato?: boolean }) => {
    const errore = await aggiornaAllestimento(a.id, valori);
    if (errore) toast({ type: 'error', message: errore });
    await ricaricaAllestimenti();
    onCaricata?.();
  };

  if (disponibile === null) return null;
  if (!disponibile) return null;

  const inCorso = voci.some((v) => v.stato === 'attesa' || v.stato === 'leggo' || v.stato === 'salvo');
  const daFare = voci.filter((v) => v.stato === 'conferma' || v.stato === 'errore');
  const avvisi = voci.filter((v) => v.stato === 'fatto').flatMap((v) => v.righe.filter((r) => r.tipo === 'avviso'));

  return (
    <div className="space-y-3 mb-4">
      {puoScrivere && (
        <div
          onDragOver={(e) => { e.preventDefault(); setSopra(true); }}
          onDragLeave={() => setSopra(false)}
          onDrop={(e) => { e.preventDefault(); setSopra(false); aggiungi(e.dataTransfer.files); }}
          className={`rounded-xl border-2 border-dashed px-4 py-4 text-sm transition-colors ${sopra ? 'border-pink-500 bg-pink-50' : 'border-slate-300 bg-slate-50'}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="max-w-2xl">
              <p className="font-semibold text-slate-800 flex items-center gap-1.5"><FileText size={16} /> Circolare del village</p>
              <p className="text-xs text-slate-500 mt-0.5">Trascina qui il PDF della circolare o del calendario commerciale annuale (anche una scansione). Le promozioni diventano eventi del negozio del village, il giorno prima di ogni scadenza di allestimento c’è una persona in più per 4 ore. Gli eventi che ci sono già non cambiano.</p>
            </div>
            <button type="button" onClick={() => input.current?.click()} className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg border border-slate-300 bg-white text-sm font-medium hover:bg-slate-50">
              <Upload size={15} /> Scegli il PDF
            </button>
            <input ref={input} type="file" accept="application/pdf,.pdf" multiple className="hidden" onChange={(e) => { aggiungi(e.target.files); e.target.value = ''; }} />
          </div>
        </div>
      )}

      {voci.length > 0 && (
        <ul className="space-y-2">
          {voci.map((v) => (
            <li key={v.id} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                {v.stato === 'fatto' ? <CheckCircle2 size={16} className="text-emerald-600" />
                  : v.stato === 'errore' || v.stato === 'conferma' ? <TriangleAlert size={16} className="text-amber-600" />
                    : <Loader2 size={16} className="animate-spin text-slate-400" />}
                <strong className="truncate max-w-[320px]">{v.file.name}</strong>
                <span className="text-xs text-slate-500">
                  {v.stato === 'attesa' ? 'in coda' : v.stato === 'leggo' ? 'leggo la circolare…' : v.stato === 'salvo' ? 'salvo…' : ''}
                </span>
              </div>
              {v.messaggio && <p className={`text-xs mt-1 ${v.stato === 'errore' ? 'text-red-700' : 'text-slate-700'}`}>{v.messaggio}</p>}
              {v.righe.length > 0 && (
                <ul className="mt-1 space-y-0.5 text-xs">
                  {v.righe.map((r, i) => <li key={i} className={r.tipo === 'avviso' ? 'text-amber-900' : 'text-slate-600'}>{r.tipo === 'avviso' ? '⚠ ' : '· '}{r.testo}</li>)}
                </ul>
              )}
              {v.stato === 'conferma' && puoScrivere && (
                <div className="mt-2 flex gap-2">
                  <button type="button" onClick={() => conferma(v)} className="min-h-[36px] px-3 rounded-lg bg-pink-600 text-white text-xs font-semibold hover:bg-pink-700">Conferma e salva</button>
                  <button type="button" onClick={() => cambia(v.id, { stato: 'errore', messaggio: 'Non salvata: hai scelto di lasciare tutto com’era.' })} className="min-h-[36px] px-3 rounded-lg border border-slate-300 text-xs font-semibold hover:bg-slate-50">Lascia com’era</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {voci.length > 0 && !inCorso && (
        daFare.length === 0 && avvisi.length === 0
          ? <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 font-semibold flex items-center gap-2"><CheckCircle2 size={18} /> Finito, tutti i dati sono aggiornati.</div>
          : (
            <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 space-y-1">
              <p className="font-semibold">Finito, ma resta qualcosa da guardare:</p>
              <ul className="text-xs list-disc pl-5">
                {daFare.filter((v) => v.stato === 'conferma').map((v) => <li key={v.id}>{v.file.name}: da confermare. {v.messaggio}</li>)}
                {daFare.filter((v) => v.stato === 'errore').map((v) => <li key={v.id}>{v.file.name}: non caricata. {v.messaggio}</li>)}
                {avvisi.length > 0 && <li>{avvisi.length === 1 ? 'Una riga' : `${avvisi.length} righe`} con l’avviso ⚠ qui sopra: dicono perché e cosa fare.</li>}
              </ul>
            </div>
          )
      )}

      {allestimenti.length > 0 && (
        <div className="rounded-xl border border-sky-200 bg-sky-50/50 px-4 py-3 text-sm">
          <p className="font-semibold text-slate-800">Allestimenti in arrivo a {nomeNegozio}</p>
          <p className="text-xs text-slate-500">Nel giorno scritto i turni mettono una persona in più per 4 ore dall’apertura. Il giorno si può spostare fino a due settimane prima della scadenza.</p>
          <ul className="mt-2 divide-y divide-sky-100">
            {allestimenti.map((a) => (
              <li key={a.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <div className={a.annullato ? 'text-slate-400 line-through' : ''}>
                  <strong>{a.descrizione}</strong> <span className="text-slate-500">· entro il {formattaDataBreve(a.scadenza)}</span>
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-xs text-slate-600">Persona in più il{' '}
                    <input type="date" className={inputCls} value={a.giorno} disabled={!puoScrivere || a.annullato} max={a.scadenza}
                      onChange={(e) => e.target.value && sposta(a, { giorno: e.target.value })} />
                  </label>
                  {puoScrivere && (
                    <button type="button" onClick={() => sposta(a, { annullato: !a.annullato })} className="min-h-[36px] px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold hover:bg-slate-50">
                      {a.annullato ? 'Rimetti' : 'Nessuna persona in più'}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// Un solo «Salva» per pagina (Patrizio, 02/12/2026: «non capisco perché il tasto salva sta in mezzo a
// determinati moduli»). Nelle impostazioni dei Turni ogni blocco che ha modifiche in sospeso si
// iscrive qui con il suo nome e la sua funzione di salvataggio; una barra in fondo allo schermo dice
// cosa c'e' da salvare e salva tutto con un pulsante. Gli elenchi che si salvano subito (giorni
// chiusi, eventi, stagioni, consegne, trasferte) non si iscrivono.
// Fuori da una <BarraSalvaProvider> (per esempio la scheda dipendente) useBarraSalva risponde
// `inBarra: false` e il blocco tiene il suo pulsante.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import { Save } from 'lucide-react';
import { useToast } from '../Toast';

export type VoceSalva = {
  /** cosa c'e' da salvare, in parole: «orario del negozio», «Giulia Rinaldi» */
  etichetta: string;
  /** salva; false (o un errore) se non e' andato */
  salva: () => Promise<boolean | void>;
  /** se c'e' un motivo per cui non si puo' salvare, la barra lo dice e non salva */
  bloccato?: string | null;
  /** il blocco ha gia' la sua domanda «modifiche non salvate» quando si cambia pagina */
  guardiaPropria?: boolean;
};

export type ApiBarraSalva = {
  registra: (id: string, voce: VoceSalva | null) => void;
  /** salva tutto quello che e' in sospeso; true se tutto e' andato. Con `senzaGuardiaPropria` salta i
   *  blocchi che hanno appena risposto alla loro domanda (salvati o scartati: non si riscrivono) */
  salvaTutto: (o?: { senzaGuardiaPropria?: boolean }) => Promise<boolean>;
  /** le voci in sospeso adesso (per la guardia di chi cambia pagina) */
  voci: () => VoceSalva[];
};

const Contesto = createContext<ApiBarraSalva | null>(null);

export function BarraSalvaProvider({ children, dove, apiRef, sempreVisibile = false }: { children: ReactNode; dove?: string; /** la barra si vede anche senza modifiche, con «Salva» spento (Patrizio, 02/12/2026: «ma il salva dove cazzo è») */ sempreVisibile?: boolean; /** per chi sta sopra la barra (la guardia del cambio pagina) */ apiRef?: MutableRefObject<ApiBarraSalva | null> }) {
  const mappa = useRef(new Map<string, VoceSalva>());
  const [, ridisegna] = useState(0);
  const [salvo, setSalvo] = useState(false);

  const registra = useCallback((id: string, voce: VoceSalva | null) => {
    const prima = mappa.current.get(id);
    if (voce) mappa.current.set(id, voce); else mappa.current.delete(id);
    if (!!prima !== !!voce || (prima && voce && (prima.etichetta !== voce.etichetta || prima.bloccato !== voce.bloccato || prima.guardiaPropria !== voce.guardiaPropria))) ridisegna((x) => x + 1);
  }, []);
  const voci = useCallback(() => [...mappa.current.values()], []);
  const salvaTutto = useCallback(async (o?: { senzaGuardiaPropria?: boolean }) => {
    setSalvo(true);
    try {
      for (const v of [...mappa.current.values()].filter((x) => !(o?.senzaGuardiaPropria && x.guardiaPropria))) {
        if (v.bloccato) return false;
        const ok = await v.salva();
        if (ok === false) return false;
      }
      return true;
    } catch { return false; }
    finally { setSalvo(false); }
  }, []);
  const api = useMemo(() => ({ registra, salvaTutto, voci }), [registra, salvaTutto, voci]);
  if (apiRef) apiRef.current = api;
  // chi lascia la pagina (menu laterale, altro link) con modifiche aperte se lo sente dire: prima spariva tutto
  // in silenzio (revisore, 02/12/2026). Per chiusura della scheda o ricarica avvisa il browser.
  const { toast } = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const dovRef = useRef(dove);
  dovRef.current = dove;
  useEffect(() => {
    const prima = (e: BeforeUnloadEvent) => { if (mappa.current.size) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', prima);
    return () => {
      window.removeEventListener('beforeunload', prima);
      // orari, fasce e regole hanno gia' il loro avviso (OrariNegozio): qui solo gli altri, niente doppioni
      const altre = [...mappa.current.values()].filter((v) => !v.guardiaPropria);
      if (altre.length) {
        const cosa = altre.map((v) => v.etichetta).join(', ');
        toastRef.current({ type: 'error', duration: 15000, message: `${dovRef.current ? `${dovRef.current}: ` : ''}le modifiche a ${cosa} non sono state salvate.` });
      }
    };
  }, []);
  const elenco = [...mappa.current.values()];
  const bloccata = elenco.find((v) => v.bloccato)?.bloccato;

  return (
    <Contesto.Provider value={api}>
      {children}
      {elenco.length === 0 && sempreVisibile && (
        <div role="status" className="sticky bottom-0 z-30 -mx-1 mt-4 rounded-xl border-2 border-slate-300 bg-slate-50 shadow-sm px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
          <span><strong className="text-slate-800">Nessuna modifica da salvare</strong>{dove ? ` per ${dove}` : ''}. Quando cambi qualcosa nei blocchi «si salva con Salva», questo pulsante si accende; i blocchi «si salva subito» non ne hanno bisogno.</span>
          <button type="button" disabled
            className="inline-flex items-center gap-1.5 min-h-[44px] px-5 rounded-lg bg-slate-300 text-white font-semibold cursor-not-allowed">
            <Save size={16} /> Salva
          </button>
        </div>
      )}
      {elenco.length > 0 && (
        <div role="status" className="sticky bottom-0 z-30 -mx-1 mt-4 rounded-xl border-2 border-amber-400 bg-amber-50 shadow-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-amber-950">
          <span><strong>Modifiche non salvate</strong>{dove ? ` per ${dove}` : ''}: {elenco.map((v) => v.etichetta).join(', ')}.
            {bloccata && <span className="block text-xs text-red-700 mt-0.5">{bloccata}</span>}</span>
          <button type="button" onClick={() => void salvaTutto()} disabled={salvo || !!bloccata}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-5 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-50">
            <Save size={16} /> {salvo ? 'Salvo…' : 'Salva'}
          </button>
        </div>
      )}
    </Contesto.Provider>
  );
}

/**
 * Il blocco si iscrive alla barra quando ha modifiche (`voce` non null) e si toglie quando non ne ha
 * o quando sparisce. `inBarra` dice se la barra c'e': se no, il blocco mostra il suo pulsante.
 */
export function useBarraSalva(id: string, voce: VoceSalva | null): { inBarra: boolean } {
  const api = useContext(Contesto);
  const ultima = useRef(voce);
  ultima.current = voce;
  const attiva = !!voce;
  const etichetta = voce?.etichetta;
  const bloccato = voce?.bloccato ?? null;
  const guardiaPropria = !!voce?.guardiaPropria;
  useEffect(() => {
    if (!api) return;
    // la funzione di salvataggio passa dal ref: cosi' salva sempre lo stato di adesso
    api.registra(id, attiva ? { etichetta: etichetta ?? '', bloccato, guardiaPropria, salva: () => ultima.current?.salva() ?? Promise.resolve(true) } : null);
  }, [api, id, attiva, etichetta, bloccato, guardiaPropria]);
  useEffect(() => () => { api?.registra(id, null); }, [api, id]);
  return { inBarra: !!api };
}

/** Per chi cambia pagina: le voci in sospeso e il modo di salvarle (null fuori dalla barra). */
export function useBarraSalvaApi(): ApiBarraSalva | null {
  return useContext(Contesto);
}

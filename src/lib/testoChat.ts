// Le risposte dell'assistente arrivano in markdown («**neretto**», «# titolo», «- elenco»).
// Il pannello le mostrava così com'erano, con gli asterischi a video (Patrizio, 02/12/2026:
// «leva o fai funzionare i neretti»). Qui il testo diventa righe e pezzi: niente HTML, quindi
// niente rischio di iniettare codice; vale anche per le chat già salvate.

export interface PezzoChat { testo: string; neretto: boolean }
export interface RigaChat { titolo: boolean; pezzi: PezzoChat[] }

/** Divide una riga nei pezzi normali e in neretto (**x**); asterischi doppi spaiati via. I «__» restano (nomi tecnici). */
export function pezziDi(riga: string): PezzoChat[] {
  const pezzi: PezzoChat[] = [];
  const re = /\*\*(.+?)\*\*/g;
  let da = 0;
  let m: RegExpExecArray | null;
  const pulito = (s: string) => s.replace(/\*\*/g, '').replace(/(^|[\s(])\*(\S[^*]*?)\*(?=[\s).,;:!?]|$)/g, '$1$2');
  while ((m = re.exec(riga))) {
    if (m.index > da) pezzi.push({ testo: pulito(riga.slice(da, m.index)), neretto: false });
    pezzi.push({ testo: pulito(m[1] ?? ''), neretto: true });
    da = m.index + m[0].length;
  }
  if (da < riga.length) pezzi.push({ testo: pulito(riga.slice(da)), neretto: false });
  return pezzi.filter((p) => p.testo.length > 0);
}

/** Il testo in righe: «# titolo» diventa una riga in neretto, «- x» o «* x» un punto «•». */
export function righeChat(testo: string): RigaChat[] {
  return testo.split('\n').map((r) => {
    const t = /^\s{0,3}#{1,6}\s+(.*)$/.exec(r);
    if (t) return { titolo: true, pezzi: pezziDi(t[1]).map((p) => ({ ...p, neretto: true })) };
    if (/^\s*([-*_])\1{2,}\s*$/.test(r)) return { titolo: false, pezzi: [] }; // riga «---»
    const punto = /^(\s*)[-*]\s+(.*)$/.exec(r);
    if (punto) return { titolo: false, pezzi: [{ testo: `${punto[1]}• `, neretto: false }, ...pezziDi(punto[2])] };
    return { titolo: false, pezzi: pezziDi(r) };
  });
}

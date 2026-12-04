// Zona che accetta file trascinati dal computer, da mettere attorno a un
// pulsante «Scegli file» già esistente. Regola dei caricamenti (CLAUDE.md):
// in ogni punto del gestionale in cui si carica un file, il file si può
// anche trascinare. Il pulsante resta com'è: la zona aggiunge solo il rilascio.
import { useRef, useState, type ReactNode } from 'react'

type Props = {
  /** Riceve i file rilasciati, già filtrati per `accept` e limitati a uno se `multiple` è falso. */
  onFiles: (files: File[]) => void
  /** Stessa stringa dell'attributo accept dell'input (".pdf,.xlsx,image/*"). */
  accept?: string
  multiple?: boolean
  disabled?: boolean
  className?: string
  /** Testo mostrato mentre si trascina sopra la zona. */
  testo?: string
  children: ReactNode
}

/** true se il file rispetta la stringa accept (estensioni e tipi MIME, anche con /*). */
export function fileAccettato(file: File, accept?: string): boolean {
  if (!accept || !accept.trim()) return true
  const nome = file.name.toLowerCase()
  const tipo = (file.type || '').toLowerCase()
  return accept.split(',').map((a) => a.trim().toLowerCase()).filter(Boolean).some((a) => {
    if (a.startsWith('.')) return nome.endsWith(a)
    // un file che il sistema non riconosce (es. .heic da Windows) arriva senza tipo:
    // il selettore nativo con image/* lo accetta, quindi lo accettiamo anche qui
    if (a.endsWith('/*')) return tipo === '' || tipo.startsWith(a.slice(0, -1))
    return tipo === a
  })
}

/** «.pdf,application/pdf,image/*» → «PDF, immagini» */
function tipiLeggibili(accept: string): string {
  const nomi = accept.split(',').map((a) => a.trim().toLowerCase()).filter(Boolean).map((a) => {
    if (a.startsWith('.')) return a.slice(1).toUpperCase()
    if (a === 'image/*') return 'immagini'
    if (a.endsWith('/*')) return null
    return a.split('/')[1]?.toUpperCase() ?? null
  }).filter((x): x is string => !!x)
  return Array.from(new Set(nomi)).join(', ')
}

export default function ZonaTrascina({ onFiles, accept, multiple = false, disabled = false, className = '', testo, children }: Props) {
  const [sopra, setSopra] = useState(false)
  const [avviso, setAvviso] = useState<string | null>(null)
  // dragenter/dragleave scattano anche sui figli: si conta la profondità
  const profondita = useRef(0)

  const haFile = (e: React.DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files')

  return (
    <div
      className={`relative ${className}`}
      onDragEnter={(e) => {
        if (!haFile(e)) return
        e.preventDefault()
        if (disabled) return
        profondita.current += 1
        setAvviso(null)
        setSopra(true)
      }}
      onDragOver={(e) => {
        if (!haFile(e)) return
        // anche da disabilitata si blocca il browser, che altrimenti aprirebbe il file
        // al posto della pagina e farebbe perdere quello che si sta compilando
        e.preventDefault()
        e.dataTransfer.dropEffect = disabled ? 'none' : 'copy'
      }}
      onDragLeave={(e) => {
        if (disabled || !haFile(e)) return
        profondita.current = Math.max(0, profondita.current - 1)
        if (profondita.current === 0) setSopra(false)
      }}
      onDrop={(e) => {
        if (!haFile(e)) return
        e.preventDefault()
        e.stopPropagation()
        profondita.current = 0
        setSopra(false)
        if (disabled) { setAvviso('Aspetta che finisca il lavoro in corso, poi riprova.'); return }
        const tutti = Array.from(e.dataTransfer.files ?? [])
        const buoni = tutti.filter((f) => fileAccettato(f, accept))
        const scelti = multiple ? buoni : buoni.slice(0, 1)
        const fuoriTipo = tutti.length - buoni.length
        let testoAvviso: string | null = null
        if (buoni.length === 0) {
          const tipi = accept ? tipiLeggibili(accept) : ''
          testoAvviso = `Questo tipo di file qui non si può caricare${tipi ? ` (vanno bene: ${tipi})` : ''}.`
        } else if (fuoriTipo > 0) {
          testoAvviso = fuoriTipo === 1 ? 'Un file non è del tipo giusto e non l\'ho preso.' : `${fuoriTipo} file non sono del tipo giusto e non li ho presi.`
        } else if (!multiple && buoni.length > 1) {
          testoAvviso = 'Qui si carica un file alla volta: ho preso il primo.'
        }
        setAvviso(testoAvviso)
        if (scelti.length) onFiles(scelti)
      }}
    >
      {children}
      {sopra && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-lg border-2 border-dashed border-blue-400 bg-blue-50/90 text-sm font-medium text-blue-700">
          {testo ?? (multiple ? 'Rilascia qui i file' : 'Rilascia qui il file')}
        </div>
      )}
      <p className={avviso ? 'mt-1 text-xs text-amber-700' : 'sr-only'} aria-live="polite">{avviso ?? ''}</p>
    </div>
  )
}

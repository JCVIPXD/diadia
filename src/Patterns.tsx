import { useState } from 'react'
import { aiPatterns, summarizePatterns } from './ai'
import type { FocusData } from './focusState'
import { AiError, aiEnabled } from './gemini'

const KEY = 'diadia:patterns'
const DAYS = 14
const stamp = () => Date.now()

interface Saved {
  at: number
  findings: string[]
  actions: string[]
}

function load(): Saved | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null')
  } catch {
    return null
  }
}

/** Horas con más señales de distracción, calculadas en el dispositivo (sin IA). */
function dangerHours(summary: ReturnType<typeof summarizePatterns>) {
  return Object.entries(summary.porHora)
    .map(([h, r]) => ({ h: Number(h), score: r.salidas + r.jugando * 3 + r.saltados * 2 + r.recaidas / 15 }))
    .filter(x => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
}

export default function Patterns({ d }: { d: FocusData }) {
  const [saved, setSaved] = useState<Saved | null>(load)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const summary = summarizePatterns(d.sessions, d.pings, d.plan, d.slips, DAYS, d.day)
  const danger = dangerHours(summary)
  const signals = d.pings.length + d.slips.length + d.sessions.length

  async function analyze() {
    setLoading(true)
    setError(null)
    try {
      const r = await aiPatterns(d.ctx(), summary)
      const s = { at: stamp(), findings: r.findings ?? [], actions: r.actions ?? [] }
      setSaved(s)
      try {
        localStorage.setItem(KEY, JSON.stringify(s))
      } catch {
        // sin localStorage solo se pierde el último análisis guardado
      }
    } catch (e) {
      setError(e instanceof AiError ? e.message : 'Algo falló. Intenta de nuevo.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <details className="focus-settings">
      <summary>Mis horas de peligro</summary>
      <div className="card stack-s">
        {danger.length > 0 ? (
          <p>
            Donde más te distraes (últimos {DAYS} días):{' '}
            <strong>{danger.map(x => `${String(x.h).padStart(2, '0')}:00`).join(', ')}</strong>
          </p>
        ) : (
          <p className="sub">Aún no hay señales de distracción registradas. Responde los "¿Qué estás haciendo?" y usa "Perdí el tiempo" con honestidad: de eso aprende esto.</p>
        )}

        {aiEnabled() ? (
          <button className="btn block" disabled={loading || signals < 3} onClick={analyze}>
            {loading ? 'Analizando…' : saved ? 'Analizar de nuevo con IA' : 'Analizar mis patrones con IA'}
          </button>
        ) : (
          <p className="sub">Con tu clave de Gemini, la IA lee estos datos y te dice qué cambiar mañana.</p>
        )}
        {signals < 3 && aiEnabled() && <p className="sub">Necesita algo más de datos: unos cuantos bloques o respuestas.</p>}
        {error && <p className="sub risk">{error}</p>}

        {saved && (
          <div className="analysis">
            <p className="sub">Análisis del {new Date(saved.at).toLocaleDateString('es', { day: 'numeric', month: 'long' })}</p>
            <strong>Lo que pasa</strong>
            <ul>{saved.findings.map((f, i) => <li key={i}>{f}</li>)}</ul>
            <strong>Qué cambiar</strong>
            <ul>{saved.actions.map((a, i) => <li key={i}>{a}</li>)}</ul>
          </div>
        )}
      </div>
    </details>
  )
}

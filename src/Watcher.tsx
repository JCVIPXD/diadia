import { useEffect, useRef, useState } from 'react'
import { aiGamingNudge } from './ai'
import { applyAntiNotifications, chime, notifyNow, primeAudio } from './alerts'
import { pingDue, planAntiNotifications, type AntiInput } from './anti'
import { addPing, startPlay, type PingAnswer } from './db'
import { nextIntention, setBreakUntil, startTwoMinutes, useFocusData, useNow, type FocusData } from './focusState'
import { aiEnabled } from './gemini'
import { buzz } from './haptics'

function antiInput(d: FocusData, now: number): AntiInput {
  const s = d.settings
  return {
    now: new Date(now),
    todayStr: d.day,
    rolloverHour: s.rolloverHour,
    goalTitle: s.goalTitle,
    daysLeft: d.daysLeft,
    focus: d.activeFocus,
    play: d.activePlay,
    breakUntil: d.breakUntil,
    plan: d.plan,
    lastPingAt: d.lastPingAt,
    enabled: s.pingEnabled,
    pingStart: s.pingStart,
    pingEnd: s.pingEnd,
    pingEvery: s.pingEvery,
  }
}

// ---------------------------------------------------------------- "¿Qué estás haciendo ahora?"

function PingPrompt({ d, onClose, onGoFocus }: { d: FocusData; onClose: () => void; onGoFocus: () => void }) {
  const [answer, setAnswer] = useState<PingAnswer | null>(null)
  const [aiMsg, setAiMsg] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function reply(a: PingAnswer) {
    buzz()
    setAnswer(a)
    await addPing(d.day, a)
    if (a === 'play' && d.bank <= 0 && aiEnabled()) {
      setLoading(true)
      try {
        setAiMsg(await aiGamingNudge(d.ctx(), d.slips))
      } catch {
        setAiMsg(null) // queda el mensaje fijo
      } finally {
        setLoading(false)
      }
    }
  }

  async function twoMin() {
    await startTwoMinutes(d)
    onGoFocus()
    onClose()
  }

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="ping-title">
      <div className="sheet rise">
        {answer === null ? (
          <>
            <h2 id="ping-title">¿Qué estás haciendo ahora?</h2>
            <p className="sub">Sé honesto: nadie más lo ve, y solo sirve si es verdad.</p>
            <div className="ping-grid">
              <button onClick={() => reply('study')}>📚 Estudiando</button>
              <button onClick={() => reply('rest')}>☕ Descansando</button>
              <button onClick={() => reply('play')}>🎮 Jugando</button>
              <button onClick={() => reply('other')}>📱 Otra cosa</button>
            </div>
          </>
        ) : answer === 'study' ? (
          <>
            <h2>Bien.</h2>
            {d.activeFocus ? (
              <p>Sigue con tu bloque.</p>
            ) : (
              <p>Pero no hay un bloque corriendo. Ponlo para que cuente y nada te saque.</p>
            )}
            {!d.activeFocus && <button className="btn block" onClick={() => { onGoFocus(); onClose() }}>Ir a Foco</button>}
            <button className="btn ghost block" onClick={onClose}>Cerrar</button>
          </>
        ) : answer === 'rest' ? (
          <>
            <h2>Descansar está bien, con final.</h2>
            <p>¿Cuánto? Pon el temporizador para que el descanso no se convierta en una tarde.</p>
            <div className="seg">
              {[5, 10, 15].map(m => (
                <button key={m} onClick={() => { primeAudio(); setBreakUntil(Date.now() + m * 60_000); onGoFocus(); onClose() }}>{m} min</button>
              ))}
            </div>
            <button className="btn ghost block" onClick={onClose}>Cerrar</button>
          </>
        ) : answer === 'play' && d.bank > 0 ? (
          <>
            <h2>Gracias por la honestidad.</h2>
            <p>Tienes <strong>{d.bank} min</strong> de juego ganados. Pon el temporizador ya, para que la partida tenga un final.</p>
            <button
              className="btn block"
              onClick={async () => {
                primeAudio()
                await startPlay(d.day, Math.min(d.bank, 30))
                onGoFocus()
                onClose()
              }}
            >
              Jugar {Math.min(d.bank, 30)} min con temporizador
            </button>
            <button className="btn ghost block" onClick={twoMin}>Mejor dejo de jugar y empiezo 2 min</button>
          </>
        ) : (
          <>
            <h2>{answer === 'play' ? 'Guarda la partida.' : 'Ok. Vuelve.'}</h2>
            {loading ? (
              <p className="sub">Pensando…</p>
            ) : (
              <p>
                {aiMsg ??
                  (answer === 'play'
                    ? 'No tienes minutos de juego ganados. Guarda, suelta el control y haz solo 2 minutos de lo siguiente. Solo dos.'
                    : 'Suéltalo y haz solo 2 minutos de lo siguiente. Lo difícil es arrancar.')}
              </p>
            )}
            <p className="intention">{nextIntention(d)}</p>
            <button className="btn block" onClick={twoMin}>Empezar 2 minutos</button>
            <button className="btn ghost block" onClick={onClose}>Ahora no</button>
          </>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- vigilante

/**
 * Siempre montado: mantiene los avisos programados en Android, los dispara en la web mientras
 * la app esté abierta y hace la pregunta "¿Qué estás haciendo ahora?" cuando toca.
 */
export default function Watcher({ onGoFocus }: { onGoFocus: () => void }) {
  const now = useNow(15_000)
  const d = useFocusData(now)
  const [asking, setAsking] = useState(false)
  const lastTick = useRef(now)
  const fired = useRef(new Set<number>())

  const list = d ? planAntiNotifications(antiInput(d, now)) : []
  const key = list.map(r => `${r.id}@${r.at.getTime()}`).join(',')

  // Android: reprograma cuando cambia lo que hay que avisar (con una pequeña espera).
  useEffect(() => {
    if (!d) return
    const id = setTimeout(() => applyAntiNotifications(list), 800)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  // Web (y Android con la app abierta): dispara lo que venció desde la última comprobación.
  useEffect(() => {
    if (!d) return
    const since = lastTick.current
    lastTick.current = now
    for (const r of planAntiNotifications(antiInput(d, since))) {
      if (r.at.getTime() > now || fired.current.has(r.id)) continue
      fired.current.add(r.id)
      if (r.kind === 'focus') continue // la pantalla del bloque ya avisa
      if (r.kind !== 'ping') chime()
      notifyNow(r.title, r.body)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now])

  useEffect(() => {
    if (!d || asking) return
    const busy = !!d.activeFocus || !!d.activePlay || d.breakUntil > now
    const s = d.settings
    if (pingDue({ now: new Date(now), todayStr: d.day, lastPingAt: d.lastPingAt, busy, enabled: s.pingEnabled, pingStart: s.pingStart, pingEnd: s.pingEnd, pingEvery: s.pingEvery, rolloverHour: s.rolloverHour }))
      setAsking(true)
  }, [d, now, asking])

  if (!d || !asking) return null
  return <PingPrompt d={d} onClose={() => setAsking(false)} onGoFocus={onGoFocus} />
}

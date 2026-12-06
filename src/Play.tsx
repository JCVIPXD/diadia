import { useEffect, useRef, useState } from 'react'
import { chime, primeAudio } from './alerts'
import { playEndsAt, playMinutes } from './anti'
import { startPlay, stopPlay, type PlaySession } from './db'
import { nextIntention, startTwoMinutes, type FocusData } from './focusState'
import { buzz } from './haptics'
import { formatClock } from './study'

const OPTIONS = [10, 15, 30, 45]

/** Saldo de juego ganado hoy y botón para jugar con temporizador. */
export function PlayCard({ d }: { d: FocusData }) {
  const [choosing, setChoosing] = useState(false)
  const perBlock = Math.round(d.settings.blockMin * d.settings.playRatio)

  async function play(min: number) {
    primeAudio()
    buzz()
    await startPlay(d.day, min)
    setChoosing(false)
  }

  return (
    <section className="card play-card">
      {!choosing ? (
        <button className="play-open" onClick={() => setChoosing(true)}>
          <span className="play-icon" aria-hidden="true">🎮</span>
          <span className="body">
            <span className="title">Voy a jugar</span>
            <span className="sub">
              {d.bank < 0
                ? `Vas ${-d.bank} min en negativo: hoy ya jugaste más de lo ganado.`
                : `Con temporizador. Tienes ${d.bank} min ganados (cada bloque de ${d.settings.blockMin} min da ${perBlock}).`}
            </span>
          </span>
          <span className="chev" aria-hidden="true">›</span>
        </button>
      ) : (
        <div className="stack-s rise">
          <div className="seg">
            {OPTIONS.map(m => (
              <button key={m} className={m > d.bank ? 'over' : ''} onClick={() => play(m)}>{m} min</button>
            ))}
          </div>
          <p className="sub">¿Cuánto? Al terminar suena una alarma.</p>
          {d.bank < OPTIONS[0] && <p className="sub risk">No tienes saldo suficiente: lo que juegues ahora queda en negativo.</p>}
          <button className="link muted" onClick={() => setChoosing(false)}>Mejor no</button>
        </div>
      )}
    </section>
  )
}

/** Pantalla completa mientras juegas: cuenta atrás, y al pasarte, cuenta lo de más. */
export function PlayRunning({ d, p, now }: { d: FocusData; p: PlaySession; now: number }) {
  const end = playEndsAt(p)
  const left = end - now
  const over = left < 0
  const [stopped, setStopped] = useState<{ minutes: number; over: number } | null>(null)
  const lastChime = useRef(0)

  // Suena al terminar y, si sigues, cada 2 minutos.
  useEffect(() => {
    if (!over || stopped) return
    if (now - lastChime.current >= 120_000) {
      lastChime.current = now
      chime()
    }
  }, [over, now, stopped])

  async function stop() {
    const minutes = playMinutes(p, Date.now())
    await stopPlay(p.id, minutes)
    setStopped({ minutes, over: Math.max(0, minutes - p.plannedMin) })
  }

  if (stopped) {
    // (esta vista solo dura hasta que la base de datos marque la sesión como cerrada)
    return null
  }

  return (
    <div className={`focus-run play-run${over ? ' over' : ''}`}>
      <p className="focus-label">{over ? 'Se acabó tu tiempo de juego' : 'Jugando con temporizador'}</p>
      <div className="clock small"><span>{over ? `+${formatClock(-left)}` : formatClock(left)}</span></div>
      {over ? (
        <p className="center">
          <strong>Guarda y apaga.</strong> Cada minuto de más se descuenta de tu saldo.
          {d.daysLeft !== null && d.daysLeft >= 0 && ` Faltan ${d.daysLeft} días.`}
        </p>
      ) : (
        <p className="center sub">Cuando suene, guarda y vuelve. Te aviso 5 minutos antes.</p>
      )}
      <p className="sub center">Lo siguiente al volver:</p>
      <p className="intention">{nextIntention(d)}</p>
      <button className="btn block big-btn" onClick={stop}>Ya dejé de jugar</button>
      <button
        className="btn ghost block"
        onClick={async () => {
          await stop()
          await startTwoMinutes(d)
        }}
      >
        Dejé de jugar: empiezo 2 min de estudio
      </button>
    </div>
  )
}

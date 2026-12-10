import { useEffect, useRef, useState, type FormEvent } from 'react'
import { chime, keepAwake, notifyNow, primeAudio } from './alerts'
import { addFocusNote, addTask, bumpFocus, cancelFocus, extendFocus, finishFocus, type FocusResult, type FocusSession } from './db'
import { buzz } from './haptics'
import { setBreakUntil, useFocusData, useNow } from './focusState'
import { PlayRunning } from './Play'
import { formatClock, formatMinutes, remainingMs, sessionMinutes } from './study'

// La sesión en curso a pantalla completa: un bloque de foco (de cualquier tarea) o el ocio con temporizador.
// Mientras dura no hay pestañas ni nada más.

const STARTER_MIN = 2

// ---------------------------------------------------------------- en curso

function Running({ s, now, onEndEarly }: { s: FocusSession; now: number; onEndEarly: () => void }) {
  const left = remainingMs(s, now)
  const total = s.plannedMin * 60_000
  const [back, setBack] = useState(false) // acaba de volver tras salir de la app
  const [capture, setCapture] = useState<string | null>(null) // texto de la distracción, null = cerrado
  const [confirmEnd, setConfirmEnd] = useState(false)

  // Salir de la app durante el bloque cuenta, y al volver se recuerda qué estabas haciendo.
  useEffect(() => {
    const onVis = () => {
      if (remainingMs(s, Date.now()) <= 0) return
      if (document.hidden) bumpFocus(s.id, 'leaves')
      else setBack(true)
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [s])

  useEffect(() => keepAwake(() => true), [])

  async function saveCapture(e: FormEvent) {
    e.preventDefault()
    const t = capture?.trim()
    if (t) await Promise.all([addTask({ title: t, date: s.date }), addFocusNote(s.id, t)])
    setCapture(null)
  }

  const r = 120
  const c = 2 * Math.PI * r
  const starter = s.plannedMin <= STARTER_MIN

  return (
    <div className="focus-run">
      {back && (
        <div className="banner rise" role="status">
          Volviste. Sigue con: <strong>{s.intention}</strong>{' '}
          <button className="link inline" onClick={() => setBack(false)}>Ok</button>
        </div>
      )}

      <p className="focus-label">{starter ? 'Solo 2 minutos. Nada más.' : 'Bloque de foco'}</p>

      <div className="clock" role="timer" aria-live="off">
        <svg viewBox="0 0 260 260">
          <circle className="track" cx="130" cy="130" r={r} />
          <circle className="fill" cx="130" cy="130" r={r} strokeDasharray={c} strokeDashoffset={c * (1 - left / total)} />
        </svg>
        <span>{formatClock(left)}</span>
      </div>

      <p className="intention">{s.intention}</p>

      {(s.leaves > 0 || s.distractions > 0) && (
        <p className="sub center">
          {s.leaves > 0 && `Saliste de la app ${s.leaves} ${s.leaves === 1 ? 'vez' : 'veces'}`}
          {s.leaves > 0 && s.distractions > 0 && ' · '}
          {s.distractions > 0 && `${s.distractions} ${s.distractions === 1 ? 'distracción anotada' : 'distracciones anotadas'}`}
        </p>
      )}

      {capture === null ? (
        <button
          className="btn ghost block"
          onClick={() => {
            bumpFocus(s.id, 'distractions')
            setCapture('')
          }}
        >
          Me distraje / se me ocurrió algo
        </button>
      ) : (
        <form className="card capture rise" onSubmit={saveCapture}>
          <p className="sub">Anótalo y suéltalo: quedará en tus tareas de hoy para después.</p>
          <div className="add">
            <input
              type="text"
              autoFocus
              value={capture}
              onChange={e => setCapture(e.target.value)}
              placeholder="Ej: responder a Juan, buscar ese video"
              aria-label="Distracción para después"
            />
            <button className="btn" type="submit">{capture.trim() ? 'Anotar' : 'Volver'}</button>
          </div>
        </form>
      )}

      <div className="focus-foot">
        {confirmEnd ? (
          <>
            <span className="sub">¿Seguro? Te quedan {Math.ceil(left / 60_000)} min.</span>
            <button className="link inline" onClick={() => setConfirmEnd(false)}>Sigo</button>
            <button className="link inline muted" onClick={onEndEarly}>Terminar ya</button>
          </>
        ) : (
          <button className="link inline muted" onClick={() => setConfirmEnd(true)}>Terminar antes</button>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- terminado

function Finished({ s, early, now, blockMin, onDone }: { s: FocusSession; early: boolean; now: number; blockMin: number; onDone: (breakAfter: boolean) => void }) {
  const minutes = early ? sessionMinutes(s, now) : s.plannedMin
  const starter = !early && s.plannedMin <= STARTER_MIN

  async function answer(result: FocusResult) {
    buzz()
    await finishFocus(s.id, minutes, result)
    onDone(!early && s.plannedMin > STARTER_MIN) // tras un bloque completo toca descanso
  }

  if (starter) {
    return (
      <div className="focus-done rise">
        <h2>Ya empezaste.</h2>
        <p>Lo más difícil era arrancar y ya lo hiciste. ¿Sigues {blockMin} minutos más con lo mismo?</p>
        <p className="intention">{s.intention}</p>
        <button
          className="btn block"
          onClick={() => {
            primeAudio()
            const plannedMin = Math.ceil((now - s.startedAt) / 60_000) + blockMin
            extendFocus(s.id, plannedMin)
          }}
        >
          Sí, sigo {blockMin} min
        </button>
        <button className="btn ghost block" onClick={() => answer('half')}>Lo dejo aquí por ahora</button>
      </div>
    )
  }

  return (
    <div className="focus-done rise">
      <h2>{early ? 'Bloque cortado' : '¡Bloque terminado!'}</h2>
      <p>
        {formatMinutes(minutes)} de foco. Te habías propuesto:
      </p>
      <p className="intention">{s.intention}</p>
      <p><strong>¿Lo cumpliste?</strong></p>
      <div className="seg">
        <button onClick={() => answer('done')}>Sí</button>
        <button onClick={() => answer('half')}>A medias</button>
        <button onClick={() => answer('no')}>No</button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- descanso

export function Break({ until, now, onEnd }: { until: number; now: number; onEnd: () => void }) {
  const left = Math.max(0, until - now) // el aviso al terminar lo da el vigilante (Watcher)

  return (
    <div className="focus-done rise">
      <p className="focus-label">Descanso</p>
      <div className="clock small"><span>{formatClock(left)}</span></div>
      {left > 0 ? (
        <p className="center">Levántate, toma agua, mira lejos. <strong>Nada de redes:</strong> te atrapan más de 5 minutos.</p>
      ) : (
        <p className="center"><strong>Se acabó el descanso.</strong> Lo siguiente es lo que más cuesta empezar: empiézalo ya.</p>
      )}
      <button className="btn block" onClick={onEnd}>{left > 0 ? 'Saltar descanso' : 'Volver a lo mío'}</button>
    </div>
  )
}

// ---------------------------------------------------------------- pantalla

/** Pantalla completa de la sesión en curso. Solo se monta si hay un bloque abierto o ocio en marcha. */
export default function Session() {
  const now = useNow()
  const d = useFocusData(now)
  const [early, setEarly] = useState<string | null>(null) // id del bloque cortado antes de tiempo
  const firedFor = useRef<string | null>(null)

  const active = d?.activeFocus
  const playing = d?.activePlay
  const timeUp = !!active && remainingMs(active, now) <= 0
  const running = !!active && !timeUp && early !== active.id

  // Sonido y aviso al acabarse el tiempo (una vez por bloque y duración).
  useEffect(() => {
    if (!active || !timeUp) return
    const key = `${active.id}_${active.plannedMin}`
    if (firedFor.current === key) return
    firedFor.current = key
    // Si ya había terminado hace rato (se reabrió la app), no suena.
    if (now - (active.startedAt + active.plannedMin * 60_000) < 60_000) {
      chime()
      notifyNow('Tiempo terminado', active.intention)
    }
  }, [active, timeUp, now])

  // El tiempo restante en el título de la pestaña (útil en la laptop).
  useEffect(() => {
    const base = 'diadia'
    if (running && active) document.title = `${formatClock(remainingMs(active, now))} · ${active.intention}`
    else if (playing) {
      const leftMs = playing.startedAt + playing.plannedMin * 60_000 - now
      document.title = leftMs >= 0 ? `🎮 ${formatClock(leftMs)} de ocio` : `🎮 +${formatClock(-leftMs)} de más`
    } else document.title = base
    return () => {
      document.title = base
    }
  }, [running, active, playing, now])

  if (!d) return null

  function endBlock(breakAfter: boolean) {
    setEarly(null)
    if (breakAfter) setBreakUntil(Date.now() + d!.settings.breakMin * 60_000)
  }

  if (active) {
    return (
      <div className="focus">
        {running ? (
          <Running s={active} now={now} onEndEarly={() => setEarly(active.id)} />
        ) : (
          <Finished s={active} early={early === active.id} now={now} blockMin={d.settings.blockMin} onDone={endBlock} />
        )}
        {running && (
          <button className="link muted center-link" onClick={() => cancelFocus(active.id)}>
            Descartar (lo empecé sin querer)
          </button>
        )}
      </div>
    )
  }
  if (playing) return <div className="focus"><PlayRunning d={d} p={playing} now={now} /></div>
  return null
}

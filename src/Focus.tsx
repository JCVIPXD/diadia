import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type RefObject } from 'react'
import { askNotificationPermission, chime, keepAwake, notifyNow, primeAudio } from './alerts'
import Check from './Check'
import {
  addFocusNote, addPrep, addPrepMany, addTask, bumpFocus, cancelFocus, dropPrep, extendFocus, finishFocus, startFocus, togglePrep,
  type FocusResult, type FocusSession, type PrepItem,
} from './db'
import { buzz } from './haptics'
import { parseDate } from './habits'
import FocusSettings from './FocusSettings'
import { setBreakUntil, useFocusData, useNow } from './focusState'
import Patterns from './Patterns'
import { PlanCard, Rescue } from './Plan'
import { PlayCard, PlayRunning } from './Play'
import { updateSettings, useSettings } from './settings'
import { formatClock, formatMinutes, remainingMs, sessionMinutes, studyStreak, THESIS_PREP } from './study'

const STARTER_MIN = 2
const dateFormat = new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long' })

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
    if (t) await Promise.all([addTask(t, s.date), addFocusNote(s.id, t)])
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
          <p className="sub">Anótalo y suéltalo: quedará en tu itinerario de hoy para después del bloque.</p>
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
        {formatMinutes(minutes)} de estudio. Te habías propuesto:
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

function Break({ until, now, onEnd }: { until: number; now: number; onEnd: () => void }) {
  const left = Math.max(0, until - now) // el aviso al terminar lo da el vigilante (Watcher)

  return (
    <div className="focus-done rise">
      <p className="focus-label">Descanso</p>
      <div className="clock small"><span>{formatClock(left)}</span></div>
      {left > 0 ? (
        <p className="center">Levántate, toma agua, mira lejos. <strong>Nada de redes:</strong> te atrapan más de 5 minutos.</p>
      ) : (
        <p className="center"><strong>Se acabó el descanso.</strong> El siguiente bloque es el que más cuesta empezar: empiézalo ya.</p>
      )}
      <button className="btn block" onClick={onEnd}>{left > 0 ? 'Saltar descanso' : 'Al siguiente bloque'}</button>
    </div>
  )
}

// ---------------------------------------------------------------- inicio de bloque

function Starter({ day, intention, setIntention, prepId, setPrepId, inputRef }: {
  day: string
  intention: string
  setIntention: (v: string) => void
  prepId?: string
  setPrepId: (v?: string) => void
  inputRef: RefObject<HTMLTextAreaElement | null>
}) {
  const settings = useSettings()
  const [minutes, setMinutes] = useState(settings.blockMin)
  const options = [15, 25, 50, 90]

  async function start(plannedMin: number, text: string) {
    primeAudio()
    askNotificationPermission().catch(() => {})
    const t = text.trim()
    await startFocus({ date: day, intention: t, plannedMin, prepId })
    buzz()
    setIntention('')
    setPrepId(undefined)
  }

  return (
    <section className="card starter">
      <label htmlFor="intention" className="starter-q">¿Qué vas a hacer en este bloque?</label>
      <textarea
        id="intention"
        ref={inputRef}
        rows={2}
        value={intention}
        onChange={e => {
          setIntention(e.target.value)
          if (!e.target.value) setPrepId(undefined)
        }}
        placeholder="Algo concreto y visible. Ej: resumir el capítulo 3 en 5 viñetas"
      />
      <div className="seg" role="group" aria-label="Duración">
        {options.map(m => (
          <button
            key={m}
            type="button"
            aria-pressed={minutes === m}
            onClick={() => {
              setMinutes(m)
              updateSettings({ blockMin: m })
            }}
          >
            {m} min
          </button>
        ))}
      </div>
      <button className="btn block big-btn" disabled={!intention.trim()} onClick={() => start(minutes, intention)}>
        Empezar bloque de {minutes} min
      </button>
      <button
        className="link center-link"
        onClick={() => start(STARTER_MIN, intention.trim() || 'Abrir el material y hacer solo lo primero')}
      >
        ¿No tienes ganas? Empieza solo 2 minutos →
      </button>
    </section>
  )
}

// ---------------------------------------------------------------- lista de preparación

function PrepList({ items, onStudy }: { items: PrepItem[]; onStudy: (p: PrepItem) => void }) {
  const [title, setTitle] = useState('')
  const done = items.filter(p => p.doneAt).length

  async function add(e: FormEvent) {
    e.preventDefault()
    const t = title.trim()
    if (!t) return
    await addPrep(t)
    setTitle('')
  }

  return (
    <section className="tasks">
      <p className="sub">Divide la sustentación en temas; cada bloque de estudio ataca uno. Toca "Estudiar" y se carga en el bloque.</p>
      {items.length > 0 && <p className="prep-count">{done} de {items.length} temas listos</p>}
      {items.length > 0 && (
        <div className="meter prep-meter" role="progressbar" aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={done}>
          <i style={{ width: `${(done / items.length) * 100}%` }} />
        </div>
      )}
      {items.length === 0 && (
        <div className="carry">
          <button className="btn" onClick={() => addPrepMany(THESIS_PREP)}>Usar la lista sugerida</button>
        </div>
      )}
      <ul className="list">
        {items.map(p => (
          <li className={`task${p.doneAt ? ' is-done' : ''}`} key={p.id}>
            <button
              className={`check small${p.doneAt ? ' full' : ''}`}
              aria-pressed={!!p.doneAt}
              aria-label={`${p.doneAt ? 'Deshacer' : 'Listo'}: ${p.title}`}
              onClick={() => {
                if (!p.doneAt) buzz()
                togglePrep(p.id, !p.doneAt)
              }}
            >
              <Check />
            </button>
            <span className="task-title">{p.title}</span>
            {!p.doneAt && <button className="link inline" onClick={() => onStudy(p)}>Estudiar</button>}
            <button className="x" aria-label={`Quitar: ${p.title}`} onClick={() => dropPrep(p.id)}>×</button>
          </li>
        ))}
      </ul>
      <form className="add" onSubmit={add}>
        <input type="text" value={title} onChange={e => setTitle(e.target.value)} placeholder="Añadir tema" aria-label="Nuevo tema" />
        <button className="btn" type="submit" disabled={!title.trim()}>Añadir</button>
      </form>
    </section>
  )
}

// ---------------------------------------------------------------- pantalla

type View = 'home' | 'settings' | 'prep' | 'patterns'
const VIEW_TITLE: Record<Exclude<View, 'home'>, string> = { settings: 'Ajustes', prep: 'Temario', patterns: 'Tus horas de riesgo' }

const RESULT_LABEL: Record<FocusResult, string> = { done: 'cumplido', half: 'a medias', no: 'no cumplido' }

export default function Focus() {
  const now = useNow()
  const d = useFocusData(now)
  const [early, setEarly] = useState<string | null>(null) // id del bloque cortado antes de tiempo
  const [intention, setIntention] = useState('')
  const [prepId, setPrepId] = useState<string>()
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const [view, setView] = useState<View>('home')
  // Cada subpantalla empieza arriba, no donde estaba el scroll de la principal.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [view])
  const firedFor = useRef<string | null>(null)

  const active = d?.activeFocus
  const playing = d?.activePlay
  const breakUntil = d?.breakUntil ?? 0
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
      notifyNow('Bloque terminado', active.intention)
    }
  }, [active, timeUp, now])

  // Con un bloque o un juego en marcha se ocultan las pestañas: solo existe eso.
  const fullScreen = running || !!playing
  useEffect(() => {
    document.body.classList.toggle('focusing', fullScreen)
    return () => document.body.classList.remove('focusing')
  }, [fullScreen])

  // El tiempo restante en el título de la pestaña (útil en la laptop).
  useEffect(() => {
    const base = 'diadia'
    if (running && active) document.title = `${formatClock(remainingMs(active, now))} · ${active.intention}`
    else if (playing) {
      const leftMs = playing.startedAt + playing.plannedMin * 60_000 - now
      document.title = leftMs >= 0 ? `🎮 ${formatClock(leftMs)} de juego` : `🎮 +${formatClock(-leftMs)} de más`
    } else if (breakUntil > now) document.title = `${formatClock(breakUntil - now)} · Descanso`
    else document.title = base
    return () => {
      document.title = base
    }
  }, [running, active, playing, now, breakUntil])

  if (!d) return null

  const { day, settings, todayMin } = d
  const goal = settings.studyGoalMin
  const streak = studyStreak(d.byDay, day)
  const todays = d.sessions.filter(s => s.date === day && s.endedAt)
  const left = d.daysLeft

  function endBlock(breakAfter: boolean) {
    setEarly(null)
    if (breakAfter) setBreakUntil(Date.now() + settings.breakMin * 60_000)
  }

  // ---- bloque en curso o recién terminado: pantalla completa, sin nada más
  if (active) {
    return (
      <div className="focus">
        {running ? (
          <Running s={active} now={now} onEndEarly={() => setEarly(active.id)} />
        ) : (
          <Finished s={active} early={early === active.id} now={now} blockMin={settings.blockMin} onDone={endBlock} />
        )}
        {running && (
          <button className="link muted center-link" onClick={() => cancelFocus(active.id)}>
            Descartar este bloque (empecé sin querer)
          </button>
        )}
      </div>
    )
  }

  // ---- jugando con temporizador: también pantalla completa
  if (playing) return <div className="focus"><PlayRunning d={d} p={playing} now={now} /></div>

  // ---- subpantallas: temario, horas de riesgo y ajustes, fuera de la vista principal
  if (view !== 'home') {
    return (
      <div className="focus">
        <header className="subhead">
          <button className="back" onClick={() => setView('home')} aria-label="Volver a Foco">‹</button>
          <h1>{VIEW_TITLE[view]}</h1>
        </header>
        {view === 'settings' && <FocusSettings />}
        {view === 'prep' && (
          <PrepList
            items={d.prep}
            onStudy={p => {
              setIntention(p.title)
              setPrepId(p.id)
              setView('home')
              setTimeout(() => inputRef.current?.focus(), 300)
            }}
          />
        )}
        {view === 'patterns' && <Patterns d={d} />}
      </div>
    )
  }

  const prepDone = d.prep.filter(p => p.doneAt).length

  return (
    <div className="focus">
      <header className="head">
        <div>
          <h1>Foco</h1>
          <p className="date">{dateFormat.format(parseDate(day))}</p>
        </div>
        <button className="icon-btn" aria-label="Ajustes" onClick={() => setView('settings')}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
          </svg>
        </button>
      </header>

      {/* Resumen de un vistazo: cuánto falta, cuánto llevas hoy, cuánto juego te queda. */}
      <div className="stats">
        <div className={`stat${left !== null && left <= 3 ? ' urgent' : ''}`}>
          {left === null ? (
            <label className="stat-set">
              <strong>+</strong>
              <small>Fijar fecha de {settings.goalTitle.toLowerCase()}</small>
              <input type="date" min={day} aria-label={`Fecha de tu ${settings.goalTitle.toLowerCase()}`} onChange={e => e.target.value && updateSettings({ goalDate: e.target.value })} />
            </label>
          ) : (
            <>
              <strong>{left > 0 ? left : left === 0 ? '¡Hoy!' : '✓'}</strong>
              <small>{left > 1 ? 'días para la' : left === 1 ? 'día para la' : left === 0 ? 'es la' : 'ya pasó la'} {settings.goalTitle.toLowerCase()}</small>
            </>
          )}
        </div>
        <div className="stat">
          <strong>{formatMinutes(todayMin)}</strong>
          <small>estudiado hoy, de {formatMinutes(goal)}</small>
          <div className="meter" role="progressbar" aria-label="Meta de hoy" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={todayMin}>
            <i style={{ width: `${Math.min(100, (todayMin / goal) * 100)}%` }} />
          </div>
        </div>
        <div className={`stat${d.bank < 0 ? ' neg' : ''}`}>
          <strong>{d.bank} min</strong>
          <small>de juego ganado</small>
        </div>
      </div>

      {breakUntil > 0 ? (
        <Break until={breakUntil} now={now} onEnd={() => setBreakUntil(0)} />
      ) : (
        <Starter day={day} intention={intention} setIntention={setIntention} prepId={prepId} setPrepId={setPrepId} inputRef={inputRef} />
      )}

      <PlanCard d={d} now={now} />

      {todays.length > 0 && (
        <section className="tasks">
          <h2>Hecho hoy{streak > 1 && <span className="count"> · racha de {streak} días</span>}</h2>
          <div className="card today-study">
            <p className="sub">
              {todayMin >= goal
                ? 'Meta del día cumplida. Lo que sumes ahora es extra; descansar también es parte del plan.'
                : `Te faltan ${formatMinutes(goal - todayMin)}: unos ${Math.ceil((goal - todayMin) / settings.blockMin)} bloques de ${settings.blockMin} min.`}
            </p>
            <ul className="blocks">
              {todays.map((s, i) => (
                <li key={s.id} style={{ '--i': i } as CSSProperties}>
                  <span className={`dot ${s.result ?? ''}`} aria-hidden="true" />
                  <span className="b-title">{s.intention}</span>
                  <span className="sub">
                    {s.minutes} min{s.result ? ` · ${RESULT_LABEL[s.result]}` : ''}
                    {s.leaves > 0 ? ` · salidas ${s.leaves}` : ''}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <section className="tasks">
        <h2>Descanso y tropiezos</h2>
        <div className="stack-s">
          <PlayCard d={d} />
          <Rescue d={d} />
        </div>
      </section>

      <section className="tasks">
        <h2>Más</h2>
        <nav className="menu" aria-label="Más herramientas">
          <button onClick={() => setView('prep')}>
            <span>Temario de la {settings.goalTitle.toLowerCase()}</span>
            <small>{d.prep.length ? `${prepDone}/${d.prep.length}` : 'vacío'}</small>
          </button>
          <button onClick={() => setView('patterns')}>
            <span>Tus horas de riesgo</span>
            <small>análisis</small>
          </button>
          <button onClick={() => setView('settings')}>
            <span>Ajustes</span>
            <small>meta, avisos, IA</small>
          </button>
        </nav>
      </section>
    </div>
  )
}
import { useState } from 'react'
import { askNotificationPermission, primeAudio } from './alerts'
import { byAgenda, daysLeftText, minutesLate, nextTask, taskStatus } from './anti'
import { areaOf } from './areas'
import { addTask, dropTask, moveTask, type Task } from './db'
import { setBreakUntil, startTask, useBreakUntil, useFocusData, useNow, type FocusData } from './focusState'
import { aiEnabled } from './gemini'
import { buzz } from './haptics'
import { addDays, parseDate } from './habits'
import { HabitsDay } from './HabitsDay'
import { Organize, Rescue, Skip } from './Organize'
import { PlayCard } from './Play'
import { Break } from './Session'
import { useSettings } from './settings'
import { formatMinutes } from './study'
import { QuickAdd, TaskEditor, TaskRow } from './TaskList'
import { DURATIONS } from './taskUtils'

const dateFormat = new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long' })

/** Hasta cuántos días atrás se pueden corregir los hábitos. */
const MAX_BACK = 30
const SOFT_TASK_LIMIT = 8

export function GearButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="icon-btn" aria-label="Ajustes" onClick={onClick}>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
      </svg>
    </button>
  )
}

const closest = (m: number) => DURATIONS.reduce((best, x) => (Math.abs(x - m) < Math.abs(best - m) ? x : best), 25)

// ---------------------------------------------------------------- "Ahora"

/** Lo que toca ahora, con un botón para empezarlo con temporizador. */
function NowCard({ d, next, now }: { d: FocusData; next: Task; now: number }) {
  const [minutes, setMinutes] = useState(() => closest(next.minutes ?? d.settings.blockMin))
  const [skipping, setSkipping] = useState(false)
  const [other, setOther] = useState(false)
  const late = minutesLate(next, new Date(now), d.settings.rolloverHour)
  const area = areaOf(next.area)

  if (other) return <FreeStart d={d} onCancel={() => setOther(false)} />

  async function start(min: number) {
    askNotificationPermission().catch(() => {})
    buzz()
    await startTask(d, next, min)
  }

  return (
    <section className={`card now${late >= 0 ? ' due' : ''}`}>
      <p className="now-label">
        {late >= 0 ? (late < 2 ? 'Toca ahora' : `Toca desde las ${next.time} · ${formatMinutes(late)} tarde`) : next.time ? `Lo siguiente · ${next.time}` : 'Lo siguiente'}
      </p>
      <p className="now-title">{area && <span aria-hidden="true">{area.icon} </span>}{next.title}</p>
      {skipping ? (
        <Skip d={d} t={next} onDone={() => setSkipping(false)} />
      ) : (
        <>
          <div className="seg" role="group" aria-label="Duración">
            {[15, 25, 45, 60].map(m => (
              <button key={m} type="button" aria-pressed={minutes === m} onClick={() => setMinutes(m)}>{m} min</button>
            ))}
          </div>
          <button className="btn block big-btn" onClick={() => start(minutes)}>Empezar · {minutes} min</button>
          <div className="now-links">
            <button className="link inline" onClick={() => start(2)}>Sin ganas: solo 2 min</button>
            <button className="link inline muted" onClick={() => setSkipping(true)}>Saltar</button>
            <button className="link inline muted" onClick={() => setOther(true)}>Otra cosa</button>
          </div>
        </>
      )}
    </section>
  )
}

/** Empezar algo que no está en la lista: queda anotado como tarea de hoy. */
function FreeStart({ d, onCancel }: { d: FocusData; onCancel?: () => void }) {
  const [title, setTitle] = useState('')
  const [minutes, setMinutes] = useState(() => closest(d.settings.blockMin))

  async function start(min: number, text: string) {
    primeAudio()
    askNotificationPermission().catch(() => {})
    const id = await addTask({ title: text, date: d.day, minutes: min > 2 ? min : undefined })
    buzz()
    await startTask(d, { id, title: text, date: d.day, createdAt: 0, updatedAt: 0 }, min)
  }

  return (
    <section className="card starter">
      <label htmlFor="free" className="starter-q">¿Qué vas a hacer ahora?</label>
      <textarea id="free" rows={2} value={title} onChange={e => setTitle(e.target.value)} placeholder="Algo concreto. Ej: lavar los platos, redactar la introducción del informe" />
      <div className="seg" role="group" aria-label="Duración">
        {[15, 25, 45, 60].map(m => (
          <button key={m} type="button" aria-pressed={minutes === m} onClick={() => setMinutes(m)}>{m} min</button>
        ))}
      </div>
      <button className="btn block big-btn" disabled={!title.trim()} onClick={() => start(minutes, title.trim())}>Empezar · {minutes} min</button>
      <div className="now-links">
        {title.trim() && <button className="link inline" onClick={() => start(2, title.trim())}>Sin ganas: solo 2 min</button>}
        {onCancel && <button className="link inline muted" onClick={onCancel}>Volver</button>}
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- tareas de antes

function Leftovers({ tasks, day }: { tasks: Task[]; day: string }) {
  if (!tasks.length) return null
  return (
    <div className="carry rise">
      <h2>Sin terminar de días anteriores</h2>
      <p className="sub">Decide con calma: pásala a hoy, déjala sin fecha o suéltala.</p>
      <ul className="list">
        {tasks.map(t => (
          <li className="task" key={t.id}>
            <span className="task-title">{t.title}</span>
            <button className="link inline" onClick={() => moveTask(t.id, day)}>A hoy</button>
            <button className="link inline muted" onClick={() => moveTask(t.id, undefined)}>Sin fecha</button>
            <button className="link inline muted" onClick={() => dropTask(t.id)}>Soltar</button>
          </li>
        ))}
      </ul>
    </div>
  )
}

// ---------------------------------------------------------------- pantalla

export default function Day({ onSettings, onNewHabit }: { onSettings: () => void; onNewHabit: () => void }) {
  const breakEnd = useBreakUntil()
  const now = useNow(breakEnd > 0 ? 1000 : 15_000) // cada segundo solo durante un descanso
  const d = useFocusData(now)
  const settings = useSettings()
  const [offset, setOffset] = useState(0) // 0 = hoy, -1 = ayer… (solo para corregir hábitos)
  const [editing, setEditing] = useState<Task | null>(null)
  const [organizing, setOrganizing] = useState(false)
  const [showDone, setShowDone] = useState(false)

  if (!d) return null
  const { day } = d
  const shown = addDays(day, offset)
  const isToday = offset === 0

  const todays = d.tasks.filter(t => t.date === day).sort(byAgenda)
  const open = todays.filter(t => taskStatus(t) !== 'done')
  const done = todays.filter(t => taskStatus(t) === 'done')
  const leftovers = d.tasks.filter(t => t.date && t.date < day && taskStatus(t) === 'pending')
  const next = nextTask(d.tasks, day)
  const goal = settings.studyGoalMin
  const countdown = daysLeftText(d.daysLeft, settings.goalTitle)
  const onStart = d.activeFocus || d.activePlay ? undefined : (t: Task) => { buzz(); startTask(d, t) }

  return (
    <div className="day">
      <header className="head">
        <div>
          <div className="daynav">
            <button aria-label="Día anterior" disabled={offset <= -MAX_BACK} onClick={() => setOffset(o => o - 1)}>‹</button>
            <h1>{offset === 0 ? 'Hoy' : offset === -1 ? 'Ayer' : `Hace ${-offset} días`}</h1>
            <button aria-label="Día siguiente" disabled={isToday} onClick={() => setOffset(o => o + 1)}>›</button>
          </div>
          <p className="date">{dateFormat.format(parseDate(shown))}</p>
        </div>
        <GearButton onClick={onSettings} />
      </header>

      {!isToday ? (
        <>
          <p className="banner">
            Estás corrigiendo los hábitos de un día anterior; lo que marques cuenta para tu racha.{' '}
            <button className="link inline" onClick={() => setOffset(0)}>Volver a hoy</button>
          </p>
          <HabitsDay day={shown} todayStr={day} onAdd={onNewHabit} />
        </>
      ) : (
        <>
          {/* Resumen de un vistazo */}
          <div className="stats">
            <div className="stat">
              <strong>{done.length}/{todays.length}</strong>
              <small>tareas hechas</small>
              <div className="meter" aria-hidden="true"><i style={{ width: `${todays.length ? (done.length / todays.length) * 100 : 0}%` }} /></div>
            </div>
            <div className="stat">
              <strong>{formatMinutes(d.todayMin)}</strong>
              <small>de foco, meta {formatMinutes(goal)}</small>
              <div className="meter" aria-hidden="true"><i style={{ width: `${Math.min(100, (d.todayMin / goal) * 100)}%` }} /></div>
            </div>
            <div className={`stat${d.bank < 0 ? ' neg' : ''}`}>
              <strong>{d.bank} min</strong>
              <small>de ocio ganado</small>
            </div>
          </div>
          {countdown && <p className="countdown-line">📅 {countdown}</p>}

          {d.breakUntil > 0 ? (
            <Break until={d.breakUntil} now={now} onEnd={() => setBreakUntil(0)} />
          ) : next ? (
            <NowCard key={next.id} d={d} next={next} now={now} />
          ) : (
            <FreeStart d={d} />
          )}

          <section className="tasks">
            <div className="section-head">
              <h2>
                Tareas de hoy
                {todays.length > 0 && <span className="count"> · {done.length}/{todays.length}</span>}
              </h2>
              {aiEnabled() && !organizing && (
                <button className="link inline" onClick={() => setOrganizing(true)}>✨ Organizar mi día</button>
              )}
            </div>

            {organizing && <Organize d={d} onClose={() => setOrganizing(false)} />}
            <Leftovers tasks={leftovers} day={day} />

            {open.length > 0 && (
              <ul className="list">
                {open.map((t, i) => (
                  <TaskRow key={t.id} task={t} now={now} today={day} isNext={t.id === next?.id} onEdit={setEditing} onStart={onStart} index={i} />
                ))}
              </ul>
            )}
            {todays.length === 0 && (
              <p className="sub empty-line">
                Nada anotado para hoy. Escribe lo que tienes que hacer: casa, trabajo, estudio, trámites…
                {!aiEnabled() && ' Con una clave de Gemini (Ajustes) la IA te arma el horario.'}
              </p>
            )}
            <QuickAdd date={day} placeholder="Añadir tarea para hoy…" />
            {open.length >= SOFT_TASK_LIMIT && <p className="sub risk">Ya tienes {open.length} pendientes hoy. Elige lo esencial y pasa el resto a otro día.</p>}

            {done.length > 0 && (
              <>
                <button className="link inline muted done-toggle" onClick={() => setShowDone(v => !v)}>
                  {showDone ? 'Ocultar hechas' : `Ver hechas (${done.length})`}
                </button>
                {showDone && (
                  <ul className="list">
                    {done.map(t => <TaskRow key={t.id} task={t} now={now} today={day} onEdit={setEditing} />)}
                  </ul>
                )}
              </>
            )}
          </section>

          <section className="tasks">
            <h2>Hábitos</h2>
            <HabitsDay day={day} todayStr={day} onAdd={onNewHabit} />
          </section>

          <section className="tasks">
            <h2>Ocio y tropiezos</h2>
            <div className="stack-s">
              <PlayCard d={d} />
              <Rescue d={d} />
            </div>
          </section>
        </>
      )}

      {editing && <TaskEditor key={editing.id} task={editing} today={day} onClose={() => setEditing(null)} />}
    </div>
  )
}

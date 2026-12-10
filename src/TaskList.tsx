import { useState, type CSSProperties, type FormEvent } from 'react'
import { minutesLate, taskStatus } from './anti'
import { AREAS, areaOf } from './areas'
import Check from './Check'
import { addTask, dropTask, toggleTask, unskipTask, updateTask, type Task } from './db'
import { buzz } from './haptics'
import { addDays } from './habits'
import { dateLabel, DURATIONS, nextQuarter } from './taskUtils'
import { useSettings } from './settings'
import { formatMinutes } from './study'

// Piezas de tareas que usan Hoy y Agenda: la fila, el alta rápida y el editor.

// ---------------------------------------------------------------- fila

export function TaskRow({ task, now, isNext, onEdit, onStart, showDate, today, index = 0 }: {
  task: Task
  now: number
  isNext?: boolean
  onEdit: (t: Task) => void
  onStart?: (t: Task) => void // solo en Hoy, para las pendientes
  showDate?: boolean
  today: string
  index?: number
}) {
  const { rolloverHour } = useSettings()
  const st = taskStatus(task)
  const area = areaOf(task.area)
  const late = st === 'pending' && task.date === today ? minutesLate(task, new Date(now), rolloverHour) : -Infinity
  const due = isNext && late >= 0

  const meta = [
    showDate && dateLabel(task.date, today),
    task.time,
    area && `${area.icon} ${area.label}`,
    task.minutes && formatMinutes(task.minutes),
  ].filter(Boolean)

  return (
    <li className={`task-row ${st}${isNext ? ' next' : ''}${due ? ' due' : ''}`} style={{ '--i': index } as CSSProperties}>
      <button
        className={`check small${st === 'done' ? ' full' : ''}`}
        aria-pressed={st === 'done'}
        aria-label={`${st === 'done' ? 'Deshacer' : 'Hecha'}: ${task.title}`}
        onClick={() => {
          if (st !== 'done') buzz()
          toggleTask(task.id, st !== 'done')
        }}
      >
        <Check />
      </button>
      <button className="task-body" onClick={() => onEdit(task)} aria-label={`Editar: ${task.title}`}>
        <span className="title">{task.title}</span>
        {(meta.length > 0 || st === 'skipped' || due) && (
          <span className="sub">
            {meta.join(' · ')}
            {st === 'skipped' && `${meta.length ? ' · ' : ''}saltada${task.skipReason ? `: "${task.skipReason}"` : ''}`}
            {due && <span className="risk"> · {late < 2 ? 'toca ahora' : `${formatMinutes(late)} tarde`}</span>}
          </span>
        )}
      </button>
      {onStart && st === 'pending' && (
        <button className="start-btn" aria-label={`Empezar con temporizador: ${task.title}`} onClick={() => onStart(task)}>
          ▶
        </button>
      )}
    </li>
  )
}

// ---------------------------------------------------------------- alta rápida

/** Campo para añadir una tarea, con área y hora opcionales. `date` undefined = sin fecha. */
export function QuickAdd({ date, placeholder = 'Añadir tarea…' }: { date?: string; placeholder?: string }) {
  const [title, setTitle] = useState('')
  const [area, setArea] = useState<string>()
  const [time, setTime] = useState<string>()
  const [open, setOpen] = useState(false) // opciones visibles

  async function add(e: FormEvent) {
    e.preventDefault()
    const t = title.trim()
    if (!t) return
    await addTask({ title: t, date, area, time: date ? time : undefined })
    setTitle('')
    setTime(undefined)
  }

  return (
    <form className="quick-add" onSubmit={add}>
      <div className="add">
        <input
          type="text"
          value={title}
          onChange={e => setTitle(e.target.value)}
          onFocus={() => setOpen(true)}
          placeholder={placeholder}
          aria-label="Nueva tarea"
        />
        <button className="btn" type="submit" disabled={!title.trim()}>Añadir</button>
      </div>
      {open && (
        <div className="qa-opts rise">
          <div className="area-chips" role="group" aria-label="Área">
            {AREAS.map(a => (
              <button type="button" key={a.id} aria-pressed={area === a.id} onClick={() => setArea(area === a.id ? undefined : a.id)} title={a.label}>
                <span aria-hidden="true">{a.icon}</span> {a.label}
              </button>
            ))}
          </div>
          {date && (
            time === undefined ? (
              <button type="button" className="link inline" onClick={() => setTime(nextQuarter())}>+ Ponerle hora</button>
            ) : (
              <div className="qa-time">
                <input type="time" value={time} onChange={e => setTime(e.target.value || undefined)} aria-label="Hora" />
                <button type="button" className="link inline muted" onClick={() => setTime(undefined)}>Sin hora</button>
              </div>
            )
          )}
        </div>
      )}
    </form>
  )
}

// ---------------------------------------------------------------- editor

export function TaskEditor({ task, today, onClose }: { task: Task; today: string; onClose: () => void }) {
  const [title, setTitle] = useState(task.title)
  const [area, setArea] = useState(task.area)
  const [date, setDate] = useState(task.date)
  const [time, setTime] = useState(task.time)
  const [minutes, setMinutes] = useState(task.minutes)
  const [confirmDelete, setConfirmDelete] = useState(false)

  async function save(e: FormEvent) {
    e.preventDefault()
    const t = title.trim()
    if (!t) return
    await updateTask(task.id, { title: t, area, date, time: date ? time : undefined, minutes })
    onClose()
  }

  const dateChips: [string, string | undefined][] = [['Hoy', today], ['Mañana', addDays(today, 1)], ['Sin fecha', undefined]]
  const customDate = date && date !== today && date !== addDays(today, 1)

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Editar tarea" onClick={e => e.target === e.currentTarget && onClose()}>
      <form className="sheet editor rise" onSubmit={save}>
        <input type="text" className="editor-title" value={title} onChange={e => setTitle(e.target.value)} aria-label="Tarea" autoFocus={!task.title} />

        <span className="field-label">Área</span>
        <div className="area-chips" role="group" aria-label="Área">
          {AREAS.map(a => (
            <button type="button" key={a.id} aria-pressed={area === a.id} onClick={() => setArea(area === a.id ? undefined : a.id)}>
              <span aria-hidden="true">{a.icon}</span> {a.label}
            </button>
          ))}
        </div>

        <span className="field-label">Cuándo</span>
        <div className="seg">
          {dateChips.map(([label, v]) => (
            <button type="button" key={label} aria-pressed={date === v && !(v === undefined && customDate)} onClick={() => setDate(v)}>{label}</button>
          ))}
          <label className={`seg-date${customDate ? ' on' : ''}`}>
            {customDate ? dateLabel(date, today) : 'Otro día'}
            <input type="date" value={date ?? ''} onChange={e => e.target.value && setDate(e.target.value)} aria-label="Elegir fecha" />
          </label>
        </div>

        {date && (
          <div className="editor-row">
            <span className="field-label">Hora</span>
            {time === undefined ? (
              <button type="button" className="link inline" onClick={() => setTime(nextQuarter())}>+ Ponerle hora (te aviso)</button>
            ) : (
              <div className="qa-time">
                <input type="time" value={time} onChange={e => setTime(e.target.value || undefined)} aria-label="Hora" />
                <button type="button" className="link inline muted" onClick={() => setTime(undefined)}>Quitar</button>
              </div>
            )}
          </div>
        )}

        <span className="field-label">Duración <span className="hint">(la del temporizador al empezarla)</span></span>
        <div className="seg wrap">
          {DURATIONS.map(m => (
            <button type="button" key={m} aria-pressed={minutes === m} onClick={() => setMinutes(minutes === m ? undefined : m)}>{formatMinutes(m)}</button>
          ))}
        </div>

        {task.skippedAt && (
          <button type="button" className="link inline" onClick={() => { unskipTask(task.id); onClose() }}>Ya no la salto: volver a pendiente</button>
        )}

        <div className="actions">
          <button className="btn" type="submit" disabled={!title.trim()}>Guardar</button>
          <button className="btn ghost" type="button" onClick={onClose}>Cancelar</button>
        </div>
        {confirmDelete ? (
          <div className="editor-delete">
            <span className="sub">¿Eliminar esta tarea?</span>
            <button type="button" className="link inline danger" onClick={() => { dropTask(task.id); onClose() }}>Sí, eliminar</button>
            <button type="button" className="link inline muted" onClick={() => setConfirmDelete(false)}>No</button>
          </div>
        ) : (
          <button type="button" className="link inline danger editor-delete" onClick={() => setConfirmDelete(true)}>Eliminar tarea</button>
        )}
      </form>
    </div>
  )
}

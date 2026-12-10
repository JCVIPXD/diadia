import { useState } from 'react'
import { byAgenda } from './anti'
import type { Task } from './db'
import { GearButton } from './Day'
import { useNow } from './focusState'
import { addDays, parseDate } from './habits'
import { useTasks, useToday } from './hooks'
import { QuickAdd, TaskEditor, TaskRow } from './TaskList'
import { dateLabel } from './taskUtils'

const longDate = new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long' })

/** Lo que viene: los próximos días y lo que no tiene fecha. Hoy vive en su propia pestaña. */
export default function Agenda({ onSettings }: { onSettings: () => void }) {
  const tasks = useTasks()
  const day = useToday()
  const now = useNow(60_000)
  const tomorrow = addDays(day, 1)
  const [target, setTarget] = useState<string | undefined>(tomorrow) // dónde se añade
  const [custom, setCustom] = useState(false)
  const [editing, setEditing] = useState<Task | null>(null)
  if (!tasks) return null

  const future = tasks.filter(t => t.date && t.date > day && !t.doneAt)
  const dates = [...new Set(future.map(t => t.date!))].sort()
  const someday = tasks.filter(t => !t.date && !t.doneAt)
  const todayLeft = tasks.filter(t => t.date === day && !t.doneAt && !t.skippedAt).length
  let order = 0

  const choose = (date: string | undefined, isCustom = false) => {
    setTarget(date)
    setCustom(isCustom)
  }

  return (
    <div className="agenda">
      <header className="head">
        <div>
          <h1>Agenda</h1>
          <p>{todayLeft ? `Hoy te quedan ${todayLeft} pendientes` : 'Lo que viene después de hoy'}</p>
        </div>
        <GearButton onClick={onSettings} />
      </header>

      <section className="card add-card">
        <span className="field-label">Añadir para</span>
        <div className="seg">
          <button type="button" aria-pressed={target === day && !custom} onClick={() => choose(day)}>Hoy</button>
          <button type="button" aria-pressed={target === tomorrow && !custom} onClick={() => choose(tomorrow)}>Mañana</button>
          <button type="button" aria-pressed={target === undefined} onClick={() => choose(undefined)}>Sin fecha</button>
          <label className={`seg-date${custom ? ' on' : ''}`}>
            {custom && target ? dateLabel(target, day) : 'Otro día'}
            <input type="date" min={day} value={custom ? target : ''} onChange={e => e.target.value && choose(e.target.value, true)} aria-label="Elegir fecha" />
          </label>
        </div>
        <QuickAdd key={target ?? 'none'} date={target} placeholder={target ? `Tarea para ${dateLabel(target, day).toLowerCase()}…` : 'Algo para cuando se pueda…'} />
      </section>

      {dates.map(date => (
        <section className="tasks" key={date}>
          <h2>{date === tomorrow ? 'Mañana' : longDate.format(parseDate(date))}</h2>
          <ul className="list">
            {future.filter(t => t.date === date).sort(byAgenda).map(t => (
              <TaskRow key={t.id} task={t} now={now} today={day} onEdit={setEditing} index={order++} />
            ))}
          </ul>
        </section>
      ))}

      <section className="tasks">
        <h2>
          Sin fecha
          {someday.length > 0 && <span className="count"> · {someday.length}</span>}
        </h2>
        {someday.length ? (
          <ul className="list">
            {someday.map(t => (
              <TaskRow key={t.id} task={t} now={now} today={day} onEdit={setEditing} index={order++} />
            ))}
          </ul>
        ) : (
          <p className="sub empty-line">Lo que tienes que hacer "algún día" (pintar el cuarto, un trámite, un libro) va aquí; tócalo para darle fecha.</p>
        )}
      </section>

      {dates.length === 0 && someday.length === 0 && (
        <p className="note">Nada programado todavía. Anota lo que tengas pendiente: sacarlo de la cabeza ya alivia.</p>
      )}

      {editing && <TaskEditor key={editing.id} task={editing} today={day} onClose={() => setEditing(null)} />}
    </div>
  )
}

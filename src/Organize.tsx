import { useState, type FormEvent } from 'react'
import { aiExcuse, aiPlanDay, aiRescue, type Proposal as ProposalData } from './ai'
import { areaOf } from './areas'
import { addSlip, applySchedule, skipTask, type Task } from './db'
import { startTask, startTwoMinutes, type FocusData } from './focusState'
import { AiError, aiEnabled } from './gemini'
import { buzz } from './haptics'
import { formatMinutes } from './study'

// Lo que ayuda a organizar y retomar el día: armar el horario con IA, saltar con honestidad y rescatar el día.

const errorText = (e: unknown) => (e instanceof AiError ? e.message : 'Algo falló. Intenta de nuevo.')

// ---------------------------------------------------------------- saltar una tarea

export function Skip({ d, t, onDone }: { d: FocusData; t: Task; onDone: () => void }) {
  const [reason, setReason] = useState('')
  const [reply, setReply] = useState<{ verdict: 'valid' | 'excuse'; message: string } | null>(null)
  const [loading, setLoading] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const r = reason.trim()
    if (!r) return
    if (!aiEnabled()) {
      setReply({ verdict: 'excuse', message: 'Léelo otra vez: ¿es una razón o una excusa? Si es excusa, no la saltes: empieza solo 2 minutos.' })
      return
    }
    setLoading(true)
    try {
      const past = d.tasks.filter(x => x.skipReason).map(x => x.skipReason!)
      setReply(await aiExcuse(d.ctx(), t, r, past, d.slips))
    } catch (err) {
      setReply({ verdict: 'excuse', message: `${errorText(err)} Mientras: ¿es una razón o una excusa?` })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="skip rise">
      {!reply ? (
        <form onSubmit={submit}>
          <label className="sub" htmlFor={`why-${t.id}`}>¿Por qué la saltas? Escríbelo tal cual.</label>
          <div className="add">
            <input id={`why-${t.id}`} type="text" autoFocus value={reason} onChange={e => setReason(e.target.value)} placeholder="Ej: estoy cansado, solo una partida…" />
            <button className="btn" type="submit" disabled={!reason.trim() || loading}>{loading ? '…' : 'Enviar'}</button>
          </div>
          <button type="button" className="link muted" onClick={onDone}>Cancelar, no la salto</button>
        </form>
      ) : (
        <>
          <p className={reply.verdict === 'excuse' ? 'coach warn' : 'coach'}>{reply.message}</p>
          <div className="actions">
            <button className="btn" onClick={() => { buzz(); startTask(d, t, 2); onDone() }}>Ok, empiezo 2 min</button>
            <button className="btn ghost" onClick={() => { skipTask(t.id, reason.trim()); onDone() }}>Saltar igual</button>
          </div>
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- vista previa de un horario

function Proposal({ message, blocks, onAccept, onCancel, onStarter }: ProposalData & {
  onAccept: () => void
  onCancel: () => void
  onStarter?: () => void
}) {
  return (
    <div className="proposal rise">
      <p className="coach">{message}</p>
      {blocks.length > 0 && (
        <ul className="proposal-list">
          {blocks.map((b, i) => (
            <li key={i}>
              <strong>{b.time}</strong> {areaOf(b.area)?.icon} {b.title} <span className="sub">({formatMinutes(b.minutes ?? 25)})</span>
            </li>
          ))}
        </ul>
      )}
      <div className="actions">
        {blocks.length > 0 && <button className="btn" onClick={onAccept}>Usar este horario</button>}
        {blocks.length === 0 && onStarter && <button className="btn" onClick={onStarter}>Empezar 2 min ya</button>}
        <button className="btn ghost" onClick={onCancel}>{blocks.length ? 'Descartar' : 'Cerrar'}</button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- organizar el día con IA

export function Organize({ d, onClose }: { d: FocusData; onClose: () => void }) {
  const [request, setRequest] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [proposal, setProposal] = useState<ProposalData | null>(null)

  async function generate(e: FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    try {
      setProposal(await aiPlanDay(d.ctx(), request.trim() || 'Organiza mis pendientes de hoy.'))
    } catch (err) {
      setError(errorText(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="card organize rise">
      {proposal ? (
        <Proposal
          {...proposal}
          onAccept={async () => {
            await applySchedule(d.day, proposal.blocks)
            onClose()
          }}
          onCancel={() => setProposal(null)}
        />
      ) : (
        <form onSubmit={generate} className="stack-s">
          <label htmlFor="plan-req" className="starter-q">¿Qué tienes que hacer hoy y cuándo estás libre?</label>
          <textarea
            id="plan-req"
            rows={3}
            value={request}
            onChange={e => setRequest(e.target.value)}
            placeholder="Ej: limpiar la cocina, avanzar el informe 2 horas, ir al banco. Almuerzo 13 a 14. Libre hasta las 22."
          />
          <p className="hint">Incluye también tus tareas pendientes; nada se borra, solo les pone hora.</p>
          <div className="actions">
            <button className="btn" disabled={loading}>{loading ? 'Armando tu día…' : 'Armar mi horario'}</button>
            <button type="button" className="btn ghost" onClick={onClose}>Cancelar</button>
          </div>
          {error && <p className="sub risk">{error}</p>}
        </form>
      )}
    </section>
  )
}

// ---------------------------------------------------------------- "Perdí el tiempo"

const LOST = [30, 60, 120, 180]
const WHAT = ['videojuegos', 'redes', 'videos', 'otra cosa']

export function Rescue({ d }: { d: FocusData }) {
  const [open, setOpen] = useState(false)
  const [lost, setLost] = useState(60)
  const [what, setWhat] = useState(WHAT[0])
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<ProposalData | null>(null)

  function close() {
    setOpen(false)
    setResult(null)
  }

  async function rescue() {
    await addSlip(d.day, lost, what)
    if (!aiEnabled()) {
      setResult({ message: 'Ya está. Lo que perdiste no vuelve, pero el resto del día sí es tuyo. Empieza ya algo corto, y no "más tarde".', blocks: [] })
      return
    }
    setLoading(true)
    try {
      setResult(await aiRescue(d.ctx(), lost, what, d.slips))
    } catch (err) {
      setResult({ message: `${errorText(err)} Lo importante: vuelve ya con algo corto.`, blocks: [] })
    } finally {
      setLoading(false)
    }
  }

  if (!open) {
    return (
      <button className="btn rescue-btn block" onClick={() => setOpen(true)}>
        Perdí el tiempo · rescatar mi día
      </button>
    )
  }

  return (
    <section className="card rescue rise">
      {!result ? (
        <>
          <h3>Volver es lo que cuenta.</h3>
          <p className="sub">Sin culpa: dilo tal cual y reacomodamos lo que queda del día.</p>
          <span className="field-label">¿Cuánto tiempo?</span>
          <div className="seg">
            {LOST.map(m => <button key={m} aria-pressed={lost === m} onClick={() => setLost(m)}>{m < 60 ? `${m} min` : `${m / 60} h${m === 180 ? '+' : ''}`}</button>)}
          </div>
          <span className="field-label">¿Con qué?</span>
          <div className="seg wrap">
            {WHAT.map(w => <button key={w} aria-pressed={what === w} onClick={() => setWhat(w)}>{w}</button>)}
          </div>
          <div className="actions">
            <button className="btn" disabled={loading} onClick={rescue}>{loading ? 'Reacomodando tu día…' : 'Rescatar mi día'}</button>
            <button className="btn ghost" onClick={close}>Cancelar</button>
          </div>
        </>
      ) : (
        <Proposal
          {...result}
          onAccept={async () => {
            await applySchedule(d.day, result.blocks)
            close()
          }}
          onCancel={close}
          onStarter={async () => {
            await startTwoMinutes(d)
            close()
          }}
        />
      )}
    </section>
  )
}

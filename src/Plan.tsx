import { useState, type FormEvent } from 'react'
import { aiExcuse, aiPlanDay, aiRescue } from './ai'
import { primeAudio } from './alerts'
import { blockStatus, minutesLate, nextPending } from './anti'
import {
  addPlanBlock, addSlip, dropPlanBlock, linkPlanFocus, replacePendingPlan, skipPlanBlock, startFocus, type PlanBlock, type PlanInput,
} from './db'
import { startTwoMinutes, type FocusData } from './focusState'
import { AiError, aiEnabled } from './gemini'
import { buzz } from './haptics'
import { formatMinutes } from './study'

const errorText = (e: unknown) => (e instanceof AiError ? e.message : 'Algo falló. Intenta de nuevo.')

/** Empieza el bloque del plan (o un arranque de 2 min con su intención) y lo marca como hecho. */
async function startBlock(d: FocusData, b: PlanBlock, minutes = b.minutes) {
  primeAudio()
  buzz()
  const id = await startFocus({ date: d.day, intention: b.intention, plannedMin: minutes })
  await linkPlanFocus(b.id, id)
}

// ---------------------------------------------------------------- saltar un bloque

function Skip({ d, b, onDone }: { d: FocusData; b: PlanBlock; onDone: () => void }) {
  const [reason, setReason] = useState('')
  const [reply, setReply] = useState<{ verdict: 'valid' | 'excuse'; message: string } | null>(null)
  const [loading, setLoading] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const r = reason.trim()
    if (!r) return
    if (!aiEnabled()) {
      setReply({ verdict: 'excuse', message: 'Léelo otra vez: ¿es una razón o una excusa? Si es excusa, no saltes el bloque: empieza solo 2 minutos.' })
      return
    }
    setLoading(true)
    try {
      const past = d.plan.filter(x => x.skipReason).map(x => x.skipReason!)
      setReply(await aiExcuse(d.ctx(), b, r, past, d.slips))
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
          <label className="sub" htmlFor={`why-${b.id}`}>¿Por qué lo saltas? Escríbelo tal cual.</label>
          <div className="add">
            <input id={`why-${b.id}`} type="text" autoFocus value={reason} onChange={e => setReason(e.target.value)} placeholder="Ej: estoy cansado, solo una partida…" />
            <button className="btn" type="submit" disabled={!reason.trim() || loading}>{loading ? '…' : 'Enviar'}</button>
          </div>
          <button type="button" className="link muted" onClick={onDone}>Cancelar, no lo salto</button>
        </form>
      ) : (
        <>
          <p className={reply.verdict === 'excuse' ? 'coach warn' : 'coach'}>{reply.message}</p>
          <div className="actions">
            <button className="btn" onClick={() => { startBlock(d, b, 2); onDone() }}>Ok, empiezo 2 min</button>
            <button className="btn ghost" onClick={() => { skipPlanBlock(b.id, reason.trim()); onDone() }}>Saltar igual</button>
          </div>
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- bloques

function BlockRow({ d, b, now, isNext }: { d: FocusData; b: PlanBlock; now: number; isNext: boolean }) {
  const [skipping, setSkipping] = useState(false)
  const st = blockStatus(b)
  const late = minutesLate(b, new Date(now), d.settings.rolloverHour)
  const busy = !!d.activeFocus || !!d.activePlay

  return (
    <li className={`plan-row ${st}${isNext ? ' next' : ''}${isNext && late >= 0 ? ' due' : ''}`}>
      <div className="plan-main">
        <span className="plan-time">{b.time}</span>
        <div className="body">
          <div className="title">{b.intention}</div>
          <div className="sub">
            {b.minutes} min
            {st === 'done' && ' · hecho'}
            {st === 'skipped' && ` · saltado${b.skipReason ? `: "${b.skipReason}"` : ''}`}
            {st === 'pending' && isNext && late >= 0 && (late < 2 ? ' · toca ahora' : ` · llevas ${formatMinutes(late)} de retraso`)}
          </div>
        </div>
        {st === 'pending' && !skipping && (
          <div className="plan-btns">
            <button className="btn small-btn" disabled={busy} onClick={() => startBlock(d, b)}>Empezar</button>
            <button className="link inline muted" onClick={() => setSkipping(true)}>Saltar</button>
          </div>
        )}
      </div>
      {skipping && <Skip d={d} b={b} onDone={() => setSkipping(false)} />}
    </li>
  )
}

function ManualAdd({ d }: { d: FocusData }) {
  // Arranca en el próximo cuarto de hora: un campo de hora vacío se ve como un marco roto en Android.
  const [time, setTime] = useState(() => {
    const t = new Date(Date.now() + 15 * 60_000)
    const m = Math.ceil(t.getMinutes() / 15) * 15
    t.setMinutes(m, 0, 0)
    return `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`
  })
  const [intention, setIntention] = useState('')
  const [minutes, setMinutes] = useState(d.settings.blockMin)

  async function add(e: FormEvent) {
    e.preventDefault()
    if (!time || !intention.trim()) return
    await addPlanBlock(d.day, { time, intention: intention.trim(), minutes })
    setIntention('')
  }

  return (
    <form className="manual" onSubmit={add}>
      <div className="manual-row">
        <input type="time" value={time} onChange={e => setTime(e.target.value)} aria-label="Hora" required />
        <select value={minutes} onChange={e => setMinutes(Number(e.target.value))} aria-label="Duración">
          {[15, 25, 50, 90].map(m => <option key={m} value={m}>{m} min</option>)}
        </select>
      </div>
      <div className="add">
        <input type="text" value={intention} onChange={e => setIntention(e.target.value)} placeholder="Qué vas a hacer, en concreto" aria-label="Intención del bloque" />
        <button className="btn" type="submit" disabled={!time || !intention.trim()}>Añadir</button>
      </div>
    </form>
  )
}

// ---------------------------------------------------------------- vista previa de un plan de la IA

function Proposal({ message, blocks, onAccept, onCancel, onStarter, accept = 'Usar este plan' }: {
  onStarter?: () => void
  message: string
  blocks: PlanInput[]
  onAccept: () => void
  onCancel: () => void
  accept?: string
}) {
  return (
    <div className="proposal rise">
      <p className="coach">{message}</p>
      {blocks.length > 0 && (
        <ul className="proposal-list">
          {blocks.map((b, i) => (
            <li key={i}><strong>{b.time}</strong> · {b.intention} <span className="sub">({b.minutes} min)</span></li>
          ))}
        </ul>
      )}
      <div className="actions">
        {blocks.length > 0 && <button className="btn" onClick={onAccept}>{accept}</button>}
        {blocks.length === 0 && onStarter && <button className="btn" onClick={onStarter}>Empezar 2 min ya</button>}
        <button className="btn ghost" onClick={onCancel}>{blocks.length ? 'Descartar' : 'Cerrar'}</button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- plan del día

export function PlanCard({ d, now }: { d: FocusData; now: number }) {
  const today = d.plan.filter(b => b.date === d.day)
  const next = nextPending(d.plan, d.day)
  const [request, setRequest] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [proposal, setProposal] = useState<{ message: string; blocks: PlanInput[] } | null>(null)
  const [editing, setEditing] = useState(false)
  const ai = aiEnabled()
  const pending = today.filter(b => blockStatus(b) === 'pending')
  const doneMin = today.filter(b => blockStatus(b) === 'done').reduce((s, b) => s + b.minutes, 0)

  async function generate(e: FormEvent) {
    e.preventDefault()
    if (!request.trim()) return
    setLoading(true)
    setError(null)
    try {
      setProposal(await aiPlanDay(d.ctx(), request.trim()))
    } catch (err) {
      setError(errorText(err))
    } finally {
      setLoading(false)
    }
  }

  const showForm = today.length === 0 || editing

  return (
    <section className="tasks plan">
      <h2>
        Plan de hoy
        {today.length > 0 && <span className="count"> · {today.length - pending.length}/{today.length} · {formatMinutes(doneMin)}</span>}
      </h2>

      {today.length > 0 && (
        <ul className="list">
          {today.map(b => <BlockRow key={b.id} d={d} b={b} now={now} isNext={b.id === next?.id} />)}
        </ul>
      )}

      {proposal ? (
        <Proposal
          {...proposal}
          accept={pending.length ? 'Reemplazar lo pendiente' : 'Usar este plan'}
          onAccept={async () => {
            await replacePendingPlan(d.day, proposal.blocks)
            setProposal(null)
            setEditing(false)
            setRequest('')
          }}
          onCancel={() => setProposal(null)}
        />
      ) : showForm ? (
        <div className="card plan-form">
          {ai ? (
            <form onSubmit={generate} className="stack-s">
              <label htmlFor="plan-req" className="starter-q">¿Qué tienes que lograr hoy y cuándo estás libre?</label>
              <textarea
                id="plan-req"
                rows={3}
                value={request}
                onChange={e => setRequest(e.target.value)}
                placeholder="Ej: terminar las diapositivas y ensayar una vez. Almuerzo 13 a 14. Puedo hasta las 22."
              />
              <button className="btn block" disabled={loading || !request.trim()}>{loading ? 'Armando tu plan…' : 'Armar mi plan con IA'}</button>
              {error && <p className="sub risk">{error}</p>}
            </form>
          ) : (
            <p className="sub">Añade bloques a mano, o pon tu clave de Gemini en Ajustes (⚙) para que la IA arme el plan.</p>
          )}
          <details className="manual-wrap" open={!ai}>
            <summary>Añadir bloque a mano</summary>
            <ManualAdd d={d} />
          </details>
          {editing && <button className="link muted" onClick={() => setEditing(false)}>Cerrar</button>}
        </div>
      ) : (
        <div className="plan-links">
          <button className="link inline" onClick={() => setEditing(true)}>{ai ? 'Rehacer o ampliar el plan' : 'Añadir bloques'}</button>
          {pending.length > 0 && (
            <button className="link inline muted" onClick={() => pending.forEach(b => dropPlanBlock(b.id))}>Borrar pendientes</button>
          )}
        </div>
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
  const [result, setResult] = useState<{ message: string; blocks: PlanInput[] } | null>(null)

  function close() {
    setOpen(false)
    setResult(null)
  }

  async function rescue() {
    await addSlip(d.day, lost, what)
    if (!aiEnabled()) {
      setResult({ message: 'Ya está. Lo que perdiste no vuelve, pero el resto del día sí es tuyo. Empieza ya un bloque corto, y no "más tarde".', blocks: [] })
      return
    }
    setLoading(true)
    try {
      setResult(await aiRescue(d.ctx(), lost, what, d.slips))
    } catch (err) {
      setResult({ message: `${errorText(err)} Lo importante: vuelve ya con un bloque corto.`, blocks: [] })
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
          <p className="sub">Sin culpa: dilo tal cual y armamos lo que queda del día.</p>
          <span className="field-label">¿Cuánto tiempo?</span>
          <div className="seg">
            {LOST.map(m => <button key={m} aria-pressed={lost === m} onClick={() => setLost(m)}>{m < 60 ? `${m} min` : `${m / 60} h${m === 180 ? '+' : ''}`}</button>)}
          </div>
          <span className="field-label">¿Con qué?</span>
          <div className="seg wrap">
            {WHAT.map(w => <button key={w} aria-pressed={what === w} onClick={() => setWhat(w)}>{w}</button>)}
          </div>
          <div className="actions">
            <button className="btn" disabled={loading} onClick={rescue}>{loading ? 'Rearmando tu día…' : 'Rescatar mi día'}</button>
            <button className="btn ghost" onClick={close}>Cancelar</button>
          </div>
        </>
      ) : (
        <Proposal
          {...result}
          accept="Usar este plan"
          onAccept={async () => {
            await replacePendingPlan(d.day, result.blocks)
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

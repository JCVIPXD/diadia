import type { FocusSession, PlanBlock, PlaySession } from './db'
import { addDays } from './habits'
import { atTime, stableId, type Reminder } from './reminderPlan'

// Lógica pura anti-distracción: saldo de juego, plan del día, pings y avisos. Sin base de datos.

/** Minutos de retraso tras los que el plan insiste con un segundo aviso. */
export const OVERDUE_MIN = 10

const MIN = 60_000

// ---------------------------------------------------------------- juego

/** Minutos de juego ganados ese día: una parte de cada bloque de estudio terminado (salvo los "no cumplido"). */
export function earnedPlayMin(focus: FocusSession[], date: string, ratio: number) {
  return focus
    .filter(f => f.date === date && f.endedAt && f.result !== 'no')
    .reduce((sum, f) => sum + Math.round((f.minutes ?? 0) * ratio), 0)
}

/** Minutos jugados en una sesión (si sigue abierta, los transcurridos, aunque pasen del plan). */
export const playMinutes = (p: PlaySession, now: number) => p.minutes ?? Math.max(0, Math.floor((now - p.startedAt) / MIN))

export const spentPlayMin = (play: PlaySession[], date: string, now: number) =>
  play.filter(p => p.date === date).reduce((sum, p) => sum + playMinutes(p, now), 0)

export const playEndsAt = (p: PlaySession) => p.startedAt + p.plannedMin * MIN

// ---------------------------------------------------------------- plan

export type BlockStatus = 'done' | 'skipped' | 'pending'

export const blockStatus = (b: PlanBlock): BlockStatus => (b.focusId ? 'done' : b.skippedAt ? 'skipped' : 'pending')

/** El siguiente bloque pendiente del día, por hora. */
export const nextPending = (plan: PlanBlock[], date: string) =>
  plan.filter(b => b.date === date && blockStatus(b) === 'pending').sort((a, b) => a.time.localeCompare(b.time))[0]

/** Minutos de retraso de un bloque (negativo = aún no le toca). */
export const minutesLate = (b: PlanBlock, now: Date, rolloverHour: number) =>
  Math.floor((now.getTime() - atTime(b.date, b.time, rolloverHour).getTime()) / MIN)

export function daysLeftText(daysLeft: number | null, goalTitle: string) {
  const g = goalTitle.toLowerCase()
  if (daysLeft === null || daysLeft < 0) return ''
  if (daysLeft === 0) return `Hoy es tu ${g}.`
  if (daysLeft === 1) return `Mañana es tu ${g}.`
  return `Faltan ${daysLeft} días para tu ${g}.`
}

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

/** Texto del segundo aviso cuando un bloque no empezó a tiempo. */
export function overdueText(b: PlanBlock, at: Date, daysLeft: number | null, goalTitle: string) {
  return b.nudge || `${daysLeftText(daysLeft, goalTitle)} Son las ${hhmm(at)} y "${b.intention}" sigue sin empezar. Empieza solo 2 minutos.`.trim()
}

// ---------------------------------------------------------------- pings

export interface PingOpts {
  enabled: boolean
  pingStart: string
  pingEnd: string
  pingEvery: number
  rolloverHour: number
}

/** ¿Toca preguntar "¿Qué estás haciendo ahora?"? `busy` = en un bloque, jugando con temporizador o en descanso. */
export function pingDue(o: PingOpts & { now: Date; todayStr: string; lastPingAt?: number; busy: boolean }) {
  if (!o.enabled || o.busy) return false
  const start = atTime(o.todayStr, o.pingStart, o.rolloverHour).getTime()
  const end = atTime(o.todayStr, o.pingEnd, o.rolloverHour).getTime()
  const t = o.now.getTime()
  if (t < start || t > end) return false
  return t - Math.max(o.lastPingAt ?? 0, start) >= o.pingEvery * MIN
}

// ---------------------------------------------------------------- notificaciones (Android)

export interface AntiInput extends PingOpts {
  now: Date
  todayStr: string
  goalTitle: string
  daysLeft: number | null
  focus?: FocusSession // bloque en curso
  play?: PlaySession // juego en curso
  breakUntil: number
  plan: PlanBlock[]
  lastPingAt?: number
}

const MAX_PINGS = 40

export type AntiKind = 'focus' | 'break' | 'play' | 'plan' | 'ping'
export type AntiReminder = Reminder & { kind: AntiKind }

/** Todo lo que el modo anti-distracción quiere avisar a futuro. Se recalcula entero en cada cambio. */
export function planAntiNotifications(i: AntiInput): AntiReminder[] {
  const now = i.now.getTime()
  const out: AntiReminder[] = []
  const push = (kind: AntiKind, key: string, at: number, title: string, body: string) => {
    if (at > now) out.push({ id: stableId(`anti_${key}`), kind, at: new Date(at), title, body })
  }

  // Ventanas en las que no se pregunta ni se insiste: ya estás haciendo algo con temporizador.
  const busy: [number, number][] = []
  if (i.focus) busy.push([i.focus.startedAt, i.focus.startedAt + i.focus.plannedMin * MIN])
  if (i.play) busy.push([i.play.startedAt, playEndsAt(i.play) + 30 * MIN])
  if (i.breakUntil > now) busy.push([now, i.breakUntil])
  const isBusy = (t: number) => busy.some(([a, b]) => t >= a && t <= b)

  if (i.focus) push('focus', `focus_${i.focus.id}_${i.focus.plannedMin}`, busy[0][1], 'Bloque terminado', i.focus.intention)
  if (i.breakUntil > now) push('break', `break_${i.breakUntil}`, i.breakUntil, 'Fin del descanso', 'El siguiente bloque es el que más cuesta empezar. Empiézalo ya.')

  if (i.play) {
    const end = playEndsAt(i.play)
    push('play', `play5_${i.play.id}`, end - 5 * MIN, 'Te quedan 5 min de juego', 'Busca un buen punto para guardar y salir.')
    push('play', `play0_${i.play.id}`, end, 'Se acabó tu tiempo de juego', 'Guarda y apaga. Lo prometido es deuda.')
    for (const over of [5, 10, 20, 30])
      push('play', `play+${over}_${i.play.id}`, end + over * MIN, `Llevas ${over} min de más jugando`, `${daysLeftText(i.daysLeft, i.goalTitle)} Apaga ya y vuelve a diadia.`.trim())
  }

  const days = [i.todayStr, addDays(i.todayStr, 1)]
  const planTimes: number[] = []
  for (const b of i.plan) {
    if (!days.includes(b.date) || blockStatus(b) !== 'pending') continue
    const at = atTime(b.date, b.time, i.rolloverHour).getTime()
    planTimes.push(at)
    if (isBusy(at)) continue
    push('plan', `plan_${b.id}`, at, `Toca: ${b.intention}`, `${b.minutes} min. Abre diadia y empieza el bloque.`)
    const late = at + OVERDUE_MIN * MIN
    push('plan', `late_${b.id}`, late, 'Sigue sin empezar', overdueText(b, new Date(late), i.daysLeft, i.goalTitle))
  }

  if (i.enabled) {
    let count = 0
    for (const day of days) {
      const start = atTime(day, i.pingStart, i.rolloverHour).getTime()
      const end = atTime(day, i.pingEnd, i.rolloverHour).getTime()
      const base = day === i.todayStr ? Math.max(start, i.lastPingAt ?? 0) : start
      for (let t = base + i.pingEvery * MIN; t <= end && count < MAX_PINGS; t += i.pingEvery * MIN) {
        if (t <= now || isBusy(t) || planTimes.some(p => Math.abs(p - t) < 15 * MIN)) continue
        push('ping', `ping_${day}_${t}`, t, '¿Qué estás haciendo ahora?', 'Toca para responder. Sé honesto: nadie más lo ve.')
        count++
      }
    }
  }

  return out.sort((a, b) => a.at.getTime() - b.at.getTime())
}

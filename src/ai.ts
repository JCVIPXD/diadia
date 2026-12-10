import { daysLeftText, taskStatus, byAgenda } from './anti'
import { areaOf, AREAS } from './areas'
import type { FocusSession, Ping, ScheduleItem, Slip, Task } from './db'
import { generateJson, type Schema } from './gemini'
import { addDays } from './habits'
import { formatMinutes } from './study'

// Las funciones de IA. Cada una arma un contexto corto del día y pide JSON con forma fija.

export interface AiContext {
  nowTime: string // HH:mm
  date: string
  goalTitle: string
  daysLeft: number | null
  focusGoalMin: number
  focusTodayMin: number
  playBankMin: number
  today: Task[] // tareas de hoy
  someday: Task[] // pendientes sin fecha
}

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

export function buildContext(a: {
  now: Date
  date: string
  goalTitle: string
  daysLeft: number | null
  focusGoalMin: number
  focusTodayMin: number
  playBankMin: number
  tasks: Task[]
}): AiContext {
  return {
    nowTime: hhmm(a.now),
    date: a.date,
    goalTitle: a.goalTitle,
    daysLeft: a.daysLeft,
    focusGoalMin: a.focusGoalMin,
    focusTodayMin: a.focusTodayMin,
    playBankMin: a.playBankMin,
    today: a.tasks.filter(t => t.date === a.date).sort(byAgenda),
    someday: a.tasks.filter(t => !t.date && !t.doneAt).slice(0, 15),
  }
}

const SYSTEM = `Eres el asistente de organización dentro de diadia, una app personal para llevar el día: estudio, trabajo, limpieza y casa, salud, trámites.
El usuario quiere aprovechar su día y tiende a perder horas con videojuegos y el celular sin darse cuenta.
Reglas:
- Español latinoamericano, tuteo. Directo, breve y cálido. Firme cuando haga falta, nunca humillante ni culpabilizador.
- Nada de sermones ni listas largas. Prioriza siempre la siguiente acción concreta y pequeña.
- Las tareas deben ser concretas y verificables ("lavar los platos y limpiar la mesa", "responder los 3 correos pendientes"), nunca vagas ("ordenar", "trabajar").
- Duraciones realistas: una tarea de casa puede durar 10 o 20 min; el trabajo o estudio que pide concentración va en bloques de 25 a 90 min.
- No inventes datos sobre su vida: usa solo lo que te da.`

const line = (t: Task, i?: number) => {
  const st = taskStatus(t)
  const area = areaOf(t.area)?.label
  return `  - ${i !== undefined ? `[${i}] ` : ''}${t.time ?? 'sin hora'}${t.minutes ? ` (${t.minutes} min)` : ''} ${t.title}${area ? ` · ${area}` : ''} [${st === 'done' ? 'hecha' : st === 'skipped' ? 'saltada' : 'pendiente'}]`
}

/** Las tareas pendientes llevan un número para que la IA pueda reprogramarlas en vez de duplicarlas. */
const pendingRefs = (c: AiContext) => [...c.today.filter(t => taskStatus(t) === 'pending'), ...c.someday]

function describe(c: AiContext) {
  const refs = pendingRefs(c)
  const done = c.today.filter(t => taskStatus(t) !== 'pending')
  return `Fecha: ${c.date}, hora actual ${c.nowTime}.
${daysLeftText(c.daysLeft, c.goalTitle)}
Tiempo de foco hoy: ${formatMinutes(c.focusTodayMin)} (meta ${formatMinutes(c.focusGoalMin)}). Ocio ganado disponible: ${c.playBankMin} min.
Tareas pendientes (hoy y sin fecha), numeradas:
${refs.map(t => line(t, refs.indexOf(t) + 1)).join('\n') || '  (ninguna)'}
Ya hechas o saltadas hoy:
${done.map(t => line(t)).join('\n') || '  (ninguna)'}`
}

const BLOCKS: Schema = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      ref: { type: 'INTEGER', description: 'Número de la tarea pendiente que se programa, o 0 si es una tarea nueva' },
      time: { type: 'STRING', description: 'Hora de inicio HH:mm (24 h)' },
      title: { type: 'STRING', description: 'Qué hacer, concreto y verificable, máximo 90 caracteres' },
      minutes: { type: 'INTEGER', description: 'Duración en minutos' },
      area: { type: 'STRING', enum: AREAS.map(a => a.id) },
      nudge: { type: 'STRING', description: 'Aviso firme y breve (máx. 160 caracteres) si a los 10 min no empezó' },
    },
    required: ['ref', 'time', 'title', 'minutes', 'area', 'nudge'],
  },
}

const VALID_MIN = [5, 10, 15, 20, 25, 30, 45, 50, 60, 90, 120]

export interface RawBlock {
  ref?: number
  time: string
  title: string
  minutes: number
  area?: string
  nudge?: string
}

/** Limpia lo que devuelve la IA: horas válidas, duraciones redondeadas, sin pasado, y `ref` como id real de tarea. */
export function sanitizeBlocks(blocks: RawBlock[], nowTime: string, refs: Task[] = []): ScheduleItem[] {
  const used = new Set<string>()
  return blocks
    .filter(b => /^\d{2}:\d{2}$/.test(b.time) && b.title?.trim() && b.time >= nowTime)
    .map(b => {
      const task = b.ref ? refs[b.ref - 1] : undefined
      const ref = task && !used.has(task.id) ? task.id : undefined
      if (ref) used.add(ref)
      return {
        ref,
        time: b.time,
        title: (task && ref ? task.title : b.title).trim().slice(0, 140),
        minutes: VALID_MIN.reduce((best, m) => (Math.abs(m - b.minutes) < Math.abs(best - b.minutes) ? m : best), 25),
        area: areaOf(b.area) ? b.area : ref ? task?.area : undefined,
        nudge: b.nudge?.trim().slice(0, 220) || undefined,
      }
    })
    .sort((a, b) => a.time.localeCompare(b.time))
    .slice(0, 20)
}

export interface Proposal {
  message: string
  blocks: ScheduleItem[]
}

/** 1. Organiza el día con horario a partir de lo que el usuario escribe y sus pendientes. */
export async function aiPlanDay(c: AiContext, request: string): Promise<Proposal> {
  const r = await generateJson<{ message: string; blocks: RawBlock[] }>({
    system: SYSTEM,
    prompt: `${describe(c)}

El usuario cuenta qué tiene que hacer hoy y cuándo está ocupado o libre:
"""${request}"""

Arma su día desde ahora (${c.nowTime}) con tareas con hora. Incluye lo que pide y las pendientes que encajen (usa su número en "ref"); las nuevas van con ref 0.
Mezcla tareas pesadas con ligeras, deja pausas cortas entre bloques largos (sin listarlas) y respeta sus horarios ocupados. Empieza con algo fácil para arrancar.
No llenes cada minuto: deja aire para imprevistos. "message": una frase concreta de ánimo (máx. 140 caracteres).`,
    schema: { type: 'OBJECT', properties: { message: { type: 'STRING' }, blocks: BLOCKS }, required: ['message', 'blocks'] },
  })
  return { message: r.message, blocks: sanitizeBlocks(r.blocks ?? [], c.nowTime, pendingRefs(c)) }
}

/** 2. Rescate tras perder tiempo: replantea lo que queda del día sin culpa. */
export async function aiRescue(c: AiContext, lostMin: number, what: string, recentSlips: Slip[]): Promise<Proposal> {
  const history = recentSlips.slice(-6).map(s => `${s.date}: ${s.minutes} min con ${s.what}`).join('; ')
  const r = await generateJson<{ message: string; blocks: RawBlock[] }>({
    system: SYSTEM,
    prompt: `${describe(c)}

El usuario acaba de reconocer que perdió ${formatMinutes(lostMin)} con ${what}. Recaídas anteriores: ${history || 'ninguna registrada'}.
Objetivo: evitar la espiral de "ya perdí el día". Sin culpa ni sermón.
"message": 2 frases máximo: reconoce que volver ya es lo importante y di cuánto tiempo útil le queda hoy siendo realista.
"blocks": replantea SOLO lo esencial de sus pendientes para lo que queda del día desde ${c.nowTime} (usa "ref"). La primera debe empezar en los próximos 5 minutos y ser corta y fácil (10-15 min).`,
    schema: { type: 'OBJECT', properties: { message: { type: 'STRING' }, blocks: BLOCKS }, required: ['message', 'blocks'] },
  })
  return { message: r.message, blocks: sanitizeBlocks(r.blocks ?? [], c.nowTime, pendingRefs(c)) }
}

/** 3. Respuesta a la razón para saltarse una tarea. */
export async function aiExcuse(c: AiContext, task: Task, reason: string, pastReasons: string[], recentSlips: Slip[]) {
  return generateJson<{ verdict: 'valid' | 'excuse'; message: string }>({
    system: SYSTEM,
    prompt: `${describe(c)}

Quiere saltarse${task.time ? ` lo de las ${task.time}` : ''}: "${task.title}".
Su razón: """${reason}"""
Razones que dio antes para saltar tareas: ${pastReasons.slice(-8).join(' | ') || 'ninguna'}.
Recaídas recientes: ${recentSlips.slice(-5).map(s => `${s.minutes} min con ${s.what}`).join('; ') || 'ninguna'}.

Decide si es una razón válida (salud, emergencia, algo realmente impostergable, cansancio extremo real, la tarea ya no tiene sentido) o una excusa (cansancio leve, "solo una partida", "más tarde", falta de ganas).
"message": máximo 3 frases. Si es excusa, responde a ESA excusa concreta, usa su historial si se repite el patrón, y propón empezar solo 2 minutos. Si es válida, valídala sin drama y sugiere cuándo hacerla.`,
    schema: {
      type: 'OBJECT',
      properties: { verdict: { type: 'STRING', enum: ['valid', 'excuse'] }, message: { type: 'STRING' } },
      required: ['verdict', 'message'],
    },
  })
}

/** 4. Respuesta cuando contesta "Jugando" a "¿Qué estás haciendo ahora?" sin ocio ganado. */
export async function aiGamingNudge(c: AiContext, recentSlips: Slip[]) {
  const r = await generateJson<{ message: string }>({
    system: SYSTEM,
    prompt: `${describe(c)}

Respondió con honestidad que AHORA está jugando o en el celular, y su ocio ganado es ${c.playBankMin} min.
Recaídas recientes: ${recentSlips.slice(-5).map(s => `${s.minutes} min con ${s.what}`).join('; ') || 'ninguna'}.
"message": máximo 2 frases, firmes y cálidas. Agradece la honestidad en pocas palabras. Si tiene saldo, pídele poner el temporizador ya. Si no, pídele soltarlo y empezar 2 minutos de su siguiente tarea concreta.`,
    schema: { type: 'OBJECT', properties: { message: { type: 'STRING' } }, required: ['message'] },
  })
  return r.message
}

/** Resumen por hora del día de las señales de distracción (para el análisis de patrones). */
export function summarizePatterns(focus: FocusSession[], pings: Ping[], tasks: Task[], slips: Slip[], days: number, today: string) {
  const since = addDays(today, -days)
  const hour = (t: number) => new Date(t).getHours()
  const byHour: Record<number, { foco: number; salidas: number; jugando: number; saltadas: number; recaidas: number }> = {}
  const row = (h: number) => (byHour[h] ??= { foco: 0, salidas: 0, jugando: 0, saltadas: 0, recaidas: 0 })
  const f = focus.filter(x => x.date >= since)
  for (const s of f) {
    row(hour(s.startedAt)).foco += s.minutes ?? 0
    row(hour(s.startedAt)).salidas += s.leaves
  }
  for (const p of pings.filter(x => x.date >= since && x.answer === 'play')) row(hour(p.at)).jugando++
  const skipped = tasks.filter(x => x.skippedAt && x.date && x.date >= since)
  for (const t of skipped) row(t.time ? Number(t.time.slice(0, 2)) : hour(t.skippedAt!)).saltadas++
  for (const s of slips.filter(x => x.date >= since)) row(hour(s.at)).recaidas += s.minutes
  return {
    dias: days,
    bloques: f.length,
    cumplidos: f.filter(x => x.result === 'done').length,
    porHora: byHour,
    distracciones: f.flatMap(x => x.notes ?? []).slice(-30),
    razonesParaSaltar: skipped.filter(x => x.skipReason).map(x => `${x.title}: ${x.skipReason}`).slice(-15),
    recaidas: slips.filter(x => x.date >= since).map(s => `${s.date} ${new Date(s.at).getHours()}h: ${s.minutes} min con ${s.what}`),
  }
}

/** 5. Horas de riesgo: qué patrones hay y qué cambiar. */
export async function aiPatterns(c: AiContext, summary: ReturnType<typeof summarizePatterns>) {
  return generateJson<{ findings: string[]; actions: string[] }>({
    system: SYSTEM,
    prompt: `${describe(c)}

Datos de sus últimos ${summary.dias} días (por hora del día: minutos de foco, salidas de la app durante bloques, veces que respondió "jugando", tareas saltadas, minutos perdidos en recaídas):
${JSON.stringify(summary)}

"findings": 2 a 4 hallazgos concretos y basados en los datos (horas, frecuencias, excusas repetidas). Si hay pocos datos, dilo y da lo que se pueda.
"actions": 2 a 4 cambios concretos para mañana (p. ej. "a las 15:00 pon la tarea más fácil", "deja el control en otro cuarto después de almorzar"). Cada uno en una frase.`,
    schema: {
      type: 'OBJECT',
      properties: { findings: { type: 'ARRAY', items: { type: 'STRING' } }, actions: { type: 'ARRAY', items: { type: 'STRING' } } },
      required: ['findings', 'actions'],
    },
  })
}

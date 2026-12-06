import { blockStatus, daysLeftText } from './anti'
import type { FocusSession, Ping, PlanBlock, PlanInput, PrepItem, Slip } from './db'
import { generateJson, type Schema } from './gemini'
import { addDays } from './habits'
import { formatMinutes } from './study'

// Las funciones de IA del modo Foco. Cada una arma un contexto corto y pide JSON con forma fija.

export interface AiContext {
  nowTime: string // HH:mm
  date: string
  goalTitle: string
  daysLeft: number | null
  studyGoalMin: number
  studiedTodayMin: number
  playBankMin: number
  prepPending: string[]
  prepDone: string[]
  planToday: PlanBlock[]
}

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

export function buildContext(a: {
  now: Date
  date: string
  goalTitle: string
  daysLeft: number | null
  studyGoalMin: number
  studiedTodayMin: number
  playBankMin: number
  prep: PrepItem[]
  plan: PlanBlock[]
}): AiContext {
  return {
    nowTime: hhmm(a.now),
    date: a.date,
    goalTitle: a.goalTitle,
    daysLeft: a.daysLeft,
    studyGoalMin: a.studyGoalMin,
    studiedTodayMin: a.studiedTodayMin,
    playBankMin: a.playBankMin,
    prepPending: a.prep.filter(p => !p.doneAt).map(p => p.title),
    prepDone: a.prep.filter(p => p.doneAt).map(p => p.title),
    planToday: a.plan.filter(b => b.date === a.date),
  }
}

const SYSTEM = `Eres el coach de estudio dentro de diadia, una app personal anti-procrastinación.
El usuario es un estudiante que se prepara para una meta con fecha (normalmente la sustentación de su tesis) y tiende a perder horas con videojuegos sin darse cuenta.
Reglas:
- Español latinoamericano, tuteo. Directo, breve y cálido. Firme cuando haga falta, pero nunca humillante ni culpabilizador.
- Nada de sermones ni listas largas. Prioriza siempre la siguiente acción concreta y pequeña.
- Las intenciones de estudio deben ser concretas y verificables ("escribir en 5 líneas por qué elegí este muestreo"), nunca vagas ("estudiar metodología").
- No inventes datos sobre su tesis: usa solo lo que te da.`

function describe(c: AiContext) {
  const plan = c.planToday.length
    ? c.planToday.map(b => `  - ${b.time} (${b.minutes} min) ${b.intention} [${blockStatus(b) === 'done' ? 'hecho' : blockStatus(b) === 'skipped' ? 'saltado' : 'pendiente'}]`).join('\n')
    : '  (sin plan)'
  return `Fecha: ${c.date}, hora actual ${c.nowTime}.
Meta: ${c.goalTitle}. ${daysLeftText(c.daysLeft, c.goalTitle) || 'Sin fecha definida.'}
Estudiado hoy: ${formatMinutes(c.studiedTodayMin)} de una meta de ${formatMinutes(c.studyGoalMin)}.
Saldo de juego ganado hoy: ${c.playBankMin} min.
Temas pendientes de preparar: ${c.prepPending.join('; ') || '(ninguno anotado)'}.
Temas ya listos: ${c.prepDone.join('; ') || '(ninguno)'}.
Plan de hoy:
${plan}`
}

const BLOCKS: Schema = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      time: { type: 'STRING', description: 'Hora de inicio HH:mm (24 h)' },
      intention: { type: 'STRING', description: 'Qué hacer, concreto y verificable, máximo 90 caracteres' },
      minutes: { type: 'INTEGER', description: 'Duración: 15, 25, 50 o 90' },
      nudge: { type: 'STRING', description: 'Aviso firme y breve (máx. 160 caracteres) si a los 10 min no empezó, mencionando cuántos días faltan' },
    },
    required: ['time', 'intention', 'minutes', 'nudge'],
  },
}

const VALID_MIN = [15, 25, 50, 90]

/** Limpia lo que devuelve la IA: horas válidas, duraciones permitidas, ordenado y sin pasado. */
export function sanitizeBlocks(blocks: PlanInput[], nowTime: string): PlanInput[] {
  return blocks
    .filter(b => /^\d{2}:\d{2}$/.test(b.time) && b.intention?.trim() && b.time >= nowTime)
    .map(b => ({
      time: b.time,
      intention: b.intention.trim().slice(0, 140),
      minutes: VALID_MIN.reduce((best, m) => (Math.abs(m - b.minutes) < Math.abs(best - b.minutes) ? m : best), 25),
      nudge: b.nudge?.trim().slice(0, 220) || undefined,
    }))
    .sort((a, b) => a.time.localeCompare(b.time))
    .slice(0, 16)
}

/** 1. Plan del día con horario a partir de lo que el usuario escribe. */
export async function aiPlanDay(c: AiContext, request: string) {
  const r = await generateJson<{ message: string; blocks: PlanInput[] }>({
    system: SYSTEM,
    prompt: `${describe(c)}

El usuario describe su día (qué debe lograr y cuándo está disponible):
"""${request}"""

Arma un plan desde ahora (${c.nowTime}) con bloques de estudio con hora. Entre bloques deja descansos de 5 min (tras 50-90 min, de 10-15) sin listarlos como bloques.
Respeta sus horarios ocupados. Empieza con un bloque fácil para arrancar. Que la suma se acerque a su meta diaria sin pasarse de forma irreal.
Si hay temas pendientes, repártelos priorizando lo que más pesa en una sustentación. "message": una frase de ánimo concreta (máx. 140 caracteres).`,
    schema: { type: 'OBJECT', properties: { message: { type: 'STRING' }, blocks: BLOCKS }, required: ['message', 'blocks'] },
  })
  return { message: r.message, blocks: sanitizeBlocks(r.blocks ?? [], c.nowTime) }
}

/** 4. Rescate tras perder tiempo: replantea lo que queda del día sin culpa. */
export async function aiRescue(c: AiContext, lostMin: number, what: string, recentSlips: Slip[]) {
  const history = recentSlips.slice(-6).map(s => `${s.date}: ${s.minutes} min con ${s.what}`).join('; ')
  const r = await generateJson<{ message: string; blocks: PlanInput[] }>({
    system: SYSTEM,
    prompt: `${describe(c)}

El usuario acaba de reconocer que perdió ${formatMinutes(lostMin)} con ${what}. Recaídas anteriores: ${history || 'ninguna registrada'}.
Objetivo: evitar la espiral de "ya perdí el día". Sin culpa ni sermón.
"message": 2 frases máximo: reconoce que volver ya es lo importante y di cuántas horas útiles le quedan hoy siendo realista.
"blocks": replantea SOLO lo esencial para lo que queda del día desde ${c.nowTime} (el primero debe empezar en los próximos 5 minutos y ser corto y fácil, 15 min). Reemplazará los bloques pendientes.`,
    schema: { type: 'OBJECT', properties: { message: { type: 'STRING' }, blocks: BLOCKS }, required: ['message', 'blocks'] },
  })
  return { message: r.message, blocks: sanitizeBlocks(r.blocks ?? [], c.nowTime) }
}

/** 5. Respuesta a la razón para saltar un bloque. */
export async function aiExcuse(c: AiContext, block: PlanBlock, reason: string, pastReasons: string[], recentSlips: Slip[]) {
  return generateJson<{ verdict: 'valid' | 'excuse'; message: string }>({
    system: SYSTEM,
    prompt: `${describe(c)}

Quiere saltarse el bloque de las ${block.time}: "${block.intention}".
Su razón: """${reason}"""
Razones que dio antes para saltar bloques: ${pastReasons.slice(-8).join(' | ') || 'ninguna'}.
Recaídas recientes: ${recentSlips.slice(-5).map(s => `${s.minutes} min con ${s.what}`).join('; ') || 'ninguna'}.

Decide si es una razón válida (salud, emergencia, algo realmente impostergable, cansancio extremo real) o una excusa (cansancio leve, "solo una partida", "más tarde", falta de ganas).
"message": máximo 3 frases. Si es excusa, responde a ESA excusa concreta, usa su historial si se repite el patrón, y propón empezar solo 2 minutos. Si es válida, valídala sin drama y sugiere cuándo recuperar el bloque.`,
    schema: {
      type: 'OBJECT',
      properties: { verdict: { type: 'STRING', enum: ['valid', 'excuse'] }, message: { type: 'STRING' } },
      required: ['verdict', 'message'],
    },
  })
}

/** 3. Respuesta cuando contesta "Jugando" a "¿Qué estás haciendo ahora?". */
export async function aiGamingNudge(c: AiContext, recentSlips: Slip[]) {
  const r = await generateJson<{ message: string }>({
    system: SYSTEM,
    prompt: `${describe(c)}

Respondió con honestidad que AHORA está jugando videojuegos, y su saldo de juego ganado es ${c.playBankMin} min.
Recaídas recientes: ${recentSlips.slice(-5).map(s => `${s.minutes} min con ${s.what}`).join('; ') || 'ninguna'}.
"message": máximo 2 frases, firmes y cálidas. Agradece la honestidad en pocas palabras. Si tiene saldo, pídele poner el temporizador de juego ya. Si no tiene, pídele guardar la partida y empezar 2 minutos del siguiente tema concreto.`,
    schema: { type: 'OBJECT', properties: { message: { type: 'STRING' } }, required: ['message'] },
  })
  return r.message
}

/** Resumen por hora del día de las señales de distracción (para el análisis de patrones). */
export function summarizePatterns(focus: FocusSession[], pings: Ping[], plan: PlanBlock[], slips: Slip[], days: number, today: string) {
  const since = addDays(today, -days)
  const hour = (t: number) => new Date(t).getHours()
  const byHour: Record<number, { estudio: number; salidas: number; jugando: number; saltados: number; recaidas: number }> = {}
  const row = (h: number) => (byHour[h] ??= { estudio: 0, salidas: 0, jugando: 0, saltados: 0, recaidas: 0 })
  const f = focus.filter(x => x.date >= since)
  for (const s of f) {
    row(hour(s.startedAt)).estudio += s.minutes ?? 0
    row(hour(s.startedAt)).salidas += s.leaves
  }
  for (const p of pings.filter(x => x.date >= since && x.answer === 'play')) row(hour(p.at)).jugando++
  for (const b of plan.filter(x => x.date >= since && x.skippedAt)) row(Number(b.time.slice(0, 2))).saltados++
  for (const s of slips.filter(x => x.date >= since)) row(hour(s.at)).recaidas += s.minutes
  return {
    dias: days,
    bloques: f.length,
    cumplidos: f.filter(x => x.result === 'done').length,
    porHora: byHour,
    distracciones: f.flatMap(x => x.notes ?? []).slice(-30),
    razonesParaSaltar: plan.filter(x => x.date >= since && x.skipReason).map(x => `${x.time}: ${x.skipReason}`).slice(-15),
    recaidas: slips.filter(x => x.date >= since).map(s => `${s.date} ${new Date(s.at).getHours()}h: ${s.minutes} min con ${s.what}`),
  }
}

/** 6. Horas de peligro: qué patrones hay y qué cambiar. */
export async function aiPatterns(c: AiContext, summary: ReturnType<typeof summarizePatterns>) {
  return generateJson<{ findings: string[]; actions: string[] }>({
    system: SYSTEM,
    prompt: `${describe(c)}

Datos de sus últimos ${summary.dias} días (por hora del día: minutos de estudio, salidas de la app durante bloques, veces que respondió "jugando", bloques saltados, minutos perdidos en recaídas):
${JSON.stringify(summary)}

"findings": 2 a 4 hallazgos concretos y basados en los datos (horas, frecuencias, excusas repetidas). Si hay pocos datos, dilo y da lo que se pueda.
"actions": 2 a 4 cambios concretos para mañana (p. ej. "a las 15:00 pon el bloque más fácil", "deja el control en otro cuarto después de almorzar"). Cada uno en una frase.`,
    schema: {
      type: 'OBJECT',
      properties: { findings: { type: 'ARRAY', items: { type: 'STRING' } }, actions: { type: 'ARRAY', items: { type: 'STRING' } } },
      required: ['findings', 'actions'],
    },
  })
}

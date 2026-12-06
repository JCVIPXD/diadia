import Dexie, { type EntityTable } from 'dexie'

export type Schedule =
  | { type: 'daily' }
  | { type: 'days'; days: number[] } // 0 = domingo … 6 = sábado
  | { type: 'weekly'; times: number } // N veces por semana, cualquier día

// 'partial': hábito numérico con avance pero sin llegar a la meta (no cuenta como cumplido).
export type Level = 'full' | 'tiny' | 'partial'

export type Period = 'morning' | 'afternoon' | 'evening'

export interface Pause {
  from: string // YYYY-MM-DD, inclusive
  to?: string // inclusive; sin valor = sigue en pausa
}

// Cada fila lleva updatedAt (y deletedAt como marca de borrado) para poder
// fusionar datos entre dispositivos: gana el cambio más reciente por fila.
export interface Habit {
  id: string
  name: string
  identity?: string // "Soy alguien que…"
  cue?: string // cuándo / dónde
  tiny?: string // versión mínima
  period?: Period // momento del día; sin valor = "durante el día"
  time?: string // HH:mm, hora del recordatorio
  goal?: { amount: number; unit: string } // hábito numérico: "8 vasos"
  pauses?: Pause[]
  schedule: Schedule
  createdAt: number
  updatedAt: number
  archivedAt?: number
  deletedAt?: number
}

// Una fila por hábito y día: el id es determinista, así dos dispositivos
// que marquen lo mismo producen la misma fila y no duplicados.
export interface Completion {
  id: string // `${habitId}_${date}`
  habitId: string
  date: string // YYYY-MM-DD, día local
  level: Level
  value?: number // solo hábitos numéricos
  updatedAt: number
  deletedAt?: number
}

// Tarea de una sola vez (no un hábito). Sin rachas ni "vencida": si no se
// termina, al día siguiente se decide pasarla a hoy o soltarla.
export interface Task {
  id: string
  title: string
  date: string // día planeado, YYYY-MM-DD
  createdAt: number
  doneAt?: number
  updatedAt: number
  deletedAt?: number
}

// Check-in de un día (id = la fecha): ánimo, energía, sueño y una nota.
export interface Checkin {
  id: string // YYYY-MM-DD
  mood?: number // 1–5
  energy?: number // 1–5
  bedtime?: string // HH:mm, a qué hora se acostó anoche
  wake?: string // HH:mm, a qué hora se levantó
  note?: string
  updatedAt: number
  deletedAt?: number
}

// Revisión semanal (id = el lunes de esa semana).
export interface Review {
  id: string // YYYY-MM-DD del lunes
  helped?: string
  hindered?: string
  updatedAt: number
  deletedAt?: number
}

// Bloque de estudio (modo Foco). Sin `endedAt` = está en curso (como mucho uno a la vez).
export type FocusResult = 'done' | 'half' | 'no'

export interface FocusSession {
  id: string
  date: string // día lógico en que empezó, YYYY-MM-DD
  intention: string // qué se va a hacer, en concreto
  prepId?: string // tema de la lista de preparación, si salió de ahí
  plannedMin: number
  startedAt: number
  endedAt?: number
  minutes?: number // minutos realmente estudiados (al cerrar)
  result?: FocusResult
  distractions: number // veces que tocó "Me distraje"
  notes?: string[] // qué lo distrajo (texto anotado en "Me distraje")
  leaves: number // veces que salió de la app durante el bloque
  updatedAt: number
  deletedAt?: number
}

// Bloque del plan del día, con hora. Hecho = tiene focusId (se empezó); saltado = skippedAt.
export interface PlanBlock {
  id: string
  date: string // día lógico
  time: string // HH:mm
  intention: string
  minutes: number
  nudge?: string // mensaje para el aviso insistente si no empieza a tiempo
  focusId?: string
  skippedAt?: number
  skipReason?: string
  createdAt: number
  updatedAt: number
  deletedAt?: number
}

// Sesión de juego con temporizador. Sin `endedAt` = jugando ahora.
export interface PlaySession {
  id: string
  date: string
  startedAt: number
  plannedMin: number
  endedAt?: number
  minutes?: number // minutos reales (incluye el tiempo de más)
  updatedAt: number
  deletedAt?: number
}

// Respuesta a "¿Qué estás haciendo ahora?".
export type PingAnswer = 'study' | 'rest' | 'play' | 'other'

export interface Ping {
  id: string
  date: string
  at: number
  answer: PingAnswer
  updatedAt: number
  deletedAt?: number
}

// Tiempo perdido que se reconoció con "Perdí el tiempo".
export interface Slip {
  id: string
  date: string
  at: number
  minutes: number
  what: string // 'juegos' | 'redes' | 'videos' | texto libre
  updatedAt: number
  deletedAt?: number
}

// Tema de la lista de preparación (p. ej. de la sustentación).
export interface PrepItem {
  id: string
  title: string
  createdAt: number
  doneAt?: number
  updatedAt: number
  deletedAt?: number
}

export const db = new Dexie('diadia') as Dexie & {
  habits: EntityTable<Habit, 'id'>
  completions: EntityTable<Completion, 'id'>
  tasks: EntityTable<Task, 'id'>
  checkins: EntityTable<Checkin, 'id'>
  reviews: EntityTable<Review, 'id'>
  focus: EntityTable<FocusSession, 'id'>
  prep: EntityTable<PrepItem, 'id'>
  plan: EntityTable<PlanBlock, 'id'>
  play: EntityTable<PlaySession, 'id'>
  pings: EntityTable<Ping, 'id'>
  slips: EntityTable<Slip, 'id'>
}

db.version(1).stores({
  habits: 'id, updatedAt',
  completions: 'id, habitId, date, updatedAt',
})
db.version(2).stores({
  tasks: 'id, date, updatedAt',
})
db.version(3).stores({
  checkins: 'id, updatedAt',
  reviews: 'id, updatedAt',
})
db.version(4).stores({
  focus: 'id, date, updatedAt',
  prep: 'id, updatedAt',
})
db.version(5).stores({
  plan: 'id, date, updatedAt',
  play: 'id, date, updatedAt',
  pings: 'id, date, updatedAt',
  slips: 'id, date, updatedAt',
})

export const SOFT_HABIT_LIMIT = 5

export type HabitInput = Pick<Habit, 'name' | 'identity' | 'cue' | 'tiny' | 'period' | 'time' | 'goal' | 'schedule'>

export async function saveHabit(input: HabitInput, id?: string) {
  const now = Date.now()
  if (id) {
    await db.habits.update(id, { ...input, updatedAt: now })
  } else {
    await db.habits.add({ ...input, id: crypto.randomUUID(), createdAt: now, updatedAt: now })
  }
}

export const archiveHabit = (id: string) =>
  db.habits.update(id, { archivedAt: Date.now(), updatedAt: Date.now() })

export const restoreHabit = (id: string) =>
  db.habits.update(id, { archivedAt: undefined, updatedAt: Date.now() })

export const deleteHabit = (id: string) =>
  db.habits.update(id, { deletedAt: Date.now(), updatedAt: Date.now() })

export const setPauses = (id: string, pauses: Pause[]) =>
  db.habits.update(id, { pauses, updatedAt: Date.now() })

/** level = null deshace la marca. `value` solo para hábitos numéricos. */
export async function setCompletion(habitId: string, date: string, level: Level | null, value?: number) {
  const id = `${habitId}_${date}`
  const now = Date.now()
  if (level) await db.completions.put({ id, habitId, date, level, value, updatedAt: now })
  else await db.completions.update(id, { deletedAt: now, updatedAt: now })
}

export function addTask(title: string, date: string) {
  const now = Date.now()
  return db.tasks.add({ id: crypto.randomUUID(), title, date, createdAt: now, updatedAt: now })
}

export const toggleTask = (id: string, done: boolean) =>
  db.tasks.update(id, { doneAt: done ? Date.now() : undefined, updatedAt: Date.now() })

export const moveTask = (id: string, date: string) => db.tasks.update(id, { date, updatedAt: Date.now() })

export const renameTask = (id: string, title: string) => db.tasks.update(id, { title, updatedAt: Date.now() })

export const dropTask = (id: string) => db.tasks.update(id, { deletedAt: Date.now(), updatedAt: Date.now() })

export const restoreTask = (id: string) => db.tasks.update(id, { deletedAt: undefined, updatedAt: Date.now() })

type CheckinPatch = Partial<Omit<Checkin, 'id' | 'updatedAt' | 'deletedAt'>>

/** Actualiza solo los campos indicados; `undefined` borra el campo. */
export async function saveCheckin(date: string, patch: CheckinPatch) {
  const prev = await db.checkins.get(date)
  await db.checkins.put({ ...prev, ...patch, id: date, updatedAt: Date.now(), deletedAt: undefined })
}

// ---------- modo Foco ----------

/** Empieza un bloque. Si quedó otro abierto (p. ej. se cerró la app), lo cierra antes. */
export async function startFocus(input: { date: string; intention: string; plannedMin: number; prepId?: string }) {
  const now = Date.now()
  const open = await db.focus.filter(f => !f.endedAt && !f.deletedAt).toArray()
  for (const f of open) {
    const minutes = Math.min(f.plannedMin, Math.round((now - f.startedAt) / 60_000))
    await db.focus.update(f.id, { endedAt: now, minutes, updatedAt: now })
  }
  const id = crypto.randomUUID()
  await db.focus.add({ ...input, id, startedAt: now, distractions: 0, leaves: 0, updatedAt: now })
  return id
}

export async function bumpFocus(id: string, field: 'distractions' | 'leaves') {
  const f = await db.focus.get(id)
  if (!f) return
  const patch = field === 'leaves' ? { leaves: f.leaves + 1 } : { distractions: f.distractions + 1 }
  await db.focus.update(id, { ...patch, updatedAt: Date.now() })
}

export async function addFocusNote(id: string, note: string) {
  const f = await db.focus.get(id)
  if (f) await db.focus.update(id, { notes: [...(f.notes ?? []), note], updatedAt: Date.now() })
}

// ---------- plan del día ----------

export type PlanInput = Pick<PlanBlock, 'time' | 'intention' | 'minutes' | 'nudge'>

/** Sustituye los bloques pendientes (no empezados ni saltados) de ese día por los nuevos. */
export async function replacePendingPlan(date: string, blocks: PlanInput[]) {
  const now = Date.now()
  await db.transaction('rw', db.plan, async () => {
    const pending = await db.plan.where('date').equals(date).filter(b => !b.deletedAt && !b.focusId && !b.skippedAt).toArray()
    for (const b of pending) await db.plan.update(b.id, { deletedAt: now, updatedAt: now })
    await db.plan.bulkAdd(blocks.map((b, i) => ({ ...b, id: crypto.randomUUID(), date, createdAt: now + i, updatedAt: now })))
  })
}

export function addPlanBlock(date: string, b: PlanInput) {
  const now = Date.now()
  return db.plan.add({ ...b, id: crypto.randomUUID(), date, createdAt: now, updatedAt: now })
}

export const linkPlanFocus = (id: string, focusId: string) => db.plan.update(id, { focusId, updatedAt: Date.now() })

export const skipPlanBlock = (id: string, skipReason: string) =>
  db.plan.update(id, { skippedAt: Date.now(), skipReason, updatedAt: Date.now() })

export const dropPlanBlock = (id: string) => db.plan.update(id, { deletedAt: Date.now(), updatedAt: Date.now() })

// ---------- juego, pings, recaídas ----------

export async function startPlay(date: string, plannedMin: number) {
  const now = Date.now()
  const id = crypto.randomUUID()
  await db.play.add({ id, date, startedAt: now, plannedMin, updatedAt: now })
  return id
}

export const stopPlay = (id: string, minutes: number) =>
  db.play.update(id, { endedAt: Date.now(), minutes, updatedAt: Date.now() })

export function addPing(date: string, answer: PingAnswer) {
  const now = Date.now()
  return db.pings.add({ id: crypto.randomUUID(), date, at: now, answer, updatedAt: now })
}

export function addSlip(date: string, minutes: number, what: string) {
  const now = Date.now()
  return db.slips.add({ id: crypto.randomUUID(), date, at: now, minutes, what, updatedAt: now })
}

export const finishFocus = (id: string, minutes: number, result: FocusResult) =>
  db.focus.update(id, { endedAt: Date.now(), minutes, result, updatedAt: Date.now() })

/** Alarga el bloque en curso (para "¿sigues?" tras el arranque de 2 minutos). */
export const extendFocus = (id: string, plannedMin: number) => db.focus.update(id, { plannedMin, updatedAt: Date.now() })

/** Descarta un bloque; si venía del plan del día, ese bloque vuelve a quedar pendiente. */
export async function cancelFocus(id: string) {
  const now = Date.now()
  await db.transaction('rw', db.focus, db.plan, async () => {
    await db.focus.update(id, { deletedAt: now, updatedAt: now })
    const linked = await db.plan.filter(b => b.focusId === id).toArray()
    for (const b of linked) await db.plan.update(b.id, { focusId: undefined, updatedAt: now })
  })
}

export function addPrep(title: string) {
  const now = Date.now()
  return db.prep.add({ id: crypto.randomUUID(), title, createdAt: now, updatedAt: now })
}

export async function addPrepMany(titles: string[]) {
  const now = Date.now()
  await db.prep.bulkAdd(titles.map((title, i) => ({ id: crypto.randomUUID(), title, createdAt: now + i, updatedAt: now })))
}

export const togglePrep = (id: string, done: boolean) =>
  db.prep.update(id, { doneAt: done ? Date.now() : undefined, updatedAt: Date.now() })

export const dropPrep = (id: string) => db.prep.update(id, { deletedAt: Date.now(), updatedAt: Date.now() })

export async function saveReview(weekStart: string, patch: Partial<Pick<Review, 'helped' | 'hindered'>>) {
  const prev = await db.reviews.get(weekStart)
  await db.reviews.put({ ...prev, ...patch, id: weekStart, updatedAt: Date.now(), deletedAt: undefined })
}

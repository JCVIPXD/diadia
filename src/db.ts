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

// Tarea de una sola vez (no un hábito): limpiar, estudiar, un trámite… Sin rachas: si no se
// termina, al día siguiente se decide pasarla a hoy o soltarla.
export interface Task {
  id: string
  title: string
  date?: string // día planeado, YYYY-MM-DD; sin valor = "sin fecha" (para cuando se pueda)
  time?: string // HH:mm: con hora entra en la agenda del día y avisa
  minutes?: number // duración estimada: es la del temporizador al empezarla
  area?: string // ver areas.ts
  nudge?: string // aviso insistente si no se empieza a tiempo (lo propone la IA)
  focusId?: string // último bloque de foco con que se trabajó
  skippedAt?: number
  skipReason?: string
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

// Bloque de foco con temporizador (de cualquier tarea). Sin `endedAt` = está en curso (como mucho uno a la vez).
export type FocusResult = 'done' | 'half' | 'no'

export interface FocusSession {
  id: string
  date: string // día lógico en que empezó, YYYY-MM-DD
  intention: string // qué se va a hacer, en concreto
  prepId?: string // (antiguo) tema de la lista de preparación
  taskId?: string // tarea en la que se trabajó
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

// (Antiguo) bloque del plan del día. Desde la versión 6 son tareas con hora; la tabla queda
// solo para leer copias viejas.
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

// (Antiguo) tema de la lista de preparación. Desde la versión 6 son tareas sin fecha.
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

// Los bloques del plan y los temas pasan a ser tareas (mismo id: convertir dos veces no duplica).
export const planToTask = (b: PlanBlock): Task => ({
  id: b.id, title: b.intention, date: b.date, time: b.time, minutes: b.minutes, area: 'estudio', nudge: b.nudge, focusId: b.focusId,
  skippedAt: b.skippedAt, skipReason: b.skipReason, doneAt: b.focusId ? b.updatedAt : undefined,
  createdAt: b.createdAt, updatedAt: b.updatedAt, deletedAt: b.deletedAt,
})
export const prepToTask = (p: PrepItem): Task => ({
  id: p.id, title: p.title, area: 'estudio', doneAt: p.doneAt, createdAt: p.createdAt, updatedAt: p.updatedAt, deletedAt: p.deletedAt,
})

db.version(6)
  .stores({ tasks: 'id, date, updatedAt' })
  .upgrade(async tx => {
    const plan = (await tx.table('plan').toArray()) as PlanBlock[]
    const prep = (await tx.table('prep').toArray()) as PrepItem[]
    await tx.table('tasks').bulkPut([...plan.filter(b => !b.deletedAt).map(planToTask), ...prep.filter(p => !p.deletedAt).map(prepToTask)])
  })

/** Convierte lo que haya en las tablas antiguas y aún no exista como tarea (p. ej. tras importar una copia vieja). */
export async function convertLegacy() {
  const [plan, prep] = await Promise.all([db.plan.filter(b => !b.deletedAt).toArray(), db.prep.filter(p => !p.deletedAt).toArray()])
  const rows = [...plan.map(planToTask), ...prep.map(prepToTask)]
  if (!rows.length) return
  const existing = await db.tasks.bulkGet(rows.map(r => r.id))
  await db.tasks.bulkPut(rows.filter((_, i) => !existing[i]))
}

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

export type TaskInput = Pick<Task, 'title' | 'date' | 'time' | 'minutes' | 'area' | 'nudge'>

export function addTask(input: TaskInput) {
  const now = Date.now()
  return db.tasks.add({ ...input, id: crypto.randomUUID(), createdAt: now, updatedAt: now })
}

/** `undefined` en un campo lo borra (p. ej. quitar la hora). */
export const updateTask = (id: string, patch: Partial<TaskInput>) => db.tasks.update(id, { ...patch, updatedAt: Date.now() })

export const skipTask = (id: string, skipReason: string) =>
  db.tasks.update(id, { skippedAt: Date.now(), skipReason, updatedAt: Date.now() })

export const unskipTask = (id: string) => db.tasks.update(id, { skippedAt: undefined, skipReason: undefined, updatedAt: Date.now() })

/** Bloque de un horario propuesto: `ref` = id de una tarea existente que se reprograma; sin ref = tarea nueva. */
export type ScheduleItem = Pick<Task, 'title' | 'time' | 'minutes' | 'area' | 'nudge'> & { ref?: string }

/** Aplica un horario al día: reprograma las tareas referidas y crea las nuevas. No borra nada. */
export async function applySchedule(date: string, items: ScheduleItem[]) {
  const now = Date.now()
  await db.transaction('rw', db.tasks, async () => {
    for (const [i, { ref, ...b }] of items.entries()) {
      if (ref && (await db.tasks.get(ref))) await db.tasks.update(ref, { date, time: b.time, minutes: b.minutes, nudge: b.nudge, skippedAt: undefined, updatedAt: now })
      else await db.tasks.add({ ...b, id: crypto.randomUUID(), date, createdAt: now + i, updatedAt: now })
    }
  })
}

export const toggleTask = (id: string, done: boolean) =>
  db.tasks.update(id, { doneAt: done ? Date.now() : undefined, updatedAt: Date.now() })

export const moveTask = (id: string, date?: string) => db.tasks.update(id, { date, updatedAt: Date.now() })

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
export async function startFocus(input: { date: string; intention: string; plannedMin: number; taskId?: string }) {
  const now = Date.now()
  const open = await db.focus.filter(f => !f.endedAt && !f.deletedAt).toArray()
  for (const f of open) {
    const minutes = Math.min(f.plannedMin, Math.round((now - f.startedAt) / 60_000))
    await db.focus.update(f.id, { endedAt: now, minutes, updatedAt: now })
  }
  const id = crypto.randomUUID()
  await db.focus.add({ ...input, id, startedAt: now, distractions: 0, leaves: 0, updatedAt: now })
  if (input.taskId) await db.tasks.update(input.taskId, { focusId: id, skippedAt: undefined, updatedAt: now })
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

/** Cierra el bloque; si se cumplió y venía de una tarea, la tarea queda hecha. */
export async function finishFocus(id: string, minutes: number, result: FocusResult) {
  const now = Date.now()
  await db.focus.update(id, { endedAt: now, minutes, result, updatedAt: now })
  const f = await db.focus.get(id)
  if (result === 'done' && f?.taskId) await db.tasks.update(f.taskId, { doneAt: now, updatedAt: now })
}

/** Alarga el bloque en curso (para "¿sigues?" tras el arranque de 2 minutos). */
export const extendFocus = (id: string, plannedMin: number) => db.focus.update(id, { plannedMin, updatedAt: Date.now() })

/** Descarta un bloque empezado sin querer; la tarea de la que venía no cambia. */
export async function cancelFocus(id: string) {
  const now = Date.now()
  await db.transaction('rw', db.focus, db.tasks, async () => {
    await db.focus.update(id, { deletedAt: now, updatedAt: now })
    const linked = await db.tasks.filter(t => t.focusId === id).toArray()
    for (const t of linked) await db.tasks.update(t.id, { focusId: undefined, updatedAt: now })
  })
}

export async function saveReview(weekStart: string, patch: Partial<Pick<Review, 'helped' | 'hindered'>>) {
  const prev = await db.reviews.get(weekStart)
  await db.reviews.put({ ...prev, ...patch, id: weekStart, updatedAt: Date.now(), deletedAt: undefined })
}

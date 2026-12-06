import type { FocusSession } from './db'
import { addDays, parseDate } from './habits'

// Lógica pura del modo Foco: cuenta regresiva, minutos por día, racha. Sin base de datos.

/** Días que faltan desde `todayStr` hasta `target` (0 = es hoy, negativo = ya pasó). */
export function daysUntil(todayStr: string, target: string) {
  return Math.round((parseDate(target).getTime() - parseDate(todayStr).getTime()) / 86_400_000)
}

/** Milisegundos que le quedan a un bloque (0 si ya terminó su tiempo). */
export function remainingMs(s: Pick<FocusSession, 'startedAt' | 'plannedMin'>, now: number) {
  return Math.max(0, s.startedAt + s.plannedMin * 60_000 - now)
}

/** Minutos que cuenta un bloque: los registrados al cerrarlo o, si sigue abierto, los transcurridos. */
export function sessionMinutes(s: FocusSession, now: number) {
  if (s.minutes !== undefined) return s.minutes
  return Math.min(s.plannedMin, Math.floor((now - s.startedAt) / 60_000))
}

/** Minutos de estudio por día lógico. */
export function minutesByDay(sessions: FocusSession[], now: number) {
  const out = new Map<string, number>()
  for (const s of sessions) out.set(s.date, (out.get(s.date) ?? 0) + sessionMinutes(s, now))
  return out
}

/**
 * Días seguidos con al menos `min` minutos de estudio, terminando hoy.
 * Hoy todavía no cuenta como fallo: si hoy aún no llegas, la racha es la que traías hasta ayer.
 */
export function studyStreak(byDay: Map<string, number>, todayStr: string, min = 25) {
  let day = (byDay.get(todayStr) ?? 0) >= min ? todayStr : addDays(todayStr, -1)
  let n = 0
  while ((byDay.get(day) ?? 0) >= min) {
    n++
    day = addDays(day, -1)
  }
  return n
}

export const formatClock = (ms: number) => {
  const total = Math.ceil(ms / 1000)
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

export const formatMinutes = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`)

/** Temas típicos para preparar una sustentación de tesis. */
export const THESIS_PREP = [
  'Explicar el problema y los objetivos en 1 minuto, sin leer',
  'Dominar la metodología: por qué este diseño, muestra e instrumentos',
  'Resultados: cifras y hallazgos clave de memoria',
  'Conclusiones y recomendaciones',
  'Limitaciones del estudio y cómo defenderlas',
  'Revisar y pulir las diapositivas',
  'Ensayo completo en voz alta con cronómetro',
  'Lista de preguntas probables del jurado con respuestas',
  'Segundo ensayo completo (idealmente con alguien escuchando)',
]

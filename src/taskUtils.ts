import { addDays } from './habits'

// Utilidades de fechas y duraciones para las tareas.

export const DURATIONS = [10, 15, 25, 45, 60, 90]

const shortDate = new Intl.DateTimeFormat('es', { weekday: 'short', day: 'numeric', month: 'short' })

/** "hoy", "mañana" o "vie 11 dic". */
export function dateLabel(date: string | undefined, today: string) {
  if (!date) return 'Sin fecha'
  if (date === today) return 'Hoy'
  if (date === addDays(today, 1)) return 'Mañana'
  if (date === addDays(today, -1)) return 'Ayer'
  const [y, m, d] = date.split('-').map(Number)
  return shortDate.format(new Date(y, m - 1, d))
}

/** Próximo cuarto de hora, como HH:mm (un campo de hora vacío se ve como un marco roto en Android). */
export function nextQuarter(now = Date.now()) {
  const t = new Date(now + 15 * 60_000)
  t.setMinutes(Math.ceil(t.getMinutes() / 15) * 15, 0, 0)
  return `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`
}

import { useEffect, useState, useSyncExternalStore } from 'react'
import { buildContext } from './ai'
import { primeAudio } from './alerts'
import { earnedPlayMin, nextPending, spentPlayMin } from './anti'
import { startFocus } from './db'
import { useAntiData, useFocusSessions, usePrep, useToday } from './hooks'
import { useSettings } from './settings'
import { daysUntil, minutesByDay } from './study'

// Estado compartido del modo Foco: el descanso en curso y los datos combinados que usan sus pantallas.

const BREAK_KEY = 'diadia:breakUntil'

function readBreak() {
  try {
    return Number(localStorage.getItem(BREAK_KEY)) || 0
  } catch {
    return 0
  }
}

let breakUntil = readBreak()
const listeners = new Set<() => void>()

/** Fin del descanso (ms); 0 = sin descanso. */
export function setBreakUntil(until: number) {
  breakUntil = until
  try {
    if (until) localStorage.setItem(BREAK_KEY, String(until))
    else localStorage.removeItem(BREAK_KEY)
  } catch {
    // sin localStorage el descanso dura solo esta sesión
  }
  listeners.forEach(l => l())
}

export const useBreakUntil = () =>
  useSyncExternalStore(
    cb => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => breakUntil,
  )

/** Reloj que se actualiza cada `ms` (y al volver a la app). */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const tick = () => setNow(Date.now())
    const id = setInterval(tick, ms)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [ms])
  return now
}

/** Todo lo que necesitan las pantallas del modo Foco. undefined mientras carga. */
export function useFocusData(now: number) {
  const sessions = useFocusSessions()
  const prep = usePrep()
  const anti = useAntiData()
  const day = useToday()
  const settings = useSettings()
  const breakEnd = useBreakUntil()
  if (!sessions || !prep || !anti) return undefined

  const byDay = minutesByDay(sessions, now)
  const todayMin = byDay.get(day) ?? 0
  const bank = earnedPlayMin(sessions, day, settings.playRatio) - spentPlayMin(anti.play, day, now)
  const daysLeft = settings.goalDate ? daysUntil(day, settings.goalDate) : null
  const ctx = () =>
    buildContext({
      now: new Date(now),
      date: day,
      goalTitle: settings.goalTitle,
      daysLeft,
      studyGoalMin: settings.studyGoalMin,
      studiedTodayMin: todayMin,
      playBankMin: bank,
      prep,
      plan: anti.plan,
    })

  return {
    sessions,
    prep,
    ...anti,
    day,
    settings,
    breakUntil: breakEnd,
    byDay,
    todayMin,
    bank,
    daysLeft,
    activeFocus: sessions.find(s => !s.endedAt),
    activePlay: anti.play.find(p => !p.endedAt),
    lastPingAt: anti.pings.at(-1)?.at,
    ctx,
  }
}

export type FocusData = NonNullable<ReturnType<typeof useFocusData>>

const STARTER = 'Abrir el material y hacer solo lo primero'

/** Lo siguiente concreto para estudiar: el bloque pendiente del plan, o el primer tema sin preparar. */
export function nextIntention(d: FocusData) {
  return nextPending(d.plan, d.day)?.intention ?? d.prep.find(p => !p.doneAt)?.title ?? STARTER
}

/** Empieza un arranque de 2 minutos con lo siguiente que toca. */
export async function startTwoMinutes(d: FocusData) {
  primeAudio()
  await startFocus({ date: d.day, intention: nextIntention(d), plannedMin: 2 })
}

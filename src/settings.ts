import { useSyncExternalStore } from 'react'
import { setRolloverHour } from './habits'

// Preferencias de este dispositivo (no se sincronizan ni van en la copia de seguridad).
export interface Settings {
  theme: 'auto' | 'light' | 'dark'
  rolloverHour: number // 0–6: hora a la que "cambia" el día
  bedtimeGoal: string // HH:mm, hora objetivo para acostarse
  bedtimeReminder: boolean // avisar 30 min antes (solo en la app Android)
  // Foco (temporizador de tareas)
  goalTitle: string // fecha importante opcional: "Entrega del proyecto"
  goalDate?: string // YYYY-MM-DD; sin valor = sin cuenta regresiva
  studyGoalMin: number // minutos de foco al día
  blockMin: number // duración del bloque de foco
  breakMin: number // duración del descanso
  // Anti-distracción
  playRatio: number // minutos de ocio ganados por minuto de foco (0.6 = 15 por bloque de 25)
  pingEnabled: boolean // preguntar "¿Qué estás haciendo ahora?"
  pingStart: string // HH:mm, desde cuándo preguntar
  pingEnd: string // HH:mm, hasta cuándo
  pingEvery: number // cada cuántos minutos
  // IA (Gemini). La clave vive solo en este dispositivo: no va en la copia ni en el código.
  geminiKey: string
  geminiModel: string
}

const KEY = 'diadia:settings'
const DEFAULTS: Settings = {
  theme: 'auto',
  rolloverHour: 4,
  bedtimeGoal: '23:00',
  bedtimeReminder: false,
  goalTitle: '',
  studyGoalMin: 180,
  blockMin: 25,
  breakMin: 5,
  playRatio: 0.6,
  pingEnabled: true,
  pingStart: '09:00',
  pingEnd: '22:00',
  pingEvery: 45,
  geminiKey: '',
  geminiModel: 'gemini-flash-latest',
}

function load(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {
    return DEFAULTS
  }
}

let current = load()
const listeners = new Set<() => void>()

function apply(s: Settings) {
  setRolloverHour(s.rolloverHour)
  if (typeof document !== 'undefined') document.documentElement.dataset.theme = s.theme // (en los tests no hay DOM)
}
apply(current)

export function updateSettings(patch: Partial<Settings>) {
  current = { ...current, ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    // sin localStorage el cambio dura solo esta sesión
  }
  apply(current)
  listeners.forEach(l => l())
}

export const getSettings = () => current

export function useSettings() {
  return useSyncExternalStore(
    cb => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => current,
  )
}

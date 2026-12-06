import { describe, expect, it } from 'vitest'
import type { FocusSession } from './db'
import { daysUntil, formatClock, formatMinutes, minutesByDay, remainingMs, sessionMinutes, studyStreak } from './study'

const session = (over: Partial<FocusSession>): FocusSession => ({
  id: 'x', date: '2026-12-05', intention: 'leer', plannedMin: 25, startedAt: 0, distractions: 0, leaves: 0, updatedAt: 0, ...over,
})

describe('daysUntil', () => {
  it('cuenta días de calendario', () => {
    expect(daysUntil('2026-12-05', '2026-12-11')).toBe(6)
    expect(daysUntil('2026-12-05', '2026-12-05')).toBe(0)
    expect(daysUntil('2026-12-05', '2026-12-04')).toBe(-1)
  })
  it('cruza meses y años', () => {
    expect(daysUntil('2026-12-30', '2027-01-02')).toBe(3)
  })
})

describe('bloques', () => {
  it('tiempo restante nunca negativo', () => {
    const s = session({ startedAt: 0, plannedMin: 25 })
    expect(remainingMs(s, 60_000)).toBe(24 * 60_000)
    expect(remainingMs(s, 99 * 60_000)).toBe(0)
  })
  it('minutos: los registrados si está cerrado, los transcurridos (con tope) si sigue abierto', () => {
    expect(sessionMinutes(session({ minutes: 12 }), 0)).toBe(12)
    expect(sessionMinutes(session({ startedAt: 0 }), 10.5 * 60_000)).toBe(10)
    expect(sessionMinutes(session({ startedAt: 0 }), 90 * 60_000)).toBe(25)
  })
  it('suma por día', () => {
    const m = minutesByDay([session({ minutes: 25 }), session({ minutes: 50 }), session({ date: '2026-12-04', minutes: 10 })], 0)
    expect(m.get('2026-12-05')).toBe(75)
    expect(m.get('2026-12-04')).toBe(10)
  })
})

describe('studyStreak', () => {
  const by = (o: Record<string, number>) => new Map(Object.entries(o))
  it('cuenta días seguidos hasta hoy', () => {
    expect(studyStreak(by({ '2026-12-05': 30, '2026-12-04': 60, '2026-12-03': 25 }), '2026-12-05')).toBe(3)
  })
  it('hoy sin estudiar aún no rompe la racha', () => {
    expect(studyStreak(by({ '2026-12-04': 60, '2026-12-03': 25 }), '2026-12-05')).toBe(2)
  })
  it('un día por debajo del mínimo la corta', () => {
    expect(studyStreak(by({ '2026-12-05': 30, '2026-12-04': 10, '2026-12-03': 60 }), '2026-12-05')).toBe(1)
  })
})

describe('formatos', () => {
  it('reloj y minutos', () => {
    expect(formatClock(25 * 60_000)).toBe('25:00')
    expect(formatClock(61_500)).toBe('01:02')
    expect(formatMinutes(45)).toBe('45 min')
    expect(formatMinutes(120)).toBe('2 h')
    expect(formatMinutes(135)).toBe('2 h 15 min')
  })
})

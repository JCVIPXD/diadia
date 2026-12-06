import { describe, expect, it } from 'vitest'
import {
  blockStatus, daysLeftText, earnedPlayMin, minutesLate, nextPending, pingDue, planAntiNotifications, spentPlayMin, type AntiInput,
} from './anti'
import type { FocusSession, PlanBlock, PlaySession } from './db'

const DAY = '2026-12-05'
const at = (h: number, m = 0) => new Date(2026, 11, 5, h, m)

const focus = (over: Partial<FocusSession>): FocusSession => ({
  id: 'f', date: DAY, intention: 'leer', plannedMin: 25, startedAt: 0, endedAt: 1, minutes: 25, result: 'done', distractions: 0, leaves: 0, updatedAt: 0, ...over,
})
const block = (over: Partial<PlanBlock>): PlanBlock => ({
  id: 'b', date: DAY, time: '10:00', intention: 'metodología', minutes: 25, createdAt: 0, updatedAt: 0, ...over,
})
const play = (over: Partial<PlaySession>): PlaySession => ({ id: 'p', date: DAY, startedAt: 0, plannedMin: 15, updatedAt: 0, ...over })

describe('saldo de juego', () => {
  it('gana una parte de cada bloque terminado, salvo los no cumplidos', () => {
    const f = [focus({ minutes: 25 }), focus({ minutes: 50, result: 'half' }), focus({ minutes: 25, result: 'no' }), focus({ date: '2026-12-04' })]
    expect(earnedPlayMin(f, DAY, 0.6)).toBe(15 + 30)
  })
  it('no cuenta bloques abiertos', () => {
    expect(earnedPlayMin([focus({ endedAt: undefined })], DAY, 0.6)).toBe(0)
  })
  it('gasta lo jugado, incluido el tiempo de más de una sesión abierta', () => {
    const now = at(20, 40).getTime()
    const p = [play({ minutes: 20 }), play({ id: 'q', startedAt: at(20).getTime(), plannedMin: 15 })]
    expect(spentPlayMin(p, DAY, now)).toBe(20 + 40)
  })
})

describe('plan', () => {
  it('estado y siguiente pendiente por hora', () => {
    const plan = [block({ id: 'a', time: '11:00' }), block({ id: 'b', time: '09:00', focusId: 'x' }), block({ id: 'c', time: '10:00' }), block({ id: 'd', time: '08:00', skippedAt: 1 })]
    expect(blockStatus(plan[1])).toBe('done')
    expect(blockStatus(plan[3])).toBe('skipped')
    expect(nextPending(plan, DAY)?.id).toBe('c')
  })
  it('minutos de retraso', () => {
    expect(minutesLate(block({ time: '10:00' }), at(10, 12), 4)).toBe(12)
    expect(minutesLate(block({ time: '10:00' }), at(9, 30), 4)).toBe(-30)
  })
  it('texto de días restantes', () => {
    expect(daysLeftText(5, 'Sustentación de tesis')).toBe('Faltan 5 días para tu sustentación de tesis.')
    expect(daysLeftText(1, 'X')).toBe('Mañana es tu x.')
    expect(daysLeftText(null, 'X')).toBe('')
  })
})

const pingOpts = { enabled: true, pingStart: '09:00', pingEnd: '22:00', pingEvery: 45, rolloverHour: 4, todayStr: DAY }

describe('pingDue', () => {
  it('pregunta tras el intervalo desde el inicio o desde la última respuesta', () => {
    expect(pingDue({ ...pingOpts, now: at(9, 30), busy: false })).toBe(false)
    expect(pingDue({ ...pingOpts, now: at(9, 45), busy: false })).toBe(true)
    expect(pingDue({ ...pingOpts, now: at(12), lastPingAt: at(11, 30).getTime(), busy: false })).toBe(false)
    expect(pingDue({ ...pingOpts, now: at(12, 20), lastPingAt: at(11, 30).getTime(), busy: false })).toBe(true)
  })
  it('no pregunta fuera del horario, ocupado o desactivado', () => {
    expect(pingDue({ ...pingOpts, now: at(23), busy: false })).toBe(false)
    expect(pingDue({ ...pingOpts, now: at(12), busy: true })).toBe(false)
    expect(pingDue({ ...pingOpts, enabled: false, now: at(12), busy: false })).toBe(false)
  })
})

describe('planAntiNotifications', () => {
  const base: AntiInput = { ...pingOpts, enabled: false, now: at(9), goalTitle: 'Sustentación', daysLeft: 5, breakUntil: 0, plan: [] }
  const titles = (i: AntiInput) => planAntiNotifications(i).map(r => r.title)

  it('avisa a la hora del bloque y otra vez si no empieza', () => {
    const r = planAntiNotifications({ ...base, plan: [block({ time: '10:00' })] })
    expect(r.map(x => x.at.getTime())).toEqual([at(10).getTime(), at(10, 10).getTime()])
    expect(r[1].body).toContain('Faltan 5 días')
  })
  it('no avisa de bloques hechos, saltados ni pasados', () => {
    expect(planAntiNotifications({ ...base, plan: [block({ focusId: 'x' }), block({ id: 'c', skippedAt: 1 }), block({ id: 'd', time: '08:00' })] })).toEqual([])
  })
  it('juego: aviso a 5 min, al final y escalando el tiempo de más', () => {
    const t = titles({ ...base, play: play({ startedAt: at(9).getTime(), plannedMin: 15 }) })
    expect(t[0]).toBe('Te quedan 5 min de juego')
    expect(t[1]).toBe('Se acabó tu tiempo de juego')
    expect(t).toContain('Llevas 20 min de más jugando')
  })
  it('pings cada intervalo, sin pisar un bloque en curso', () => {
    const r = planAntiNotifications({ ...base, enabled: true, now: at(21) })
    const todays = r.filter(x => x.at.getDate() === 5).map(x => x.at.getHours() * 60 + x.at.getMinutes())
    expect(todays).toEqual([21 * 60 + 45])
    expect(r.filter(x => x.at.getDate() === 6)[0].at.getTime()).toBe(new Date(2026, 11, 6, 9, 45).getTime())
    const busy = planAntiNotifications({ ...base, enabled: true, now: at(21), focus: focus({ endedAt: undefined, startedAt: at(21, 30).getTime(), plannedMin: 25 }) })
    expect(busy.some(x => x.title.startsWith('¿Qué') && x.at.getTime() === at(21, 45).getTime())).toBe(false)
  })
  it('ids estables: recalcular da los mismos', () => {
    const i = { ...base, plan: [block({})] }
    expect(planAntiNotifications(i).map(r => r.id)).toEqual(planAntiNotifications(i).map(r => r.id))
  })
})

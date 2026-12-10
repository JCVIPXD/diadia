import { afterEach, describe, expect, it, vi } from 'vitest'
import { sanitizeBlocks } from './ai'
import type { Task } from './db'
import { AiError, generateJson } from './gemini'
import { updateSettings } from './settings'

describe('sanitizeBlocks', () => {
  it('descarta horas inválidas o pasadas, redondea duraciones y ordena', () => {
    const r = sanitizeBlocks(
      [
        { time: '11:00', title: ' b ', minutes: 33, area: 'casa' },
        { time: '09:00', title: 'pasado', minutes: 25 },
        { time: '10:30', title: 'a', minutes: 47, nudge: 'ya', area: 'inventada' },
        { time: '10h', title: 'mal', minutes: 25 },
        { time: '12:00', title: '  ', minutes: 25 },
      ],
      '10:00',
    )
    expect(r).toEqual([
      { ref: undefined, time: '10:30', title: 'a', minutes: 45, area: undefined, nudge: 'ya' },
      { ref: undefined, time: '11:00', title: 'b', minutes: 30, area: 'casa', nudge: undefined },
    ])
  })

  it('convierte el número de una pendiente en su id, sin repetirla, y conserva su título', () => {
    const refs: Task[] = [{ id: 't1', title: 'Lavar ropa', area: 'casa', createdAt: 0, updatedAt: 0 }]
    const r = sanitizeBlocks(
      [
        { ref: 1, time: '10:00', title: 'lavar la ropa blanca', minutes: 20 },
        { ref: 1, time: '11:00', title: 'otra vez', minutes: 20 },
        { ref: 9, time: '12:00', title: 'nueva', minutes: 20 },
      ],
      '09:00',
      refs,
    )
    expect(r.map(b => [b.ref, b.title, b.area])).toEqual([['t1', 'Lavar ropa', 'casa'], [undefined, 'otra vez', undefined], [undefined, 'nueva', undefined]])
  })
})

describe('generateJson', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('sin clave avisa en lugar de llamar', async () => {
    updateSettings({ geminiKey: '' })
    await expect(generateJson({ system: '', prompt: '', schema: { type: 'STRING' } })).rejects.toBeInstanceOf(AiError)
  })

  it('manda la clave en la cabecera y lee el JSON (ignorando los "pensamientos")', async () => {
    updateSettings({ geminiKey: 'k', geminiModel: 'gemini-flash-latest' })
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'pienso…', thought: true }, { text: '{"message":"hola"}' }] } }] })),
    )
    vi.stubGlobal('fetch', fetchMock)
    const r = await generateJson<{ message: string }>({ system: 's', prompt: 'p', schema: { type: 'STRING' } })
    expect(r.message).toBe('hola')
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toContain('models/gemini-flash-latest:generateContent')
    expect(url).not.toContain('k')
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('k')
  })

  it('traduce el límite de uso a un mensaje claro', async () => {
    updateSettings({ geminiKey: 'k' })
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 429 })))
    await expect(generateJson({ system: '', prompt: '', schema: { type: 'STRING' } })).rejects.toThrow('límite')
  })
})

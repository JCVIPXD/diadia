import { afterEach, describe, expect, it, vi } from 'vitest'
import { sanitizeBlocks } from './ai'
import { AiError, generateJson } from './gemini'
import { updateSettings } from './settings'

describe('sanitizeBlocks', () => {
  it('descarta horas inválidas o pasadas, redondea duraciones y ordena', () => {
    const r = sanitizeBlocks(
      [
        { time: '11:00', intention: ' b ', minutes: 30 },
        { time: '09:00', intention: 'pasado', minutes: 25 },
        { time: '10:30', intention: 'a', minutes: 45, nudge: 'ya' },
        { time: '10h', intention: 'mal', minutes: 25 },
        { time: '12:00', intention: '  ', minutes: 25 },
      ],
      '10:00',
    )
    expect(r).toEqual([
      { time: '10:30', intention: 'a', minutes: 50, nudge: 'ya' },
      { time: '11:00', intention: 'b', minutes: 25, nudge: undefined },
    ])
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

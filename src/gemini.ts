import { getSettings, updateSettings } from './settings'

// Cliente mínimo de la API de Gemini, llamado desde el propio dispositivo con la clave del usuario.
// La clave va en una cabecera (no en la URL) y solo se envía a Google.

const API = 'https://generativelanguage.googleapis.com/v1beta'
const TIMEOUT_MS = 30_000

export class AiError extends Error {}

export const aiEnabled = () => !!getSettings().geminiKey.trim()

async function call(path: string, init: RequestInit = {}) {
  const key = getSettings().geminiKey.trim()
  if (!key) throw new AiError('Falta tu clave de Gemini (Foco → Ajustes → IA).')
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  let res: Response
  try {
    res = await fetch(`${API}/${path}`, {
      ...init,
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key, ...init.headers },
    })
  } catch (e) {
    throw new AiError(e instanceof DOMException && e.name === 'AbortError' ? 'La IA tardó demasiado. Intenta de nuevo.' : 'Sin conexión con la IA.')
  } finally {
    clearTimeout(timer)
  }
  if (res.ok) return res.json()
  let msg = ''
  try {
    msg = (await res.json())?.error?.message ?? ''
  } catch {
    // respuesta sin JSON
  }
  if (res.status === 400 && /api key/i.test(msg)) throw new AiError('La clave de Gemini no es válida.')
  if (res.status === 403) throw new AiError('La clave no tiene permiso para usar Gemini.')
  if (res.status === 404) throw new AiError(`El modelo "${getSettings().geminiModel}" no existe para tu clave. Elige otro en Ajustes → IA.`)
  if (res.status === 429) throw new AiError('Llegaste al límite de uso de Gemini. Espera un minuto.')
  throw new AiError(`Error de la IA (${res.status}). ${msg}`.trim())
}

/** Esquema de respuesta (subconjunto de OpenAPI que acepta Gemini). */
export type Schema =
  | { type: 'STRING'; enum?: string[]; description?: string }
  | { type: 'INTEGER'; description?: string }
  | { type: 'ARRAY'; items: Schema; description?: string }
  | { type: 'OBJECT'; properties: Record<string, Schema>; required?: string[]; description?: string }

/** Pide una respuesta JSON con la forma de `schema`. */
export async function generateJson<T>(opts: { system: string; prompt: string; schema: Schema; temperature?: number }): Promise<T> {
  const model = getSettings().geminiModel.replace(/^models\//, '')
  const data = await call(`models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: opts.system }] },
      contents: [{ role: 'user', parts: [{ text: opts.prompt }] }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: opts.schema, temperature: opts.temperature ?? 0.7 },
    }),
  })
  const parts: { text?: string; thought?: boolean }[] = data?.candidates?.[0]?.content?.parts ?? []
  const text = parts.filter(p => !p.thought && p.text).map(p => p.text).join('')
  if (!text) {
    const reason = data?.promptFeedback?.blockReason ?? data?.candidates?.[0]?.finishReason
    throw new AiError(reason ? `La IA no respondió (${reason}).` : 'La IA no respondió.')
  }
  try {
    return JSON.parse(text) as T
  } catch {
    throw new AiError('La IA respondió algo que no se pudo leer. Intenta de nuevo.')
  }
}

/**
 * Comprueba la clave listando los modelos. Devuelve los modelos de texto disponibles y,
 * si el elegido no está entre ellos, cambia a uno "flash" (rápido y con cuota gratuita).
 */
export async function checkKey() {
  const data = await call('models?pageSize=200')
  const models: string[] = (data?.models ?? [])
    .filter((m: { supportedGenerationMethods?: string[] }) => m.supportedGenerationMethods?.includes('generateContent'))
    .map((m: { name: string }) => m.name.replace(/^models\//, ''))
    .filter((n: string) => n.startsWith('gemini') && !/(image|tts|audio|live|embedding|vision)/.test(n))
  const current = getSettings().geminiModel
  if (!models.includes(current)) {
    const flash = models.includes('gemini-flash-latest')
      ? 'gemini-flash-latest'
      : models.filter(n => n.includes('flash') && !n.includes('lite') && !n.includes('preview')).sort().reverse()[0]
    if (flash) updateSettings({ geminiModel: flash })
  }
  return models
}

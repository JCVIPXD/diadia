import { useState } from 'react'
import { askNotificationPermission } from './alerts'
import { AiError, checkKey } from './gemini'
import { remindersAvailable } from './reminders'
import { updateSettings, useSettings } from './settings'
import { formatMinutes } from './study'

/** Ajustes del día: foco, ocio, fecha importante, avisos e IA. */
export default function FocusSettings() {
  const s = useSettings()
  const [key, setKey] = useState(s.geminiKey)
  const [models, setModels] = useState<string[]>([])
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null)
  const [checking, setChecking] = useState(false)
  const [perm, setPerm] = useState(() => ('Notification' in window ? Notification.permission : 'unsupported'))

  async function saveKey() {
    const k = key.trim()
    updateSettings({ geminiKey: k })
    if (!k) {
      setStatus(null)
      setModels([])
      return
    }
    setChecking(true)
    try {
      const list = await checkKey()
      setModels(list)
      setStatus({ ok: true, text: 'Clave válida. La IA está activa.' })
    } catch (e) {
      setStatus({ ok: false, text: e instanceof AiError ? e.message : 'No se pudo comprobar la clave.' })
    } finally {
      setChecking(false)
    }
  }

  return (
    <div className="settings-groups">
      <section>
      <h2>Foco y ocio</h2>
      <div className="card stack">
        <div className="field">
          <label htmlFor="study-goal">Meta de foco al día <span className="hint">(tiempo con temporizador, en cualquier área)</span></label>
          <select id="study-goal" value={s.studyGoalMin} onChange={e => updateSettings({ studyGoalMin: Number(e.target.value) })}>
            {[60, 90, 120, 150, 180, 240, 300, 360].map(m => <option key={m} value={m}>{formatMinutes(m)}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="block-min">Duración habitual de un bloque</label>
          <select id="block-min" value={s.blockMin} onChange={e => updateSettings({ blockMin: Number(e.target.value) })}>
            {[15, 25, 45, 60].map(m => <option key={m} value={m}>{m} min</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="break-min">Descanso después de un bloque</label>
          <select id="break-min" value={s.breakMin} onChange={e => updateSettings({ breakMin: Number(e.target.value) })}>
            {[3, 5, 10, 15].map(m => <option key={m} value={m}>{m} min</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="play-ratio">Ocio que gana cada minuto de foco <span className="hint">(juegos, redes, videos)</span></label>
          <select id="play-ratio" value={s.playRatio} onChange={e => updateSettings({ playRatio: Number(e.target.value) })}>
            {[0.2, 0.4, 0.6, 0.8, 1].map(r => (
              <option key={r} value={r}>{Math.round(r * 100)}% (25 min de foco → {Math.round(25 * r)} min)</option>
            ))}
          </select>
        </div>
      </div>
      </section>

      <section>
      <h2>Fecha importante <span className="count">· opcional</span></h2>
      <div className="card stack">
        <p className="hint">Un examen, una entrega, un viaje… Si la pones, Hoy muestra cuántos días faltan.</p>
        <div className="field">
          <label htmlFor="goal-title">Qué es</label>
          <input id="goal-title" type="text" defaultValue={s.goalTitle} placeholder="Ej: entrega del proyecto" onBlur={e => updateSettings({ goalTitle: e.target.value.trim() })} />
        </div>
        <div className="field">
          <label htmlFor="goal-date">Fecha</label>
          <input id="goal-date" type="date" value={s.goalDate ?? ''} onChange={e => updateSettings({ goalDate: e.target.value || undefined })} />
        </div>
        {s.goalDate && <button type="button" className="link inline muted" onClick={() => updateSettings({ goalDate: undefined })}>Quitar la fecha</button>}
      </div>
      </section>

      <section>
      <h2>Avisos</h2>
      <div className="card stack">
        <div className="field">
          <span>"¿Qué estás haciendo ahora?"</span>
          <div className="seg">
            <button type="button" aria-pressed={!s.pingEnabled} onClick={() => updateSettings({ pingEnabled: false })}>No preguntar</button>
            <button type="button" aria-pressed={s.pingEnabled} onClick={() => updateSettings({ pingEnabled: true })}>Preguntar</button>
          </div>
          {s.pingEnabled && (
            <div className="ping-cfg">
              <label>De <input type="time" value={s.pingStart} onChange={e => e.target.value && updateSettings({ pingStart: e.target.value })} /></label>
              <label>a <input type="time" value={s.pingEnd} onChange={e => e.target.value && updateSettings({ pingEnd: e.target.value })} /></label>
              <label>cada
                <select value={s.pingEvery} onChange={e => updateSettings({ pingEvery: Number(e.target.value) })}>
                  {[20, 30, 45, 60, 90].map(m => <option key={m} value={m}>{m} min</option>)}
                </select>
              </label>
            </div>
          )}
          <span className="hint">Te pregunta de vez en cuando para sacarte del piloto automático. No pregunta mientras estás en un bloque, en un descanso o en tu ocio con temporizador.</span>
        </div>

        <div className="field">
          <span>Notificaciones</span>
          {remindersAvailable() ? (
            <button type="button" className="btn ghost outline" onClick={() => askNotificationPermission()}>Permitir notificaciones</button>
          ) : perm === 'granted' ? (
            <span className="hint">Activadas. En el navegador solo llegan con diadia abierta (aunque sea en otra pestaña); para avisos con la app cerrada usa la app de Android.</span>
          ) : perm === 'unsupported' ? (
            <span className="hint">Este navegador no permite notificaciones.</span>
          ) : (
            <button
              type="button"
              className="btn ghost outline"
              onClick={async () => {
                await askNotificationPermission()
                setPerm(Notification.permission)
              }}
            >
              Permitir notificaciones
            </button>
          )}
        </div>

      </div>
      </section>

      <section>
      <h2>Inteligencia artificial</h2>
      <div className="card stack">
        <div className="field ai-field">
          <label htmlFor="gemini-key">Clave de API de Gemini</label>
          <div className="add">
            <input
              id="gemini-key"
              type="password"
              autoComplete="off"
              value={key}
              onChange={e => setKey(e.target.value)}
              placeholder="Pega tu clave de Google AI Studio"
            />
            <button type="button" className="btn" disabled={checking || key.trim() === s.geminiKey && !!status?.ok} onClick={saveKey}>
              {checking ? '…' : 'Guardar'}
            </button>
          </div>
          {status && <span className={`hint${status.ok ? ' ok' : ' risk'}`}>{status.text}</span>}
          {models.length > 0 && (
            <label className="hint">
              Modelo
              <select value={s.geminiModel} onChange={e => updateSettings({ geminiModel: e.target.value })}>
                {models.map(m => <option key={m} value={m}>{m}</option>)}
              </select>
            </label>
          )}
          <span className="hint">
            Consíguela gratis en aistudio.google.com → "Get API key". Se guarda solo en este dispositivo: no va en la copia de seguridad ni en GitHub.
            Al usar la IA se envía a Google lo necesario (tus tareas, horarios y lo que escribas); el resto sigue sin salir del dispositivo.
          </span>
          {s.geminiKey && (
            <button type="button" className="link muted" onClick={() => { setKey(''); updateSettings({ geminiKey: '' }); setStatus(null); setModels([]) }}>
              Quitar la clave
            </button>
          )}
        </div>
      </div>
      </section>
    </div>
  )
}

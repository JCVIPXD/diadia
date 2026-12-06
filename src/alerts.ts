import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'

// Avisos del modo Foco: sonido, vibración, notificación y pantalla siempre encendida.

let ctx: AudioContext | null = null

/** Tres tonos suaves. Hay que haber tocado la pantalla antes (lo exige el navegador). */
export function chime() {
  try {
    ctx ??= new AudioContext()
    const t0 = ctx.currentTime
    ;[0, 0.25, 0.5].forEach((dt, i) => {
      const osc = ctx!.createOscillator()
      const gain = ctx!.createGain()
      osc.frequency.value = [660, 880, 990][i]
      gain.gain.setValueAtTime(0.0001, t0 + dt)
      gain.gain.exponentialRampToValueAtTime(0.3, t0 + dt + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 0.4)
      osc.connect(gain).connect(ctx!.destination)
      osc.start(t0 + dt)
      osc.stop(t0 + dt + 0.45)
    })
  } catch {
    // sin audio: queda la vibración y la notificación
  }
  try {
    navigator.vibrate?.([200, 100, 200])
  } catch {
    // sin vibración
  }
}

/** Desbloquea el audio con un toque del usuario (llamar al empezar un bloque). */
export function primeAudio() {
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') ctx.resume()
  } catch {
    // sin audio
  }
}

const native = () => Capacitor.isNativePlatform()

/** En el navegador, pide permiso de notificaciones (una vez). */
export async function askNotificationPermission() {
  if (native()) {
    const p = await LocalNotifications.checkPermissions()
    if (p.display !== 'granted') await LocalNotifications.requestPermissions()
    return
  }
  if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission()
}

/** Notificación inmediata en el navegador, solo si la app no está a la vista. */
export function notifyNow(title: string, body: string) {
  if (native() || !('Notification' in window) || Notification.permission !== 'granted' || !document.hidden) return
  try {
    new Notification(title, { body, tag: 'diadia-focus' })
  } catch {
    // algunos navegadores móviles solo permiten notificar desde el service worker
  }
}

/** Marca de las notificaciones de este módulo (los recordatorios de hábitos no las tocan). */
export const ANTI_OWNER = 'anti'
const CHANNEL = 'habitos'

/** En Android sustituye todas las notificaciones del modo anti-distracción por `list`. */
export async function applyAntiNotifications(list: { id: number; at: Date; title: string; body: string }[]) {
  if (!native()) return
  try {
    if ((await LocalNotifications.checkPermissions()).display !== 'granted') return
    await LocalNotifications.createChannel({ id: CHANNEL, name: 'Hábitos y sueño', importance: 4 })
    const pending = (await LocalNotifications.getPending()).notifications.filter(n => n.extra?.owner === ANTI_OWNER)
    if (pending.length) await LocalNotifications.cancel({ notifications: pending.map(n => ({ id: n.id })) })
    if (list.length === 0) return
    await LocalNotifications.schedule({
      notifications: list.map(r => ({
        id: r.id,
        title: r.title,
        body: r.body,
        channelId: CHANNEL,
        extra: { owner: ANTI_OWNER },
        schedule: { at: r.at, allowWhileIdle: true },
      })),
    })
  } catch (e) {
    console.error('No se pudieron programar los avisos del modo Foco', e)
  }
}
/** Mantiene la pantalla encendida mientras `on` sea true (si el navegador lo permite). */
export function keepAwake(on: () => boolean) {
  let lock: WakeLockSentinel | null = null
  const request = async () => {
    if (!on() || document.hidden || !('wakeLock' in navigator)) return
    try {
      lock = await navigator.wakeLock.request('screen')
    } catch {
      // sin permiso o sin soporte
    }
  }
  request()
  document.addEventListener('visibilitychange', request)
  return () => {
    document.removeEventListener('visibilitychange', request)
    lock?.release().catch(() => {})
  }
}

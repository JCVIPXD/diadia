import { useSyncExternalStore } from 'react'
import { Capacitor } from '@capacitor/core'
import { registerSW } from 'virtual:pwa-register'

// Aviso de "nueva versión disponible". En vez de recargar sola (podría cortarte a mitad de algo),
// la app pregunta. En la web la trae el service worker; en la app de Android se compara la versión
// instalada con la última publicada en GitHub y se ofrece descargar el APK.

/** Enlace fijo al APK más reciente (lo publica scripts/release-apk.mjs). */
export const APK_URL = 'https://github.com/JCVIPXD/diadia/releases/latest/download/diadia.apk'
const LATEST_API = 'https://api.github.com/repos/JCVIPXD/diadia/releases/latest'

/** Versión de este APK ("v2026.12.09-2330"); vacía en la web y en builds sin publicar. */
export const APP_BUILD: string = import.meta.env.VITE_APP_BUILD ?? ''

export const isNativeApp = () => Capacitor.isNativePlatform()

let updateSW: ((reload?: boolean) => Promise<void>) | undefined
let ready: 'web' | 'apk' | null = null
const listeners = new Set<() => void>()

function setReady(kind: 'web' | 'apk') {
  ready = kind
  listeners.forEach(l => l())
}

/** Etiqueta de la última versión publicada del APK, o null si no se pudo saber (sin internet…). */
export async function latestApk(): Promise<string | null> {
  try {
    const r = await fetch(LATEST_API, { headers: { Accept: 'application/vnd.github+json' } })
    if (!r.ok) return null
    return ((await r.json()) as { tag_name?: string }).tag_name ?? null
  } catch {
    return null
  }
}

/** Las etiquetas tienen formato fijo (vAAAA.MM.DD-HHMM), así que se comparan como texto. */
export const isNewer = (latest: string | null, current: string) => !!latest && latest > current

export function initUpdates() {
  if (isNativeApp()) {
    // Una consulta al abrir; un APK de desarrollo (sin versión) no avisa.
    if (APP_BUILD) latestApk().then(tag => isNewer(tag, APP_BUILD) && setReady('apk'))
    return
  }
  updateSW = registerSW({
    immediate: true,
    onNeedRefresh: () => setReady('web'),
  })
}

export function applyUpdate() {
  if (ready === 'apk') window.location.href = APK_URL // Android lo abre en el navegador y lo descarga
  else updateSW?.(true)
}

export function useUpdateReady() {
  return useSyncExternalStore(
    cb => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => ready,
  )
}

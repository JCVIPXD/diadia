import { useState } from 'react'
import { APK_URL, APP_BUILD, isNativeApp, isNewer, latestApk } from './updates'

/** Ajustes → App de Android: descargar el APK (en la web) o buscar una versión nueva (en la app). */
export default function AppDownload() {
  const native = isNativeApp()
  const [status, setStatus] = useState<string | null>(null)
  const [newer, setNewer] = useState(false)
  const [checking, setChecking] = useState(false)

  async function check() {
    setChecking(true)
    const tag = await latestApk()
    setChecking(false)
    if (!tag) return setStatus('No se pudo consultar. ¿Tienes internet?')
    const n = isNewer(tag, APP_BUILD)
    setNewer(n)
    setStatus(n ? `Hay una versión nueva (${tag.slice(1)}).` : 'Ya tienes la última versión.')
  }

  return (
    <section>
      <h2>App de Android</h2>
      <div className="card stack-s">
        {native ? (
          <>
            <p className="sub">Versión instalada: {APP_BUILD ? APP_BUILD.slice(1) : 'de desarrollo'}</p>
            {newer ? (
              <a className="btn block center" href={APK_URL}>Descargar la versión nueva</a>
            ) : (
              <button className="btn ghost outline block" disabled={checking} onClick={check}>{checking ? 'Buscando…' : 'Buscar versión nueva'}</button>
            )}
            {status && <p className="hint">{status}</p>}
            <p className="hint">Al abrir el archivo descargado, Android la instala encima de esta sin borrar tus datos.</p>
          </>
        ) : (
          <>
            <p className="sub">Con la app instalada te llegan los avisos aunque diadia esté cerrada (tareas con hora, fin del ocio, recordatorios).</p>
            <a className="btn block center" href={APK_URL}>Descargar para Android</a>
            <p className="hint">
              Ábrela desde el celular. Android pedirá permiso para "instalar apps desconocidas" desde tu navegador: es normal, la app no está en Google Play.
              Las versiones nuevas se instalan encima sin borrar tus datos.
            </p>
          </>
        )}
      </div>
    </section>
  )
}

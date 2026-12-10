// Compila el APK y lo publica como "release" en GitHub, para instalarlo desde el celular sin cable.
// Uso: npm run release:apk -- "qué cambió"  (necesita el JDK 21, el SDK de Android y `gh` con sesión)
//
// El enlace fijo de descarga siempre apunta a la última versión:
//   https://github.com/JCVIPXD/diadia/releases/latest/download/diadia.apk
// Se firma con la clave de depuración de ESTE equipo: compila siempre aquí, o Android pedirá
// desinstalar la app (y se perderían los datos) para instalar una firmada con otra clave.

import { execSync } from 'node:child_process'
import { copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const notes = process.argv.slice(2).join(' ') || 'Nueva versión de diadia.'

const now = new Date()
const pad = n => String(n).padStart(2, '0')
const name = `${now.getFullYear()}.${pad(now.getMonth() + 1)}.${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`
const tag = `v${name}`
// Minutos desde 2026: siempre crece, y cabe de sobra en el límite de Android.
const code = Math.floor((now.getTime() - Date.UTC(2026, 0, 1)) / 60_000)

const env = {
  ...process.env,
  VITE_APP_BUILD: tag, // la app instalada lo compara con la última release para avisar de una nueva
  DIADIA_VERSION_CODE: String(code),
  DIADIA_VERSION_NAME: name,
  JAVA_HOME: process.env.JAVA_HOME ?? 'C:\\Program Files\\Microsoft\\jdk-21.0.13.103-hotspot',
  // En este Windows Java no abre sus sockets internos si la carpeta temporal tiene espacios.
  JAVA_TOOL_OPTIONS: `-Djdk.net.unixdomain.tmpdir=${join(root, '.tmp')}`,
}
const run = (cmd, cwd = root) => execSync(cmd, { cwd, env, stdio: 'inherit' })

mkdirSync(join(root, '.tmp'), { recursive: true })
run('npm run android:sync')
// Ruta completa: en este equipo cmd no busca programas en la carpeta actual.
const gradlew = join(root, 'android', process.platform === 'win32' ? 'gradlew.bat' : 'gradlew')
run(`"${gradlew}" assembleDebug -q`, join(root, 'android'))

const apk = join(root, '.tmp', 'diadia.apk')
copyFileSync(join(root, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk'), apk)
run(`gh release create ${tag} "${apk}" --latest --title "diadia ${name}" --notes "${notes.replace(/"/g, "'")}"`)
console.log(`\nPublicado ${tag}: https://github.com/JCVIPXD/diadia/releases/latest/download/diadia.apk`)

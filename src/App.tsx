import { useEffect, useState, type CSSProperties } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import Agenda from './Agenda'
import Day from './Day'
import { db } from './db'
import HabitList from './HabitList'
import Progress from './Progress'
import { useReminders } from './reminders'
import Session from './Session'
import SettingsScreen from './SettingsScreen'
import { applyUpdate, useUpdateReady } from './updates'
import Watcher from './Watcher'

type Tab = 'today' | 'agenda' | 'habits' | 'progress'

const TABS: [Tab, string][] = [['today', 'Hoy'], ['agenda', 'Agenda'], ['habits', 'Hábitos'], ['progress', 'Progreso']]

/** ¿Hay un bloque de foco abierto o ocio en marcha? Entonces solo existe eso. */
function useBusy() {
  return useLiveQuery(async () => {
    const [focus, play] = await Promise.all([
      db.focus.filter(f => !f.endedAt && !f.deletedAt).count(),
      db.play.filter(p => !p.endedAt && !p.deletedAt).count(),
    ])
    return focus + play > 0
  }) ?? false
}

export default function App() {
  const [tab, setTab] = useState<Tab>('today')
  const [settings, setSettings] = useState(false)
  const [creating, setCreating] = useState(false) // abrir el formulario al llegar a Hábitos
  useReminders() // mantiene programados los avisos (solo en la app de Android)
  const updateReady = useUpdateReady()
  const busy = useBusy()

  useEffect(() => {
    document.body.classList.toggle('focusing', busy)
  }, [busy])

  const openSettings = () => setSettings(true)
  const go = (t: Tab) => {
    setSettings(false)
    setCreating(false)
    setTab(t)
  }
  const newHabit = () => {
    go('habits')
    setCreating(true)
  }

  return (
    <div className="app">
      <main>
        {busy ? (
          <div className="screen"><Session /></div>
        ) : settings ? (
          <div className="screen"><SettingsScreen onBack={() => setSettings(false)} /></div>
        ) : (
          /* key: al cambiar de pestaña la pantalla entra con una transición suave */
          <div key={tab} className="screen">
            {tab === 'today' && <Day onSettings={openSettings} onNewHabit={newHabit} />}
            {tab === 'agenda' && <Agenda onSettings={openSettings} />}
            {tab === 'habits' && <HabitList startNew={creating} onSettings={openSettings} />}
            {tab === 'progress' && <Progress onSettings={openSettings} />}
          </div>
        )}
      </main>
      <Watcher onGoToday={() => go('today')} />
      {updateReady && (
        <div className="toast" role="status">
          <span>{updateReady === 'apk' ? 'Hay una versión nueva de la app' : 'Hay una versión nueva'}</span>
          <button onClick={() => applyUpdate()}>{updateReady === 'apk' ? 'Descargar' : 'Actualizar'}</button>
        </div>
      )}
      <nav className="tabs" aria-label="Secciones">
        <div className="tabs-track" style={{ '--n': TABS.length, '--i': settings ? -1 : TABS.findIndex(([id]) => id === tab) } as CSSProperties}>
          {!settings && <span className="tabs-pill" aria-hidden="true" />}
          {TABS.map(([id, label]) => (
            <button key={id} aria-current={!settings && tab === id ? 'page' : undefined} onClick={() => go(id)}>
              {label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  )
}

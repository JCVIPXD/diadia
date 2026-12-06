import { useState, type CSSProperties } from 'react'
import CheckIn from './CheckIn'
import Focus from './Focus'
import HabitList from './HabitList'
import Progress from './Progress'
import { useReminders } from './reminders'
import Today from './Today'
import { applyUpdate, useUpdateReady } from './updates'
import Watcher from './Watcher'

type Tab = 'focus' | 'today' | 'checkin' | 'progress' | 'habits'

const TABS: [Tab, string][] = [['focus', 'Foco'], ['today', 'Hoy'], ['checkin', 'Check-in'], ['progress', 'Progreso'], ['habits', 'Hábitos']]

export default function App() {
  const [tab, setTab] = useState<Tab>('focus') // se abre en Foco: lo primero es estudiar
  const [creating, setCreating] = useState(false) // abrir el formulario al llegar a Hábitos
  useReminders() // mantiene programados los avisos (solo en la app de Android)
  const updateReady = useUpdateReady()

  return (
    <div className="app">
      <main>
        {/* key: al cambiar de pestaña la pantalla entra con una transición suave */}
        <div key={tab} className="screen">
          {tab === 'focus' && <Focus />}
          {tab === 'today' && <Today onAdd={() => { setCreating(true); setTab('habits') }} />}
          {tab === 'checkin' && <CheckIn />}
          {tab === 'progress' && <Progress />}
          {tab === 'habits' && <HabitList startNew={creating} />}
        </div>
      </main>
      <Watcher onGoFocus={() => setTab('focus')} />
      {updateReady && (
        <div className="toast" role="status">
          <span>Hay una versión nueva</span>
          <button onClick={() => applyUpdate()}>Actualizar</button>
        </div>
      )}
      <nav className="tabs" aria-label="Secciones">
        <div className="tabs-track" style={{ '--n': TABS.length, '--i': TABS.findIndex(([id]) => id === tab) } as CSSProperties}>
          <span className="tabs-pill" aria-hidden="true" />
          {TABS.map(([id, label]) => (
            <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => { setCreating(false); setTab(id) }}>
              {label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  )
}

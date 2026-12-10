import { useEffect } from 'react'
import AppDownload from './AppDownload'
import Backup from './Backup'
import FocusSettings from './FocusSettings'
import SettingsPanel from './SettingsPanel'

/** Todos los ajustes en una pantalla aparte, agrupados por tema. */
export default function Settings({ onBack }: { onBack: () => void }) {
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])

  return (
    <div className="settings-screen">
      <header className="subhead">
        <button className="back" onClick={onBack} aria-label="Volver">‹</button>
        <h1>Ajustes</h1>
      </header>
      <SettingsPanel />
      <FocusSettings />
      <AppDownload />
      <Backup />
    </div>
  )
}

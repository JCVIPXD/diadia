// Áreas de la vida para clasificar tareas. Fijas a propósito: pocas y claras.

export interface Area {
  id: string
  label: string
  icon: string
}

export const AREAS: Area[] = [
  { id: 'estudio', label: 'Estudio', icon: '📚' },
  { id: 'trabajo', label: 'Trabajo', icon: '💼' },
  { id: 'casa', label: 'Casa', icon: '🧹' },
  { id: 'salud', label: 'Salud', icon: '💪' },
  { id: 'personal', label: 'Personal', icon: '🌱' },
  { id: 'recados', label: 'Recados', icon: '🛒' },
]

export const areaOf = (id?: string) => AREAS.find(a => a.id === id)

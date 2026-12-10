import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { expect, it } from 'vitest'

// La versión 6 convierte el plan del día y los temas (tablas antiguas) en tareas al abrir la base.
it('al actualizar, el plan del día y los temas pasan a ser tareas', async () => {
  const old = new Dexie('diadia')
  old.version(5).stores({
    habits: 'id, updatedAt', completions: 'id, habitId, date, updatedAt', tasks: 'id, date, updatedAt', checkins: 'id, updatedAt',
    reviews: 'id, updatedAt', focus: 'id, date, updatedAt', prep: 'id, updatedAt', plan: 'id, date, updatedAt', play: 'id, date, updatedAt',
    pings: 'id, date, updatedAt', slips: 'id, date, updatedAt',
  })
  await old.table('plan').bulkAdd([
    { id: 'p1', date: '2026-12-05', time: '10:00', intention: 'Repasar', minutes: 25, createdAt: 1, updatedAt: 2 },
    { id: 'p2', date: '2026-12-05', time: '11:00', intention: 'Borrado', minutes: 25, createdAt: 1, updatedAt: 2, deletedAt: 2 },
  ])
  await old.table('prep').add({ id: 'q1', title: 'Metodología', createdAt: 1, updatedAt: 2, doneAt: 2 })
  await old.table('tasks').add({ id: 't1', title: 'Vieja', date: '2026-12-05', createdAt: 1, updatedAt: 2 })
  old.close()

  const { db } = await import('./db')
  const tasks = await db.tasks.toArray()
  expect(tasks.map(t => t.id).sort()).toEqual(['p1', 'q1', 't1'])
  expect(await db.tasks.get('p1')).toMatchObject({ title: 'Repasar', time: '10:00', minutes: 25, area: 'estudio' })
  expect(await db.tasks.get('q1')).toMatchObject({ title: 'Metodología', doneAt: 2 })
})

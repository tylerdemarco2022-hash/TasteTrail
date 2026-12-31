import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import path from 'path'
import { openCatalog } from '../../src/services/catalogStore.js'

process.env.CATALOG_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'taste-admin-')), 'catalog.sqlite')
process.env.ADMIN_EMAIL = 'admin@tastetrails.test'
process.env.ADMIN_PASSWORD = 'admin-test-secret'

const { default: adminRoutes } = await import('./admin.js')

function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => resolve(server))
  })
}

test('admin routes reject strangers and let a configured admin verify a menu', async () => {
  const catalog = openCatalog(process.env.CATALOG_PATH)
  const row = catalog.upsertRestaurant({ name: 'Harbor Kitchen', latitude: 35.22, longitude: -80.84 })
  catalog.replaceMenu(row.id, {
    items: [
      { name: 'Baked Ziti', price: 16 },
      { name: 'Caesar Salad', price: 12 },
      { name: 'Roast Chicken', price: 22 },
      { name: 'Tomato Soup', price: 9 },
      { name: 'Apple Cake', price: 8 }
    ]
  })

  const app = express()
  app.use(express.json())
  app.use('/api/admin', adminRoutes)
  const server = await listen(app)
  const { port } = server.address()
  const base = `http://127.0.0.1:${port}`

  const bare = await fetch(`${base}/api/admin/overview`)
  assert.equal(bare.status, 401)
  const user = await fetch(`${base}/api/admin/overview`, { headers: { Authorization: 'Bearer user-token' } })
  assert.equal(user.status, 403)

  const login = await fetch(`${base}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin@tastetrails.test', password: 'admin-test-secret' })
  })
  assert.equal(login.status, 200)
  const session = await login.json()
  assert.ok(session.token)
  const headers = { Authorization: `Bearer ${session.token}`, 'Content-Type': 'application/json' }

  const verified = await fetch(`${base}/api/admin/restaurants/${row.id}/verify`, {
    method: 'POST', headers, body: JSON.stringify({ verified: true })
  })
  assert.equal(verified.status, 200)
  assert.equal((await verified.json()).restaurant.menu_verified, 1)

  const added = await fetch(`${base}/api/admin/restaurants/${row.id}/items`, {
    method: 'POST', headers, body: JSON.stringify({ name: 'Garden Salad', price: 11 })
  })
  assert.equal(added.status, 201)
  const items = (await added.json()).items
  const salad = items.find((item) => item.name === 'Garden Salad')
  assert.ok(salad)

  const edited = await fetch(`${base}/api/admin/items/${salad.id}`, {
    method: 'PATCH', headers, body: JSON.stringify({ name: 'Garden Salad', price: 12 })
  })
  assert.equal((await edited.json()).item.price, 12)

  const removed = await fetch(`${base}/api/admin/items/${salad.id}`, { method: 'DELETE', headers })
  assert.equal(removed.status, 200)

  const slot = await fetch(`${base}/api/admin/sponsored`, {
    method: 'PUT', headers, body: JSON.stringify({ enabled: true, label: 'Sponsored · Featured Partner', detail: 'Sample partner placement' })
  })
  assert.equal((await slot.json()).label, 'Sponsored · Featured Partner')

  const { getIngestionPipeline } = await import('../../src/services/ingestionPipeline.js')
  getIngestionPipeline().stop()
  server.close()
})

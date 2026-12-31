import express from 'express'
import { adminConfigured, adminSetupNote, clearAdminSession, issueAdminSession, requireAdmin, verifyAdminCredentials } from '../adminAuth.js'
import { getIngestionPipeline } from '../../src/services/ingestionPipeline.js'
import { getSocialGraph } from '../../src/services/socialGraph.js'
import { readJSON } from '../../backend/utils/localDB.js'

const router = express.Router()

function catalog() {
  return getIngestionPipeline().catalog
}

function sponsoredSlot() {
  const store = catalog()
  return {
    enabled: store.meta('sponsored_enabled') !== '0',
    label: store.meta('sponsored_label') || 'Sponsored · Featured Partner',
    detail: store.meta('sponsored_detail') || 'Sample partner placement'
  }
}

router.get('/status', (req, res) => {
  res.json({ configured: adminConfigured(), note: adminConfigured() ? null : adminSetupNote() })
})

router.post('/login', (req, res) => {
  if (!adminConfigured()) return res.status(503).json({ error: adminSetupNote() })
  const username = req.body?.username || req.body?.email || ''
  const password = req.body?.password || ''
  if (!verifyAdminCredentials(username, password)) {
    return res.status(401).json({ error: 'Admin sign-in failed' })
  }
  return res.json({ token: issueAdminSession() })
})

router.post('/logout', requireAdmin, (req, res) => {
  const header = String(req.headers.authorization || '')
  clearAdminSession(header.startsWith('Bearer ') ? header.slice(7) : '')
  res.json({ ok: true })
})

router.get('/overview', requireAdmin, (req, res) => {
  const store = catalog()
  const restaurants = store.db.prepare('SELECT COUNT(*) AS count FROM restaurants').get().count
  const verified = store.db.prepare('SELECT COUNT(*) AS count FROM restaurants WHERE menu_verified = 1').get().count
  const dishes = store.db.prepare('SELECT COUNT(*) AS count FROM menu_items').get().count
  const users = Array.isArray(readJSON('users.json')) ? readJSON('users.json').length : 0
  const graph = getSocialGraph()
  const ratings = graph.adminCounts?.().ratings ?? 0
  const posts = graph.adminCounts?.().posts ?? 0
  res.json({ restaurants, verified, dishes, users, ratings, posts })
})

router.get('/restaurants', requireAdmin, (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase()
  const filter = String(req.query.filter || 'all')
  let rows = catalog().db.prepare(`SELECT id, name, address, city, menu_status, item_count, menu_verified, hidden
    FROM restaurants ORDER BY name`).all()
  if (q) rows = rows.filter((row) => String(row.name || '').toLowerCase().includes(q))
  if (filter === 'verified') rows = rows.filter((row) => row.menu_verified)
  if (filter === 'unverified') rows = rows.filter((row) => !row.menu_verified)
  res.json({ restaurants: rows })
})

router.get('/restaurants/:id/menu', requireAdmin, (req, res) => {
  const store = catalog()
  const row = store.restaurant(Number(req.params.id))
  if (!row) return res.status(404).json({ error: 'Restaurant not found' })
  res.json({ restaurant: row, items: store.itemsFor(row.id) })
})

router.post('/restaurants/:id/verify', requireAdmin, (req, res) => {
  const store = catalog()
  const row = store.restaurant(Number(req.params.id))
  if (!row) return res.status(404).json({ error: 'Restaurant not found' })
  const verified = req.body?.verified === false ? 0 : 1
  store.db.prepare('UPDATE restaurants SET menu_verified = ?, updated_at = ? WHERE id = ?').run(verified, Date.now(), row.id)
  res.json({ restaurant: store.restaurant(row.id) })
})

router.post('/restaurants/:id/hide', requireAdmin, (req, res) => {
  const store = catalog()
  const row = store.restaurant(Number(req.params.id))
  if (!row) return res.status(404).json({ error: 'Restaurant not found' })
  const hidden = req.body?.hidden === false ? 0 : 1
  store.db.prepare('UPDATE restaurants SET hidden = ?, updated_at = ? WHERE id = ?').run(hidden, Date.now(), row.id)
  res.json({ restaurant: store.restaurant(row.id) })
})

router.post('/restaurants/:id/items', requireAdmin, (req, res) => {
  const store = catalog()
  const row = store.restaurant(Number(req.params.id))
  if (!row) return res.status(404).json({ error: 'Restaurant not found' })
  const name = String(req.body?.name || '').trim()
  if (!name) return res.status(400).json({ error: 'Dish name is required' })
  const price = req.body?.price === '' || req.body?.price == null ? null : Number(req.body.price)
  store.db.prepare('INSERT INTO menu_items (restaurant_id, name, description, category, price, price_text, source_url) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(row.id, name, req.body?.description || null, req.body?.category || null, Number.isFinite(price) ? price : null, null, row.source_url || null)
  const items = store.itemsFor(row.id)
  store.db.prepare('UPDATE restaurants SET item_count = ?, updated_at = ? WHERE id = ?').run(items.length, Date.now(), row.id)
  res.status(201).json({ items })
})

router.patch('/items/:id', requireAdmin, (req, res) => {
  const store = catalog()
  const item = store.db.prepare('SELECT * FROM menu_items WHERE id = ?').get(Number(req.params.id))
  if (!item) return res.status(404).json({ error: 'Dish not found' })
  const name = req.body?.name == null ? item.name : String(req.body.name).trim()
  if (!name) return res.status(400).json({ error: 'Dish name is required' })
  const price = req.body?.price === undefined ? item.price : (req.body.price === '' || req.body.price == null ? null : Number(req.body.price))
  store.db.prepare('UPDATE menu_items SET name = ?, description = ?, category = ?, price = ? WHERE id = ?')
    .run(name, req.body?.description === undefined ? item.description : req.body.description, req.body?.category === undefined ? item.category : req.body.category, Number.isFinite(price) ? price : null, item.id)
  res.json({ item: store.db.prepare('SELECT * FROM menu_items WHERE id = ?').get(item.id) })
})

router.delete('/items/:id', requireAdmin, (req, res) => {
  const store = catalog()
  const item = store.db.prepare('SELECT * FROM menu_items WHERE id = ?').get(Number(req.params.id))
  if (!item) return res.status(404).json({ error: 'Dish not found' })
  store.db.prepare('DELETE FROM menu_items WHERE id = ?').run(item.id)
  const count = store.itemsFor(item.restaurant_id).length
  store.db.prepare('UPDATE restaurants SET item_count = ?, updated_at = ? WHERE id = ?').run(count, Date.now(), item.restaurant_id)
  res.json({ ok: true })
})

router.get('/sponsored', requireAdmin, (req, res) => {
  res.json(sponsoredSlot())
})

router.put('/sponsored', requireAdmin, (req, res) => {
  const store = catalog()
  if (req.body?.enabled != null) store.meta('sponsored_enabled', req.body.enabled ? '1' : '0')
  if (req.body?.label != null) store.meta('sponsored_label', String(req.body.label).slice(0, 80))
  if (req.body?.detail != null) store.meta('sponsored_detail', String(req.body.detail).slice(0, 160))
  res.json(sponsoredSlot())
})

router.get('/reports', requireAdmin, (req, res) => {
  res.json({ reports: getSocialGraph().listReports() })
})

router.delete('/reports/:id', requireAdmin, (req, res) => {
  const result = getSocialGraph().resolveReport(req.params.id, { remove: req.query.remove === '1' })
  res.status(result.status).json(result.body)
})

export { sponsoredSlot }
export default router

import { mkdirSync } from 'fs'
import path from 'path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'url'
import { foldRestaurantName } from './restaurantSources.js'
import { isPresentableDish } from './menuPresentation.js'
import { MIN_FOOD_DISHES, realFoodDishes } from './menuQuality.js'

const defaultPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../data/catalog.sqlite')

function placeKey(name, latitude, longitude) {
  const lat = latitude == null || Number.isNaN(Number(latitude)) ? 'x' : Number(latitude).toFixed(3)
  const lng = longitude == null || Number.isNaN(Number(longitude)) ? 'x' : Number(longitude).toFixed(3)
  return `${foldRestaurantName(name)}|${lat}|${lng}`
}

export function parseCatalogId(value) {
  const match = String(value || '').trim().match(/^(?:catalog-)?(\d+)$/i)
  return match ? Number(match[1]) : null
}

function foldPlace(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function milesBetween(lat1, lng1, lat2, lng2) {
  const toRad = (value) => (value * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return 3958.8 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

export function openCatalog(dbPath = process.env.CATALOG_PATH || defaultPath) {
  if (dbPath !== ':memory:') mkdirSync(path.dirname(dbPath), { recursive: true })
  const db = new DatabaseSync(dbPath)
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 10000;
    CREATE TABLE IF NOT EXISTS restaurants (
      id INTEGER PRIMARY KEY,
      place_key TEXT NOT NULL UNIQUE,
      external_id TEXT,
      name TEXT NOT NULL,
      name_fold TEXT NOT NULL,
      address TEXT,
      city TEXT,
      neighborhood TEXT,
      latitude REAL,
      longitude REAL,
      website TEXT,
      menu_url TEXT,
      cuisine TEXT,
      phone TEXT,
      hours TEXT,
      amenity TEXT,
      brand TEXT,
      photo_url TEXT,
      photo_source TEXT,
      photo_attribution TEXT,
      menu_status TEXT NOT NULL DEFAULT 'pending',
      item_count INTEGER NOT NULL DEFAULT 0,
      source_url TEXT,
      fetched_at TEXT,
      last_checked_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS menu_items (
      id INTEGER PRIMARY KEY,
      restaurant_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      description TEXT,
      category TEXT,
      price REAL,
      price_text TEXT,
      source_url TEXT,
      FOREIGN KEY (restaurant_id) REFERENCES restaurants(id)
    );
    CREATE TABLE IF NOT EXISTS areas (
      area_key TEXT PRIMARY KEY,
      label TEXT,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      radius_miles REAL NOT NULL,
      last_discovered_at INTEGER,
      last_visited_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS jobs (
      id INTEGER PRIMARY KEY,
      dedupe_key TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL,
      area_key TEXT,
      payload TEXT NOT NULL,
      status TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT
    );
    CREATE INDEX IF NOT EXISTS restaurants_coords ON restaurants(latitude, longitude, menu_status);
    CREATE INDEX IF NOT EXISTS jobs_status ON jobs(status, id);
  `)
  db.prepare(`UPDATE jobs SET status = 'queued' WHERE status = 'running' AND updated_at < ?`).run(Date.now() - 2 * 60 * 1000)
  const columns = db.prepare('PRAGMA table_info(restaurants)').all().map((column) => column.name)
  if (!columns.includes('city')) db.exec('ALTER TABLE restaurants ADD COLUMN city TEXT')
  if (!columns.includes('neighborhood')) db.exec('ALTER TABLE restaurants ADD COLUMN neighborhood TEXT')
  if (!columns.includes('menu_verified')) db.exec('ALTER TABLE restaurants ADD COLUMN menu_verified INTEGER NOT NULL DEFAULT 0')
  if (!columns.includes('hidden')) db.exec('ALTER TABLE restaurants ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0')
  return new Catalog(db)
}

class Catalog {
  constructor(db) {
    this.db = db
  }

  meta(key, value) {
    if (value === undefined) return this.db.prepare('SELECT value FROM meta WHERE key = ?').get(key)?.value || null
    this.db.prepare('INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value)
    return value
  }

  upsertRestaurant(place) {
    const now = Date.now()
    const key = placeKey(place.name, place.latitude, place.longitude)
    const existing = place.externalId
      ? this.db.prepare('SELECT * FROM restaurants WHERE external_id = ?').get(place.externalId)
      : null
    const row = existing || this.db.prepare('SELECT * FROM restaurants WHERE place_key = ?').get(key)
    const fields = {
      name: place.name,
      name_fold: foldRestaurantName(place.name),
      address: place.address || null,
      city: place.city || null,
      neighborhood: place.neighborhood || null,
      latitude: place.latitude ?? null,
      longitude: place.longitude ?? null,
      website: place.website || place.websites?.[0] || null,
      menu_url: place.menuUrl || place.menuUrls?.[0] || null,
      cuisine: place.cuisine || null,
      phone: place.phone || null,
      hours: place.hours || null,
      amenity: place.amenity || null,
      brand: place.brand || null,
      external_id: place.externalId || place.id || null
    }
    if (!row) {
      const result = this.db.prepare(`INSERT INTO restaurants (
        place_key, external_id, name, name_fold, address, city, neighborhood, latitude, longitude, website, menu_url,
        cuisine, phone, hours, amenity, brand, menu_status, item_count, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?, ?)`).run(
        key, fields.external_id, fields.name, fields.name_fold, fields.address, fields.city, fields.neighborhood, fields.latitude, fields.longitude,
        fields.website, fields.menu_url, fields.cuisine, fields.phone, fields.hours, fields.amenity, fields.brand, now, now
      )
      return this.restaurant(result.lastInsertRowid)
    }
    this.db.prepare(`UPDATE restaurants SET
      name=?, name_fold=?, address=COALESCE(?, address), city=COALESCE(?, city), neighborhood=COALESCE(?, neighborhood),
      latitude=COALESCE(?, latitude), longitude=COALESCE(?, longitude),
      website=COALESCE(?, website), menu_url=COALESCE(?, menu_url), cuisine=COALESCE(?, cuisine), phone=COALESCE(?, phone),
      hours=COALESCE(?, hours), amenity=COALESCE(?, amenity), brand=COALESCE(?, brand), external_id=COALESCE(?, external_id),
      place_key=?, updated_at=? WHERE id=?`).run(
      fields.name, fields.name_fold, fields.address, fields.city, fields.neighborhood, fields.latitude, fields.longitude, fields.website, fields.menu_url,
      fields.cuisine, fields.phone, fields.hours, fields.amenity, fields.brand, fields.external_id, key, now, row.id
    )
    return this.restaurant(row.id)
  }

  restaurant(id) {
    return this.db.prepare('SELECT * FROM restaurants WHERE id = ?').get(id) || null
  }

  restaurantsNamed(name) {
    return this.db.prepare('SELECT * FROM restaurants WHERE name_fold = ? AND COALESCE(hidden, 0) = 0 ORDER BY item_count DESC, id ASC').all(foldRestaurantName(name))
  }

  restaurantByName(name) {
    return this.restaurantsNamed(name).find((row) => row.item_count >= MIN_FOOD_DISHES) || null
  }

  restaurantNamed(name) {
    return this.restaurantsNamed(name)[0] || this.db.prepare('SELECT * FROM restaurants WHERE name_fold = ? ORDER BY item_count DESC, id ASC LIMIT 1').get(foldRestaurantName(name)) || null
  }

  restaurantForMenu(query = {}) {
    const id = parseCatalogId(query.id || query.restaurantId || query.catalogId)
    if (id) {
      const row = this.restaurant(id)
      if (row && !row.hidden) return row
    }
    const name = String(query.name || query.restaurant || '').trim()
    if (!name) return null
    const rows = this.restaurantsNamed(name).filter((row) => row.item_count >= MIN_FOOD_DISHES)
    if (!rows.length) return null
    if (rows.length === 1) return rows[0]
    const address = foldPlace(query.address)
    if (address) {
      const matched = rows.find((row) => {
        const saved = foldPlace(row.address)
        return saved && (saved === address || saved.includes(address) || address.includes(saved))
      })
      if (matched) return matched
    }
    const lat = Number(query.lat ?? query.latitude)
    const lng = Number(query.lng ?? query.lon ?? query.longitude)
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      const ranked = rows
        .filter((row) => row.latitude != null && row.longitude != null)
        .map((row) => ({ row, miles: milesBetween(lat, lng, row.latitude, row.longitude) }))
        .sort((a, b) => a.miles - b.miles)
      if (ranked[0] && ranked[0].miles <= 0.4) return ranked[0].row
    }
    const area = foldPlace(query.neighborhood || query.city)
    if (area) {
      const matched = rows.find((row) => foldPlace(row.neighborhood) === area || foldPlace(row.city) === area || foldPlace(row.address).includes(area))
      if (matched) return matched
    }
    return rows[0]
  }

  replaceMenu(restaurantId, { items, sourceUrl, fetchedAt, website, photo }) {
    const now = Date.now()
    const kept = (Array.isArray(items) ? items : []).filter((item) => isPresentableDish(item))
    const foodCount = realFoodDishes(kept).length
    this.db.exec('BEGIN')
    try {
      this.db.prepare('DELETE FROM menu_items WHERE restaurant_id = ?').run(restaurantId)
      const insert = this.db.prepare('INSERT INTO menu_items (restaurant_id, name, description, category, price, price_text, source_url) VALUES (?, ?, ?, ?, ?, ?, ?)')
      for (const item of kept) {
        const text = typeof item.price === 'string' ? item.price : null
        const amount = typeof item.price === 'number' ? item.price : null
        insert.run(restaurantId, item.name, item.description || null, item.category || null, amount, text, item.sourceUrl || sourceUrl || null)
      }
      this.db.prepare(`UPDATE restaurants SET menu_status=?, item_count=?, source_url=?, fetched_at=?, website=COALESCE(?, website),
        photo_url=COALESCE(?, photo_url), photo_source=COALESCE(?, photo_source), photo_attribution=COALESCE(?, photo_attribution),
        last_checked_at=?, updated_at=? WHERE id=?`).run(
        foodCount >= MIN_FOOD_DISHES ? 'ready' : 'unavailable', foodCount, sourceUrl || null, fetchedAt || new Date(now).toISOString(), website || null,
        photo?.url || null, photo?.source || null, photo?.attribution || null, now, now, restaurantId
      )
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  markChecked(restaurantId, { website, status = 'unavailable' } = {}) {
    const now = Date.now()
    this.db.prepare(`UPDATE restaurants SET menu_status=?, website=COALESCE(?, website), last_checked_at=?, updated_at=? WHERE id=?`)
      .run(status, website || null, now, now, restaurantId)
  }

  itemsFor(restaurantId) {
    return this.db.prepare('SELECT * FROM menu_items WHERE restaurant_id = ? ORDER BY id').all(restaurantId)
  }

  readyNear(lat, lng, miles) {
    const deltaLat = miles / 69
    const deltaLng = miles / (69 * Math.max(0.2, Math.cos(lat * Math.PI / 180)))
    return this.db.prepare(`SELECT * FROM restaurants
      WHERE menu_status = 'ready' AND item_count >= 5 AND COALESCE(hidden, 0) = 0
      AND latitude BETWEEN ? AND ? AND longitude BETWEEN ? AND ?`).all(lat - deltaLat, lat + deltaLat, lng - deltaLng, lng + deltaLng)
  }

  pendingNear(lat, lng, miles) {
    const deltaLat = miles / 69
    const deltaLng = miles / (69 * Math.max(0.2, Math.cos(lat * Math.PI / 180)))
    return this.db.prepare(`SELECT id, name, website, menu_url, latitude, longitude, menu_status, item_count, last_checked_at FROM restaurants
      WHERE latitude BETWEEN ? AND ? AND longitude BETWEEN ? AND ?`).all(lat - deltaLat, lat + deltaLat, lng - deltaLng, lng + deltaLng)
  }

  allMenuItems() {
    return this.db.prepare(`SELECT i.name, i.description, i.category, i.price, i.price_text, i.source_url,
      r.id AS restaurant_id, r.name AS restaurant, r.cuisine, r.address, r.latitude, r.longitude, r.menu_status
      FROM menu_items i JOIN restaurants r ON r.id = i.restaurant_id
      WHERE r.menu_status = 'ready' AND COALESCE(r.hidden, 0) = 0`).all()
  }

  visitArea({ areaKey, label, latitude, longitude, radius }) {
    const now = Date.now()
    this.db.prepare(`INSERT INTO areas(area_key, label, latitude, longitude, radius_miles, last_visited_at)
      VALUES(?, ?, ?, ?, ?, ?)
      ON CONFLICT(area_key) DO UPDATE SET label=COALESCE(excluded.label, areas.label), last_visited_at=excluded.last_visited_at,
        radius_miles=MAX(areas.radius_miles, excluded.radius_miles)`).run(areaKey, label || null, latitude, longitude, radius, now)
  }

  markDiscovered(areaKey, radius) {
    this.db.prepare('UPDATE areas SET last_discovered_at = ?, radius_miles = MAX(radius_miles, ?) WHERE area_key = ?').run(Date.now(), radius, areaKey)
  }

  area(areaKey) {
    return this.db.prepare('SELECT * FROM areas WHERE area_key = ?').get(areaKey) || null
  }

  visitedAreas(since) {
    return this.db.prepare('SELECT * FROM areas WHERE last_visited_at >= ?').all(since)
  }

  enqueueJob({ kind, dedupeKey, payload, areaKey, force = false }) {
    const now = Date.now()
    const existing = this.db.prepare('SELECT * FROM jobs WHERE dedupe_key = ?').get(dedupeKey)
    const body = JSON.stringify(payload)
    if (!existing) {
      const result = this.db.prepare(`INSERT INTO jobs(dedupe_key, kind, area_key, payload, status, attempts, created_at, updated_at)
        VALUES(?, ?, ?, ?, 'queued', 0, ?, ?)`).run(dedupeKey, kind, areaKey || null, body, now, now)
      return result.lastInsertRowid
    }
    if (existing.status === 'running') return existing.id
    if (!force && (existing.status === 'queued' || existing.status === 'done')) return existing.id
    if (!force && existing.status === 'failed' && existing.attempts >= 3) return existing.id
    this.db.prepare(`UPDATE jobs SET status='queued', payload=?, area_key=?, attempts=0, last_error=NULL, updated_at=? WHERE id=?`)
      .run(body, areaKey || existing.area_key, now, existing.id)
    return existing.id
  }

  claimJob() {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const row = this.db.prepare(`SELECT * FROM jobs WHERE status = 'queued' ORDER BY id LIMIT 1`).get()
      if (!row) {
        this.db.exec('COMMIT')
        return null
      }
      this.db.prepare(`UPDATE jobs SET status='running', updated_at=? WHERE id=?`).run(Date.now(), row.id)
      this.db.exec('COMMIT')
      return { ...row, payload: JSON.parse(row.payload) }
    } catch (error) {
      try { this.db.exec('ROLLBACK') } catch { /* already closed */ }
      throw error
    }
  }

  finishJob(id, { error = null, retry = false } = {}) {
    const now = Date.now()
    if (error && retry) {
      this.db.prepare(`UPDATE jobs SET status='queued', attempts=attempts+1, last_error=?, updated_at=? WHERE id=?`).run(String(error).slice(0, 300), now, id)
      return
    }
    this.db.prepare(`UPDATE jobs SET status=?, attempts=attempts+1, last_error=?, updated_at=? WHERE id=?`)
      .run(error ? 'failed' : 'done', error ? String(error).slice(0, 300) : null, now, id)
  }

  workLeft() {
    return this.db.prepare(`SELECT COUNT(*) AS count FROM jobs WHERE status IN ('queued','running')`).get().count
  }

  jobsForArea(areaKey) {
    return this.db.prepare(`SELECT id, kind, status FROM jobs WHERE area_key = ? AND status IN ('queued','running')`).all(areaKey)
  }

  countsNear(rows) {
    return {
      ready: rows.filter((row) => row.menu_status === 'ready' && row.item_count >= 5).length
    }
  }
}

export function areaKey(lat, lng) {
  return `${Number(lat).toFixed(2)},${Number(lng).toFixed(2)}`
}

export { placeKey }

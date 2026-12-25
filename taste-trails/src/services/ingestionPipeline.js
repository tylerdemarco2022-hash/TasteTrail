import { dietaryProfile } from './menuItemFinder.js'
import { cleanMenuText, groupPublishedSections, isPresentableDish, menuTitle } from './menuPresentation.js'
import { MIN_FOOD_DISHES, isRealFoodDish, realFoodDishes } from './menuQuality.js'
import { isQuickService } from './restaurantEligibility.js'
import { validatedImage } from './restaurantPhotos.js'
import { getNodeMenuCatalog } from './menuCatalogNode.js'
import { foldRestaurantName, knownRestaurantRecords } from './restaurantSources.js'
import { areaKey, openCatalog } from './catalogStore.js'
import { crawlRestaurantMenu, createFetcher } from './menuCrawl.js'

const OSM_USER_AGENT = 'TasteTrail/1.0 (restaurant discovery; +https://tastetrails.app)'
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.openstreetmap.fr/api/interpreter'
]
const MENU_TTL_MS = 7 * 24 * 60 * 60 * 1000
const FAILURE_TTL_MS = 24 * 60 * 60 * 1000
const DISCOVER_TTL_MS = 12 * 60 * 60 * 1000
const ABSOLUTE_MAX_MILES = 10
const NEARBY_LIMIT = 40

export function planRadii(requestedMiles) {
  const target = Math.min(Math.max(Number(requestedMiles) || 3, 1), 15)
  const radii = []
  let radius = Math.min(2, target)
  while (radius < target - 0.01) {
    radii.push(Math.round(radius * 10) / 10)
    radius += 2
  }
  radii.push(Math.round(target * 10) / 10)
  return [...new Set(radii)]
}

export function shouldWiden(foundSitDown, currentRadius, requestedMiles, absoluteMax = ABSOLUTE_MAX_MILES) {
  const requested = Math.min(Math.max(Number(requestedMiles) || 3, 1), 15)
  if (currentRadius + 0.01 < requested) return Math.min(requested, Math.round((currentRadius + 2) * 10) / 10)
  if (foundSitDown < 8 && currentRadius + 0.01 < absoluteMax) return Math.min(absoluteMax, Math.round((currentRadius + 2) * 10) / 10)
  return null
}

function milesBetween(lat1, lng1, lat2, lng2) {
  const toRad = (value) => (value * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return 3958.8 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function finite(value, limit) {
  const number = Number(value)
  return Number.isFinite(number) && Math.abs(number) <= limit ? number : null
}

function publishedPrice(row) {
  if (row.price_text) return row.price_text
  return row.price > 0 ? row.price : null
}

function addressPart(components, type) {
  const hit = (Array.isArray(components) ? components : []).find((part) => (part.types || []).includes(type))
  return hit?.longText || hit?.long_name || hit?.shortText || null
}

export function createIngestionPipeline(options = {}) {
  const catalog = options.catalog || openCatalog(options.dbPath)
  const fetchImpl = options.fetchImpl || globalThis.fetch
  const placesKey = options.placesKey ?? process.env.GOOGLE_PLACES_API_KEY ?? ''
  const fetcher = options.fetcher || createFetcher({
    fetchImpl,
    hostDelayMs: options.hostDelayMs ?? 800,
    concurrency: options.concurrency ?? 3
  })
  const pdfParser = options.pdfParser
  let searchesLeft = options.searchLimit ?? 40
  let timer = null
  let nightly = null
  let ticking = false

  if (options.importSaved !== false && catalog.meta('saved_imported') !== '1') importSavedMenus()

  function importSavedMenus() {
    const records = knownRestaurantRecords()
    const items = getNodeMenuCatalog()
    const byName = new Map()
    for (const item of items) {
      const key = foldRestaurantName(item.restaurant)
      if (!byName.has(key)) byName.set(key, [])
      byName.get(key).push(item)
    }
    for (const record of records) {
      if (isQuickService(record)) continue
      const saved = byName.get(foldRestaurantName(record.name)) || []
      if (realFoodDishes(saved).length < MIN_FOOD_DISHES) continue
      const row = catalog.upsertRestaurant({
        name: record.name,
        address: record.address,
        latitude: record.latitude,
        longitude: record.longitude,
        websites: record.websites,
        menuUrls: record.menuUrls
      })
      catalog.replaceMenu(row.id, {
        items: saved.map((item) => ({
          name: item.name,
          description: item.description,
          category: item.category,
          price: item.price
        })),
        sourceUrl: saved.find((item) => item.sourceUrl)?.sourceUrl || null,
        fetchedAt: saved.find((item) => item.fetchedAt)?.fetchedAt || null,
        website: record.websites?.[0] || null
      })
    }
    catalog.meta('saved_imported', '1')
  }

  async function geocode(query) {
    const text = String(query || '').trim()
    if (text.length < 2) return null
    const response = await fetchImpl(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(text)}`, {
      headers: { 'User-Agent': OSM_USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(12000)
    })
    if (!response?.ok) return null
    const payload = await response.json()
    const hit = Array.isArray(payload) ? payload[0] : null
    const latitude = finite(hit?.lat, 90)
    const longitude = finite(hit?.lon, 180)
    if (latitude == null || longitude == null) return null
    return { latitude, longitude, label: hit.display_name || text }
  }

  async function discoverPlaces(lat, lng, miles) {
    const meters = Math.round(miles * 1609.34)
    const places = []
    const query = `[out:json][timeout:40];(node["amenity"="restaurant"](around:${meters},${lat},${lng});way["amenity"="restaurant"](around:${meters},${lat},${lng}););out center tags;`
    for (const endpoint of OVERPASS_ENDPOINTS) {
      try {
        const response = await fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'application/json',
            'User-Agent': OSM_USER_AGENT
          },
          body: `data=${encodeURIComponent(query)}`,
          signal: AbortSignal.timeout(45000)
        })
        if (!response?.ok) continue
        const payload = await response.json()
        for (const element of payload.elements || []) {
          const tags = element.tags || {}
          if (!tags.name) continue
          const website = tags.website || tags['contact:website'] || tags.url || null
          const menu = tags.menu || tags['contact:menu'] || null
          places.push({
            externalId: element.id ? `osm-${element.type || 'node'}-${element.id}` : null,
            name: tags.name,
            address: tags['addr:full'] || [tags['addr:housenumber'], tags['addr:street'], tags['addr:city']].filter(Boolean).join(' ') || null,
            latitude: element.lat ?? element.center?.lat,
            longitude: element.lon ?? element.center?.lon,
            website,
            menuUrl: menu,
            hours: tags.opening_hours || null,
            cuisine: tags.cuisine ? String(tags.cuisine).replace(/_/g, ' ') : null,
            phone: tags.phone || tags['contact:phone'] || null,
            amenity: tags.amenity || null,
            brand: tags.brand || null,
            city: tags['addr:city'] || null,
            neighborhood: tags['addr:suburb'] || tags['addr:neighbourhood'] || null
          })
        }
        break
      } catch {
        continue
      }
    }
    if (placesKey) {
      try {
        const response = await fetchImpl('https://places.googleapis.com/v1/places:searchNearby', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': placesKey,
            'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.addressComponents,places.location,places.websiteUri,places.nationalPhoneNumber,places.primaryType,places.types,places.primaryTypeDisplayName'
          },
          body: JSON.stringify({
            includedTypes: ['restaurant'],
            maxResultCount: 20,
            rankPreference: 'DISTANCE',
            locationRestriction: { circle: { center: { latitude: lat, longitude: lng }, radius: Math.min(meters, 50000) } }
          }),
          signal: AbortSignal.timeout(15000)
        })
        if (response?.ok) {
          const payload = await response.json()
          for (const place of payload.places || []) {
            places.push({
              externalId: place.id ? `google-${place.id}` : null,
              name: place.displayName?.text || '',
              address: place.formattedAddress || null,
              city: addressPart(place.addressComponents, 'locality') || addressPart(place.addressComponents, 'postal_town'),
              neighborhood: addressPart(place.addressComponents, 'neighborhood') || addressPart(place.addressComponents, 'sublocality') || addressPart(place.addressComponents, 'sublocality_level_1'),
              latitude: place.location?.latitude,
              longitude: place.location?.longitude,
              website: place.websiteUri || null,
              phone: place.nationalPhoneNumber || null,
              cuisine: place.primaryTypeDisplayName?.text || null,
              primaryType: place.primaryType || null,
              types: place.types || []
            })
          }
        }
      } catch { /* OpenStreetMap remains the broad source */ }
    }
    return places.filter((place) => place.name && !isQuickService(place))
  }

  function enqueueMenus(rows, key, { force = false } = {}) {
    const now = Date.now()
    const ordered = [...rows].sort((a, b) => Number(Boolean(b.website || b.menu_url)) - Number(Boolean(a.website || a.menu_url)))
    for (const row of ordered) {
      const savedItems = row.menu_status === 'ready' && Number(row.item_count) > 0
      const freshMiss = row.menu_status === 'unavailable' && row.last_checked_at && now - row.last_checked_at < FAILURE_TTL_MS
      if (!force && (savedItems || freshMiss)) continue
      catalog.enqueueJob({
        kind: 'menu',
        dedupeKey: `menu:${row.id}`,
        areaKey: key,
        force: force || !savedItems,
        payload: { restaurantId: row.id }
      })
    }
  }

  async function runDiscover(payload) {
    const miles = Number(payload.radius) || 3
    const places = await discoverPlaces(payload.lat, payload.lng, miles)
    const rows = []
    for (const place of places) rows.push(catalog.upsertRestaurant(place))
    const key = payload.areaKey || areaKey(payload.lat, payload.lng)
    catalog.visitArea({ areaKey: key, label: payload.label, latitude: payload.lat, longitude: payload.lng, radius: payload.requested || miles })
    catalog.markDiscovered(key, miles)
    enqueueMenus(rows, key, { force: Boolean(payload.forceMenus) })
    const next = payload.direct ? null : shouldWiden(places.length, miles, payload.requested || miles)
    if (next && Math.abs(next - miles) > 0.05) {
      catalog.enqueueJob({
        kind: 'discover',
        dedupeKey: `discover:${key}:${next}`,
        areaKey: key,
        force: true,
        payload: { ...payload, radius: next, areaKey: key }
      })
    }
    if (options.log) console.log(`Discovered ${places.length} sit-down places within ${miles} miles of ${payload.label || key}`)
    return { found: places.length, radius: miles, next }
  }

  async function runMenu(payload) {
    const row = catalog.restaurant(payload.restaurantId)
    if (!row) return
    const allowSearch = Boolean(row.website || row.menu_url) || searchesLeft > 0
    if (!row.website && !row.menu_url && searchesLeft > 0) searchesLeft -= 1
    const crawled = await crawlRestaurantMenu({
      name: row.name,
      address: row.address,
      website: row.website,
      menuUrl: row.menu_url,
      city: row.address
    }, { fetchImpl, fetcher, pdfParser, allowSearch })
    if (realFoodDishes(crawled.items).length >= MIN_FOOD_DISHES) {
      let photo = null
      if (crawled.image && await validatedImage(crawled.image, fetchImpl)) {
        let host = 'the restaurant site'
        try { host = new URL(crawled.image).host } catch { host = 'the restaurant site' }
        photo = { url: crawled.image, source: 'website', attribution: host }
      }
      if (options.log) console.log(`Menu ${crawled.items.length} ${row.name}`)
      catalog.replaceMenu(row.id, {
        items: crawled.items,
        sourceUrl: crawled.sourceUrl,
        fetchedAt: new Date().toISOString(),
        website: crawled.website || row.website,
        photo
      })
      return
    }
    catalog.markChecked(row.id, { website: crawled.website || row.website, status: 'unavailable' })
  }

  async function processJob(job) {
    try {
      if (job.kind === 'discover') await runDiscover(job.payload)
      else if (job.kind === 'menu') await runMenu(job.payload)
      catalog.finishJob(job.id)
    } catch (error) {
      catalog.finishJob(job.id, { error: error instanceof Error ? error.message : String(error), retry: job.attempts < 2 })
    }
  }

  async function tick() {
    if (ticking) return
    ticking = true
    try {
      const jobs = []
      for (let i = 0; i < (options.concurrency ?? 3); i += 1) {
        const job = catalog.claimJob()
        if (!job) break
        jobs.push(processJob(job))
      }
      await Promise.all(jobs)
    } finally {
      ticking = false
    }
  }

  function start() {
    if (timer) return
    timer = setInterval(() => { tick().catch(() => {}) }, 400)
    tick().catch(() => {})
    nightly = setInterval(() => {
      const day = new Date().toISOString().slice(0, 10)
      const hour = new Date().getUTCHours()
      if (hour !== 8 || catalog.meta('last_nightly') === day) return
      catalog.meta('last_nightly', day)
      refreshVisited()
      import('./socialGraph.js').then((mod) => mod.getSocialGraph().recomputeRaterStats()).catch(() => {})
    }, 15 * 60 * 1000)
  }

  function stop() {
    if (timer) clearInterval(timer)
    if (nightly) clearInterval(nightly)
    timer = null
    nightly = null
  }

  function refreshVisited() {
    const since = Date.now() - 30 * 24 * 60 * 60 * 1000
    for (const area of catalog.visitedAreas(since)) {
      catalog.enqueueJob({
        kind: 'discover',
        dedupeKey: `discover:${area.area_key}:${area.radius_miles}:refresh`,
        areaKey: area.area_key,
        force: true,
        payload: {
          lat: area.latitude,
          lng: area.longitude,
          radius: area.radius_miles,
          requested: area.radius_miles,
          label: area.label,
          areaKey: area.area_key,
          direct: true,
          forceMenus: false
        }
      })
    }
  }

  function queueDiscovery({ lat, lng, radius, label, direct = false, force = false }) {
    const key = areaKey(lat, lng)
    const requested = Math.min(Math.max(Number(radius) || 3, 1), 15)
    catalog.visitArea({ areaKey: key, label, latitude: lat, longitude: lng, radius: requested })
    const area = catalog.area(key)
    const fresh = area?.last_discovered_at && Date.now() - area.last_discovered_at < DISCOVER_TTL_MS && area.radius_miles + 0.01 >= requested
    if (fresh && !force) {
      const rows = catalog.pendingNear(lat, lng, requested)
      enqueueMenus(rows, key)
      return { areaKey: key, queued: false }
    }
    const first = direct ? requested : planRadii(requested)[0]
    catalog.enqueueJob({
      kind: 'discover',
      dedupeKey: `discover:${key}:${first}`,
      areaKey: key,
      force,
      payload: { lat, lng, radius: first, requested, label, areaKey: key, direct }
    })
    return { areaKey: key, queued: true }
  }

  function publicRestaurant(row, origin) {
    const distance = row.latitude != null ? Math.round(milesBetween(origin.lat, origin.lng, row.latitude, row.longitude) * 10) / 10 : null
    const photo = row.photo_url ? { url: row.photo_url, source: row.photo_source || 'website', attribution: row.photo_attribution || null } : null
    return {
      id: `catalog-${row.id}`,
      name: menuTitle(row.name) || row.name,
      address: row.address,
      city: row.city || null,
      neighborhood: row.neighborhood || row.city || null,
      lat: row.latitude,
      lon: row.longitude,
      latitude: row.latitude,
      longitude: row.longitude,
      website: row.website,
      menuUrl: row.menu_url || row.source_url,
      hours: row.hours,
      cuisine: row.cuisine,
      phone: row.phone,
      distanceMiles: distance,
      menuStatus: 'ready',
      photo,
      provider: 'catalog'
    }
  }

  async function nearby(query = {}) {
    let lat = finite(query.lat ?? query.latitude, 90)
    let lng = finite(query.lng ?? query.lon ?? query.longitude, 180)
    let label = null
    if (lat == null || lng == null) {
      const geo = await geocode(query.q || query.query || query.city || query.zip)
      if (!geo) return { status: 400, body: { error: 'Share a location or enter a city or ZIP.' } }
      lat = geo.latitude
      lng = geo.longitude
      label = geo.label
    }
    const radius = Math.min(Math.max(Number(query.radius ?? query.radiusMiles) || 3, 1), 15)
    const queued = queueDiscovery({ lat, lng, radius, label, direct: query.direct === '1' || query.direct === true, force: query.force === '1' })
    const readyRows = (miles) => catalog.readyNear(lat, lng, miles)
      .map((row) => ({ ...row, distanceMiles: milesBetween(lat, lng, row.latitude, row.longitude) }))
      .filter((row) => row.distanceMiles <= miles && !isQuickService(row))
      .sort((a, b) => a.distanceMiles - b.distanceMiles)
    let rows = readyRows(radius)
    if (rows.length < 8 && radius < ABSOLUTE_MAX_MILES) {
      const area = catalog.area(queued.areaKey)
      if ((area?.radius_miles || 0) + 0.1 < ABSOLUTE_MAX_MILES) {
        catalog.enqueueJob({
          kind: 'discover',
          dedupeKey: `discover:${queued.areaKey}:${ABSOLUTE_MAX_MILES}`,
          areaKey: queued.areaKey,
          payload: { lat, lng, radius: ABSOLUTE_MAX_MILES, requested: ABSOLUTE_MAX_MILES, label, areaKey: queued.areaKey, direct: true }
        })
      }
      rows = readyRows(ABSOLUTE_MAX_MILES)
    }
    rows = rows.slice(0, NEARBY_LIMIT)
    const findingMore = catalog.jobsForArea(queued.areaKey).length > 0 || catalog.workLeft() > 0 && queued.queued
    return {
      status: 200,
      body: {
        provider: 'catalog',
        location: { latitude: lat, longitude: lng, label },
        restaurants: rows.map((row) => publicRestaurant(row, { lat, lng })),
        count: rows.length,
        findingMore: Boolean(catalog.jobsForArea(queued.areaKey).length),
        menusLoading: catalog.jobsForArea(queued.areaKey).length
      }
    }
  }

  function rememberMenu(name, menu, place = {}) {
    const items = Array.isArray(menu?.items) ? menu.items.filter((item) => item?.name) : []
    if (!String(name || '').trim() || !items.length) return null
    const located = catalog.restaurantForMenu({ ...place, name, id: place.id || place.restaurantId })
    const row = catalog.upsertRestaurant({
      name: String(name).trim(),
      address: place.address || located?.address || null,
      city: place.city || located?.city || null,
      neighborhood: place.neighborhood || located?.neighborhood || null,
      latitude: place.latitude ?? place.lat ?? located?.latitude ?? null,
      longitude: place.longitude ?? place.lng ?? place.lon ?? located?.longitude ?? null,
      website: place.website || menu.website || located?.website || null,
      menuUrl: place.menuUrl || located?.menu_url || null,
      externalId: located?.external_id || null
    })
    catalog.replaceMenu(row.id, {
      items,
      sourceUrl: menu.sourceUrl || null,
      fetchedAt: menu.fetchedAt || new Date().toISOString(),
      website: menu.website || row.website
    })
    return menuFor({ id: row.id, name })
  }

  function uniqueDishes(items) {
    const seen = new Set()
    return items.filter((item) => {
      const key = foldRestaurantName(item.name)
      if (!key || seen.has(key)) return false
      seen.add(key)
      return true
    })
  }

  function menuFor(query) {
    const opts = typeof query === 'string' || query == null ? { name: query } : query
    const row = catalog.restaurantForMenu(opts)
    if (!row || row.hidden) return null
    const items = uniqueDishes(catalog.itemsFor(row.id).map((item) => {
      const profile = dietaryProfile(item.name, item.description || '')
      return {
        name: menuTitle(item.name),
        description: cleanMenuText(item.description || ''),
        category: cleanMenuText(item.category || ''),
        price: publishedPrice(item),
        sourceUrl: item.source_url || row.source_url,
        dietaryLabels: profile.labels
      }
    }).filter((item) => isPresentableDish(item)))
    if (realFoodDishes(items).length < MIN_FOOD_DISHES) return null
    let host = 'the restaurant site'
    try { host = new URL(row.source_url || row.website).host } catch { host = 'the restaurant site' }
    const day = String(row.fetched_at || '').slice(0, 10)
    const sections = groupPublishedSections(items)
    const seenSections = new Set()
    return {
      id: `catalog-${row.id}`,
      name: menuTitle(row.name) || row.name,
      address: row.address || null,
      city: row.city || null,
      neighborhood: row.neighborhood || row.city || null,
      latitude: row.latitude,
      longitude: row.longitude,
      source: row.source_url ? 'live' : 'saved',
      sourceUrl: row.source_url,
      website: row.website,
      fetchedAt: row.fetched_at,
      verified: Boolean(row.menu_verified),
      message: day ? `Menu retrieved ${day} from ${host}.` : null,
      items,
      sections: sections.filter((section) => {
        const key = foldRestaurantName(section.name)
        if (!key || seenSections.has(key)) return false
        seenSections.add(key)
        return true
      })
    }
  }

  function searchItems() {
    return catalog.allMenuItems().filter((item) => isRealFoodDish(item)).map((item) => ({
      name: menuTitle(item.name),
      description: cleanMenuText(item.description || ''),
      category: cleanMenuText(item.category || ''),
      price: publishedPrice(item),
      restaurant: menuTitle(item.restaurant) || item.restaurant,
      restaurantId: item.restaurant_id != null ? `catalog-${item.restaurant_id}` : null,
      cuisine: item.cuisine || null,
      address: item.address,
      latitude: item.latitude,
      longitude: item.longitude,
      source: 'live',
      sourceUrl: item.source_url
    }))
  }

  async function seed({ query, radius = 10 }) {
    const geo = await geocode(query)
    if (!geo) throw new Error(`Could not find ${query}`)
    queueDiscovery({ lat: geo.latitude, lng: geo.longitude, radius, label: geo.label, direct: true, force: true })
    return geo
  }

  async function drain({ timeoutMs = 15 * 60 * 1000 } = {}) {
    const started = Date.now()
    while (catalog.workLeft() > 0) {
      await tick()
      if (Date.now() - started > timeoutMs) break
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    return report()
  }

  function report(lat, lng, miles = 10) {
    if (lat == null) {
      const ready = catalog.db.prepare(`SELECT COUNT(*) AS count FROM restaurants WHERE menu_status='ready' AND item_count >= 5`).get().count
      const checked = catalog.db.prepare(`SELECT COUNT(*) AS count FROM restaurants WHERE last_checked_at IS NOT NULL`).get().count
      const pending = catalog.db.prepare(`SELECT COUNT(*) AS count FROM restaurants WHERE menu_status='pending'`).get().count
      return { ready, checked, pending, left: catalog.workLeft() }
    }
    const rows = catalog.pendingNear(lat, lng, miles).map((row) => ({
      ...row,
      item_count: catalog.restaurant(row.id)?.item_count || 0,
      distance: milesBetween(lat, lng, row.latitude, row.longitude)
    })).filter((row) => row.distance <= miles)
    const ready = rows.filter((row) => row.menu_status === 'ready')
    const checked = rows.filter((row) => row.last_checked_at)
    return {
      discovered: rows.length,
      ready: ready.length,
      checked: checked.length,
      unavailable: rows.filter((row) => row.menu_status === 'unavailable').length,
      pending: rows.filter((row) => row.menu_status === 'pending').length,
      names: ready.map((row) => row.name)
    }
  }

  return { start, stop, nearby, menuFor, rememberMenu, searchItems, seed, drain, refreshVisited, queueDiscovery, catalog, report, tick }
}

let singleton = null

export function getIngestionPipeline() {
  if (!singleton) {
    singleton = createIngestionPipeline()
    singleton.start()
  }
  return singleton
}

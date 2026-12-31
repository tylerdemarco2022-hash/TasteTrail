import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import path from 'path'
import { pathAllowed, candidateMenuLinks, linksFromSearchHtml, websiteMatchesName } from './menuCrawl.js'
import { planRadii, shouldWiden, createIngestionPipeline } from './ingestionPipeline.js'

const menuHtml = `<script type="application/ld+json">
{"@type":"Menu","hasMenuSection":[{"@type":"MenuSection","name":"Mains","hasMenuItem":[
{"@type":"MenuItem","name":"Margherita","description":"tomato and mozzarella","offers":{"price":"16.00"}},
{"@type":"MenuItem","name":"Pork Chop","description":"sage butter","offers":{"price":"28.00"}},
{"@type":"MenuItem","name":"Burrata","description":"pesto","offers":{"price":"14.00"}},
{"@type":"MenuItem","name":"Roast Chicken","description":"lemon","offers":{"price":"22.00"}},
{"@type":"MenuItem","name":"Garden Salad","description":"greens","offers":{"price":"12.00"}},
{"@type":"MenuItem","name":"Alfredo Sauce","description":"side","offers":{"price":"3.00"}},
{"@type":"MenuItem","name":"BURGER CHOICES","description":"","offers":{"price":"0"}}
]}]}
</script>`

test('discovery widens a thin area and keeps a requested radius', () => {
  assert.deepEqual(planRadii(3), [2, 3])
  assert.deepEqual(planRadii(10), [2, 4, 6, 8, 10])
  assert.equal(shouldWiden(20, 2, 3), 3)
  assert.equal(shouldWiden(2, 3, 3), 5)
  assert.equal(shouldWiden(20, 3, 3), null)
})

test('robots.txt and menu links stay on the restaurant site', () => {
  const robots = 'User-agent: *\nDisallow: /private\nAllow: /private/menu\n'
  assert.equal(pathAllowed(robots, '/private/menu'), true)
  assert.equal(pathAllowed(robots, '/private/staff'), false)
  assert.equal(pathAllowed('User-agent: *\nDisallow: /\n', '/menu'), false)
  const links = candidateMenuLinks('<a href="/dinner">Dinner</a><a href="https://www.toasttab.com/real-bistro">Order</a><a href="https://www.yelp.com/biz/real">Yelp</a>', 'https://realbistro.test/')
  assert.ok(links.some((url) => url.includes('/dinner')))
  assert.ok(links.some((url) => url.includes('toasttab.com')))
  assert.equal(links.some((url) => url.includes('yelp')), false)
  assert.deepEqual(linksFromSearchHtml('uddg=https%3A%2F%2Frealbistro.test%2Fmenu&'), ['https://realbistro.test/menu'])
  assert.equal(websiteMatchesName('Aria Tuscan Grill', 'https://www.ariacharlotte.com/'), true)
  assert.equal(websiteMatchesName("Billy Jack's Shack", 'https://www.jackbrownsjoint.com/'), false)
})

test('a new location stores only sit-down restaurants whose menus were published', async () => {
  const dbPath = path.join(mkdtempSync(path.join(tmpdir(), 'taste-catalog-')), 'catalog.sqlite')
  const calls = []
  const pipeline = createIngestionPipeline({
    dbPath,
    importSaved: false,
    hostDelayMs: 0,
    concurrency: 2,
    fetchImpl: async (url) => {
      const target = String(url)
      calls.push(target)
      if (target.includes('robots.txt')) return { ok: false, status: 404, text: async () => '' }
      if (target.includes('overpass')) {
        return {
          ok: true,
          json: async () => ({
            elements: [
              { type: 'node', id: 1, lat: 35.228, lon: -80.844, tags: { name: 'Real Bistro', amenity: 'restaurant', website: 'https://realbistro.test/menu' } },
              { type: 'node', id: 2, lat: 35.229, lon: -80.845, tags: { name: "McDonald's", amenity: 'fast_food', website: 'https://mcdonalds.test/' } },
              { type: 'node', id: 3, lat: 35.23, lon: -80.846, tags: { name: 'Empty Cafe', amenity: 'restaurant', website: 'https://empty.test/' } }
            ]
          })
        }
      }
      if (target.includes('realbistro.test')) {
        const body = Buffer.from(menuHtml)
        return { ok: true, headers: { get: () => 'text/html' }, arrayBuffer: async () => body, text: async () => menuHtml }
      }
      return { ok: false, status: 404, text: async () => '', headers: { get: () => 'text/html' }, arrayBuffer: async () => Buffer.from('no') }
    }
  })
  const first = await pipeline.nearby({ lat: 35.2271, lng: -80.8431, radius: 3 })
  assert.equal(first.body.restaurants.length, 0)
  assert.equal(first.body.findingMore, true)
  await pipeline.drain({ timeoutMs: 20000 })
  const listed = await pipeline.nearby({ lat: 35.2271, lng: -80.8431, radius: 3 })
  assert.deepEqual(listed.body.restaurants.map((place) => place.name), ['Real Bistro'])
  const menu = pipeline.menuFor('Real Bistro')
  assert.equal(menu.items.some((item) => item.name === 'Margherita' && item.price === 16), true)
  assert.equal(pipeline.menuFor("McDonald's"), null)
  assert.equal(calls.some((url) => url.includes('empty.test')), true)
  const menuFetches = calls.filter((url) => url.includes('realbistro.test') && !url.includes('robots')).length
  pipeline.catalog.db.prepare('UPDATE restaurants SET last_checked_at = 0').run()
  await pipeline.nearby({ lat: 35.2271, lng: -80.8431, radius: 3 })
  await pipeline.drain({ timeoutMs: 20000 })
  const laterFetches = calls.filter((url) => url.includes('realbistro.test') && !url.includes('robots')).length
  assert.equal(laterFetches, menuFetches)
  const saved = pipeline.menuFor('Real Bistro')
  assert.equal(saved.name, 'Real Bistro')
  assert.equal(saved.items.some((item) => item.name === 'Margherita'), true)
  pipeline.stop()
})

test('a scraped restaurant keeps its name, location, and menu for later loads without scraping again', async () => {
  const dbPath = path.join(mkdtempSync(path.join(tmpdir(), 'taste-persist-')), 'catalog.sqlite')
  const calls = []
  const fetchImpl = async (url) => {
    const target = String(url)
    calls.push(target)
    if (target.includes('robots.txt')) return { ok: false, status: 404, text: async () => '' }
    if (target.includes('overpass')) {
      return {
        ok: true,
        json: async () => ({
          elements: [{
            type: 'node',
            id: 11,
            lat: 35.2274,
            lon: -80.8432,
            tags: {
              name: 'Harbor Kitchen',
              amenity: 'restaurant',
              website: 'https://harborkitchen.test/',
              'addr:housenumber': '12',
              'addr:street': 'Tryon Street',
              'addr:city': 'Charlotte',
              'addr:suburb': 'Uptown'
            }
          }]
        })
      }
    }
    if (target.includes('harborkitchen.test')) {
      const body = Buffer.from(menuHtml)
      return { ok: true, headers: { get: () => 'text/html' }, arrayBuffer: async () => body, text: async () => menuHtml }
    }
    return { ok: false, status: 404, text: async () => '', headers: { get: () => 'text/html' }, arrayBuffer: async () => Buffer.from('no') }
  }
  const first = createIngestionPipeline({ dbPath, importSaved: false, hostDelayMs: 0, fetchImpl })
  await first.nearby({ lat: 35.2271, lng: -80.8431, radius: 3 })
  await first.drain({ timeoutMs: 20000 })
  const saved = first.catalog.restaurantNamed('Harbor Kitchen')
  assert.equal(saved.name, 'Harbor Kitchen')
  assert.equal(saved.address, '12 Tryon Street Charlotte')
  assert.equal(saved.city, 'Charlotte')
  assert.equal(saved.neighborhood, 'Uptown')
  assert.equal(saved.latitude, 35.2274)
  assert.equal(saved.longitude, -80.8432)
  assert.equal(first.catalog.itemsFor(saved.id).some((item) => item.name === 'Margherita' && item.price === 16), true)
  first.stop()

  const scrapes = calls.length
  const later = createIngestionPipeline({
    dbPath,
    importSaved: false,
    hostDelayMs: 0,
    fetchImpl: async (url) => {
      calls.push(String(url))
      throw new Error(`re-scraped ${url}`)
    }
  })
  const listed = await later.nearby({ lat: 35.2271, lng: -80.8431, radius: 3 })
  const place = listed.body.restaurants.find((row) => row.name === 'Harbor Kitchen')
  assert.equal(place.address, '12 Tryon Street Charlotte')
  assert.equal(place.city, 'Charlotte')
  assert.equal(place.neighborhood, 'Uptown')
  assert.equal(place.latitude, 35.2274)
  assert.equal(place.longitude, -80.8432)
  const menu = later.menuFor('Harbor Kitchen')
  assert.equal(menu.name, 'Harbor Kitchen')
  assert.equal(menu.address, '12 Tryon Street Charlotte')
  assert.equal(menu.city, 'Charlotte')
  assert.equal(menu.neighborhood, 'Uptown')
  assert.equal(menu.latitude, 35.2274)
  assert.equal(menu.longitude, -80.8432)
  assert.deepEqual(menu.items.map((item) => item.name), ['Margherita', 'Pork Chop', 'Burrata', 'Roast Chicken', 'Garden Salad'])
  assert.equal(menu.items.some((item) => /alfredo sauce|burger choices/i.test(item.name)), false)
  assert.equal(menu.items.find((item) => item.name === 'Pork Chop').price, 28)
  await later.drain({ timeoutMs: 5000 })
  assert.equal(calls.length, scrapes)
  later.stop()
})

test('a saved menu is returned again without scraping, and a name-only dish stays unpriced', async () => {
  const dbPath = path.join(mkdtempSync(path.join(tmpdir(), 'taste-saved-')), 'catalog.sqlite')
  let fetches = 0
  const pipeline = createIngestionPipeline({
    dbPath,
    importSaved: false,
    hostDelayMs: 0,
    fetchImpl: async () => {
      fetches += 1
      return { ok: false, status: 500, text: async () => '', headers: { get: () => 'text/html' }, arrayBuffer: async () => Buffer.from('') }
    }
  })
  const saved = pipeline.rememberMenu('Corner Kitchen', {
    items: [{ name: 'Tomato Soup' }, { name: 'Grilled Cheese' }, { name: 'Apple Cake' }, { name: 'Garden Salad' }, { name: 'Roast Chicken' }, { name: 'Ranch' }],
    sourceUrl: 'https://corner.test/menu',
    website: 'https://corner.test/'
  })
  assert.equal(saved.name, 'Corner Kitchen')
  assert.deepEqual(saved.items.map((item) => item.name), ['Tomato Soup', 'Grilled Cheese', 'Apple Cake', 'Garden Salad', 'Roast Chicken'])
  assert.equal(saved.items[0].price, null)
  const again = pipeline.menuFor('Corner Kitchen')
  assert.equal(again.items[1].name, 'Grilled Cheese')
  assert.equal(again.items[1].price, null)
  assert.equal(fetches, 0)
  pipeline.stop()
})

test('same-named locations keep separate menus and do not repeat dishes', () => {
  const dbPath = path.join(mkdtempSync(path.join(tmpdir(), 'taste-locations-')), 'catalog.sqlite')
  const pipeline = createIngestionPipeline({ dbPath, importSaved: false, hostDelayMs: 0 })
  const huntersville = pipeline.catalog.upsertRestaurant({
    name: "Duckworth's Grill & Taphouse",
    address: 'Huntersville, NC',
    city: 'Huntersville',
    latitude: 35.4107,
    longitude: -80.8429
  })
  const mooresville = pipeline.catalog.upsertRestaurant({
    name: "Duckworth's Grill & Taphouse",
    address: 'Mooresville, NC',
    city: 'Mooresville',
    latitude: 35.5849,
    longitude: -80.8101
  })
  pipeline.catalog.replaceMenu(huntersville.id, {
    items: [
      { name: 'Tomato Soup', category: 'Starters', price: 9 },
      { name: 'Garden Salad', category: 'Salads', price: 12 },
      { name: 'Roast Chicken', category: 'Mains', price: 22 },
      { name: 'Pork Chop', category: 'Mains', price: 28 },
      { name: 'Apple Cake', category: 'Desserts', price: 8 }
    ]
  })
  pipeline.catalog.replaceMenu(mooresville.id, {
    items: [
      { name: 'Tomato Soup', category: 'Starters', price: 9 },
      { name: 'Garden Salad', category: 'Salads', price: 12 },
      { name: 'Roast Chicken', category: 'Mains', price: 22 },
      { name: 'Pork Chop', category: 'Mains', price: 28 },
      { name: 'Apple Cake', category: 'Desserts', price: 8 },
      { name: 'Baked Ziti', category: 'Mains', price: 16 }
    ]
  })
  const first = pipeline.menuFor({ id: `catalog-${huntersville.id}`, name: "Duckworth's Grill & Taphouse" })
  const second = pipeline.menuFor({ id: `catalog-${mooresville.id}`, name: "Duckworth's Grill & Taphouse" })
  assert.equal(first.id, `catalog-${huntersville.id}`)
  assert.equal(second.id, `catalog-${mooresville.id}`)
  assert.deepEqual(first.items.map((item) => item.name), ['Tomato Soup', 'Garden Salad', 'Roast Chicken', 'Pork Chop', 'Apple Cake'])
  assert.equal(first.items.some((item) => item.name === 'Baked Ziti'), false)
  assert.equal(second.items.some((item) => item.name === 'Baked Ziti'), true)
  assert.equal(new Set(first.items.map((item) => item.name)).size, first.items.length)
  assert.equal(new Set(first.sections.map((section) => section.name)).size, first.sections.length)
  assert.equal(pipeline.catalog.restaurantsNamed("Duckworth's Grill & Taphouse").length, 2)
  pipeline.stop()
})

test('Davidson, NC resolves to the city and returns saved restaurants there', async () => {
  const dbPath = path.join(mkdtempSync(path.join(tmpdir(), 'taste-davidson-')), 'catalog.sqlite')
  const nominatim = []
  const pipeline = createIngestionPipeline({
    dbPath,
    importSaved: false,
    hostDelayMs: 0,
    fetchImpl: async (url) => {
      const target = String(url)
      nominatim.push(target)
      if (target.includes('nominatim.openstreetmap.org')) {
        if (target.includes('city=Davidson') && target.includes('North+Carolina')) {
          return {
            ok: true,
            json: async () => ([{
              lat: '35.4992614',
              lon: '-80.8485218',
              type: 'administrative',
              addresstype: 'town',
              name: 'Davidson',
              display_name: 'Davidson, Mecklenburg County, North Carolina, United States'
            }])
          }
        }
        if (target.includes('q=28202')) {
          return {
            ok: true,
            json: async () => ([{
              lat: '35.2246232',
              lon: '-80.8429979',
              type: 'postcode',
              addresstype: 'postcode',
              display_name: '28202, Uptown, Charlotte, Mecklenburg County, North Carolina, United States'
            }])
          }
        }
        return {
          ok: true,
          json: async () => ([{
            lat: '35.7902384',
            lon: '-80.2115053',
            type: 'administrative',
            addresstype: 'county',
            name: 'Davidson County',
            display_name: 'Davidson County, North Carolina, United States'
          }])
        }
      }
      return { ok: false, status: 404, json: async () => ([]), text: async () => '', headers: { get: () => 'text/html' }, arrayBuffer: async () => Buffer.from('') }
    }
  })
  const davidson = pipeline.catalog.upsertRestaurant({
    name: 'Main Street Kitchen',
    address: 'Davidson, NC',
    city: 'Davidson',
    latitude: 35.4993,
    longitude: -80.8485
  })
  pipeline.catalog.replaceMenu(davidson.id, {
    items: [
      { name: 'Tomato Soup', price: 9 },
      { name: 'Garden Salad', price: 12 },
      { name: 'Roast Chicken', price: 22 },
      { name: 'Pork Chop', price: 28 },
      { name: 'Apple Cake', price: 8 }
    ]
  })
  const listed = await pipeline.nearby({ q: 'Davidson, NC', radius: 3 })
  assert.equal(listed.status, 200)
  assert.match(listed.body.location.label, /Davidson, Mecklenburg County/)
  assert.equal(listed.body.location.latitude, 35.4992614)
  assert.equal(listed.body.restaurants.some((place) => place.name === 'Main Street Kitchen'), true)
  assert.equal(nominatim.some((url) => url.includes('city=Davidson')), true)

  const zip = await pipeline.nearby({ q: '28202', radius: 3 })
  assert.equal(zip.status, 200)
  assert.equal(zip.body.location.latitude, 35.2246232)
  assert.match(zip.body.location.label, /28202/)
  pipeline.stop()
})

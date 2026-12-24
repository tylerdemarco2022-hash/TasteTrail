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
{"@type":"MenuItem","name":"Burrata","description":"pesto","offers":{"price":"14.00"}}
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
    items: [{ name: 'Tomato Soup' }, { name: 'Grilled Cheese' }, { name: 'Apple Cake' }],
    sourceUrl: 'https://corner.test/menu',
    website: 'https://corner.test/'
  })
  assert.equal(saved.name, 'Corner Kitchen')
  assert.deepEqual(saved.items.map((item) => item.name), ['Tomato Soup', 'Grilled Cheese', 'Apple Cake'])
  assert.equal(saved.items[0].price, null)
  const again = pipeline.menuFor('Corner Kitchen')
  assert.equal(again.items[1].name, 'Grilled Cheese')
  assert.equal(again.items[1].price, null)
  assert.equal(fetches, 0)
  pipeline.stop()
})

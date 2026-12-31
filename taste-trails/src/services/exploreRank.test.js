import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CRAVINGS, rankExploreDishes, topChoicesTitle } from './exploreRank.js'
import { placeMatchesCraving } from './cravingMatch.js'
import { findMenuItems, assembleCatalog } from './menuItemFinder.js'
import { menuTitle } from './menuPresentation.js'
import { isUserPhoto, testPhotoFor } from './testPhoto.js'

test('Explore ranks real rated dishes first and leaves unrated dishes without a score', () => {
  const ranked = rankExploreDishes([
    { dish_name: 'House Burger', restaurant_name: 'Corner', price: 14 },
    { dish_name: 'Smash Burger', restaurant_name: 'Oak', price: 16 },
    { dish_name: 'Veggie Burger', restaurant_name: 'Oak', price: null }
  ], [
    { restaurant: 'Oak', dish: 'Smash Burger', score: 8.4, count: 3 },
    { restaurant: 'Corner', dish: 'House Burger', score: 9.1, count: 2 }
  ])
  assert.deepEqual(ranked.map((dish) => dish.name), ['House Burger', 'Smash Burger', 'Veggie Burger'])
  assert.equal(ranked[0].score, 9.1)
  assert.equal(ranked[2].score, null)
  assert.equal(ranked[2].price, null)
  assert.equal(rankExploreDishes([], [{ dish: 'Invented', score: 10 }]).length, 0)
  assert.ok(CRAVINGS.some((item) => item.label === 'Burgers'))
})

test('test photos are watermarked and a user photo is not', () => {
  assert.equal(testPhotoFor('Smash Burger'), '/test-photos/burger.jpg')
  assert.equal(testPhotoFor('Caesar Salad'), '/test-photos/salad.jpg')
  assert.equal(isUserPhoto('/api/media/abc.jpg'), true)
  assert.equal(isUserPhoto('https://example.com/restaurant.jpg'), false)
  const photo = readFileSync(new URL('../components/RestaurantCard.jsx', import.meta.url), 'utf8')
  assert.match(photo, /TEST PHOTO/)
  assert.match(photo, /testPhoto/)
  const explore = readFileSync(new URL('../components/Explore.jsx', import.meta.url), 'utf8')
  assert.match(explore, /What do you feel like eating\?/)
  assert.match(explore, /placeholder="Explore"/)
  assert.match(explore, /<PhotoFeed/)
  const tabs = readFileSync(new URL('../components/BottomTabs.jsx', import.meta.url), 'utf8')
  assert.match(tabs, /label: 'Explore'/)
  assert.match(tabs, /label: 'Discover'/)
  assert.match(tabs, /label: 'Post'/)
  assert.match(tabs, /label: 'Activity'/)
  assert.match(tabs, /label: 'Profile'/)
  assert.ok(tabs.indexOf("id: 'discover'") < tabs.indexOf("id: 'explore'"))
  assert.ok(tabs.indexOf("id: 'explore'") < tabs.indexOf("id: 'post'"))
  assert.ok(tabs.indexOf("id: 'post'") < tabs.indexOf("id: 'activity'"))
  assert.ok(tabs.indexOf("id: 'activity'") < tabs.indexOf("id: 'profile'"))
  assert.doesNotMatch(tabs, /label: 'Feed'/)
  assert.doesNotMatch(tabs, /label: 'Search'/)
  const menu = readFileSync(new URL('../components/RestaurantPage.jsx', import.meta.url), 'utf8')
  assert.doesNotMatch(menu, /'Overview'/)
  assert.doesNotMatch(menu, /'Reviews'/)
  assert.match(menu, /View reviews for/)
  assert.match(menu, /No reviews yet/)
  const app = readFileSync(new URL('../App.jsx', import.meta.url), 'utf8')
  assert.match(app, /<BottomTabs/)
  assert.doesNotMatch(app, /\{!detail && \(\s*<BottomTabs/)
  assert.match(app, /useState\('discover'\)/)
  assert.match(app, /path="\/" element=\{<Discover/)
  assert.match(app, /path="\/explore" element=\{<Explore/)
  assert.match(app, /path="\/activity" element=\{<Activity/)
  assert.match(app, /path="\/discover" element=\{<Discover/)
  assert.match(app, /path="\/demo" element=\{<Navigate to="\/" replace \/>\}/)
  assert.match(app, /loginDemo/)
  assert.doesNotMatch(explore, />Nearby</)
})

test('sample dish photos are real local JPEGs', () => {
  const names = ['burger', 'pasta', 'sushi', 'tacos', 'steak', 'seafood', 'chicken', 'salad', 'pizza', 'dessert', 'plate']
  for (const name of names) {
    const bytes = readFileSync(new URL(`../../public/test-photos/${name}.jpg`, import.meta.url))
    assert.equal(bytes[0], 0xff)
    assert.equal(bytes[1], 0xd8)
    assert.ok(bytes.length > 20000, `${name}.jpg should be a real photograph`)
  }
})

test('clicking Sushi or Pasta shows top choices, cuisine matches, and strips a leading star', () => {
  assert.equal(topChoicesTitle('sushi', 'Sushi'), 'Top Sushi choices')
  assert.equal(topChoicesTitle('pasta', 'Pasta'), 'Top Pasta choices')
  assert.equal(menuTitle('* Sleeping Beauty'), 'Sleeping Beauty')
  assert.equal(placeMatchesCraving({ name: 'Shrimp Teriyaki Bento', restaurant: 'Cherry Sushi Bar', cuisine: 'japanese' }, 'sushi'), true)
  assert.equal(placeMatchesCraving({ name: 'La Posta Malbec', restaurant: 'Wine Room', category: 'Wine' }, 'pasta'), false)

  const catalog = assembleCatalog({
    seeds: [{
      name: 'Cherry Sushi Bar',
      cuisine: 'japanese',
      items: [
        { name: 'Shrimp Teriyaki Bento', description: 'shrimp and rice' },
        { name: '* Sleeping Beauty', description: 'spicy tuna' }
      ]
    }, {
      name: 'Trattoria Roma',
      cuisine: 'italian',
      items: [
        { name: 'Carbonara', description: 'egg and pecorino' },
        { name: 'La Posta Malbec', description: 'Mendoza', category: 'Wine' }
      ]
    }]
  })
  const sushi = findMenuItems(catalog, { q: 'sushi', craving: '1', lat: 35.2, lng: -80.84, limit: 20 })
  assert.equal(sushi.items.some((item) => item.name === 'Shrimp Teriyaki Bento'), true)
  const pasta = findMenuItems(catalog, { q: 'pasta', craving: '1', lat: 35.2, lng: -80.84, limit: 20 })
  assert.equal(pasta.items.some((item) => item.name === 'Carbonara'), true)
  assert.equal(pasta.items.some((item) => /posta/i.test(item.name)), false)

  const ranked = rankExploreDishes([
    { dish_name: '* Sleeping Beauty', restaurant_name: 'Cherry Sushi Bar' },
    { dish_name: 'Shrimp Teriyaki Bento', restaurant_name: 'Cherry Sushi Bar' },
    { dish_name: 'Spicy Tuna Roll', restaurant_name: 'Cherry Sushi Bar' }
  ], [
    { restaurant: 'Cherry Sushi Bar', dish: 'Shrimp Teriyaki Bento', score: 8.2, count: 2 },
    { restaurant: 'Cherry Sushi Bar', dish: 'Spicy Tuna Roll', score: 9.1, count: 4 }
  ], 'sushi')
  assert.deepEqual(ranked.map((dish) => dish.name), ['Spicy Tuna Roll', 'Shrimp Teriyaki Bento'])
  assert.equal(ranked[0].score, 9.1)
  assert.equal(menuTitle('* Sleeping Beauty'), 'Sleeping Beauty')

  const explore = readFileSync(new URL('../components/Explore.jsx', import.meta.url), 'utf8')
  assert.match(explore, /Top Sushi choices|topChoicesTitle/)
  assert.match(explore, /#\{index \+ 1\}/)
  assert.match(explore, /useState\(CRAVINGS\)/)
  assert.match(explore, /orderCravings/)
  assert.match(explore, /tasteChanged/)
  assert.doesNotMatch(explore, /Promise\.all\(CRAVINGS\.map/)
})

test('cleaned names drop entities and headings, and pasta ignores calamari at an Italian restaurant', () => {
  assert.equal(menuTitle('Mac &amp; cheese &quot;special&quot; &#39;pie&#39;'), 'Mac & cheese "special" \'pie\'')
  assert.equal(menuTitle('CAFF&Egrave; AMERICANO'), 'Caffè Americano')
  assert.equal(menuTitle('<b>Baked Ziti</b>'), 'Baked Ziti')
  const catalog = assembleCatalog({
    seeds: [{
      name: 'Trattoria Roma',
      cuisine: 'italian',
      items: [
        { name: 'Baked Ziti', category: 'Pasta' },
        { name: 'Calamari Fritté', category: 'Starters' },
        { name: 'Snacks & Salads', category: 'Snacks & Salads' },
        { name: 'House Cabernet', category: 'Wine' },
        { name: '&lsquo;NDUJA E SALSICCIA', category: 'Pasta' }
      ]
    }]
  })
  const pasta = findMenuItems(catalog, { q: 'pasta', craving: '1', lat: 35.2, lng: -80.84, limit: 20 })
  assert.equal(pasta.items.some((item) => item.name === 'Baked Ziti'), true)
  assert.equal(pasta.items.some((item) => /calamari/i.test(item.name)), false)
  assert.equal(pasta.items.some((item) => /snacks/i.test(item.name)), false)
  assert.equal(pasta.items.some((item) => /cabernet/i.test(item.name)), false)
  assert.equal(pasta.items.some((item) => /nduja/i.test(item.name)), true)
  const ranked = rankExploreDishes([
    { dish_name: 'Baked Ziti', restaurant_name: 'Trattoria Roma', category: 'Pasta', cuisine: 'italian' },
    { dish_name: 'Calamari Fritté', restaurant_name: 'Trattoria Roma', category: 'Starters', cuisine: 'italian' },
    { dish_name: 'Snacks & Salads', restaurant_name: 'Trattoria Roma', category: 'Menu' },
    { dish_name: 'House Cabernet', restaurant_name: 'Trattoria Roma', category: 'Wine' }
  ], [], 'pasta')
  assert.equal(ranked.some((dish) => dish.name === 'Baked Ziti'), true)
  assert.equal(ranked.some((dish) => /calamari|snacks|cabernet/i.test(dish.name)), false)
})

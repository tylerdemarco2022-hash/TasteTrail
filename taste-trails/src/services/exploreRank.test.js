import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CRAVINGS, rankExploreDishes } from './exploreRank.js'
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
  assert.doesNotMatch(tabs, /label: 'Feed'/)
  assert.doesNotMatch(tabs, /label: 'Search'/)
  const app = readFileSync(new URL('../App.jsx', import.meta.url), 'utf8')
  assert.match(app, /<BottomTabs/)
  assert.doesNotMatch(app, /\{!detail && \(\s*<BottomTabs/)
  assert.match(app, /path="\/" element=\{<Explore/)
})

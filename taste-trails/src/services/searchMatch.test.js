import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { discoverMatchState, menuMatchState } from './searchMatch.js'

test('a cuisine filter with no matches can be cleared, and a failed load stays an error', () => {
  assert.equal(discoverMatchState({ placeCount: 8, visibleCount: 0, cuisine: 'Salad' }), 'no-match')
  assert.equal(discoverMatchState({ placeCount: 8, visibleCount: 3, cuisine: 'Salad' }), 'ready')
  assert.equal(discoverMatchState({ failed: true, placeCount: 0 }), 'error')
  assert.equal(discoverMatchState({ loading: true, placeCount: 0 }), 'loading')
  assert.equal(discoverMatchState({ placeCount: 0 }), 'empty')
  assert.equal(discoverMatchState({ failed: true, placeCount: 4, visibleCount: 0, cuisine: 'Salad' }), 'no-match')
})

test('a menu search with no dishes can be cleared, and offline states stay put', () => {
  assert.equal(menuMatchState({ loadState: 'ready', query: 'zzzz', matchCount: 0 }), 'no-match')
  assert.equal(menuMatchState({ loadState: 'ready', query: 'oat', matchCount: 2 }), 'ready')
  assert.equal(menuMatchState({ loadState: 'error', query: 'zzzz', matchCount: 0 }), 'error')
  assert.equal(menuMatchState({ loadState: 'unavailable', query: 'zzzz', matchCount: 0 }), 'unavailable')
  assert.equal(menuMatchState({ loadState: 'loading', query: 'zzzz', matchCount: 0 }), 'loading')
  assert.equal(menuMatchState({ loadState: 'stale', query: 'zzzz', matchCount: 0 }), 'no-match')
})

test('Discover and the menu offer a clear button and a reset when nothing matches', () => {
  const home = readFileSync(new URL('../components/Discover.jsx', import.meta.url), 'utf8')
  const menu = readFileSync(new URL('../components/RestaurantPage.jsx', import.meta.url), 'utf8')
  assert.match(home, /aria-label="Clear search"/)
  assert.match(home, /No matching restaurants/)
  assert.match(home, /Clear filters/)
  assert.match(home, /Can’t load restaurants/)
  assert.match(menu, /aria-label="Clear search"/)
  assert.match(menu, /No matching dishes/)
  assert.match(menu, /Clear search/)
  assert.match(menu, /Can’t load this menu/)
  assert.match(menu, /Menu not online/)
})

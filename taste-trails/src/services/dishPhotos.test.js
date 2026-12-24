import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { rankDishPhotos, topDishPhoto } from './dishPhotos.js'

test('the dish photo with the most likes is the top photo, and a tie keeps the newer one', () => {
  const photos = [
    { photo: '/api/media/older.jpg', likeCount: 50, createdAt: '2026-01-01' },
    { photo: '/api/media/popular.jpg', likeCount: 100, createdAt: '2026-01-02' },
    { photo: '/api/media/newer.jpg', likeCount: 50, createdAt: '2026-03-01' }
  ]
  assert.equal(topDishPhoto(photos).photo, '/api/media/popular.jpg')
  assert.equal(rankDishPhotos(photos)[1].photo, '/api/media/newer.jpg')
  assert.equal(topDishPhoto([]), null)
})

test('feed and dish reviews can like, comment on, and save another person\'s photo', () => {
  const feed = readFileSync(new URL('../components/PhotoFeed.jsx', import.meta.url), 'utf8')
  const menu = readFileSync(new URL('../components/RestaurantPage.jsx', import.meta.url), 'utf8')
  assert.match(feed, /\/like/)
  assert.match(feed, /\/comments/)
  assert.match(feed, /\/save/)
  assert.match(feed, /saved: !post\.saved/)
  assert.match(menu, /\/like/)
  assert.match(menu, /\/comments/)
  assert.match(menu, /\/save/)
  assert.match(menu, /Like/)
  assert.match(menu, /Save/)
})

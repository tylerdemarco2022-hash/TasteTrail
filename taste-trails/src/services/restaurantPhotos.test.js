import test from 'node:test'
import assert from 'node:assert/strict'
import { choosePhoto, imageFromHtml, usableRestaurantPhoto, validatedImage } from './restaurantPhotos.js'

test('photos prefer Google, then the restaurant site, then Wikimedia, then nothing', async () => {
  const chosen = choosePhoto([
    { source: 'wikimedia', url: 'https://commons.wikimedia.org/a.jpg' },
    { source: 'website', url: 'https://aria.test/photo.jpg' },
    { source: 'google', url: '/api/place-photo?name=places/x/photos/y' }
  ])
  assert.equal(chosen.source, 'google')
  assert.equal(choosePhoto([{ source: 'wikimedia', url: 'https://commons.wikimedia.org/a.jpg' }]).source, 'wikimedia')
  assert.equal(choosePhoto([]), null)

  const html = '<meta property="og:image" content="/images/dining-room.jpg"><meta name="twitter:image" content="https://cdn.example/other.jpg">'
  assert.equal(imageFromHtml(html, 'https://aria.test/menu'), 'https://aria.test/images/dining-room.jpg')

  const ok = await validatedImage('https://aria.test/images/dining-room.jpg', async () => ({
    ok: true,
    headers: { get: () => 'image/jpeg' }
  }))
  const htmlFile = await validatedImage('https://aria.test/images/dining-room.jpg', async () => ({
    ok: true,
    headers: { get: () => 'text/html' }
  }))
  assert.equal(ok, true)
  assert.equal(htmlFile, false)
  assert.equal(choosePhoto([
    { source: 'website', url: htmlFile ? 'https://bad.test/page' : '' },
    { source: 'wikimedia', url: 'https://commons.wikimedia.org/a.jpg' }
  ]).source, 'wikimedia')
})

test('a delivery-platform logo is replaced by the fallback and a restaurant photo is kept', () => {
  const grubhub = 'https://morazanrestaurant.com/wp-content/uploads/2024/08/morazan-restaurant-salvadoran-honduran-mexican-cuisine-in-charlotte-north-carolina-grubhub.webp'
  const diningRoom = 'https://aria.test/images/dining-room.jpg'
  assert.equal(usableRestaurantPhoto(grubhub), '')
  assert.equal(usableRestaurantPhoto('https://www.doordash.com/logo.png'), '')
  assert.equal(usableRestaurantPhoto('https://cdn.example/uber-eats-badge.png'), '')
  assert.equal(usableRestaurantPhoto(diningRoom), diningRoom)
  assert.equal(usableRestaurantPhoto('https://img1.wsimg.com/isteam/ip/abc/logoSirs.png'), 'https://img1.wsimg.com/isteam/ip/abc/logoSirs.png')
  assert.equal(usableRestaurantPhoto('https://imagedelivery.net/abc/photo/public'), 'https://imagedelivery.net/abc/photo/public')
  assert.equal(choosePhoto([{ source: 'website', url: grubhub }]), null)
  assert.equal(imageFromHtml(`<meta property="og:image" content="${grubhub}">`, 'https://morazanrestaurant.com/'), null)
  assert.equal(imageFromHtml('<meta property="og:image" content="/images/dining-room.jpg">', 'https://aria.test/menu'), 'https://aria.test/images/dining-room.jpg')
})

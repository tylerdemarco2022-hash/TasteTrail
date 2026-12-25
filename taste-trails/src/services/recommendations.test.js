import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { recommendForYou, SPONSORED_SLOT } from './recommendations.js'

const catalog = [
  { name: 'Salmon Roll', restaurant: 'Cherry Sushi Bar', category: 'Sushi', cuisine: 'Japanese', price: 14, latitude: 35.227, longitude: -80.843 },
  { name: 'Tuna Nigiri', restaurant: 'Harbor Sushi', category: 'Sushi', cuisine: 'Japanese', price: 8, latitude: 35.228, longitude: -80.844 },
  { name: 'Smash Burger', restaurant: 'Oak Grill', category: 'Burgers', cuisine: 'American', price: 16, latitude: 35.226, longitude: -80.842 },
  { name: 'House Salad', restaurant: 'Oak Grill', category: 'Salads', cuisine: 'American', price: null, latitude: 35.226, longitude: -80.842 },
  { name: 'Cabernet', restaurant: 'Oak Grill', category: 'Wine', cuisine: 'American', price: 12, latitude: 35.226, longitude: -80.842 },
  { name: 'Aberfeldy 12yr', restaurant: 'Oak Grill', category: 'Scotch', cuisine: 'American', price: 18, latitude: 35.226, longitude: -80.842 },
  { name: 'Snacks & Salads', restaurant: 'Oak Grill', category: 'Snacks & Salads', cuisine: 'American', price: null, latitude: 35.226, longitude: -80.842 },
  { name: 'Aperol Spritz', restaurant: 'Oak Grill', category: 'Cocktails', cuisine: 'American', price: 14, latitude: 35.226, longitude: -80.842 }
]

test('recommendations follow rated cuisines and never invent a dish, price, or rating', () => {
  const result = recommendForYou({
    catalog,
    ratings: [{ restaurant_name: 'Cherry Sushi Bar', dish_name: 'Salmon Roll', rating: 9 }],
    scores: [{ restaurant: 'Harbor Sushi', dish: 'Tuna Nigiri', score: 8.6 }],
    lat: 35.2271,
    lng: -80.8431
  })
  assert.equal(result.items.some((item) => item.name === 'Tuna Nigiri' && item.restaurant === 'Harbor Sushi'), true)
  assert.equal(result.items.some((item) => item.name === 'Salmon Roll'), false)
  assert.equal(result.items.every((item) => catalog.some((row) => row.name === item.name && row.restaurant === item.restaurant)), true)
  assert.equal(result.items.some((item) => item.name === 'Cabernet'), false)
  assert.equal(result.items.some((item) => item.name === 'Aberfeldy 12yr'), false)
  assert.equal(result.items.some((item) => item.name === 'Snacks & Salads'), false)
  assert.equal(result.items.some((item) => item.name === 'Aperol Spritz'), false)
  const nigiri = result.items.find((item) => item.name === 'Tuna Nigiri')
  assert.equal(nigiri.score, 8.6)
  assert.equal(nigiri.price, 8)
  const salad = recommendForYou({ catalog, ratings: [], scores: [] }).items.find((item) => item.name === 'House Salad')
  if (salad) {
    assert.equal(salad.score, null)
    assert.equal(salad.price, null)
  }
  assert.equal(result.sponsored.badge, 'Sponsored')
  assert.equal(result.sponsored.label, 'Sponsored · Featured Partner')
  assert.equal(result.sponsored.score, undefined)
  assert.equal(SPONSORED_SLOT.title, 'Featured Partner')
})

test('with no ratings, recommendations use real scored catalog dishes', () => {
  const result = recommendForYou({
    catalog,
    ratings: [],
    saves: [],
    scores: [
      { restaurant: 'Oak Grill', dish: 'Smash Burger', score: 9.1 },
      { restaurant: 'Harbor Sushi', dish: 'Tuna Nigiri', score: 8.2 }
    ],
    lat: 35.2271,
    lng: -80.8431,
    seed: 7
  })
  assert.equal(result.items.every((item) => catalog.some((row) => row.name === item.name && row.restaurant === item.restaurant)), true)
  const burger = result.items.find((item) => item.name === 'Smash Burger')
  if (burger) assert.equal(burger.score, 9.1)
  assert.equal(recommendForYou({ catalog: [], scores: [{ dish: 'Invented Roll', score: 10 }] }).items.length, 0)
})

test('Discover shows Recommended for you with a labeled Sponsored slot', () => {
  const discover = readFileSync(new URL('../components/Discover.jsx', import.meta.url), 'utf8')
  assert.match(discover, /Recommended for you/)
  assert.match(discover, /Sponsored/)
  assert.match(discover, /Sponsored · Featured Partner/)
  assert.match(discover, /\/api\/recommendations/)
  assert.match(discover, /testPhotoFor/)
  assert.match(discover, /dish-photos/)
  assert.doesNotMatch(discover, /score: 9\.9/)
})

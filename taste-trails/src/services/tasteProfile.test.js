import test from 'node:test'
import assert from 'node:assert/strict'
import { recommendForYou } from './recommendations.js'
import { buildTasteProfile, categoryForDish } from './tasteProfile.js'

const catalog = [
  { name: 'Salmon Roll', restaurant: 'Cherry Sushi', category: 'Sushi', cuisine: 'Japanese', price: 14 },
  { name: 'Tuna Nigiri', restaurant: 'Harbor Sushi', category: 'Sushi', cuisine: 'Japanese', price: 8 },
  { name: 'Spicy Tuna Roll', restaurant: 'Bluefin', category: 'Sushi', cuisine: 'Japanese', price: 12 },
  { name: 'Salmon Nigiri', restaurant: 'Konnichiwa', category: 'Sushi', cuisine: 'Japanese', price: 9 },
  { name: 'Eel Roll', restaurant: 'Mizu', category: 'Sushi', cuisine: 'Japanese', price: 13 },
  { name: 'Smash Burger', restaurant: 'Oak Grill', category: 'Burgers', cuisine: 'American', price: 16 },
  { name: 'House Burger', restaurant: 'Corner Grill', category: 'Burgers', cuisine: 'American', price: 14 },
  { name: 'Bacon Burger', restaurant: 'Mill House', category: 'Burgers', cuisine: 'American', price: 15 },
  { name: 'Cheese Burger', restaurant: 'Patty Shack', category: 'Burgers', cuisine: 'American', price: 13 },
  { name: 'Veggie Burger', restaurant: 'Green Plate', category: 'Burgers', cuisine: 'American', price: 12 },
  { name: 'Baked Ziti', restaurant: 'Roma', category: 'Pasta', cuisine: 'Italian', price: 17 },
  { name: 'Street Tacos', restaurant: 'Casa', category: 'Tacos', cuisine: 'Mexican', price: 11 },
  { name: 'Ribeye', restaurant: 'Oak Grill', category: 'Steak', cuisine: 'American', price: 32 },
  { name: 'Caesar Salad', restaurant: 'Garden', category: 'Salads', cuisine: 'American', price: 13 },
  { name: 'Margherita Pizza', restaurant: 'Forno', category: 'Pizza', cuisine: 'Italian', price: 16 },
  { name: 'Chocolate Cake', restaurant: 'Sweet', category: 'Desserts', cuisine: 'American', price: 9 }
]

function sushiLikes(count) {
  return Array.from({ length: count }, (_, index) => ({
    dish: index % 2 ? 'Tuna Nigiri' : 'Salmon Roll',
    restaurant: index % 2 ? 'Harbor Sushi' : 'Cherry Sushi',
    category: 'Sushi'
  }))
}

function burgerLikes(count) {
  return Array.from({ length: count }, (_, index) => ({
    dish: index % 2 ? 'House Burger' : 'Smash Burger',
    restaurant: index % 2 ? 'Corner Grill' : 'Oak Grill',
    category: 'Burgers'
  }))
}

test('a new user gets a varied mix of real catalog dishes', () => {
  const profile = buildTasteProfile({ likes: [], ratings: [], saves: [] })
  assert.equal(profile.strength, 'cold')
  assert.equal(profile.signals, 0)
  const result = recommendForYou({ catalog, likes: [], ratings: [], saves: [], seed: 11, limit: 6 })
  const categories = new Set(result.items.map((item) => categoryForDish(item)).filter(Boolean))
  assert.ok(categories.size >= 3)
  assert.equal(result.items.every((item) => catalog.some((row) => row.name === item.name && row.price === item.price)), true)
  assert.equal(result.items.every((item) => item.score == null), true)
  assert.equal(recommendForYou({ catalog: [], likes: sushiLikes(6), seed: 3 }).items.length, 0)
})

test('repeated sushi or burger likes raise that category in recommendations', () => {
  const sushi = recommendForYou({ catalog, likes: sushiLikes(6), seed: 4, limit: 6 })
  const burgers = recommendForYou({ catalog, likes: burgerLikes(6), seed: 4, limit: 6 })
  const sushiCount = sushi.items.filter((item) => categoryForDish(item) === 'sushi').length
  const burgerCount = burgers.items.filter((item) => categoryForDish(item) === 'burger').length
  assert.ok(sushiCount >= 4)
  assert.ok(burgerCount >= 4)
  assert.ok(sushiCount > sushi.items.filter((item) => categoryForDish(item) === 'burger').length)
  assert.equal(sushi.items.every((item) => catalog.some((row) => row.name === item.name)), true)
})

test('recommendation focus narrows from light to medium to strong', () => {
  const share = (count) => {
    const result = recommendForYou({ catalog, likes: sushiLikes(count), seed: 9, limit: 6 })
    return result.items.filter((item) => categoryForDish(item) === 'sushi').length / result.items.length
  }
  const light = share(2)
  const medium = share(4)
  const strong = share(6)
  assert.equal(buildTasteProfile({ likes: sushiLikes(2) }).strength, 'light')
  assert.equal(buildTasteProfile({ likes: sushiLikes(4) }).strength, 'medium')
  assert.equal(buildTasteProfile({ likes: sushiLikes(6) }).strength, 'strong')
  assert.ok(light <= medium)
  assert.ok(medium <= strong)
  assert.ok(strong >= 0.66)
  assert.ok(light < strong)
})

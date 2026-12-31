import test from 'node:test'
import assert from 'node:assert/strict'
import { classifyDish, isPublishedCategory } from './menuCategories.js'
import { groupPublishedSections } from './menuPresentation.js'

test('published section names stay, and a list without headers is classified', () => {
  assert.equal(isPublishedCategory('Antipasti'), true)
  assert.equal(isPublishedCategory(''), false)
  assert.equal(isPublishedCategory('Menu'), false)

  const sections = groupPublishedSections([
    { name: 'Tuna', category: 'Starters', sourceUrl: 'https://example.com/menu/dinner/' },
    { name: 'Steak', category: 'Entrees', sourceUrl: 'https://example.com/menu/dinner/' },
    { name: 'Soup', category: 'Starters', sourceUrl: 'https://example.com/menu/lunch/' },
    { name: 'Cake', category: null, sourceUrl: 'https://example.com/dessert.pdf' }
  ])
  assert.deepEqual(sections.map((section) => section.name), ['Dinner · Starters', 'Dinner · Entrees', 'Lunch · Starters', 'Desserts'])
  assert.equal(sections.find((section) => section.name === 'Desserts').auto, true)
  assert.equal(sections[0].auto, false)

  const loose = [
    { name: 'Tuna Tartare', description: 'sesame, yuzu', price: 18 },
    { name: 'Strawberry Salad', description: 'greens', price: 14 },
    { name: 'A Really Good Burger', description: 'cheddar', price: 17 },
    { name: 'Spring Pea Orzo', description: 'parmesan', price: 19 },
    { name: 'Sea Bass', description: 'grilled', price: 36 },
    { name: 'Prime NY Strip', description: 'peppercorn', price: 48 },
    { name: 'Crispy Smashed Potatoes', description: 'rosemary', price: 9 },
    { name: 'House-Made Pecan Pie', description: 'whipped cream', price: 12 },
    { name: 'Kids Chicken', description: 'fries', price: 9 },
    { name: 'Eggs Benedict', description: 'brunch plate', price: 16 },
    { name: 'Negroni', description: 'gin, campari', price: 14 },
    { name: 'Mediterranean Chicken Piccata', description: 'capers', price: 28 }
  ]
  const names = Object.fromEntries(loose.map((item, index) => [item.name, classifyDish(item, { index, total: loose.length })]))
  assert.equal(names['Tuna Tartare'], 'Appetizers')
  assert.equal(names['Strawberry Salad'], 'Soups & Salads')
  assert.equal(names['A Really Good Burger'], 'Sandwiches & Burgers')
  assert.equal(names['Spring Pea Orzo'], 'Pizza & Pasta')
  assert.equal(names['Sea Bass'], 'Seafood')
  assert.equal(names['Prime NY Strip'], 'Steaks')
  assert.equal(names['Crispy Smashed Potatoes'], 'Sides')
  assert.equal(names['House-Made Pecan Pie'], 'Desserts')
  assert.equal(names['Kids Chicken'], 'Kids')
  assert.equal(names['Eggs Benedict'], 'Brunch')
  assert.equal(names['Negroni'], 'Drinks')
  assert.equal(names['Mediterranean Chicken Piccata'], 'Entrées')

  const grouped = groupPublishedSections(loose)
  assert.equal(grouped.every((section) => section.auto && section.items.length), true)
  assert.equal(grouped.some((section) => section.name === 'Kids' && section.items.length === 0), false)
  assert.equal(grouped.flatMap((section) => section.items).length, loose.length)
})

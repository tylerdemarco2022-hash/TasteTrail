import test from 'node:test'
import assert from 'node:assert/strict'
import { cravingTitle, placeMatchesCraving } from './cravingMatch.js'

test('craving titles and place matches stay specific', () => {
  assert.equal(cravingTitle('sushi', 'Sushi'), 'Top Sushi choices')
  assert.equal(cravingTitle('pasta', 'Pasta'), 'Top Pasta choices')
  assert.equal(placeMatchesCraving({ restaurant: 'Cherry Sushi Bar', name: 'Shrimp Teriyaki Bento' }, 'sushi'), true)
  assert.equal(placeMatchesCraving({ restaurant: 'Trattoria Roma', cuisine: 'italian', name: 'Carbonara' }, 'pasta'), true)
  assert.equal(placeMatchesCraving({ restaurant: 'Trattoria Roma', cuisine: 'italian', name: 'Calamari Fritté', category: 'Starters' }, 'pasta'), false)
  assert.equal(placeMatchesCraving({ restaurant: 'Wine Room', name: 'La Posta Malbec', category: 'Wine' }, 'pasta'), false)
  assert.equal(placeMatchesCraving({ restaurant: 'Trattoria Roma', name: 'Snacks & Salads' }, 'salad'), false)
})

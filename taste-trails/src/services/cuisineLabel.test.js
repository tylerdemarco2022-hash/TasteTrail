import test from 'node:test'
import assert from 'node:assert/strict'
import { cuisineLabel } from './cuisineLabel.js'

test('a cuisine chip uses the first real tag, not a chopped list', () => {
  assert.equal(cuisineLabel(''), '')
  assert.equal(cuisineLabel(null), '')
  assert.equal(cuisineLabel('italian'), 'Italian')
  assert.equal(cuisineLabel('salad;american;barbecue'), 'Salad')
  assert.equal(cuisineLabel('mexican;honduran;el salvadoran'), 'Mexican')
  assert.equal(cuisineLabel('tex-mex'), 'Tex-Mex')
  assert.equal(cuisineLabel('steak house'), 'Steak House')
  assert.equal(cuisineLabel('BBQ'), 'BBQ')
})

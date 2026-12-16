import test from 'node:test'
import assert from 'node:assert/strict'
import { ratingPhrase } from './ratingPhrase.js'

test('a dish score is spoken as a number out of 10', () => {
  assert.equal(ratingPhrase(8), '8.0 out of 10')
  assert.equal(ratingPhrase(8.54), '8.5 out of 10')
  assert.equal(ratingPhrase(10), '10.0 out of 10')
  assert.equal(ratingPhrase(1), '1.0 out of 10')
  assert.equal(ratingPhrase(0), '')
  assert.equal(ratingPhrase(11), '')
  assert.equal(ratingPhrase('nope'), '')
})

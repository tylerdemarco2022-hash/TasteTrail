import test from 'node:test'
import assert from 'node:assert/strict'
import { discoverSearch } from './discoverQuery.js'

test('device coordinates are used, and a missing location opens Charlotte', () => {
  const here = discoverSearch({ latitude: 35.22, longitude: -80.84 })
  assert.equal(here.params.lat, '35.22')
  assert.equal(here.params.lon, '-80.84')
  assert.equal(here.params.radius, '3')
  assert.equal(here.label, '')

  const fallback = discoverSearch(null)
  assert.equal(fallback.params.q, 'Charlotte, NC')
  assert.equal(fallback.params.radius, '3')
  assert.equal(fallback.label, 'Charlotte')
  assert.equal(Object.hasOwn(fallback.params, 'lat'), false)

  assert.equal(discoverSearch({ latitude: Number.NaN, longitude: 10 }).label, 'Charlotte')
  assert.equal(discoverSearch({ latitude: 120, longitude: 0 }).params.q, 'Charlotte, NC')
  assert.equal(discoverSearch({}).label, 'Charlotte')
})

test('a missing location still opens Charlotte', () => {
  const fallback = discoverSearch(null)
  assert.equal(fallback.params.q, 'Charlotte, NC')
  assert.equal(fallback.label, 'Charlotte')
})

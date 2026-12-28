import test from 'node:test'
import assert from 'node:assert/strict'
import { nominatimUrl, parseCityState, pickGeocodeHit } from './placeGeocode.js'

test('Davidson, NC is parsed as the city, and a county hit is not chosen', () => {
  assert.deepEqual(parseCityState('Davidson, NC'), { city: 'Davidson', state: 'North Carolina' })
  assert.deepEqual(parseCityState('Davidson NC'), { city: 'Davidson', state: 'North Carolina' })
  assert.equal(parseCityState('28202'), null)
  assert.match(nominatimUrl('Davidson, NC'), /city=Davidson/)
  assert.match(nominatimUrl('Davidson, NC'), /North\+Carolina/)
  assert.match(nominatimUrl('28202'), /q=28202/)
  const hit = pickGeocodeHit([
    { lat: '35.7902384', lon: '-80.2115053', addresstype: 'county', name: 'Davidson County', display_name: 'Davidson County, North Carolina, United States' },
    { lat: '35.4992614', lon: '-80.8485218', addresstype: 'town', name: 'Davidson', display_name: 'Davidson, Mecklenburg County, North Carolina, United States' }
  ], 'Davidson, NC')
  assert.equal(hit.name, 'Davidson')
  assert.equal(hit.lat, '35.4992614')
})

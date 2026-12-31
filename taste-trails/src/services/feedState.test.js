import test from 'node:test'
import assert from 'node:assert/strict'
import { feedViewState, isOfflineError } from './feedState.js'

test('the feed shows a skeleton, then an error, an empty line, or the photos', () => {
  assert.equal(feedViewState({ loading: true, postCount: 0 }), 'loading')
  assert.equal(feedViewState({ failed: true, postCount: 0 }), 'error')
  assert.equal(feedViewState({ failed: true, postCount: 2 }), 'stale')
  assert.equal(feedViewState({ postCount: 0 }), 'empty')
  assert.equal(feedViewState({ loading: true, postCount: 3 }), 'ready')
  assert.equal(feedViewState({ postCount: 1 }), 'ready')
  assert.equal(feedViewState({ failed: true, postCount: 4 }), 'stale')
  assert.equal(isOfflineError(new Error('Failed to fetch')), true)
  assert.equal(isOfflineError(new Error('offline'), true), true)
  assert.equal(isOfflineError(new Error('Share a location or enter a city or ZIP.'), false), true)
  assert.equal(isOfflineError(new Error('Nearby restaurants are unavailable right now.')), false)
})

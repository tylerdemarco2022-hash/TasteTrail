import test from 'node:test'
import assert from 'node:assert/strict'
import { feedViewState } from './feedState.js'

test('the feed shows a skeleton, then an error, an empty line, or the photos', () => {
  assert.equal(feedViewState({ loading: true, postCount: 0 }), 'loading')
  assert.equal(feedViewState({ failed: true, postCount: 0 }), 'error')
  assert.equal(feedViewState({ failed: true, postCount: 2 }), 'stale')
  assert.equal(feedViewState({ postCount: 0 }), 'empty')
  assert.equal(feedViewState({ loading: true, postCount: 3 }), 'ready')
  assert.equal(feedViewState({ postCount: 1 }), 'ready')
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { menuLoadState } from './menuLoadState.js'

test('a menu that fails to load is different from one that was never published', () => {
  assert.equal(menuLoadState({ loading: true }), 'loading')
  assert.equal(menuLoadState({ failed: true }), 'error')
  assert.equal(menuLoadState({ failed: true, sectionCount: 2 }), 'stale')
  assert.equal(menuLoadState({ unavailable: true }), 'unavailable')
  assert.equal(menuLoadState({ sectionCount: 4 }), 'ready')
  assert.equal(menuLoadState({ sectionCount: 0 }), 'empty')
})

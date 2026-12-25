import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('the consumer app has no admin controls and admin lives on its own page', () => {
  const app = readFileSync(new URL('../App.jsx', import.meta.url), 'utf8')
  const index = readFileSync(new URL('../index.jsx', import.meta.url), 'utf8')
  const admin = readFileSync(new URL('../admin/AdminApp.jsx', import.meta.url), 'utf8')
  assert.doesNotMatch(app, /\/admin/)
  assert.doesNotMatch(app, /Admin/)
  assert.match(index, /pathname === '\/admin'/)
  assert.match(admin, /Admin/)
  assert.match(admin, /Verify menu/)
  assert.doesNotMatch(admin, /admin-test-secret/)
  const menu = readFileSync(new URL('../components/RestaurantPage.jsx', import.meta.url), 'utf8')
  assert.match(menu, /Verified menu/)
  for (const file of ['../components/BottomTabs.jsx', '../components/Discover.jsx', '../components/Explore.jsx', '../components/Profile.jsx', '../components/Settings.jsx', '../components/Activity.jsx']) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8')
    assert.doesNotMatch(source, /\/admin/)
    assert.doesNotMatch(source, /Admin portal|Verify menu/)
  }
})

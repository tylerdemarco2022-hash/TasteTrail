import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('spacing and type tokens stay on one scale', () => {
  const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')
  const root = css.slice(css.indexOf(':root'), css.indexOf('[data-theme="dark"]'))
  for (const [name, value] of [
    ['--space-4', '4px'],
    ['--space-8', '8px'],
    ['--space-12', '12px'],
    ['--space-16', '16px'],
    ['--space-24', '24px'],
    ['--space-32', '32px'],
    ['--screen-x', '20px'],
    ['--touch', '44px']
  ]) {
    assert.match(root, new RegExp(`${name}:\\s*${value}`))
  }
  assert.match(root, /--brand:\s*#c2410c/)
  assert.match(css, /\.surface\s*\{[^}]*border:\s*0/s)
  assert.match(css, /\.surface\s*\{[^}]*box-shadow:\s*none/s)
  assert.match(css, /--tab-clearance:\s*calc\(7\.5rem \+ env\(safe-area-inset-bottom\)\)/)
})

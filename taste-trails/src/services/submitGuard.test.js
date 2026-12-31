import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { createSubmitGuard, saveErrorMessage, SAVE_FAILED } from './submitGuard.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

test('a second tap while a save is in flight does not start another request', () => {
  const guard = createSubmitGuard()
  assert.equal(guard.tryStart(), true)
  assert.equal(guard.tryStart(), false)
  assert.equal(guard.tryStart(), false)
  guard.finish()
  assert.equal(guard.tryStart(), true)
})

test('a failed save keeps a plain retry message', () => {
  assert.equal(saveErrorMessage(new Error('Failed to fetch')), SAVE_FAILED)
  assert.equal(saveErrorMessage(''), SAVE_FAILED)
  assert.equal(saveErrorMessage(new Error('Could not save that rating')), 'Could not save that rating')
})

test('rating, post, and comment submits disable while saving and keep the typed text', () => {
  const rating = fs.readFileSync(new URL('../components/DishRatingSheet.jsx', import.meta.url), 'utf8')
  const feed = fs.readFileSync(new URL('../components/PhotoFeed.jsx', import.meta.url), 'utf8')
  assert.match(rating, /Saving\.\.\./)
  assert.match(rating, /disabled=\{busy\}/)
  assert.match(rating, /tryStart\(\)/)
  assert.match(feed, /Posting\.\.\./)
  assert.match(feed, /disabled=\{busy\}/)
  assert.match(feed, /Sending\.\.\./)
  assert.match(feed, /disabled=\{commentBusy\}/)
  assert.match(feed, /SAVE_FAILED/)
})

test('a failed rating save keeps the score and note, and a double tap sends once', async () => {
  const harnessJs = path.join(root, 'src/components/ratingHarness.jsx')
  const harnessHtml = path.join(root, 'rating-harness.html')
  fs.writeFileSync(harnessJs, `import { createRoot } from 'react-dom/client'
import DishRatingSheet from './DishRatingSheet.jsx'
window.__calls = 0
window.fetch = async () => {
  window.__calls += 1
  await new Promise((resolve) => setTimeout(resolve, 500))
  throw new TypeError('Failed to fetch')
}
localStorage.setItem('access_token', 'test-token')
createRoot(document.getElementById('root')).render(
  <DishRatingSheet dish="Steel Cut Oatmeal" restaurant="Aria Tuscan Grill" onClose={() => {}} />
)
`)
  fs.writeFileSync(harnessHtml, '<!doctype html><html><body><div id="root"></div><script type="module" src="/src/components/ratingHarness.jsx"></script></body></html>')
  const server = await createServer({
    root,
    configFile: path.join(root, 'vite.config.js'),
    server: { port: 5198, strictPort: true, host: '127.0.0.1' },
    logLevel: 'error'
  })
  await server.listen()
  const port = 9348
  const chrome = spawn('google-chrome', [
    '--headless=new', '--disable-gpu', '--no-sandbox',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=/tmp/chrome-rating-${Date.now()}`,
    'about:blank'
  ], { stdio: 'ignore' })
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  try {
    let version
    for (let i = 0; i < 40; i++) {
      try {
        version = await fetch(`http://127.0.0.1:${port}/json/version`).then((res) => res.json())
        if (version.webSocketDebuggerUrl) break
      } catch { /* starting */ }
      await sleep(150)
    }
    assert.ok(version?.webSocketDebuggerUrl, 'Chrome did not start')
    const browser = new WebSocket(version.webSocketDebuggerUrl)
    await new Promise((resolve, reject) => { browser.onopen = resolve; browser.onerror = reject })
    let seq = 0
    const pending = new Map()
    browser.onmessage = (event) => {
      const message = JSON.parse(event.data)
      if (message.id && pending.has(message.id)) pending.get(message.id)(message)
    }
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++seq
      pending.set(id, (message) => message.error ? reject(new Error(JSON.stringify(message.error))) : resolve(message.result))
      browser.send(JSON.stringify({ id, method, params }))
    })
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
    const list = await fetch(`http://127.0.0.1:${port}/json/list`).then((res) => res.json())
    const page = new WebSocket(list.find((item) => item.id === targetId).webSocketDebuggerUrl)
    await new Promise((resolve, reject) => { page.onopen = resolve; page.onerror = reject })
    let pageSeq = 0
    const pagePending = new Map()
    page.onmessage = (event) => {
      const message = JSON.parse(event.data)
      if (message.id && pagePending.has(message.id)) pagePending.get(message.id)(message)
    }
    const call = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++pageSeq
      pagePending.set(id, (message) => message.error ? reject(new Error(JSON.stringify(message.error))) : resolve(message.result))
      page.send(JSON.stringify({ id, method, params }))
    })
    await call('Page.enable')
    await call('Page.navigate', { url: 'http://127.0.0.1:5198/rating-harness.html' })
    let ready = false
    for (let i = 0; i < 40; i++) {
      const result = await call('Runtime.evaluate', { expression: `!!document.querySelector('#dish-note')`, returnByValue: true })
      if (result.result?.value) { ready = true; break }
      await sleep(150)
    }
    assert.equal(ready, true)
    await call('Runtime.evaluate', {
      expression: `(() => {
        const note = document.querySelector('#dish-note')
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
        setter.call(note, 'Extra berries')
        note.dispatchEvent(new Event('input', { bubbles: true }))
        const score = document.querySelector('#dish-score')
        setter.call(score, '9')
        score.dispatchEvent(new Event('input', { bubbles: true }))
        const save = [...document.querySelectorAll('button')].find((button) => button.textContent.trim() === 'Save rating')
        save.click()
        save.click()
        return true
      })()`
    })
    let saving = null
    for (let i = 0; i < 20; i++) {
      const result = await call('Runtime.evaluate', {
        expression: `(() => {
          const save = [...document.querySelectorAll('button')].find((button) => /Sav/.test(button.textContent))
          return { label: save?.textContent.trim(), disabled: !!save?.disabled, calls: window.__calls }
        })()`,
        returnByValue: true
      })
      saving = result.result?.value
      if (saving?.label === 'Saving...') break
      await sleep(50)
    }
    assert.equal(saving?.label, 'Saving...')
    assert.equal(saving?.disabled, true)
    assert.equal(saving?.calls, 1)
    let failed = null
    for (let i = 0; i < 30; i++) {
      const result = await call('Runtime.evaluate', {
        expression: `(() => ({
          error: document.body.innerText.includes(${JSON.stringify(SAVE_FAILED)}),
          note: document.querySelector('#dish-note')?.value || '',
          score: document.querySelector('#dish-score')?.value || '',
          open: !!document.querySelector('[role="dialog"]'),
          label: [...document.querySelectorAll('button')].find((button) => button.textContent.includes('Save'))?.textContent.trim(),
          disabled: [...document.querySelectorAll('button')].find((button) => button.textContent.includes('Save'))?.disabled,
          calls: window.__calls
        }))()`,
        returnByValue: true
      })
      failed = result.result?.value
      if (failed?.error) break
      await sleep(100)
    }
    assert.equal(failed?.error, true)
    assert.equal(failed?.note, 'Extra berries')
    assert.equal(failed?.score, '9')
    assert.equal(failed?.open, true)
    assert.equal(failed?.label, 'Save rating')
    assert.equal(failed?.disabled, false)
    assert.equal(failed?.calls, 1)
    page.close()
    browser.close()
  } finally {
    chrome.kill()
    await server.close()
    fs.rmSync(harnessJs, { force: true })
    fs.rmSync(harnessHtml, { force: true })
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8')
}

test('list photos load lazily and the first hero photo stays eager', () => {
  const photo = read('src/components/RestaurantCard.jsx')
  assert.match(photo, /loading=\{eager \? 'eager' : 'lazy'\}/)
  assert.match(photo, /decoding="async"/)
  assert.match(photo, /onError=\{\(\) => setFailed\(true\)\}/)

  const home = read('src/components/Home.jsx')
  assert.match(home, /featured\.photoAttribution[\s\S]*eager/)
  assert.match(read('src/components/RestaurantPage.jsx'), /className="h-52" eager/)

  const feed = read('src/components/PhotoFeed.jsx')
  assert.match(feed, /<PlacePhoto/)
  assert.match(feed, /eager=\{index === 0\}/)
  assert.doesNotMatch(feed, /<img src=\{post\.photo/)

  assert.match(read('src/components/PostGrid.jsx'), /<PlacePhoto/)
  assert.match(read('src/components/RatingFolders.jsx'), /rating\.photo && <PlacePhoto/)
  assert.match(read('src/components/RestaurantPage.jsx'), /photos\.map\(\(photo\) => <PlacePhoto/)
})

test('a failed photo hides the broken image and shows the plate', async () => {
  const harnessJs = path.join(root, 'src/components/photoHarness.jsx')
  const harnessHtml = path.join(root, 'photo-harness.html')
  fs.writeFileSync(harnessJs, `import { createRoot } from 'react-dom/client'
import { PlacePhoto } from './RestaurantCard.jsx'
const pixel = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='
createRoot(document.getElementById('root')).render(
  <PlacePhoto src={pixel} className="h-24 w-full" alt="Dish photo" />
)
`)
  fs.writeFileSync(harnessHtml, '<!doctype html><html><body><div id="root"></div><script type="module" src="/src/components/photoHarness.jsx"></script></body></html>')

  const server = await createServer({
    root,
    configFile: path.join(root, 'vite.config.js'),
    server: { port: 5197, strictPort: true, host: '127.0.0.1' },
    logLevel: 'error'
  })
  await server.listen()
  for (let i = 0; i < 20; i++) {
    try {
      const res = await fetch('http://127.0.0.1:5197/photo-harness.html')
      if (res.ok) break
    } catch { /* starting */ }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  const port = 9347
  const chrome = spawn('google-chrome', [
    '--headless=new', '--disable-gpu', '--no-sandbox',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=/tmp/chrome-photo-${Date.now()}`,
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
      const timer = setTimeout(() => reject(new Error(method)), 15000)
      pending.set(id, (message) => {
        clearTimeout(timer)
        message.error ? reject(new Error(JSON.stringify(message.error))) : resolve(message.result)
      })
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
      const timer = setTimeout(() => reject(new Error(method)), 15000)
      pagePending.set(id, (message) => {
        clearTimeout(timer)
        message.error ? reject(new Error(JSON.stringify(message.error))) : resolve(message.result)
      })
      page.send(JSON.stringify({ id, method, params }))
    })
    await call('Page.enable')
    await call('Page.navigate', { url: 'http://127.0.0.1:5197/photo-harness.html' })

    let loaded = null
    for (let i = 0; i < 40; i++) {
      const result = await call('Runtime.evaluate', {
        expression: `(() => {
          const img = document.querySelector('img')
          return img ? { loading: img.getAttribute('loading'), decoding: img.getAttribute('decoding'), state: document.querySelector('[data-photo]')?.getAttribute('data-photo') } : null
        })()`,
        returnByValue: true
      })
      loaded = result.result?.value
      if (loaded?.state === 'image') break
      await sleep(150)
    }
    assert.equal(loaded?.state, 'image')
    assert.equal(loaded?.loading, 'lazy')
    assert.equal(loaded?.decoding, 'async')

    await call('Runtime.evaluate', {
      expression: `document.querySelector('img').dispatchEvent(new Event('error'))`
    })
    let snapshot = null
    for (let i = 0; i < 20; i++) {
      const result = await call('Runtime.evaluate', {
        expression: `(() => {
          const box = document.querySelector('[data-photo]')
          return {
            state: box?.getAttribute('data-photo') || '',
            plate: box?.className.includes('plate') || false,
            images: document.querySelectorAll('img').length,
            text: document.body.innerText
          }
        })()`,
        returnByValue: true
      })
      snapshot = result.result?.value
      if (snapshot?.state === 'fallback') break
      await sleep(100)
    }
    assert.equal(snapshot?.state, 'fallback')
    assert.equal(snapshot?.plate, true)
    assert.equal(snapshot?.images, 0)
    assert.equal(snapshot?.text, '')
    page.close()
    browser.close()
  } finally {
    chrome.kill()
    await server.close()
    fs.rmSync(harnessJs, { force: true })
    fs.rmSync(harnessHtml, { force: true })
  }
})

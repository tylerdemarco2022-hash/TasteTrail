import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import path from 'path'
import { createServer } from 'http'
import express from 'express'
import sharp from 'sharp'
import { createMediaStore } from '../../src/services/mediaStore.js'
import { acceptPhotoUpload } from './media.js'

async function noisyJpeg(width, height) {
  const raw = Buffer.alloc(width * height * 3)
  for (let i = 0; i < raw.length; i += 3) {
    raw[i] = i % 251
    raw[i + 1] = (i * 3) % 251
    raw[i + 2] = (i * 7) % 251
  }
  return sharp(raw, { raw: { width, height, channels: 3 } }).jpeg({ quality: 100 }).toBuffer()
}

function listen(app) {
  const server = createServer(app)
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(server))
  })
}

test('a multipart upload of about 5MB is stored, and a larger file is refused', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'taste-media-'))
  const store = createMediaStore({ dir, publicPath: '/api/media' })
  const app = express()
  app.post('/api/media', async (req, res) => {
    try {
      const saved = await acceptPhotoUpload(req, { store })
      res.status(201).json(saved)
    } catch (error) {
      res.status(error.status || 400).json({ error: error.message || 'Could not save that photo' })
    }
  })
  const server = await listen(app)
  const { port } = server.address()
  try {
    let jpeg = await noisyJpeg(1800, 1800)
    if (jpeg.length < 4_500_000) jpeg = await noisyJpeg(2600, 2600)
    assert.ok(jpeg.length >= 4_500_000 && jpeg.length < 10 * 1024 * 1024, `expected about 5MB, got ${jpeg.length}`)
    const form = new FormData()
    form.append('image', new Blob([jpeg], { type: 'image/jpeg' }), 'photo.jpg')
    const saved = await fetch(`http://127.0.0.1:${port}/api/media`, { method: 'POST', body: form })
    const body = await saved.json()
    assert.equal(saved.status, 201)
    assert.match(body.url, /^\/api\/media\/[a-f0-9]+\.jpg$/)
    const stored = store.read(body.url.split('/').pop())
    const meta = await sharp(stored).metadata()
    assert.equal(meta.format, 'jpeg')
    assert.ok(meta.width <= 1080)

    const huge = new FormData()
    huge.append('image', new Blob([Buffer.alloc(11 * 1024 * 1024, 7)], { type: 'image/jpeg' }), 'big.jpg')
    const refused = await fetch(`http://127.0.0.1:${port}/api/media`, { method: 'POST', body: huge })
    const refusal = await refused.json()
    assert.equal(refused.status, 413)
    assert.match(refusal.error, /too large/i)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import path from 'path'
import sharp from 'sharp'
import { createMediaStore } from './mediaStore.js'

test('uploaded photos are resized jpegs without a location tag', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'taste-uploads-'))
  const store = createMediaStore({ dir, publicPath: '/api/media' })
  const source = await sharp({
    create: { width: 2000, height: 2000, channels: 3, background: { r: 200, g: 80, b: 40 } }
  }).jpeg().withMetadata({ exif: { IFD0: { Copyright: 'keep-out' } } }).toBuffer()
  const saved = await store.saveDataUrl(`data:image/jpeg;base64,${source.toString('base64')}`)
  assert.match(saved.url, /^\/api\/media\/[a-f0-9]+\.jpg$/)
  const file = store.read(saved.url.split('/').pop())
  const meta = await sharp(file).metadata()
  assert.equal(meta.format, 'jpeg')
  assert.ok(meta.width <= 1080)
  assert.equal(meta.exif, undefined)
  const thumb = store.read(saved.thumbUrl.split('/').pop())
  const thumbMeta = await sharp(thumb).metadata()
  assert.ok(thumbMeta.width <= 400)
})

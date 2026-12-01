import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import path from 'path'
import { randomBytes } from 'crypto'
import { fileURLToPath } from 'url'
import sharp from 'sharp'

const defaultDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../data/uploads')

export function createMediaStore({ dir = process.env.UPLOAD_DIR || defaultDir, publicPath = '/api/media' } = {}) {
  mkdirSync(dir, { recursive: true })

  return {
    async saveDataUrl(dataUrl) {
      const match = String(dataUrl || '').match(/^data:image\/(?:jpeg|jpg|png|webp);base64,([a-z0-9+/=\s]+)$/i)
      if (!match) {
        const error = new Error('Use a JPEG, PNG, or WebP photo')
        error.status = 400
        throw error
      }
      const buffer = Buffer.from(match[1].replace(/\s/g, ''), 'base64')
      if (!buffer.length || buffer.length > 8_000_000) {
        const error = new Error('Photo is too large')
        error.status = 400
        throw error
      }
      const id = randomBytes(12).toString('hex')
      const image = sharp(buffer, { failOn: 'none' }).rotate()
      const main = await image.clone().resize({ width: 1080, height: 1350, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer()
      const thumb = await image.clone().resize({ width: 400, height: 500, fit: 'cover' }).jpeg({ quality: 70 }).toBuffer()
      writeFileSync(path.join(dir, `${id}.jpg`), main)
      writeFileSync(path.join(dir, `${id}-thumb.jpg`), thumb)
      return { url: `${publicPath}/${id}.jpg`, thumbUrl: `${publicPath}/${id}-thumb.jpg` }
    },
    read(name) {
      if (!/^[a-f0-9]+(?:-thumb)?\.jpg$/.test(String(name || ''))) return null
      const file = path.join(dir, name)
      if (!existsSync(file)) return null
      return readFileSync(file)
    }
  }
}

let singleton = null
export function getMediaStore() {
  if (!singleton) singleton = createMediaStore()
  return singleton
}

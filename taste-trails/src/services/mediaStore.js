import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import path from 'path'
import { randomBytes } from 'crypto'
import { fileURLToPath } from 'url'
import sharp from 'sharp'

const defaultDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../data/uploads')

export const MAX_PHOTO_BYTES = 10 * 1024 * 1024
const IMAGE_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp'])

export function photoTypeError(mime) {
  if (IMAGE_TYPES.has(String(mime || '').toLowerCase())) return null
  const error = new Error('Use a JPEG, PNG, or WebP photo')
  error.status = 400
  return error
}

export function createMediaStore({ dir = process.env.UPLOAD_DIR || defaultDir, publicPath = '/api/media' } = {}) {
  mkdirSync(dir, { recursive: true })

  return {
    async saveBuffer(buffer, mime) {
      const typeError = photoTypeError(mime)
      if (typeError) throw typeError
      if (!buffer?.length) {
        const error = new Error('Choose a photo')
        error.status = 400
        throw error
      }
      if (buffer.length > MAX_PHOTO_BYTES) {
        const error = new Error('Photo is too large. The limit is 10 MB.')
        error.status = 413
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

import express from 'express'
import Busboy from 'busboy'
import { resolveAuth } from './auth.js'
import { getMediaStore, MAX_PHOTO_BYTES, photoTypeError } from '../../src/services/mediaStore.js'

const router = express.Router()

export function acceptPhotoUpload(req, { store = getMediaStore(), limit = MAX_PHOTO_BYTES } = {}) {
  return new Promise((resolve, reject) => {
    if (!String(req.headers['content-type'] || '').includes('multipart/form-data')) {
      const error = new Error('Send the photo as multipart form data.')
      error.status = 400
      reject(error)
      return
    }
    const parser = Busboy({ headers: req.headers, limits: { files: 1, fileSize: limit } })
    let pending = null
    let settled = false
    function fail(error) {
      if (settled) return
      settled = true
      reject(error)
    }
    function finish(value) {
      if (settled) return
      settled = true
      resolve(value)
    }
    parser.on('file', (_name, stream, info) => {
      const typeError = photoTypeError(info.mimeType)
      if (typeError) {
        stream.resume()
        fail(typeError)
        return
      }
      const chunks = []
      let tooBig = false
      stream.on('data', (chunk) => {
        if (!tooBig) chunks.push(chunk)
      })
      stream.on('limit', () => {
        tooBig = true
        chunks.length = 0
      })
      pending = new Promise((done) => {
        stream.on('close', () => {
          if (tooBig) {
            const error = new Error('Photo is too large. The limit is 10 MB.')
            error.status = 413
            done(error)
            return
          }
          done({ buffer: Buffer.concat(chunks), mime: info.mimeType })
        })
      })
    })
    parser.on('error', (error) => fail(error))
    parser.on('finish', async () => {
      try {
        const result = pending ? await pending : null
        if (result instanceof Error) return fail(result)
        if (!result?.buffer) {
          const error = new Error('Choose a photo')
          error.status = 400
          return fail(error)
        }
        finish(await store.saveBuffer(result.buffer, result.mime))
      } catch (error) {
        fail(error)
      }
    })
    req.pipe(parser)
  })
}

router.post('/media', async (req, res) => {
  const auth = await resolveAuth(req)
  if (!auth.ok) return res.status(auth.status).json({ error: auth.message })
  try {
    const saved = await acceptPhotoUpload(req)
    return res.status(201).json(saved)
  } catch (error) {
    const status = error.status || 400
    return res.status(status).json({ error: error.message || 'Could not save that photo' })
  }
})

router.get('/media/:name', (req, res) => {
  const file = getMediaStore().read(req.params.name)
  if (!file) return res.status(404).end()
  res.setHeader('Content-Type', 'image/jpeg')
  res.setHeader('Cache-Control', 'public, max-age=86400')
  return res.send(file)
})

export default router

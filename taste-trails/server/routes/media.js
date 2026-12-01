import express from 'express'
import { resolveAuth } from './auth.js'
import { getMediaStore } from '../../src/services/mediaStore.js'

const router = express.Router()

router.post('/media', async (req, res) => {
  const auth = await resolveAuth(req)
  if (!auth.ok) return res.status(auth.status).json({ error: auth.message })
  try {
    const saved = await getMediaStore().saveDataUrl(req.body?.image)
    return res.status(201).json(saved)
  } catch (error) {
    return res.status(error.status || 400).json({ error: error.message || 'Could not save that photo' })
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

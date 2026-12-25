import express from 'express'
import { resolveAuth } from './auth.js'
import { getSocialGraph } from '../../src/services/socialGraph.js'
import { getIngestionPipeline } from '../../src/services/ingestionPipeline.js'

const router = express.Router()

function send(res, result) {
  return res.status(result.status).json(result.body)
}

async function viewerFrom(req, res, { required = false } = {}) {
  const header = String(req.headers.authorization || '')
  if (!header) {
    if (required) {
      res.status(401).json({ error: 'Sign in required' })
      return null
    }
    return { id: null }
  }
  const auth = await resolveAuth(req)
  if (!auth.ok) {
    res.status(auth.status).json({ error: auth.message })
    return null
  }
  return auth.profile
}

router.get('/users/search', async (req, res) => {
  const viewer = await viewerFrom(req, res)
  if (!viewer) return
  return res.json({ users: getSocialGraph().search(viewer.id, req.query.q) })
})

router.get('/search', async (req, res) => {
  const viewer = await viewerFrom(req, res)
  if (!viewer) return
  return res.json({
    users: getSocialGraph().search(viewer.id, req.query.q),
    restaurants: [],
    dishes: []
  })
})

router.get('/users/:id/profile', async (req, res) => {
  const viewer = await viewerFrom(req, res)
  if (!viewer) return
  return send(res, getSocialGraph().profile(viewer.id, req.params.id))
})

router.get('/users/:id/posts', async (req, res) => {
  const viewer = await viewerFrom(req, res)
  if (!viewer) return
  return send(res, getSocialGraph().postsFor(viewer.id, req.params.id))
})

router.get('/users/:id/ratings', async (req, res) => {
  const viewer = await viewerFrom(req, res)
  if (!viewer) return
  return send(res, getSocialGraph().contentFor(viewer.id, req.params.id, 'ratings'))
})

router.get('/users/:id/lists', async (req, res) => {
  const viewer = await viewerFrom(req, res)
  if (!viewer) return
  return send(res, getSocialGraph().contentFor(viewer.id, req.params.id, 'lists'))
})

router.get('/users/:id/activity', async (req, res) => {
  const viewer = await viewerFrom(req, res)
  if (!viewer) return
  return send(res, getSocialGraph().contentFor(viewer.id, req.params.id, 'activity'))
})

router.get('/users/:id/saved-items', async (req, res) => {
  const viewer = await viewerFrom(req, res)
  if (!viewer) return
  return send(res, getSocialGraph().contentFor(viewer.id, req.params.id, 'lists'))
})

router.get('/users/:id/followers', async (req, res) => {
  const viewer = await viewerFrom(req, res)
  if (!viewer) return
  return send(res, getSocialGraph().connections(viewer.id, req.params.id, 'followers'))
})

router.get('/users/:id/following', async (req, res) => {
  const viewer = await viewerFrom(req, res)
  if (!viewer) return
  return send(res, getSocialGraph().connections(viewer.id, req.params.id, 'following'))
})

router.post('/users/:id/follow', async (req, res) => {
  const viewer = await viewerFrom(req, res, { required: true })
  if (!viewer) return
  return send(res, getSocialGraph().follow(viewer.id, req.params.id))
})

router.delete('/users/:id/follow', async (req, res) => {
  const viewer = await viewerFrom(req, res, { required: true })
  if (!viewer) return
  return send(res, getSocialGraph().unfollow(viewer.id, req.params.id))
})

router.delete('/users/:id/followers/:followerId', async (req, res) => {
  const viewer = await viewerFrom(req, res, { required: true })
  if (!viewer) return
  if (viewer.id !== req.params.id) return res.status(403).json({ error: 'You can only remove your own followers' })
  return send(res, getSocialGraph().removeFollower(viewer.id, req.params.followerId))
})

router.post('/users/:id/block', async (req, res) => {
  const viewer = await viewerFrom(req, res, { required: true })
  if (!viewer) return
  return send(res, getSocialGraph().block(viewer.id, req.params.id))
})

router.post('/users/:id/report', async (req, res) => {
  const viewer = await viewerFrom(req, res, { required: true })
  if (!viewer) return
  return send(res, getSocialGraph().report(viewer.id, req.params.id, req.body?.reason))
})

router.get(['/follow-requests', '/follow-requests/incoming'], async (req, res) => {
  const viewer = await viewerFrom(req, res, { required: true })
  if (!viewer) return
  return send(res, getSocialGraph().incoming(viewer.id))
})

async function decide(req, res, action) {
  const viewer = await viewerFrom(req, res, { required: true })
  if (!viewer) return
  return send(res, getSocialGraph().respond(viewer.id, req.params.id, action))
}

router.put('/follow-requests/:id/accept', (req, res) => decide(req, res, 'accept'))
router.post('/follow-requests/:id/accept', (req, res) => decide(req, res, 'accept'))
router.put('/follow-requests/:id/decline', (req, res) => decide(req, res, 'decline'))
router.post('/follow-requests/:id/decline', (req, res) => decide(req, res, 'decline'))

router.get('/feed', async (req, res) => {
  const viewer = await viewerFrom(req, res, { required: true })
  if (!viewer) return
  return send(res, getSocialGraph().feed(viewer.id, { cursor: req.query.cursor || null, limit: Number(req.query.limit) || 12, seed: Number(req.query.seed) || Date.now() }))
})

router.get('/activity', async (req, res) => {
  const viewer = await viewerFrom(req, res, { required: true })
  if (!viewer) return
  return send(res, getSocialGraph().listNotifications(viewer.id))
})

router.post('/activity/read', async (req, res) => {
  const viewer = await viewerFrom(req, res, { required: true })
  if (!viewer) return
  return send(res, getSocialGraph().markNotificationsRead(viewer.id))
})

router.post('/posts/:id/like', async (req, res) => {
  const viewer = await viewerFrom(req, res, { required: true })
  if (!viewer) return
  return send(res, getSocialGraph().likePost(viewer.id, req.params.id))
})

router.get('/posts/:id/comments', async (req, res) => {
  const viewer = await viewerFrom(req, res)
  if (!viewer) return
  return send(res, getSocialGraph().listComments(viewer.id, req.params.id))
})

router.post('/posts/:id/comments', async (req, res) => {
  const viewer = await viewerFrom(req, res, { required: true })
  if (!viewer) return
  return send(res, getSocialGraph().addComment(viewer.id, req.params.id, req.body?.text))
})

router.delete('/posts/:id', async (req, res) => {
  const viewer = await viewerFrom(req, res, { required: true })
  if (!viewer) return
  return send(res, getSocialGraph().deletePost(viewer.id, req.params.id))
})

router.post('/posts/:id/report', async (req, res) => {
  const viewer = await viewerFrom(req, res, { required: true })
  if (!viewer) return
  return send(res, getSocialGraph().reportPost(viewer.id, req.params.id, req.body?.reason))
})

router.post('/posts/:id/save', async (req, res) => {
  const viewer = await viewerFrom(req, res, { required: true })
  if (!viewer) return
  return send(res, getSocialGraph().savePlace(viewer.id, { kind: 'post', name: req.params.id, restaurant: '' }))
})

router.post('/posts', async (req, res) => {
  const viewer = await viewerFrom(req, res, { required: true })
  if (!viewer) return
  return send(res, getSocialGraph().addPost(viewer.id, req.body || {}))
})

router.delete('/posts', async (req, res) => {
  const viewer = await viewerFrom(req, res, { required: true })
  if (!viewer) return
  return send(res, getSocialGraph().clearOwn(viewer.id))
})

router.get('/posts', async (req, res) => {
  const viewer = await viewerFrom(req, res)
  if (!viewer) return
  if (req.query.userId) return send(res, getSocialGraph().contentFor(viewer.id, String(req.query.userId), 'posts'))
  if (!viewer.id) return res.status(401).json({ error: 'Sign in required' })
  return send(res, getSocialGraph().feed(viewer.id))
})

router.post('/ratings', async (req, res) => {
  const viewer = await viewerFrom(req, res, { required: true })
  if (!viewer) return
  return send(res, getSocialGraph().addRating(viewer.id, req.body || {}))
})

router.post('/dish-reviews', async (req, res) => {
  const viewer = await viewerFrom(req, res, { required: true })
  if (!viewer) return
  return send(res, getSocialGraph().rateDish(viewer.id, req.body || {}))
})

router.get('/dish-photos', async (req, res) => {
  const viewer = await viewerFrom(req, res)
  if (!viewer) return
  return send(res, getSocialGraph().dishPhotos(viewer.id, req.query.restaurant, req.query.dish))
})

router.get('/food-scores', async (req, res) => {
  const viewer = await viewerFrom(req, res)
  if (!viewer) return
  return send(res, getSocialGraph().foodScores(viewer.id))
})

router.get('/recommendations', async (req, res) => {
  const viewer = await viewerFrom(req, res)
  if (!viewer) return
  const { recommendForYou } = await import('../../src/services/recommendations.js')
  const graph = getSocialGraph()
  const ratings = viewer.id ? graph.listRatings(viewer.id, { userId: viewer.id }).body.ratings || [] : []
  const saves = viewer.id ? graph.listSaves(viewer.id).body.saves || [] : []
  const likes = viewer.id ? graph.likedPosts(viewer.id) : []
  const scores = graph.foodScores(viewer.id).body.dishes || []
  let catalog = []
  try { catalog = getIngestionPipeline().searchItems() } catch { catalog = [] }
  let sponsored = { enabled: true, label: 'Sponsored · Featured Partner', detail: 'Sample partner placement' }
  try {
    const store = getIngestionPipeline().catalog
    sponsored = {
      enabled: store.meta('sponsored_enabled') !== '0',
      label: store.meta('sponsored_label') || sponsored.label,
      detail: store.meta('sponsored_detail') || sponsored.detail
    }
  } catch { /* recommendations still return dishes */ }
  const result = recommendForYou({
    catalog,
    ratings,
    saves,
    likes,
    scores,
    lat: req.query.lat,
    lng: req.query.lng || req.query.lon,
    seed: Number(req.query.seed) || Date.now()
  })
  if (!sponsored.enabled) result.sponsored = null
  else result.sponsored = { ...result.sponsored, label: sponsored.label, detail: sponsored.detail }
  return res.json(result)
})

router.get('/taste', async (req, res) => {
  const viewer = await viewerFrom(req, res)
  if (!viewer) return
  const profile = viewer.id ? getSocialGraph().tasteFor(viewer.id) : { strength: 'cold', signals: 0, top: [], weights: {}, matchShare: 0 }
  return res.json(profile)
})

router.get('/saves', async (req, res) => {
  const viewer = await viewerFrom(req, res, { required: true })
  if (!viewer) return
  return send(res, getSocialGraph().listSaves(viewer.id))
})

router.post('/saves', async (req, res) => {
  const viewer = await viewerFrom(req, res, { required: true })
  if (!viewer) return
  return send(res, getSocialGraph().savePlace(viewer.id, req.body || {}))
})

router.delete('/saves/:id', async (req, res) => {
  const viewer = await viewerFrom(req, res, { required: true })
  if (!viewer) return
  return send(res, getSocialGraph().removeSave(viewer.id, req.params.id))
})

function withPhotos(result) {
  if (result.status !== 200 || !Array.isArray(result.body?.folders)) return result
  let catalog = null
  try { catalog = getIngestionPipeline().catalog } catch { catalog = null }
  return {
    ...result,
    body: {
      ...result.body,
      folders: result.body.folders.map((folder) => {
        const row = catalog?.restaurantByName?.(folder.restaurant)
        const photo = row?.photo_url ? { url: row.photo_url, source: row.photo_source || null, attribution: row.photo_attribution || null } : null
        return { ...folder, photo }
      })
    }
  }
}

router.get('/rating-folders/export', async (req, res) => {
  const viewer = await viewerFrom(req, res, { required: true })
  if (!viewer) return
  const format = req.query.format === 'csv' ? 'csv' : 'json'
  const result = getSocialGraph().exportRatings(viewer.id, format)
  if (result.status !== 200) return send(res, result)
  res.setHeader('Content-Disposition', `attachment; filename="${result.body.filename}"`)
  res.type(format === 'csv' ? 'text/csv' : 'application/json')
  return res.send(result.body.content)
})

router.get('/rating-folders', async (req, res) => {
  const viewer = await viewerFrom(req, res)
  if (!viewer) return
  const userId = req.query.userId ? String(req.query.userId) : viewer.id
  if (!userId) return res.status(401).json({ error: 'Sign in required' })
  if (req.query.restaurant) return send(res, getSocialGraph().ratingFolder(viewer.id, userId, String(req.query.restaurant)))
  return send(res, withPhotos(getSocialGraph().ratingFolders(viewer.id, userId)))
})

router.delete('/ratings/:id', async (req, res) => {
  const viewer = await viewerFrom(req, res, { required: true })
  if (!viewer) return
  return send(res, getSocialGraph().deleteRating(viewer.id, req.params.id))
})

router.get('/ratings', async (req, res) => {
  const viewer = await viewerFrom(req, res)
  if (!viewer) return
  return send(res, getSocialGraph().listRatings(viewer.id, {
    userId: req.query.userId ? String(req.query.userId) : null,
    dishId: req.query.dishId || req.query.dish_id || null
  }))
})

router.post('/lists', async (req, res) => {
  const viewer = await viewerFrom(req, res, { required: true })
  if (!viewer) return
  return send(res, getSocialGraph().addList(viewer.id, req.body || {}))
})

router.get('/saved-items', async (req, res) => {
  const viewer = await viewerFrom(req, res)
  if (!viewer) return
  const userId = req.query.userId ? String(req.query.userId) : viewer.id
  if (!userId) return res.status(401).json({ error: 'Sign in required' })
  return send(res, getSocialGraph().contentFor(viewer.id, userId, 'lists'))
})

export default router

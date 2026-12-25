import crypto from 'crypto'
import { readJSON, writeJSON } from '../../backend/utils/localDB.js'
import { buildRaterProfiles, scoreWeightedGroups } from './foodScore.js'
import { buildTasteProfile, rankFeedPosts } from './tasteProfile.js'
import { objectionableText } from './contentFilter.js'

export function emptyGraph() {
  return {
    follows: [],
    requests: [],
    blocks: [],
    reports: [],
    posts: [],
    ratings: [],
    lists: [],
    activity: [],
    saves: [],
    likes: [],
    comments: [],
    notifications: [],
    raterStats: {}
  }
}

export function slugName(value) {
  const slug = String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 24)
  return slug || 'user'
}

export function allocateUsername(users, name, userCode) {
  const list = Array.isArray(users) ? users : []
  const taken = new Set(list.map((user) => String(user?.username || '').toLowerCase()).filter(Boolean))
  const base = slugName(name)
  if (!taken.has(base)) return base
  const withCode = `${base}${String(userCode || '').toLowerCase()}`
  if (withCode !== base && !taken.has(withCode)) return withCode
  return `${base}${list.length + 1}`
}

export function usernameFor(user) {
  const explicit = String(user?.username || '').trim()
  if (explicit) return explicit
  if (user?.user_code) return String(user.user_code)
  return slugName(user?.name || 'user')
}

function normalizeGraph(raw) {
  if (!raw || Array.isArray(raw) || typeof raw !== 'object') return emptyGraph()
  return {
    follows: Array.isArray(raw.follows) ? raw.follows : [],
    requests: Array.isArray(raw.requests) ? raw.requests : [],
    blocks: Array.isArray(raw.blocks) ? raw.blocks : [],
    reports: Array.isArray(raw.reports) ? raw.reports : [],
    posts: Array.isArray(raw.posts) ? raw.posts : [],
    ratings: Array.isArray(raw.ratings) ? raw.ratings : [],
    lists: Array.isArray(raw.lists) ? raw.lists : [],
    activity: Array.isArray(raw.activity) ? raw.activity : [],
    saves: Array.isArray(raw.saves) ? raw.saves : [],
    likes: Array.isArray(raw.likes) ? raw.likes : [],
    comments: Array.isArray(raw.comments) ? raw.comments : [],
    notifications: Array.isArray(raw.notifications) ? raw.notifications : [],
    raterStats: raw.raterStats && typeof raw.raterStats === 'object' ? raw.raterStats : {}
  }
}

function involves(row, userId) {
  return [
    row?.userId,
    row?.followerId,
    row?.followeeId,
    row?.fromId,
    row?.toId,
    row?.blockerId,
    row?.blockedId,
    row?.reporterId,
    row?.targetId
  ].includes(userId)
}

export function createSocialGraph({
  readUsers,
  readGraph,
  writeGraph,
  now = () => new Date().toISOString(),
  id = () => crypto.randomUUID()
} = {}) {
  function users() {
    const list = readUsers?.() 
    return Array.isArray(list) ? list : []
  }

  function graph() {
    return normalizeGraph(readGraph?.())
  }

  function save(next) {
    writeGraph?.(next)
  }

  function userById(userId) {
    return users().find((user) => user?.id === userId) || null
  }

  function blockedEither(a, b) {
    if (!a || !b) return false
    return graph().blocks.some((row) =>
      (row.blockerId === a && row.blockedId === b) ||
      (row.blockerId === b && row.blockedId === a)
    )
  }

  function isFollowing(followerId, followeeId) {
    return graph().follows.some((row) => row.followerId === followerId && row.followeeId === followeeId)
  }

  function pendingRequest(fromId, toId) {
    return graph().requests.find((row) => row.fromId === fromId && row.toId === toId && row.status === 'pending') || null
  }

  function canView(viewerId, target) {
    if (!target) return false
    if (viewerId && blockedEither(viewerId, target.id)) return false
    if (viewerId && viewerId === target.id) return true
    if (target.role === 'admin' && viewerId === target.id) return true
    if (!target.is_private) return true
    return Boolean(viewerId && isFollowing(viewerId, target.id))
  }

  function publicCard(user, viewerId) {
    const request = viewerId ? pendingRequest(viewerId, user.id) : null
    return {
      id: user.id,
      name: user.name || 'User',
      username: usernameFor(user),
      avatar: user.avatar || null,
      is_private: Boolean(user.is_private),
      isFollowing: Boolean(viewerId && isFollowing(viewerId, user.id)),
      followRequestStatus: request ? 'pending' : null
    }
  }

  function search(viewerId, query) {
    const q = String(query || '').trim().toLowerCase()
    if (q.length < 1) return []
    return users()
      .filter((user) => user?.id && user.id !== viewerId)
      .filter((user) => !blockedEither(viewerId, user.id))
      .filter((user) => {
        const name = String(user.name || '').toLowerCase()
        const username = usernameFor(user).toLowerCase()
        const code = String(user.user_code || '').toLowerCase()
        return name.includes(q) || username.includes(q) || code.includes(q)
      })
      .slice(0, 20)
      .map((user) => publicCard(user, viewerId))
  }

  function hiddenProfile(target, viewerId, blocked) {
    const card = publicCard(target, viewerId)
    return {
      user: {
        id: card.id,
        name: card.name,
        username: card.username,
        avatar: card.avatar,
        is_private: card.is_private
      },
      canView: false,
      blocked,
      isFollowing: false,
      followRequestStatus: blocked ? null : card.followRequestStatus,
      message: blocked ? 'You cannot view this account.' : 'This account is private',
      posts: [],
      ratings: [],
      lists: [],
      activity: [],
      counts: null
    }
  }

  function profile(viewerId, targetId) {
    const target = userById(targetId)
    if (!target) return { status: 404, body: { error: 'User not found' } }
    const blocked = blockedEither(viewerId, target.id)
    if (blocked || !canView(viewerId, target)) {
      return { status: 200, body: hiddenProfile(target, viewerId, blocked) }
    }
    const g = graph()
    const posts = g.posts.filter((post) => post.userId === target.id)
    const ratings = g.ratings.filter((rating) => rating.userId === target.id)
    const lists = g.lists.filter((list) => list.userId === target.id)
    const activity = g.activity.filter((item) => item.userId === target.id)
    const card = publicCard(target, viewerId)
    return {
      status: 200,
      body: {
        user: {
          id: card.id,
          name: card.name,
          username: card.username,
          avatar: card.avatar,
          is_private: card.is_private
        },
        canView: true,
        blocked: false,
        isFollowing: card.isFollowing,
        followRequestStatus: card.followRequestStatus,
        message: null,
        posts,
        ratings,
        lists,
        activity,
        counts: {
          posts: posts.length,
          ratings: ratings.length,
          lists: lists.length,
          followers: g.follows.filter((row) => row.followeeId === target.id).length,
          following: g.follows.filter((row) => row.followerId === target.id).length
        }
      }
    }
  }

  function contentFor(viewerId, targetId, kind) {
    const viewed = profile(viewerId, targetId)
    if (viewed.status !== 200) return viewed
    if (!viewed.body.canView) {
      return { status: 403, body: { error: viewed.body.message || 'This account is private', [kind]: [] } }
    }
    return { status: 200, body: { [kind]: viewed.body[kind] || [] } }
  }

  function follow(viewerId, targetId) {
    if (!viewerId) return { status: 401, body: { error: 'Sign in required' } }
    if (viewerId === targetId) return { status: 400, body: { error: 'You cannot follow yourself' } }
    const target = userById(targetId)
    if (!target) return { status: 404, body: { error: 'User not found' } }
    if (blockedEither(viewerId, targetId)) {
      return { status: 403, body: { error: 'You cannot follow this account.' } }
    }
    if (isFollowing(viewerId, targetId)) {
      return { status: 200, body: { status: 'following', message: 'Already following' } }
    }
    const g = graph()
    if (target.is_private) {
      const existing = pendingRequest(viewerId, targetId)
      if (existing) {
        return { status: 200, body: { status: 'pending', message: 'Request already sent', requestId: existing.id } }
      }
      const request = { id: id(), fromId: viewerId, toId: targetId, status: 'pending', createdAt: now() }
      g.requests.push(request)
      notify(g, { userId: targetId, type: 'follow_request', actorId: viewerId, text: 'requested to follow' })
      save(g)
      return { status: 200, body: { status: 'pending', message: 'Follow request sent', requestId: request.id } }
    }
    g.follows.push({ followerId: viewerId, followeeId: targetId, createdAt: now() })
    notify(g, { userId: targetId, type: 'follow', actorId: viewerId, text: 'followed you' })
    save(g)
    return { status: 200, body: { status: 'following', message: 'Following' } }
  }

  function unfollow(viewerId, targetId) {
    if (!viewerId) return { status: 401, body: { error: 'Sign in required' } }
    const g = graph()
    g.follows = g.follows.filter((row) => !(row.followerId === viewerId && row.followeeId === targetId))
    g.requests = g.requests.map((row) => {
      if (row.fromId === viewerId && row.toId === targetId && row.status === 'pending') {
        return { ...row, status: 'cancelled' }
      }
      return row
    })
    save(g)
    return { status: 200, body: { status: 'none', message: 'Updated' } }
  }

  function removeFollower(ownerId, followerId) {
    if (!ownerId) return { status: 401, body: { error: 'Sign in required' } }
    const g = graph()
    g.follows = g.follows.filter((row) => !(row.followerId === followerId && row.followeeId === ownerId))
    save(g)
    return { status: 200, body: { ok: true } }
  }

  function incoming(ownerId) {
    if (!ownerId) return { status: 401, body: { error: 'Sign in required' } }
    const requests = graph().requests
      .filter((row) => row.toId === ownerId && row.status === 'pending')
      .filter((row) => !blockedEither(ownerId, row.fromId))
      .map((row) => {
        const requester = userById(row.fromId)
        return {
          id: row.id,
          createdAt: row.createdAt,
          requester: requester
            ? { id: requester.id, name: requester.name || 'User', username: usernameFor(requester), avatar: requester.avatar || null }
            : { id: row.fromId, name: 'User', username: 'user', avatar: null }
        }
      })
    return { status: 200, body: { requests, followRequests: requests } }
  }

  function respond(ownerId, requestId, action) {
    if (!ownerId) return { status: 401, body: { error: 'Sign in required' } }
    const g = graph()
    const request = g.requests.find((row) => row.id === requestId && row.toId === ownerId && row.status === 'pending')
    if (!request) return { status: 404, body: { error: 'Request not found' } }
    if (blockedEither(ownerId, request.fromId)) {
      request.status = 'declined'
      save(g)
      return { status: 403, body: { error: 'You cannot follow this account.' } }
    }
    if (action === 'accept') {
      request.status = 'accepted'
      if (!g.follows.some((row) => row.followerId === request.fromId && row.followeeId === ownerId)) {
        g.follows.push({ followerId: request.fromId, followeeId: ownerId, createdAt: now() })
      }
    } else {
      request.status = 'declined'
    }
    save(g)
    return { status: 200, body: { ok: true, status: request.status } }
  }

  function block(viewerId, targetId) {
    if (!viewerId) return { status: 401, body: { error: 'Sign in required' } }
    if (!targetId || viewerId === targetId) return { status: 400, body: { error: 'You cannot block yourself' } }
    if (!userById(targetId)) return { status: 404, body: { error: 'User not found' } }
    const g = graph()
    if (!g.blocks.some((row) => row.blockerId === viewerId && row.blockedId === targetId)) {
      g.blocks.push({ blockerId: viewerId, blockedId: targetId, createdAt: now() })
    }
    g.follows = g.follows.filter((row) => !(
      (row.followerId === viewerId && row.followeeId === targetId) ||
      (row.followerId === targetId && row.followeeId === viewerId)
    ))
    g.requests = g.requests.map((row) => {
      const pair = (row.fromId === viewerId && row.toId === targetId) || (row.fromId === targetId && row.toId === viewerId)
      if (pair && row.status === 'pending') return { ...row, status: 'cancelled' }
      return row
    })
    save(g)
    return { status: 200, body: { ok: true } }
  }

  function report(viewerId, targetId, reason) {
    if (!viewerId) return { status: 401, body: { error: 'Sign in required' } }
    if (!userById(targetId)) return { status: 404, body: { error: 'User not found' } }
    const text = String(reason || '').trim().slice(0, 500)
    if (!text) return { status: 400, body: { error: 'A reason is required' } }
    const g = graph()
    const entry = { id: id(), reporterId: viewerId, targetId, reason: text, createdAt: now() }
    g.reports.push(entry)
    save(g)
    return { status: 200, body: { ok: true, message: 'Report received' } }
  }

  function connections(viewerId, targetId, kind) {
    const target = userById(targetId)
    if (!target) return { status: 404, body: { error: 'User not found' } }
    if (!canView(viewerId, target)) return { status: 200, body: { private: true, users: [] } }
    const rows = kind === 'followers'
      ? graph().follows.filter((row) => row.followeeId === targetId)
      : graph().follows.filter((row) => row.followerId === targetId)
    const list = rows.map((row) => {
      const personId = kind === 'followers' ? row.followerId : row.followeeId
      const person = userById(personId)
      if (!person || blockedEither(viewerId, person.id)) return null
      return publicCard(person, viewerId)
    }).filter(Boolean)
    return { status: 200, body: { private: false, users: list } }
  }

  function visiblePosts(viewerId) {
    return graph().posts.filter((post) => {
      const author = userById(post.userId)
      return author && canView(viewerId, author)
    })
  }

  function presentPost(post, viewerId) {
    const author = userById(post.userId)
    const likes = graph().likes.filter((row) => row.postId === post.id)
    const comments = graph().comments.filter((row) => row.postId === post.id)
    return {
      id: post.id,
      userId: post.userId,
      dish: post.dish,
      restaurant: post.restaurant,
      caption: post.caption,
      rating: post.rating,
      photo: post.photo,
      thumb: post.thumb || post.photo,
      demo: Boolean(post.demo),
      createdAt: post.createdAt,
      author: author ? { id: author.id, name: author.name || 'User', username: usernameFor(author) } : null,
      likeCount: likes.length,
      liked: likes.some((row) => row.userId === viewerId),
      commentCount: comments.length,
      saved: graph().saves.some((row) => row.userId === viewerId && row.kind === 'post' && row.name === post.id)
    }
  }

  function likedPosts(userId) {
    if (!userId) return []
    const ids = new Set(graph().likes.filter((row) => row.userId === userId).map((row) => row.postId))
    return graph().posts.filter((post) => ids.has(post.id))
  }

  function tasteFor(userId) {
    const likes = likedPosts(userId)
    const saves = userId ? graph().saves.filter((row) => row.userId === userId) : []
    const ratings = userId ? graph().ratings.filter((row) => row.userId === userId) : []
    return buildTasteProfile({ likes, saves, ratings })
  }

  function feed(viewerId, { cursor = null, limit = 12, seed = 1 } = {}) {
    if (!viewerId) return { status: 401, body: { error: 'Sign in required' } }
    const followed = new Set(graph().follows.filter((row) => row.followerId === viewerId).map((row) => row.followeeId))
    const visible = visiblePosts(viewerId).filter((post) => post.photo || post.caption)
    const mine = visible.filter((post) => post.userId === viewerId || followed.has(post.userId))
    const fallback = followed.size === 0
    const chronological = [...(fallback ? visible : mine)].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    const sorted = rankFeedPosts(chronological, tasteFor(viewerId), seed)
    const start = cursor ? Math.max(sorted.findIndex((post) => post.id === cursor || post.createdAt === cursor) + 1, 0) : 0
    const page = sorted.slice(start, start + limit)
    const suggestions = fallback
      ? users().filter((user) => user.id !== viewerId && !user.is_private && !blockedEither(viewerId, user.id)).slice(0, 6).map((user) => publicCard(user, viewerId))
      : []
    return {
      status: 200,
      body: {
        posts: page.map((post) => presentPost(post, viewerId)),
        nextCursor: page.length === limit ? page[page.length - 1].id : null,
        suggestions,
        fallback
      }
    }
  }

  function postsFor(viewerId, userId) {
    const viewed = profile(viewerId, userId)
    if (viewed.status !== 200) return viewed
    if (!viewed.body.canView) return { status: 403, body: { error: 'This account is private', posts: [] } }
    const posts = graph().posts
      .filter((post) => post.userId === userId)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .map((post) => presentPost(post, viewerId))
    return { status: 200, body: { posts } }
  }

  function likePost(viewerId, postId) {
    if (!viewerId) return { status: 401, body: { error: 'Sign in required' } }
    const g = graph()
    const post = g.posts.find((row) => row.id === postId)
    if (!post) return { status: 404, body: { error: 'Post not found' } }
    const author = userById(post.userId)
    if (!author || !canView(viewerId, author)) return { status: 403, body: { error: 'This account is private' } }
    const existing = g.likes.find((row) => row.userId === viewerId && row.postId === postId)
    if (existing) g.likes = g.likes.filter((row) => row !== existing)
    else {
      g.likes.push({ id: id(), userId: viewerId, postId, createdAt: now() })
      notify(g, { userId: post.userId, type: 'like', actorId: viewerId, postId, text: 'liked your photo' })
    }
    save(g)
    return { status: 200, body: { post: presentPost(post, viewerId) } }
  }

  function addComment(viewerId, postId, text) {
    if (!viewerId) return { status: 401, body: { error: 'Sign in required' } }
    const body = String(text || '').trim().slice(0, 300)
    if (!body) return { status: 400, body: { error: 'Write a comment' } }
    if (objectionableText(body)) return { status: 400, body: { error: 'That comment is not allowed' } }
    const g = graph()
    const post = g.posts.find((row) => row.id === postId)
    if (!post) return { status: 404, body: { error: 'Post not found' } }
    const author = userById(post.userId)
    if (!author || !canView(viewerId, author)) return { status: 403, body: { error: 'This account is private' } }
    const comment = { id: id(), userId: viewerId, postId, text: body, createdAt: now() }
    g.comments.push(comment)
    notify(g, { userId: post.userId, type: 'comment', actorId: viewerId, postId, text: body })
    save(g)
    const person = userById(viewerId)
    return { status: 201, body: { comment: { ...comment, user: { id: viewerId, name: person?.name || 'User', username: usernameFor(person) } } } }
  }

  function listComments(viewerId, postId) {
    const post = graph().posts.find((row) => row.id === postId)
    if (!post) return { status: 404, body: { error: 'Post not found' } }
    const author = userById(post.userId)
    if (!author || !canView(viewerId, author)) return { status: 403, body: { error: 'This account is private' } }
    const comments = graph().comments.filter((row) => row.postId === postId).map((row) => {
      const person = userById(row.userId)
      return { ...row, user: { id: row.userId, name: person?.name || 'User', username: person ? usernameFor(person) : 'user' } }
    })
    return { status: 200, body: { comments } }
  }

  function deletePost(viewerId, postId) {
    if (!viewerId) return { status: 401, body: { error: 'Sign in required' } }
    const g = graph()
    const post = g.posts.find((row) => row.id === postId)
    if (!post) return { status: 404, body: { error: 'Post not found' } }
    if (post.userId !== viewerId) return { status: 403, body: { error: 'You can delete only your own post' } }
    g.posts = g.posts.filter((row) => row.id !== postId)
    g.likes = g.likes.filter((row) => row.postId !== postId)
    g.comments = g.comments.filter((row) => row.postId !== postId)
    save(g)
    return { status: 200, body: { ok: true } }
  }

  function adminCounts() {
    const g = graph()
    return { ratings: g.ratings.length, posts: g.posts.length }
  }

  function listReports() {
    return graph().reports.map((row) => ({ ...row }))
  }

  function resolveReport(reportId, { remove = false } = {}) {
    const g = graph()
    const report = g.reports.find((row) => String(row.id) === String(reportId))
    if (!report) return { status: 404, body: { error: 'Report not found' } }
    if (remove && report.postId) {
      g.posts = g.posts.filter((post) => post.id !== report.postId)
      g.likes = g.likes.filter((row) => row.postId !== report.postId)
      g.comments = g.comments.filter((row) => row.postId !== report.postId)
    }
    g.reports = g.reports.filter((row) => String(row.id) !== String(reportId))
    save(g)
    return { status: 200, body: { ok: true } }
  }

  function reportPost(viewerId, postId, reason) {
    if (!viewerId) return { status: 401, body: { error: 'Sign in required' } }
    const post = graph().posts.find((row) => row.id === postId)
    if (!post) return { status: 404, body: { error: 'Post not found' } }
    const text = String(reason || '').trim().slice(0, 500)
    if (!text) return { status: 400, body: { error: 'A reason is required' } }
    const g = graph()
    g.reports.push({ id: id(), reporterId: viewerId, targetId: post.userId, postId, reason: text, createdAt: now() })
    save(g)
    return { status: 200, body: { ok: true, message: 'Report received' } }
  }

  function listNotifications(viewerId) {
    if (!viewerId) return { status: 401, body: { error: 'Sign in required' } }
    const items = graph().notifications
      .filter((row) => row.userId === viewerId)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .slice(0, 40)
      .map((row) => {
        const actor = userById(row.actorId)
        const post = row.postId ? graph().posts.find((item) => item.id === row.postId) : null
        return {
          ...row,
          actor: actor ? { id: actor.id, name: actor.name || 'User', username: usernameFor(actor), avatar: actor.avatar || null } : null,
          photo: post?.thumb || post?.photo || null,
          dish: post?.dish || null,
          restaurant: post?.restaurant || null
        }
      })
    return { status: 200, body: { notifications: items, unread: items.filter((row) => !row.read).length } }
  }

  function markNotificationsRead(viewerId) {
    if (!viewerId) return { status: 401, body: { error: 'Sign in required' } }
    const g = graph()
    let changed = false
    for (const row of g.notifications) {
      if (row.userId === viewerId && !row.read) {
        row.read = true
        changed = true
      }
    }
    if (changed) save(g)
    return { status: 200, body: { ok: true } }
  }

  function notify(g, { userId, type, actorId, postId, text }) {
    if (!userId || userId === actorId) return
    g.notifications.push({
      id: id(),
      userId,
      type,
      actorId,
      postId: postId || null,
      text: String(text || '').slice(0, 140),
      createdAt: now(),
      read: false
    })
  }

  function allowedPhoto(value) {
    const photo = String(value || '')
    if (!photo) return null
    if (photo.startsWith('/api/media/')) return photo.slice(0, 200)
    if (/^https:\/\//i.test(photo)) return photo.slice(0, 500)
    if (photo.startsWith('data:image/')) return photo.slice(0, 500000)
    return null
  }

  function addPost(userId, payload = {}) {
    if (!userId) return { status: 401, body: { error: 'Sign in required' } }
    const caption = String(payload.caption || payload.content || '').trim().slice(0, 500)
    if (objectionableText(caption)) return { status: 400, body: { error: 'That caption is not allowed' } }
    const g = graph()
    const post = {
      id: id(),
      userId,
      dish: String(payload.dish || payload.dish_name || '').trim().slice(0, 120),
      restaurant: String(payload.restaurant || payload.restaurant_name || '').trim().slice(0, 120),
      caption,
      rating: cleanRating(payload.rating),
      photo: allowedPhoto(payload.photo),
      thumb: allowedPhoto(payload.thumb) || allowedPhoto(payload.photo),
      demo: Boolean(payload.demo),
      createdAt: now()
    }
    g.posts.push(post)
    g.activity.push({ id: id(), userId, type: 'post', text: post.caption || post.dish || 'Post', refId: post.id, createdAt: post.createdAt })
    save(g)
    return { status: 201, body: { post: presentPost(post, userId) } }
  }

  function cleanRating(value) {
    const rating = Math.round(Number(value) * 10) / 10
    if (!Number.isFinite(rating) || rating < 1 || rating > 10) return null
    return rating
  }

  function cleanPhoto(value) {
    const photo = String(value || '')
    if (!photo) return null
    if (photo.startsWith('/api/media/')) return photo.slice(0, 200)
    if (/^https:\/\/\S+$/i.test(photo)) return photo.slice(0, 500)
    if (/^data:image\/(?:jpeg|jpg|png|webp);base64,/i.test(photo) && photo.length <= 500000) return photo
    return { error: 'Use a JPEG, PNG, or WebP photo.' }
  }

  function addRating(userId, payload = {}) {
    if (!userId) return { status: 401, body: { error: 'Sign in required' } }
    const ratingValue = cleanRating(payload.rating)
    if (ratingValue == null) return { status: 400, body: { error: 'Rate the dish from 1 to 10' } }
    const dish = String(payload.dish_name || payload.dish || '').trim().slice(0, 120)
    const restaurant = String(payload.restaurant_name || payload.restaurant || '').trim().slice(0, 120)
    if (!dish || !restaurant) return { status: 400, body: { error: 'Choose a dish from the menu' } }
    const photo = cleanPhoto(payload.photo)
    if (photo?.error) return { status: 400, body: { error: photo.error } }
    const g = graph()
    const key = foodKey(restaurant, dish)
    const existing = g.ratings.find((row) => row.userId === userId && foodKey(row.restaurant_name, row.dish_name) === key)
    if (existing) {
      existing.rating = ratingValue
      existing.note = String(payload.note || payload.caption || '').trim().slice(0, 280)
      existing.photo = photo || null
      existing.area = String(payload.area || payload.neighborhood || '').trim().slice(0, 80) || existing.area || null
      existing.rated_at = now()
      existing.restaurant_name = restaurant
      existing.dish_name = dish
      save(g)
      recomputeRaterStats(userId)
      return { status: 200, body: { rating: existing, updated: true } }
    }
    const rating = {
      id: id(),
      userId,
      dish_id: payload.dish_id || null,
      dish_name: dish,
      restaurant_name: restaurant,
      rating: ratingValue,
      note: String(payload.note || payload.caption || '').trim().slice(0, 280),
      photo: photo || null,
      area: String(payload.area || payload.neighborhood || '').trim().slice(0, 80) || null,
      rated_at: now()
    }
    g.ratings.push(rating)
    g.activity.push({ id: id(), userId, type: 'rating', text: rating.dish_name, refId: rating.id, createdAt: rating.rated_at })
    save(g)
    recomputeRaterStats(userId)
    return { status: 201, body: { rating } }
  }

  function rateDish(userId, payload = {}) {
    const rated = addRating(userId, payload)
    if (rated.status !== 201) return rated
    const posted = addPost(userId, {
      dish: rated.body.rating.dish_name,
      restaurant: rated.body.rating.restaurant_name,
      caption: rated.body.rating.note,
      rating: rated.body.rating.rating,
      photo: rated.body.rating.photo
    })
    return { status: 201, body: { rating: rated.body.rating, post: posted.body.post } }
  }

  function foodKey(restaurant, dish) {
    return `${String(restaurant || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()}|${String(dish || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()}`
  }

  function visibleRatings(viewerId) {
    return graph().ratings.filter((rating) => {
      const author = userById(rating.userId)
      return author && canView(viewerId, author)
    })
  }

  function ignoredRater(userId) {
    const g = graph()
    const reports = g.reports.filter((row) => row.targetId === userId).length
    const blocks = g.blocks.filter((row) => row.blockedId === userId).length
    return reports >= 2 || blocks >= 2
  }

  function ratingRecords(list, keyFor) {
    return list
      .filter((rating) => !ignoredRater(rating.userId))
      .map((rating) => ({
        userId: rating.userId,
        key: keyFor(rating),
        restaurant: rating.restaurant_name,
        dish: rating.dish_name,
        area: rating.area,
        rating: rating.rating
      }))
      .filter((row) => row.key)
  }

  function foodScores(viewerId) {
    const visible = visibleRatings(viewerId)
    return {
      status: 200,
      body: {
        dishes: scoreWeightedGroups(ratingRecords(visible, (rating) => foodKey(rating.restaurant_name, rating.dish_name))),
        restaurants: scoreWeightedGroups(ratingRecords(visible, (rating) => String(rating.restaurant_name || '').toLowerCase().trim())),
        areas: scoreWeightedGroups(ratingRecords(visible.filter((rating) => rating.area), (rating) => rating.area))
      }
    }
  }

  function recomputeRaterStats(onlyUserId) {
    const g = graph()
    const records = g.ratings
      .filter((rating) => !ignoredRater(rating.userId))
      .map((rating) => ({
        userId: rating.userId,
        key: foodKey(rating.restaurant_name, rating.dish_name),
        rating: rating.rating
      }))
    const profiles = buildRaterProfiles(onlyUserId ? records : records)
    const next = onlyUserId ? { ...g.raterStats } : {}
    const ids = onlyUserId ? [onlyUserId] : [...profiles.keys()]
    for (const userId of ids) {
      const profile = profiles.get(userId)
      next[userId] = profile || { count: 0, mean: null, stdev: null, agreement: null, weight: 0.7 }
    }
    g.raterStats = next
    save(g)
    return next
  }

  function dishPhotos(viewerId, restaurant, dish) {
    const place = String(restaurant || '').trim().toLowerCase()
    const item = String(dish || '').trim().toLowerCase()
    if (!place || !item) return { status: 400, body: { error: 'Choose a dish' } }
    const posts = visiblePosts(viewerId)
      .filter((post) => post.photo && String(post.restaurant || '').trim().toLowerCase() === place && String(post.dish || '').trim().toLowerCase() === item)
      .map((post) => presentPost(post, viewerId))
    const seen = new Set(posts.map((post) => post.photo))
    const ratings = visibleRatings(viewerId)
      .filter((rating) => rating.photo && String(rating.restaurant_name || '').trim().toLowerCase() === place && String(rating.dish_name || '').trim().toLowerCase() === item && !seen.has(rating.photo))
      .map((rating) => ({
        id: rating.id,
        photo: rating.photo,
        likeCount: 0,
        liked: false,
        saved: false,
        commentCount: 0,
        createdAt: rating.rated_at,
        post: false
      }))
    const photos = [...posts.map((post) => ({ ...post, post: true })), ...ratings]
      .sort((a, b) => (b.likeCount - a.likeCount) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    return { status: 200, body: { photos, top: photos[0] || null } }
  }

  function decorateMenu(menu, viewerId) {
    const scores = foodScores(viewerId).body
    const byDish = new Map(scores.dishes.map((row) => [row.key, row]))
    const sections = (menu?.sections || []).map((section) => ({
      ...section,
      items: (section.items || []).map((item) => {
        const community = byDish.get(foodKey(menu.name, item.name)) || null
        return community ? { ...item, community } : item
      })
    }))
    const worthOrdering = sections
      .flatMap((section) => section.items)
      .filter((item) => item.community?.count)
      .sort((a, b) => b.community.score - a.community.score)
      .slice(0, 5)
    const reviews = visibleRatings(viewerId)
      .filter((rating) => foodKey(rating.restaurant_name, '') === foodKey(menu?.name, ''))
      .map((rating) => {
        const author = userById(rating.userId)
        return {
          id: rating.id,
          dish: rating.dish_name,
          rating: rating.rating,
          note: rating.note || '',
          photo: rating.photo || null,
          rated_at: rating.rated_at,
          user: author ? { id: author.id, name: author.name || 'User' } : null
        }
      })
    return { ...menu, sections, worthOrdering, reviews }
  }

  function listSaves(userId) {
    if (!userId) return { status: 401, body: { error: 'Sign in required' } }
    const saves = graph().saves.filter((row) => row.userId === userId)
    return { status: 200, body: { saves } }
  }

  function savePlace(userId, payload = {}) {
    if (!userId) return { status: 401, body: { error: 'Sign in required' } }
    const kind = payload.kind === 'restaurant' ? 'restaurant' : payload.kind === 'post' ? 'post' : 'dish'
    const name = String(payload.name || payload.dish || '').trim().slice(0, 120)
    const restaurant = String(payload.restaurant || '').trim().slice(0, 120)
    if (!name || (kind === 'dish' && !restaurant)) return { status: 400, body: { error: 'Choose something from the menu to save' } }
    const status = payload.status === 'visited' ? 'visited' : 'want'
    const g = graph()
    const existing = g.saves.find((row) => row.userId === userId && row.kind === kind && row.name === name && row.restaurant === restaurant)
    if (existing && kind === 'post') {
      g.saves = g.saves.filter((row) => row !== existing)
      save(g)
      return { status: 200, body: { save: null, saved: false } }
    }
    if (existing) {
      existing.status = status
      save(g)
      return { status: 200, body: { save: existing } }
    }
    const entry = { id: id(), userId, kind, name, restaurant, status, createdAt: now() }
    g.saves.push(entry)
    save(g)
    return { status: 201, body: { save: entry } }
  }

  function removeSave(userId, saveId) {
    if (!userId) return { status: 401, body: { error: 'Sign in required' } }
    const g = graph()
    g.saves = g.saves.filter((row) => !(row.userId === userId && row.id === saveId))
    save(g)
    return { status: 200, body: { ok: true } }
  }

  function addList(userId, payload = {}) {
    if (!userId) return { status: 401, body: { error: 'Sign in required' } }
    const g = graph()
    const list = {
      id: id(),
      userId,
      name: String(payload.name || 'List').slice(0, 80),
      items: Array.isArray(payload.items) ? payload.items.slice(0, 50) : [],
      createdAt: now()
    }
    g.lists.push(list)
    g.activity.push({ id: id(), userId, type: 'list', text: list.name, refId: list.id, createdAt: list.createdAt })
    save(g)
    return { status: 201, body: { list } }
  }

  function ratingsVisibleTo(viewerId, { userId, dishId } = {}) {
    return graph().ratings.filter((rating) => {
      if (userId && rating.userId !== userId) return false
      if (dishId && String(rating.dish_id) !== String(dishId)) return false
      const author = userById(rating.userId)
      return author && canView(viewerId, author)
    }).map((rating) => {
      const author = userById(rating.userId)
      return {
        id: rating.id,
        user_id: rating.userId,
        dish_id: rating.dish_id,
        dish_name: rating.dish_name,
        restaurant_name: rating.restaurant_name,
        rating: rating.rating,
        rated_at: rating.rated_at,
        user: { id: author.id, name: author.name || 'User', username: usernameFor(author) }
      }
    })
  }

  function restaurantKey(name) {
    return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  }

  function ownRatings(userId) {
    return graph().ratings.filter((rating) => rating.userId === userId)
  }

  function foldersFor(userId) {
    const groups = new Map()
    for (const rating of ownRatings(userId)) {
      const key = restaurantKey(rating.restaurant_name)
      if (!key) continue
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(rating)
    }
    return [...groups.values()].map((ratings) => {
      const latest = [...ratings].sort((a, b) => String(b.rated_at).localeCompare(String(a.rated_at)))[0]
      const average = Math.round((ratings.reduce((sum, rating) => sum + Number(rating.rating), 0) / ratings.length) * 10) / 10
      return {
        restaurant: latest.restaurant_name,
        count: ratings.length,
        average,
        updatedAt: latest.rated_at
      }
    }).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
  }

  function guardFolders(viewerId, userId) {
    if (!userId) return { status: 401, body: { error: 'Sign in required', folders: [] } }
    const viewed = profile(viewerId, userId)
    if (viewed.status !== 200) return viewed
    if (!viewed.body.canView) return { status: 403, body: { error: 'This account is private', folders: [] } }
    return null
  }

  function ratingFolders(viewerId, userId) {
    const denied = guardFolders(viewerId, userId)
    if (denied) return denied
    return { status: 200, body: { folders: foldersFor(userId) } }
  }

  function ratingFolder(viewerId, userId, restaurant) {
    const denied = guardFolders(viewerId, userId)
    if (denied) return denied
    const key = restaurantKey(restaurant)
    const ratings = ownRatings(userId)
      .filter((rating) => restaurantKey(rating.restaurant_name) === key)
      .map((rating) => ({
        id: rating.id,
        dish_name: rating.dish_name,
        restaurant_name: rating.restaurant_name,
        rating: rating.rating,
        note: rating.note || '',
        photo: rating.photo || null,
        rated_at: rating.rated_at
      }))
      .sort((a, b) => b.rating - a.rating || String(b.rated_at).localeCompare(String(a.rated_at)))
    if (!ratings.length) return { status: 404, body: { error: 'No ratings', ratings: [] } }
    return { status: 200, body: { restaurant: ratings[0].restaurant_name, ratings } }
  }

  function deleteRating(userId, ratingId) {
    if (!userId) return { status: 401, body: { error: 'Sign in required' } }
    const g = graph()
    const rating = g.ratings.find((row) => row.id === ratingId && row.userId === userId)
    if (!rating) return { status: 404, body: { error: 'Rating not found' } }
    g.ratings = g.ratings.filter((row) => row.id !== ratingId)
    save(g)
    recomputeRaterStats(userId)
    return { status: 200, body: { ok: true } }
  }

  function csvCell(value) {
    const text = String(value ?? '')
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
  }

  function exportRatings(userId, format = 'json') {
    if (!userId) return { status: 401, body: { error: 'Sign in required' } }
    const folders = foldersFor(userId).map((folder) => ({
      restaurant: folder.restaurant,
      average: folder.average,
      ratings: ownRatings(userId)
        .filter((rating) => restaurantKey(rating.restaurant_name) === restaurantKey(folder.restaurant))
        .map((rating) => ({
          dish: rating.dish_name,
          score: rating.rating,
          date: rating.rated_at,
          note: rating.note || ''
        }))
    }))
    if (format === 'csv') {
      const lines = ['restaurant,dish,score,date,note']
      for (const folder of folders) {
        for (const rating of folder.ratings) {
          lines.push([folder.restaurant, rating.dish, rating.score, rating.date, rating.note].map(csvCell).join(','))
        }
      }
      return { status: 200, body: { format: 'csv', filename: 'ratings.csv', content: lines.join('\n') } }
    }
    return { status: 200, body: { format: 'json', filename: 'ratings.json', content: JSON.stringify(folders, null, 2) } }
  }

  function listRatings(viewerId, filters) {
    if (filters?.userId) {
      const viewed = profile(viewerId, filters.userId)
      if (viewed.status !== 200) return viewed
      if (!viewed.body.canView) return { status: 403, body: { error: 'This account is private', ratings: [] } }
    }
    return { status: 200, body: { ratings: ratingsVisibleTo(viewerId, filters) } }
  }

  function clearOwn(userId) {
    if (!userId) return { status: 401, body: { error: 'Sign in required' } }
    const g = graph()
    g.posts = g.posts.filter((row) => row.userId !== userId)
    g.ratings = g.ratings.filter((row) => row.userId !== userId)
    g.lists = g.lists.filter((row) => row.userId !== userId)
    g.activity = g.activity.filter((row) => row.userId !== userId)
    g.saves = g.saves.filter((row) => row.userId !== userId)
    g.likes = g.likes.filter((row) => row.userId !== userId)
    g.comments = g.comments.filter((row) => row.userId !== userId)
    g.notifications = g.notifications.filter((row) => row.userId !== userId && row.actorId !== userId)
    save(g)
    return { status: 200, body: { ok: true } }
  }

  function purge(userId) {
    if (!userId) return
    const g = graph()
    const postIds = new Set(g.posts.filter((row) => row.userId === userId).map((row) => row.id))
    g.follows = g.follows.filter((row) => !involves(row, userId))
    g.requests = g.requests.filter((row) => !involves(row, userId))
    g.blocks = g.blocks.filter((row) => !involves(row, userId))
    g.reports = g.reports.filter((row) => !involves(row, userId))
    g.posts = g.posts.filter((row) => row.userId !== userId)
    g.ratings = g.ratings.filter((row) => row.userId !== userId)
    g.lists = g.lists.filter((row) => row.userId !== userId)
    g.activity = g.activity.filter((row) => row.userId !== userId)
    g.saves = g.saves.filter((row) => row.userId !== userId)
    g.likes = g.likes.filter((row) => row.userId !== userId && !postIds.has(row.postId))
    g.comments = g.comments.filter((row) => row.userId !== userId && !postIds.has(row.postId))
    g.notifications = g.notifications.filter((row) => row.userId !== userId && row.actorId !== userId && !postIds.has(row.postId))
    if (g.raterStats) delete g.raterStats[userId]
    save(g)
  }

  return {
    search,
    profile,
    contentFor,
    follow,
    unfollow,
    removeFollower,
    incoming,
    respond,
    block,
    report,
    connections,
    feed,
    addPost,
    addRating,
    rateDish,
    foodScores,
    recomputeRaterStats,
    decorateMenu,
    dishPhotos,
    addList,
    listSaves,
    savePlace,
    removeSave,
    listRatings,
    ratingFolders,
    ratingFolder,
    deleteRating,
    exportRatings,
    postsFor,
    likePost,
    addComment,
    listComments,
    deletePost,
    reportPost,
    listNotifications,
    markNotificationsRead,
    likedPosts,
    tasteFor,
    adminCounts,
    listReports,
    resolveReport,
    purge,
    clearOwn,
    canView
  }
}

let singleton = null

export function getSocialGraph() {
  if (!singleton) {
    singleton = createSocialGraph({
      readUsers: () => readJSON('users.json'),
      readGraph: () => readJSON('social.json'),
      writeGraph: (data) => writeJSON('social.json', data)
    })
  }
  return singleton
}

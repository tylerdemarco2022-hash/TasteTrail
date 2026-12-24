import { useEffect, useRef, useState } from 'react'
import { Heart, MessageCircle, Bookmark, MoreHorizontal } from 'lucide-react'
import { API_BASE_URL } from '../config/api'
import { feedViewState } from '../services/feedState'
import { PlacePhoto } from './RestaurantCard'
import { createSubmitGuard, saveErrorMessage, SAVE_FAILED } from '../services/submitGuard'

function headers() {
  const token = localStorage.getItem('access_token')
  return { Authorization: `Bearer ${token || ''}`, 'Content-Type': 'application/json' }
}

function ago(value) {
  const then = new Date(value).getTime()
  if (!Number.isFinite(then)) return ''
  const minutes = Math.max(1, Math.round((Date.now() - then) / 60000))
  if (minutes < 60) return `${minutes}m`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h`
  return `${Math.round(hours / 24)}d`
}

async function cropFile(file, ratio) {
  const bitmap = await createImageBitmap(file)
  const width = bitmap.width
  const height = bitmap.height
  const current = width / height
  let cropWidth = width
  let cropHeight = height
  if (current > ratio) cropWidth = Math.round(height * ratio)
  else cropHeight = Math.round(width / ratio)
  const canvas = document.createElement('canvas')
  canvas.width = Math.min(cropWidth, 1080)
  canvas.height = Math.round(canvas.width / ratio)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(bitmap, (width - cropWidth) / 2, (height - cropHeight) / 2, cropWidth, cropHeight, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9))
  if (!blob) throw new Error('Could not read that photo')
  return blob
}

export function Composer({ onClose, onPosted }) {
  const [preview, setPreview] = useState('')
  const [photoBlob, setPhotoBlob] = useState(null)
  const [ratio, setRatio] = useState(1)
  const [file, setFile] = useState(null)
  const [caption, setCaption] = useState('')
  const [restaurant, setRestaurant] = useState('')
  const [dish, setDish] = useState('')
  const [rating, setRating] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const guard = useRef(createSubmitGuard())

  async function choose(next) {
    setFile(next)
    if (!next) return
    const blob = await cropFile(next, ratio)
    setPhotoBlob(blob)
    setPreview(URL.createObjectURL(blob))
  }

  async function useCamera() {
    const camera = window.Capacitor?.Plugins?.Camera
    if (window.Capacitor?.isNativePlatform?.() && camera?.getPhoto) {
      const photo = await camera.getPhoto({ resultType: 'dataUrl', source: 'PROMPT', quality: 80 })
      if (photo?.dataUrl) {
        const blob = await (await fetch(photo.dataUrl)).blob()
        setPhotoBlob(blob)
        setPreview(URL.createObjectURL(blob))
      }
      return
    }
    document.getElementById('post-photo').click()
  }

  async function publish() {
    if (!guard.current.tryStart()) return
    setBusy(true)
    setError('')
    try {
      const blob = file ? await cropFile(file, ratio) : photoBlob
      if (!blob) throw new Error('Choose a photo')
      const form = new FormData()
      form.append('image', blob, 'photo.jpg')
      const uploaded = await fetch(`${API_BASE_URL}/api/media`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${localStorage.getItem('access_token') || ''}` },
        body: form
      })
      const media = await uploaded.json().catch(() => ({}))
      if (!uploaded.ok) throw new Error(media.error || 'Upload failed')
      const score = rating === '' ? null : Number(rating)
      const res = await fetch(`${API_BASE_URL}/api/posts`, { method: 'POST', headers: headers(), body: JSON.stringify({ caption, restaurant, dish, rating: score, photo: media.url, thumb: media.thumbUrl }) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not post')
      if (score && restaurant && dish) {
        await fetch(`${API_BASE_URL}/api/dish-reviews`, { method: 'POST', headers: headers(), body: JSON.stringify({ dish, restaurant, rating: score, photo: media.url }) })
        window.dispatchEvent(new Event('ratingSaved'))
      }
      onPosted?.()
      onClose?.()
    } catch (err) {
      setError(saveErrorMessage(err))
    } finally {
      guard.current.finish()
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3">
      <div className="surface max-h-[90vh] w-full max-w-md overflow-y-auto p-5" role="dialog" aria-label="New post">
        <div className="mb-3 flex items-center justify-between">
          <button type="button" className="btn btn-quiet" onClick={onClose}>Close</button>
          <button type="button" className="btn btn-primary" onClick={publish} disabled={busy}>{busy ? 'Posting...' : 'Post'}</button>
        </div>
        <button type="button" className="plate flex h-64 w-full items-center justify-center overflow-hidden" onClick={useCamera} aria-label={preview ? 'Change photo' : 'Add photo'}>
          {preview ? <img src={preview} alt="" className="h-full w-full object-cover" /> : <span className="text-sm text-[var(--mute)]">Photo</span>}
        </button>
        <input id="post-photo" type="file" accept="image/*" capture="environment" className="hidden" onChange={(event) => choose(event.target.files?.[0])} />
        <div className="mt-3 flex gap-2">
          <button type="button" className={`btn ${ratio === 1 ? 'btn-primary' : 'btn-quiet'}`} onClick={() => setRatio(1)}>Square</button>
          <button type="button" className={`btn ${ratio === 0.8 ? 'btn-primary' : 'btn-quiet'}`} onClick={() => setRatio(0.8)}>4:5</button>
        </div>
        <label className="sr-only" htmlFor="post-caption">Caption</label>
        <input id="post-caption" value={caption} onChange={(event) => setCaption(event.target.value)} placeholder="Caption" className="field mt-3" />
        <input value={restaurant} onChange={(event) => setRestaurant(event.target.value)} placeholder="Restaurant" className="field mt-2" aria-label="Restaurant" />
        <input value={dish} onChange={(event) => setDish(event.target.value)} placeholder="Dish" className="field mt-2" aria-label="Dish" />
        <input value={rating} onChange={(event) => setRating(event.target.value)} placeholder="Rating 1–10" inputMode="decimal" className="field mt-2" aria-label="Rating" />
        {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
      </div>
    </div>
  )
}

export default function PhotoFeed({ onOpenRestaurant, onOpenProfile, embedded = false }) {
  const [posts, setPosts] = useState([])
  const [cursor, setCursor] = useState(null)
  const [suggestions, setSuggestions] = useState([])
  const [fallback, setFallback] = useState(false)
  const [commentsFor, setCommentsFor] = useState(null)
  const [comments, setComments] = useState([])
  const [draft, setDraft] = useState('')
  const [commentBusy, setCommentBusy] = useState(false)
  const [commentError, setCommentError] = useState('')
  const commentGuard = useRef(createSubmitGuard())
  const [menu, setMenu] = useState(null)
  const [pull, setPull] = useState(0)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)

  async function load({ reset = false } = {}) {
    if (reset) setLoading(true)
    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('offline')
      const params = new URLSearchParams()
      if (!reset && cursor) params.set('cursor', cursor)
      const res = await fetch(`${API_BASE_URL}/api/feed?${params}`, { headers: headers() })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not load the feed')
      setPosts((current) => reset ? (data.posts || []) : [...current, ...(data.posts || [])])
      setCursor(data.nextCursor || null)
      setSuggestions(data.suggestions || [])
      setFallback(Boolean(data.fallback))
      setFailed(false)
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load({ reset: true }).catch(() => {}) }, [])

  useEffect(() => {
    const refresh = () => { load({ reset: true }).catch(() => {}) }
    window.addEventListener('tasteChanged', refresh)
    return () => window.removeEventListener('tasteChanged', refresh)
  }, [])

  function replace(post) {
    setPosts((current) => current.map((item) => item.id === post.id ? post : item))
  }

  async function like(post) {
    const res = await fetch(`${API_BASE_URL}/api/posts/${post.id}/like`, { method: 'POST', headers: headers() })
    const data = await res.json()
    if (res.ok) {
      replace(data.post)
      window.dispatchEvent(new Event('tasteChanged'))
    }
  }

  async function openComments(post) {
    setCommentsFor(post)
    const res = await fetch(`${API_BASE_URL}/api/posts/${post.id}/comments`, { headers: headers() })
    const data = await res.json()
    setComments(data.comments || [])
  }

  async function sendComment() {
    if (!commentsFor || !draft.trim()) return
    if (!commentGuard.current.tryStart()) return
    setCommentBusy(true)
    setCommentError('')
    try {
      const res = await fetch(`${API_BASE_URL}/api/posts/${commentsFor.id}/comments`, { method: 'POST', headers: headers(), body: JSON.stringify({ text: draft }) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setCommentError(saveErrorMessage(data.error))
        return
      }
      setComments((current) => [...current, data.comment])
      setDraft('')
      setPosts((current) => current.map((item) => item.id === commentsFor.id ? { ...item, commentCount: item.commentCount + 1 } : item))
    } catch (err) {
      setCommentError(saveErrorMessage(err, SAVE_FAILED))
    } finally {
      commentGuard.current.finish()
      setCommentBusy(false)
    }
  }

  async function act(post, kind) {
    if (kind === 'save') {
      const res = await fetch(`${API_BASE_URL}/api/posts/${post.id}/save`, { method: 'POST', headers: headers() })
      if (res.ok) {
        replace({ ...post, saved: !post.saved })
        window.dispatchEvent(new Event('tasteChanged'))
      }
      return
    }
    if (kind === 'delete') {
      await fetch(`${API_BASE_URL}/api/posts/${post.id}`, { method: 'DELETE', headers: headers() })
      setPosts((current) => current.filter((item) => item.id !== post.id))
      setMenu(null)
      return
    }
    const reason = window.prompt('Why are you reporting this?')
    if (!reason) return
    await fetch(`${API_BASE_URL}/api/posts/${post.id}/report`, { method: 'POST', headers: headers(), body: JSON.stringify({ reason }) })
    setMenu(null)
  }

  return (
    <main
      className={embedded ? 'space-y-8' : 'screen space-y-8'}
      onTouchStart={(event) => { event.currentTarget.dataset.y = String(event.touches[0].clientY) }}
      onTouchMove={(event) => {
        const start = Number(event.currentTarget.dataset.y || 0)
        setPull(Math.max(0, event.touches[0].clientY - start))
      }}
      onTouchEnd={() => { if (pull > 70) load({ reset: true }); setPull(0) }}
    >
      {pull > 40 && <p className="meta text-center">Refresh</p>}
      {feedViewState({ loading, failed, postCount: posts.length }) === 'loading' && (
        <div className="skeleton aspect-[4/5] w-full" />
      )}
      {feedViewState({ loading, failed, postCount: posts.length }) === 'error' && (
        <div className="space-y-3">
          <p className="meta">Can’t load photos. Check your connection.</p>
          <button type="button" className="btn btn-quiet" onClick={() => load({ reset: true })}>Try again</button>
        </div>
      )}
      {feedViewState({ loading, failed, postCount: posts.length }) === 'stale' && (
        <button type="button" className="meta" onClick={() => load({ reset: true })}>Can’t refresh. Try again.</button>
      )}
      {feedViewState({ loading, failed, postCount: posts.length }) === 'empty' && (
        <p className="meta">No photos yet.</p>
      )}
      {fallback && suggestions.length > 0 && (
        <div className="flex gap-2 overflow-x-auto">
          {suggestions.map((person) => (
            <button key={person.id} type="button" className="btn btn-quiet shrink-0" onClick={() => onOpenProfile?.(person)}>{person.name}</button>
          ))}
        </div>
      )}
      {posts.map((post, index) => (
        <article key={post.id} className="surface overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3">
            <button type="button" className="text-left" onClick={() => onOpenProfile?.(post.author)}>
              <span className="block text-sm font-semibold">{post.author?.username || post.author?.name}</span>
              {post.demo && <span className="text-xs text-[var(--mute)]">Demo</span>}
            </button>
            <button type="button" aria-label="Post actions" aria-expanded={menu?.id === post.id} aria-haspopup="menu" className="flex h-11 w-11 items-center justify-center" onClick={() => setMenu(post)}><MoreHorizontal aria-hidden="true" className="h-6 w-6" strokeWidth={1.75} /></button>
          </div>
          <button type="button" className="block w-full" onDoubleClick={() => like(post)} aria-label="Photo">
            <PlacePhoto
              src={post.photo ? (post.photo.startsWith('/') ? `${API_BASE_URL}${post.photo}` : post.photo) : null}
              className="aspect-[4/5] w-full"
              eager={index === 0}
            />
          </button>
          <div className="flex items-center px-2 py-1">
            <button type="button" aria-label={post.liked ? 'Unlike post' : 'Like post'} aria-pressed={!!post.liked} className="flex h-11 w-11 items-center justify-center" onClick={() => like(post)}><Heart aria-hidden="true" className={`h-6 w-6 ${post.liked ? 'fill-[var(--brand)] text-[var(--brand)]' : ''}`} strokeWidth={1.75} /></button>
            <button type="button" aria-label="Comments" className="flex h-11 w-11 items-center justify-center" onClick={() => openComments(post)}><MessageCircle aria-hidden="true" className="h-6 w-6" strokeWidth={1.75} /></button>
            <button type="button" aria-label={post.saved ? 'Unsave post' : 'Save post'} aria-pressed={!!post.saved} className="flex h-11 w-11 items-center justify-center" onClick={() => act(post, 'save')}><Bookmark aria-hidden="true" className={`h-6 w-6 ${post.saved ? 'fill-current' : ''}`} strokeWidth={1.75} /></button>
            <span className="ml-auto text-sm">{post.likeCount}</span>
          </div>
          <div className="space-y-2 px-4 pb-4 text-sm">
            {(post.restaurant || post.dish) && (
              <button type="button" className="font-semibold" onClick={() => onOpenRestaurant?.({ restaurant: post.restaurant, name: post.restaurant, dish: post.dish })}>
                {[post.restaurant, post.dish].filter(Boolean).join(' · ')}
              </button>
            )}
            {post.rating != null && <p>{Number(post.rating).toFixed(1)}</p>}
            {post.caption && <p>{post.caption}</p>}
            <button type="button" className="meta" onClick={() => openComments(post)}>{post.commentCount} comments · {ago(post.createdAt)}</button>
          </div>
        </article>
      ))}
      {cursor && <button type="button" className="btn btn-quiet w-full" onClick={() => load()}>More</button>}
      {commentsFor && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/40 p-3" role="dialog" aria-label="Comments">
          <div className="surface w-full max-w-md space-y-4 p-5">
            <button type="button" className="btn btn-quiet" onClick={() => setCommentsFor(null)}>Close</button>
            {comments.map((comment) => <p key={comment.id} className="text-sm"><span className="font-semibold">{comment.user?.username}</span> {comment.text}</p>)}
            <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); sendComment() }}>
              <input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Comment" className="field" aria-label="Comment" />
              <button type="submit" className="btn btn-primary" disabled={commentBusy}>{commentBusy ? 'Sending...' : 'Send'}</button>
            </form>
            {commentError && <p className="text-sm text-red-700">{commentError}</p>}
          </div>
        </div>
      )}
      {menu && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/40 p-3">
          <div className="surface w-full space-y-3 p-5">
            {menu.userId === JSON.parse(localStorage.getItem('user_profile') || '{}').id && <button type="button" className="btn btn-quiet w-full" onClick={() => act(menu, 'delete')}>Delete</button>}
            <button type="button" className="btn btn-quiet w-full" onClick={() => act(menu, 'report')}>Report</button>
            <button type="button" className="btn btn-quiet w-full" onClick={() => { onOpenProfile?.(menu.author); setMenu(null) }}>Block from profile</button>
            <button type="button" className="btn w-full" onClick={() => setMenu(null)}>Close</button>
          </div>
        </div>
      )}
    </main>
  )
}

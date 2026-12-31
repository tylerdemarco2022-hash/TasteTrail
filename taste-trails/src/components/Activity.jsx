import { useEffect, useMemo, useState } from 'react'
import { API_BASE_URL } from '../config/api'
import { PlacePhoto } from './RestaurantCard'
import { testPhotoFor } from '../services/testPhoto'

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'like', label: 'Likes' },
  { id: 'comment', label: 'Comments' }
]

function headers() {
  return { Authorization: `Bearer ${localStorage.getItem('access_token') || ''}` }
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

function actionText(item) {
  if (item.type === 'like') return 'liked your photo'
  if (item.type === 'comment') return `commented: "${item.text}"`
  if (item.type === 'follow') return 'started following you'
  if (item.type === 'follow_request') return 'requested to follow you'
  return item.text || ''
}

export default function Activity({ onOpenProfile }) {
  const [filter, setFilter] = useState('all')
  const [items, setItems] = useState([])
  const [requests, setRequests] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    Promise.all([
      fetch(`${API_BASE_URL}/api/activity`, { headers: headers() }).then((res) => res.ok ? res.json() : { notifications: [] }),
      fetch(`${API_BASE_URL}/api/follow-requests/incoming`, { headers: headers() }).then((res) => res.ok ? res.json() : { requests: [] })
    ]).then(([activity, incoming]) => {
      if (cancelled) return
      setItems(Array.isArray(activity.notifications) ? activity.notifications : [])
      setRequests(Array.isArray(incoming.requests) ? incoming.requests : [])
      fetch(`${API_BASE_URL}/api/activity/read`, { method: 'POST', headers: headers() })
        .then(() => window.dispatchEvent(new Event('activityViewed')))
        .catch(() => {})
    }).catch(() => {
      if (!cancelled) {
        setItems([])
        setRequests([])
      }
    }).finally(() => {
      if (!cancelled) setLoading(false)
    })
    return () => { cancelled = true }
  }, [])

  const visible = useMemo(() => {
    if (filter === 'like') return items.filter((item) => item.type === 'like')
    if (filter === 'comment') return items.filter((item) => item.type === 'comment')
    return items
  }, [filter, items])

  async function respond(id, action) {
    await fetch(`${API_BASE_URL}/api/follow-requests/${id}/${action}`, {
      method: 'POST',
      headers: headers()
    })
    setRequests((current) => current.filter((item) => item.id !== id))
  }

  const showRequests = filter === 'all' && requests.length > 0
  const empty = !loading && !visible.length && !showRequests

  return (
    <main className="screen space-y-5">
      <h1 className="title">Activity</h1>
      <div className="flex gap-2">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setFilter(item.id)}
            className={`btn shrink-0 ${filter === item.id ? 'btn-primary' : 'btn-quiet'}`}
            aria-pressed={filter === item.id}
          >
            {item.label}
          </button>
        ))}
      </div>
      {loading && <div className="skeleton h-24" />}
      {showRequests && requests.map((request) => (
        <div key={request.id} className="flex items-center justify-between gap-3">
          <button type="button" className="min-w-0 text-left" onClick={() => onOpenProfile?.(request.requester)}>
            <span className="block truncate font-semibold">{request.requester?.name || 'Someone'}</span>
            <span className="meta">requested to follow you</span>
          </button>
          <span className="flex gap-2">
            <button type="button" className="btn btn-primary" onClick={() => respond(request.id, 'accept')}>Accept</button>
            <button type="button" className="btn btn-quiet" onClick={() => respond(request.id, 'decline')}>Decline</button>
          </span>
        </div>
      ))}
      {visible.map((item) => {
        const photo = item.photo ? (String(item.photo).startsWith('/') ? `${API_BASE_URL}${item.photo}` : item.photo) : ''
        return (
          <article key={item.id} className="flex items-center gap-3">
            <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => onOpenProfile?.(item.actor)}>
              <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--brand-soft)] text-sm font-semibold">
                {item.actor?.avatar ? <img src={item.actor.avatar} alt="" className="h-full w-full object-cover" /> : (item.actor?.name || 'U').slice(0, 1)}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm"><span className="font-semibold">{item.actor?.username || item.actor?.name || 'Someone'}</span> {actionText(item)}</span>
                <span className="meta">{ago(item.createdAt)}</span>
              </span>
            </button>
            {(item.photo || item.dish) && (
              <PlacePhoto src={photo} testPhoto={testPhotoFor(item.dish || item.restaurant || '')} className="h-11 w-11 shrink-0 rounded-lg" />
            )}
          </article>
        )
      })}
      {empty && <p className="meta">No likes or comments yet.</p>}
    </main>
  )
}

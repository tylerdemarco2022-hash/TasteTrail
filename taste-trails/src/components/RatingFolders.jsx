import { useEffect, useState } from 'react'
import { API_BASE_URL } from '../config/api'
import { PlacePhoto } from './RestaurantCard'
import { testPhotoFor } from '../services/testPhoto'

function authHeaders() {
  const token = localStorage.getItem('access_token')
  return token ? { Authorization: `Bearer ${token}` } : {}
}

function photoSrc(photo) {
  const url = photo?.url
  if (!url) return null
  return url.startsWith('/') ? `${API_BASE_URL}${url}` : url
}

function shortDate(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export default function RatingFolders({ userId, own = false, onOpenDish }) {
  const [folders, setFolders] = useState([])
  const [open, setOpen] = useState(null)
  const [ratings, setRatings] = useState([])
  const [notice, setNotice] = useState('')

  async function loadFolders() {
    if (!userId) return
    const res = await fetch(`${API_BASE_URL}/api/rating-folders?userId=${encodeURIComponent(userId)}`, { headers: authHeaders() })
    const data = await res.json().catch(() => ({ folders: [] }))
    if (res.status === 403) {
      setNotice('This account is private')
      setFolders([])
      return
    }
    setNotice('')
    setFolders(Array.isArray(data.folders) ? data.folders : [])
  }

  useEffect(() => {
    loadFolders().catch(() => setFolders([]))
    const refresh = () => { loadFolders().catch(() => {}) }
    window.addEventListener('ratingSaved', refresh)
    return () => window.removeEventListener('ratingSaved', refresh)
  }, [userId])

  async function openFolder(folder) {
    const res = await fetch(`${API_BASE_URL}/api/rating-folders?userId=${encodeURIComponent(userId)}&restaurant=${encodeURIComponent(folder.restaurant)}`, { headers: authHeaders() })
    const data = await res.json().catch(() => ({ ratings: [] }))
    setRatings(Array.isArray(data.ratings) ? data.ratings : [])
    setOpen(data.restaurant || folder.restaurant)
  }

  async function remove(rating) {
    if (!own || !window.confirm(`Delete ${rating.dish_name}?`)) return
    const res = await fetch(`${API_BASE_URL}/api/ratings/${encodeURIComponent(rating.id)}`, { method: 'DELETE', headers: authHeaders() })
    if (!res.ok) return
    const next = ratings.filter((item) => item.id !== rating.id)
    setRatings(next)
    if (!next.length) setOpen(null)
    loadFolders().catch(() => {})
  }

  async function download(format) {
    const res = await fetch(`${API_BASE_URL}/api/rating-folders/export?format=${format}`, { headers: authHeaders() })
    if (!res.ok) return
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `ratings.${format}`
    link.click()
    URL.revokeObjectURL(url)
  }

  if (notice) return <p className="text-sm text-[var(--mute)]">{notice}</p>
  if (open) {
    return (
      <section className="space-y-3">
        <button type="button" className="btn btn-quiet" onClick={() => setOpen(null)}>Folders</button>
        <h2 className="font-display text-3xl">{open}</h2>
        <div className="space-y-2">
          {ratings.map((rating) => (
            <div key={rating.id} className="surface px-4 py-3">
              <button type="button" className="block w-full text-left" onClick={() => onOpenDish?.({ restaurant: open, name: open, dish: rating.dish_name })}>
                <span className="flex items-baseline justify-between gap-3">
                  <span className="font-semibold">{rating.dish_name}</span>
                  <span>{Number(rating.rating).toFixed(1)}</span>
                </span>
                <span className="mt-1 block text-sm text-[var(--mute)]">{[shortDate(rating.rated_at), rating.note].filter(Boolean).join(' · ')}</span>
              </button>
              {rating.photo && <PlacePhoto src={rating.photo.startsWith('/') ? `${API_BASE_URL}${rating.photo}` : rating.photo} className="mt-2 h-24 w-full rounded-xl" />}
              {own && <button type="button" className="mt-2 text-sm text-[var(--mute)]" onClick={() => remove(rating)}>Delete</button>}
            </div>
          ))}
        </div>
      </section>
    )
  }

  return (
    <section className="space-y-3">
      {own && folders.length > 0 && (
        <div className="flex gap-2">
          <button type="button" className="btn btn-quiet" onClick={() => download('json')}>JSON</button>
          <button type="button" className="btn btn-quiet" onClick={() => download('csv')}>CSV</button>
        </div>
      )}
      {!folders.length && <p className="text-sm text-[var(--mute)]">No ratings yet.</p>}
      <div className="grid grid-cols-2 gap-4">
        {folders.map((folder) => (
          <button key={folder.restaurant} type="button" className="surface overflow-hidden text-left" onClick={() => openFolder(folder)} aria-label={`${folder.restaurant}, ${folder.count} ratings, average ${Number(folder.average).toFixed(1)}`}>
            <PlacePhoto src={photoSrc(folder.photo)} attribution={folder.photo?.source === 'google' || folder.photo?.source === 'wikimedia' ? folder.photo.attribution : null} className="h-28 w-full" testPhoto={testPhotoFor(folder.restaurant)} />
            <span className="block px-3 py-3">
              <span className="block truncate font-semibold">{folder.restaurant}</span>
              <span className="text-sm text-[var(--mute)]">{folder.count} · {Number(folder.average).toFixed(1)}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}

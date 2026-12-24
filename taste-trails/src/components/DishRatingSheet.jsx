import { useRef, useState } from 'react'
import { API_BASE_URL } from '../config/api'
import { ratingPhrase } from '../services/ratingPhrase'
import { createSubmitGuard, saveErrorMessage } from '../services/submitGuard'

export default function DishRatingSheet({ dish, restaurant, area, onClose, onSaved }) {
  const [score, setScore] = useState(8)
  const [note, setNote] = useState('')
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const guard = useRef(createSubmitGuard())

  function choosePhoto(next) {
    setError('')
    setFile(next || null)
    setPreview(next ? URL.createObjectURL(next) : '')
  }

  async function submit() {
    if (!guard.current.tryStart()) return
    setBusy(true)
    setError('')
    try {
      const token = localStorage.getItem('access_token')
      if (!token) {
        setError('Log in to rate a dish.')
        return
      }
      let photo = null
      if (file) {
        const form = new FormData()
        form.append('image', file, file.name || 'photo.jpg')
        const uploaded = await fetch(`${API_BASE_URL}/api/media`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: form
        })
        const media = await uploaded.json().catch(() => ({}))
        if (!uploaded.ok) throw new Error(media.error || 'Could not save that photo')
        photo = media.url
      }
      const res = await fetch(`${API_BASE_URL}/api/dish-reviews`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          dish,
          restaurant,
          rating: Math.round(score * 10) / 10,
          note,
          photo,
          area
        })
      })
      const data = await res.json()
      if (!res.ok) {
        setError(saveErrorMessage(data.error))
        return
      }
      onSaved?.(data)
      window.dispatchEvent(new Event('ratingSaved'))
      window.dispatchEvent(new Event('tasteChanged'))
    } catch (err) {
      setError(saveErrorMessage(err))
    } finally {
      guard.current.finish()
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3">
      <div className="surface w-full max-w-md p-6" role="dialog" aria-label={`Rate ${dish}`}>
        <p className="text-sm text-[var(--mute)]">{restaurant}</p>
        <h3 className="font-display text-2xl">{dish}</h3>
        <p className="mt-4 text-center font-display text-7xl leading-none text-[var(--brand)]" aria-hidden="true">{Number(score).toFixed(1)}</p>
        <label className="sr-only" htmlFor="dish-score">{ratingPhrase(score)}</label>
        <input
          id="dish-score"
          type="range"
          min="1"
          max="10"
          step="0.1"
          value={score}
          aria-valuetext={ratingPhrase(score)}
          onChange={(event) => setScore(Number(event.target.value))}
          className="mt-3 w-full accent-[var(--brand)]"
        />
        <label className="sr-only" htmlFor="dish-note">Note</label>
        <input id="dish-note" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Note" className="field mt-4" />
        <label className="sr-only" htmlFor="dish-photo">Photo</label>
        <input id="dish-photo" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => choosePhoto(event.target.files?.[0])} className="mt-1 text-sm" />
        {preview && <img src={preview} alt="" className="mt-2 h-28 w-full rounded-2xl object-cover" />}
        {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
        <div className="mt-5 flex gap-2">
          <button type="button" onClick={onClose} className="btn btn-quiet flex-1">Cancel</button>
          <button type="button" onClick={submit} disabled={busy} className="btn btn-primary flex-1 disabled:opacity-60">
            {busy ? 'Saving...' : 'Save rating'}
          </button>
        </div>
      </div>
    </div>
  )
}

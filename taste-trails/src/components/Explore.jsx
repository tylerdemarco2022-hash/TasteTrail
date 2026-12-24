import { useEffect, useMemo, useState } from 'react'
import { API_BASE_URL } from '../config/api'
import PhotoFeed from './PhotoFeed'
import { PlacePhoto } from './RestaurantCard'
import { CRAVINGS, rankExploreDishes, topChoicesTitle } from '../services/exploreRank'
import { cravingKey } from '../services/cravingMatch'
import { formatPublishedPrice, menuTitle } from '../services/menuPresentation'
import { testPhotoFor } from '../services/testPhoto'

function photoSrc(src) {
  if (!src) return ''
  return String(src).startsWith('/') ? `${API_BASE_URL}${src}` : src
}

export default function Explore({ onOpen, onOpenProfile }) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState('')
  const [available, setAvailable] = useState([])
  const [dishes, setDishes] = useState([])
  const [scores, setScores] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [photos, setPhotos] = useState({})

  useEffect(() => {
    const token = localStorage.getItem('access_token')
    fetch(`${API_BASE_URL}/api/food-scores`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then((res) => res.ok ? res.json() : { dishes: [] })
      .then((data) => setScores(Array.isArray(data.dishes) ? data.dishes : []))
      .catch(() => setScores([]))
  }, [])

  useEffect(() => {
    let cancelled = false
    Promise.all(CRAVINGS.map(async (craving) => {
      const res = await fetch(`${API_BASE_URL}/api/search-dishes?q=${encodeURIComponent(craving.q)}&craving=1&limit=8`)
      const data = await res.json().catch(() => ({}))
      return res.ok && Array.isArray(data.results) && data.results.length ? craving : null
    })).then((rows) => {
      if (!cancelled) setAvailable(rows.filter(Boolean))
    }).catch(() => {
      if (!cancelled) setAvailable([])
    })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    const q = active || query.trim()
    if (!q) {
      setDishes([])
      setError('')
      return undefined
    }
    let cancelled = false
    setLoading(true)
    const craving = cravingKey(q) ? '&craving=1&limit=500' : ''
    fetch(`${API_BASE_URL}/api/search-dishes?q=${encodeURIComponent(q)}${craving}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data.error || 'Could not search dishes')
        if (!cancelled) {
          setDishes(Array.isArray(data.results) ? data.results : [])
          setError('')
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDishes([])
          setError('Can’t search dishes. Check your connection.')
        }
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [active, query])

  const ranked = useMemo(() => rankExploreDishes(dishes, scores, active || query).slice(0, 12), [dishes, scores, active, query])
  const craving = CRAVINGS.find((item) => item.q === active) || CRAVINGS.find((item) => item.q === cravingKey(query))
  const heading = topChoicesTitle(active || query, craving?.label)

  useEffect(() => {
    if (!ranked.length) return undefined
    let cancelled = false
    const token = localStorage.getItem('access_token')
    Promise.all(ranked.map(async (dish) => {
      const params = new URLSearchParams({ restaurant: dish.restaurant, dish: dish.name })
      const res = await fetch(`${API_BASE_URL}/api/dish-photos?${params}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      const data = await res.json().catch(() => ({}))
      return [`${dish.restaurant}|${dish.name}`, data.top?.photo || '']
    })).then((rows) => {
      if (!cancelled) setPhotos(Object.fromEntries(rows))
    }).catch(() => {})
    return () => { cancelled = true }
  }, [ranked])
  const searching = Boolean(active || query.trim())

  function openDish(dish) {
    onOpen?.({
      restaurant: dish.restaurant,
      name: dish.restaurant,
      dish: dish.name
    })
  }

  return (
    <main className="screen space-y-8">
      <section className="space-y-4">
        <h1 className="title">What do you feel like eating?</h1>
        {available.length > 0 && (
          <div className="flex gap-3 overflow-x-auto pb-1">
            {available.map((item) => (
              <button
                key={item.q}
                type="button"
                onClick={() => { setActive(item.q); setQuery('') }}
                className="w-28 shrink-0 overflow-hidden text-left"
                aria-pressed={active === item.q}
              >
                <PlacePhoto src="" testPhoto={testPhotoFor(item.q)} className="h-20 w-28 rounded-2xl" eager={item.q === available[0]?.q} />
                <span className={`mt-2 block text-sm font-semibold ${active === item.q ? 'text-[var(--brand)]' : ''}`}>{item.label}</span>
              </button>
            ))}
          </div>
        )}
        <label className="sr-only" htmlFor="explore-search">Explore</label>
        <input
          id="explore-search"
          value={query}
          onChange={(event) => { setQuery(event.target.value); setActive('') }}
          placeholder="Explore"
          className="field"
        />
      </section>

      {searching && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">{heading}</h2>
          {loading && <div className="skeleton h-24" />}
          {error && <p className="meta">{error}</p>}
          {!loading && !error && ranked.length === 0 && <p className="meta">No matching dishes.</p>}
          {ranked.map((dish, index) => (
            <button
              key={`${dish.restaurant}-${dish.name}`}
              type="button"
              onClick={() => openDish(dish)}
              className="flex w-full items-center gap-3 text-left"
            >
              <span className="w-8 shrink-0 text-sm font-semibold text-[var(--mute)]">#{index + 1}</span>
              <PlacePhoto src={photoSrc(photos[`${dish.restaurant}|${dish.name}`])} testPhoto={testPhotoFor(dish.name)} className="h-16 w-16 shrink-0 rounded-xl" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{menuTitle(dish.name)}</span>
                <span className="meta block truncate">{dish.restaurant}</span>
              </span>
              <span className="shrink-0 text-right">
                {dish.score != null ? <span className="block text-lg font-semibold">{Number(dish.score).toFixed(1)}</span> : null}
                {formatPublishedPrice(dish.price) ? <span className="meta block font-normal">{formatPublishedPrice(dish.price)}</span> : null}
              </span>
            </button>
          ))}
        </section>
      )}

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Feed</h2>
        <PhotoFeed embedded onOpenRestaurant={onOpen} onOpenProfile={onOpenProfile} />
      </section>
    </main>
  )
}

import { useEffect, useMemo, useState } from 'react'
import { API_BASE_URL } from '../config/api'
import PhotoFeed from './PhotoFeed'
import { PlacePhoto } from './RestaurantCard'
import { CRAVINGS, rankExploreDishes } from '../services/exploreRank'
import { formatPublishedPrice, menuTitle } from '../services/menuPresentation'
import { testPhotoFor } from '../services/testPhoto'
import { discoverSearch } from '../services/discoverQuery'
import RestaurantCard from './RestaurantCard'

export default function Explore({ onOpen, onOpenProfile }) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState('')
  const [available, setAvailable] = useState([])
  const [dishes, setDishes] = useState([])
  const [scores, setScores] = useState([])
  const [places, setPlaces] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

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
      const res = await fetch(`${API_BASE_URL}/api/search-dishes?q=${encodeURIComponent(craving.q)}`)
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
    const search = discoverSearch(null)
    fetch(`${API_BASE_URL}/api/nearby-restaurants?${new URLSearchParams(search.params)}`)
      .then((res) => res.ok ? res.json() : { restaurants: [] })
      .then((data) => setPlaces((data.restaurants || []).slice(0, 4).map((place) => {
        const url = place.photo?.url || null
        return {
          ...place,
          image: url ? (url.startsWith('/') ? `${API_BASE_URL}${url}` : url) : null,
          photoAttribution: place.photo?.source === 'google' || place.photo?.source === 'wikimedia' ? place.photo.attribution : null
        }
      })))
      .catch(() => setPlaces([]))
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
    fetch(`${API_BASE_URL}/api/search-dishes?q=${encodeURIComponent(q)}`)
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

  const ranked = useMemo(() => rankExploreDishes(dishes, scores).slice(0, 12), [dishes, scores])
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
            {available.map((craving) => (
              <button
                key={craving.q}
                type="button"
                onClick={() => { setActive(craving.q); setQuery('') }}
                className="w-28 shrink-0 overflow-hidden text-left"
                aria-pressed={active === craving.q}
              >
                <PlacePhoto src="" testPhoto={testPhotoFor(craving.q)} className="h-20 w-28 rounded-2xl" eager={craving.q === available[0]?.q} />
                <span className={`mt-2 block text-sm font-semibold ${active === craving.q ? 'text-[var(--brand)]' : ''}`}>{craving.label}</span>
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
          {loading && <div className="skeleton h-24" />}
          {error && <p className="meta">{error}</p>}
          {!loading && !error && ranked.length === 0 && <p className="meta">No matching dishes.</p>}
          {ranked.map((dish) => (
            <button
              key={`${dish.restaurant}-${dish.name}`}
              type="button"
              onClick={() => openDish(dish)}
              className="flex w-full items-center gap-3 text-left"
            >
              <PlacePhoto src="" testPhoto={testPhotoFor(dish.name)} className="h-16 w-16 shrink-0 rounded-xl" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{menuTitle(dish.name)}</span>
                <span className="meta block truncate">{dish.restaurant}</span>
              </span>
              <span className="shrink-0 text-right text-sm font-semibold">
                {dish.score != null ? Number(dish.score).toFixed(1) : ''}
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

      {!searching && places.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">Nearby</h2>
          {places.map((place) => <RestaurantCard key={place.id || place.name} place={place} onOpen={onOpen} />)}
        </section>
      )}
    </main>
  )
}

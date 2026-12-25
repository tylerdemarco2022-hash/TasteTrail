import { useEffect, useRef, useState } from 'react'
import { API_BASE_URL } from '../config/api'
import RestaurantCard, { PlacePhoto } from './RestaurantCard'
import { pickFeatured } from '../services/featuredRestaurant'
import { discoverSearch } from '../services/discoverQuery'
import { cuisineLabel } from '../services/cuisineLabel'
import { feedViewState, isOfflineError } from '../services/feedState'
import { discoverMatchState } from '../services/searchMatch'
import { X } from 'lucide-react'
import { testPhotoFor } from '../services/testPhoto'
import { formatPublishedPrice, menuTitle } from '../services/menuPresentation'

const MARKETS = [
  { label: 'Charlotte', q: 'Charlotte, NC' },
  { label: 'Fort Mill', q: 'Fort Mill, SC' },
  { label: 'Greenwood', q: 'Greenwood, SC' }
]

export default function Discover({ onOpen }) {
  const [query, setQuery] = useState('')
  const [restaurantQuery, setRestaurantQuery] = useState('')
  const [places, setPlaces] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [failed, setFailed] = useState(false)
  const [placeLabel, setPlaceLabel] = useState('')
  const [restaurantScores, setRestaurantScores] = useState([])
  const [cuisine, setCuisine] = useState('')
  const [finding, setFinding] = useState(false)
  const [recommendations, setRecommendations] = useState([])
  const [sponsored, setSponsored] = useState(null)
  const [recommendPhotos, setRecommendPhotos] = useState({})
  const paramsRef = useRef(null)

  useEffect(() => {
    const token = localStorage.getItem('access_token')
    fetch(`${API_BASE_URL}/api/food-scores`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then((res) => res.ok ? res.json() : { restaurants: [] })
      .then((data) => setRestaurantScores(Array.isArray(data.restaurants) ? data.restaurants : []))
      .catch(() => setRestaurantScores([]))
  }, [])

  async function load(params, quiet = false) {
    paramsRef.current = params
    if (!quiet) {
      setLoading(true)
      setError('')
      setFailed(false)
    }
    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('offline')
      const res = await fetch(`${API_BASE_URL}/api/nearby-restaurants?${params}`)
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Nearby restaurants are unavailable right now.')
      setFinding(Boolean(data.findingMore))
      setPlaces((data.restaurants || []).map((place) => {
        const url = place.photo?.url || null
        return {
          ...place,
          image: url ? (url.startsWith('/') ? `${API_BASE_URL}${url}` : url) : null,
          photoAttribution: place.photo?.source === 'google' || place.photo?.source === 'wikimedia' ? place.photo.attribution : null
        }
      }))
      setFailed(false)
      setError('')
    } catch (err) {
      const offline = isOfflineError(err, typeof navigator === 'undefined' ? true : navigator.onLine)
      setFailed(true)
      setError(offline ? '' : (err.message || 'Nearby restaurants are unavailable right now.'))
    } finally {
      if (!quiet) setLoading(false)
    }
  }

  useEffect(() => {
    if (!finding) return undefined
    const started = Date.now()
    const id = setInterval(() => {
      if (Date.now() - started > 180000) {
        setFinding(false)
        return
      }
      if (paramsRef.current) load(paramsRef.current, true)
    }, 4000)
    return () => clearInterval(id)
  }, [finding])

  useEffect(() => {
    let settled = false
    const open = (coords) => {
      if (settled) return
      settled = true
      const search = discoverSearch(coords)
      setPlaceLabel(search.label)
      load(new URLSearchParams(search.params))
    }
    const timer = setTimeout(() => open(null), 9000)
    if (!navigator.geolocation) {
      open(null)
    } else {
      navigator.geolocation.getCurrentPosition(
        (pos) => open({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
        () => open(null),
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }
      )
    }
    return () => {
      settled = true
      clearTimeout(timer)
    }
  }, [])

  useEffect(() => {
    const token = localStorage.getItem('access_token')
    const first = places.find((place) => place.lat != null && place.lon != null)
    const params = new URLSearchParams()
    if (first) {
      params.set('lat', String(first.lat))
      params.set('lng', String(first.lon))
    }
    fetch(`${API_BASE_URL}/api/recommendations?${params}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then((res) => res.ok ? res.json() : { items: [], sponsored: null })
      .then((data) => {
        setRecommendations(Array.isArray(data.items) ? data.items : [])
        setSponsored(data.sponsored || null)
      })
      .catch(() => {
        setRecommendations([])
        setSponsored(null)
      })
  }, [places])

  useEffect(() => {
    const refresh = () => {
      const token = localStorage.getItem('access_token')
      const first = places.find((place) => place.lat != null && place.lon != null)
      const params = new URLSearchParams()
      if (first) {
        params.set('lat', String(first.lat))
        params.set('lng', String(first.lon))
      }
      fetch(`${API_BASE_URL}/api/recommendations?${params}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
        .then((res) => res.ok ? res.json() : { items: [], sponsored: null })
        .then((data) => {
          setRecommendations(Array.isArray(data.items) ? data.items : [])
          setSponsored(data.sponsored || null)
        })
        .catch(() => {})
    }
    window.addEventListener('tasteChanged', refresh)
    return () => window.removeEventListener('tasteChanged', refresh)
  }, [places])

  useEffect(() => {
    if (!recommendations.length) return undefined
    let cancelled = false
    const token = localStorage.getItem('access_token')
    Promise.all(recommendations.map(async (dish) => {
      const params = new URLSearchParams({ restaurant: dish.restaurant, dish: dish.name })
      const res = await fetch(`${API_BASE_URL}/api/dish-photos?${params}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      const data = await res.json().catch(() => ({}))
      const photo = data.top?.photo || ''
      return [`${dish.restaurant}|${dish.name}`, photo]
    })).then((rows) => {
      if (!cancelled) setRecommendPhotos(Object.fromEntries(rows))
    }).catch(() => {})
    return () => { cancelled = true }
  }, [recommendations])

  const cuisines = [...new Set(places.map((place) => cuisineLabel(place.cuisine)).filter(Boolean))]
  const needle = restaurantQuery.trim().toLowerCase()
  const visible = places.filter((place) => {
    if (cuisine && cuisineLabel(place.cuisine) !== cuisine) return false
    if (needle && !String(place.name || '').toLowerCase().includes(needle)) return false
    return true
  })
  const featured = pickFeatured(visible, restaurantScores)
  const matchState = discoverMatchState({
    loading,
    failed,
    placeCount: places.length,
    visibleCount: visible.length,
    cuisine: cuisine || restaurantQuery,
    finding
  })

  function openPlace(place) {
    onOpen?.({
      id: place.id,
      restaurant_id: place.id,
      restaurant: place.name,
      name: place.name,
      address: place.address,
      location: place.address,
      city: place.city,
      lat: place.lat,
      lon: place.lon,
      website: place.website,
      menuUrl: place.menuUrl,
      hours: place.hours,
      cuisine: place.cuisine,
      phone: place.phone,
      neighborhood: place.neighborhood,
      rating: place.rating,
      ratingCount: place.ratingCount,
      image: place.image,
      photoAttribution: place.photoAttribution,
      distanceMiles: place.distanceMiles
    })
  }

  return (
    <main className="screen space-y-8">
      <h1 className="title">Discover</h1>
      {featured && (
        <button type="button" onClick={() => openPlace(featured)} className="surface block w-full overflow-hidden text-left" aria-label={`Featured restaurant ${featured.name}`}>
          <PlacePhoto src={featured.image} attribution={featured.photoAttribution} className="aspect-[3/2] w-full" eager testPhoto={testPhotoFor(`${featured.cuisine || ''} ${featured.name || ''}`)} />
          <div className="space-y-2 px-4 py-4">
            <h2 className="text-2xl font-semibold">{featured.name}</h2>
            <p className="meta">{[cuisineLabel(featured.cuisine), featured.distanceMiles != null ? `${Number(featured.distanceMiles).toFixed(1)} mi` : null].filter(Boolean).join(' · ')}</p>
            {featured.foodScore != null && <p className="text-sm" title="Weighted score. People who use the whole scale count more.">{Number(featured.foodScore).toFixed(1)}{featured.foodScoreCount ? ` · ${featured.foodScoreCount}` : ''}</p>}
          </div>
        </button>
      )}
      {(recommendations.length > 0 || sponsored) && (
        <section className="space-y-3" aria-labelledby="recommended-for-you">
          <h2 id="recommended-for-you" className="text-lg font-semibold">Recommended for you</h2>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {recommendations.map((dish) => {
              const photo = recommendPhotos[`${dish.restaurant}|${dish.name}`] || ''
              const src = photo ? (photo.startsWith('/') ? `${API_BASE_URL}${photo}` : photo) : ''
              return (
                <button
                  key={`${dish.restaurant}|${dish.name}`}
                  type="button"
                  onClick={() => onOpen?.({
                    id: dish.restaurantId,
                    restaurant_id: dish.restaurantId,
                    restaurant: dish.restaurant,
                    name: dish.restaurant,
                    dish: dish.name,
                    address: dish.address,
                    city: dish.city,
                    neighborhood: dish.neighborhood,
                    lat: dish.latitude,
                    lon: dish.longitude,
                    cuisine: dish.cuisine
                  })}
                  className="w-36 shrink-0 overflow-hidden text-left"
                  aria-label={`${menuTitle(dish.name)} at ${dish.restaurant}`}
                >
                  <PlacePhoto src={src} testPhoto={testPhotoFor(dish.name)} className="h-24 w-36 rounded-2xl" />
                  <span className="mt-2 block truncate text-sm font-semibold">{menuTitle(dish.name)}</span>
                  <span className="meta block truncate">{dish.restaurant}</span>
                  {dish.score != null && <span className="block text-sm font-semibold">{Number(dish.score).toFixed(1)}</span>}
                  {formatPublishedPrice(dish.price) ? <span className="meta block">{formatPublishedPrice(dish.price)}</span> : null}
                </button>
              )
            })}
            {sponsored && (
              <article className="surface flex w-44 shrink-0 flex-col justify-end rounded-2xl px-3 py-3" aria-label={sponsored.label}>
                <span className="inline-flex w-fit rounded-full bg-[var(--brand-soft)] px-2 py-1 text-[10px] font-semibold tracking-wide text-[var(--brand-deep)]">Sponsored</span>
                <span className="mt-2 text-sm font-semibold">{sponsored.label || 'Sponsored · Featured Partner'}</span>
                <span className="meta">{sponsored.detail}</span>
              </article>
            )}
          </div>
        </section>
      )}
      <div className="relative">
        <label className="sr-only" htmlFor="restaurant-search">Search restaurants</label>
        <input
          id="restaurant-search"
          value={restaurantQuery}
          onChange={(event) => setRestaurantQuery(event.target.value)}
          placeholder="Search restaurants"
          className={`field ${restaurantQuery ? 'pr-11' : ''}`}
        />
        {restaurantQuery && (
          <button type="button" aria-label="Clear search" onClick={() => setRestaurantQuery('')} className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center text-[var(--mute)]">
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        )}
      </div>
      <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); if (query.trim()) { setPlaceLabel(''); load(new URLSearchParams({ q: query, radius: '3' })) } }}>
        <label className="sr-only" htmlFor="city-search">City or ZIP</label>
        <div className="relative min-w-0 flex-1">
          <input id="city-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="City or ZIP" className={`field ${query ? 'pr-11' : ''}`} />
          {query && (
            <button type="button" aria-label="Clear search" onClick={() => setQuery('')} className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center text-[var(--mute)]">
              <X aria-hidden="true" className="h-5 w-5" />
            </button>
          )}
        </div>
        <button type="submit" className="btn btn-primary" aria-label="Search">Go</button>
      </form>
      <div className="flex gap-2 overflow-x-auto">
        {MARKETS.map((market) => (
          <button key={market.q} type="button" onClick={() => { setQuery(''); setPlaceLabel(''); load(new URLSearchParams({ q: market.q, radius: '3' })) }} className="btn btn-quiet shrink-0">
            {market.label}
          </button>
        ))}
      </div>
      {placeLabel && <p className="meta">Showing {placeLabel}</p>}
      {feedViewState({ loading, failed, postCount: places.length }) === 'error' && (
        <div className="space-y-3">
          <p className="meta">{error || 'Can’t load restaurants. Check your connection.'}</p>
          <button type="button" className="btn btn-quiet" onClick={() => paramsRef.current && load(paramsRef.current)}>Try again</button>
        </div>
      )}
      {feedViewState({ loading, failed, postCount: places.length }) === 'stale' && (
        <button type="button" className="meta" onClick={() => paramsRef.current && load(paramsRef.current)}>Can’t refresh. Try again.</button>
      )}
      {finding && <p className="meta">Finding more nearby</p>}
      {cuisines.length > 0 && (
        <div className="flex gap-2 overflow-x-auto">
          <button type="button" onClick={() => setCuisine('')} className={`btn shrink-0 ${cuisine ? 'btn-quiet' : 'btn-primary'}`}>All</button>
          {cuisines.map((item) => (
            <button key={item} type="button" onClick={() => setCuisine(item)} className={`btn shrink-0 ${cuisine === item ? 'btn-primary' : 'btn-quiet'}`}>{item}</button>
          ))}
        </div>
      )}
      {loading && <div className="space-y-6"><div className="skeleton h-64" /><div className="skeleton h-64" /></div>}
      {matchState === 'empty' && <p className="meta">No restaurants.</p>}
      {matchState === 'no-match' && (
        <div className="space-y-3">
          <p className="meta">No matching restaurants.</p>
          <button type="button" className="btn btn-quiet" onClick={() => { setCuisine(''); setRestaurantQuery('') }}>Clear filters</button>
        </div>
      )}
      <div className="space-y-8">
        {visible.filter((place) => (place.id || place.name) !== (featured?.id || featured?.name)).map((place) => <RestaurantCard key={place.id || place.name} place={place} onOpen={openPlace} />)}
      </div>
    </main>
  )
}

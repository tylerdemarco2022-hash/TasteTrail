import { useEffect, useMemo, useState } from 'react'
import { Bookmark, Check, Info, X } from 'lucide-react'
import { API_BASE_URL } from '../config/api'
import { cleanMenuText, formatPublishedPrice, menuTitle } from '../services/menuPresentation'
import { isOfflineError } from '../services/feedState'
import { menuLoadState } from '../services/menuLoadState'
import { menuMatchState } from '../services/searchMatch'
import { cuisineLabel } from '../services/cuisineLabel'
import { testPhotoFor } from '../services/testPhoto'
import DishRatingSheet from './DishRatingSheet'
import { PlacePhoto } from './RestaurantCard'

const TABS = ['Menu', 'Photos']

export default function RestaurantPage({ post, onBack }) {
  const name = post?.restaurant || post?.name || 'Restaurant'
  const [menu, setMenu] = useState(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [tab, setTab] = useState('Menu')
  const [query, setQuery] = useState(post?.dish || '')
  const [openSections, setOpenSections] = useState({})
  const [ratingDish, setRatingDish] = useState(null)
  const [reviewsDish, setReviewsDish] = useState(null)
  const [dishPhotos, setDishPhotos] = useState([])
  const [photoDraft, setPhotoDraft] = useState('')
  const [photoNote, setPhotoNote] = useState('')
  const [menuPhotos, setMenuPhotos] = useState({})
  const [saveNote, setSaveNote] = useState('')
  const [expanded, setExpanded] = useState({})
  const [showSource, setShowSource] = useState(false)

  useEffect(() => {
    if (!reviewsDish) {
      setDishPhotos([])
      return undefined
    }
    let cancelled = false
    const token = localStorage.getItem('access_token')
    const params = new URLSearchParams({ restaurant: name, dish: reviewsDish })
    fetch(`${API_BASE_URL}/api/dish-photos?${params}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then((res) => res.ok ? res.json() : { photos: [] })
      .then((data) => { if (!cancelled) setDishPhotos(Array.isArray(data.photos) ? data.photos : []) })
      .catch(() => { if (!cancelled) setDishPhotos([]) })
    return () => { cancelled = true }
  }, [reviewsDish, name])

  async function photoAction(photo, kind) {
    if (!photo?.post || !photo.id) return
    const token = localStorage.getItem('access_token')
    const headers = { Authorization: `Bearer ${token || ''}`, 'Content-Type': 'application/json' }
    if (kind === 'like') {
      const res = await fetch(`${API_BASE_URL}/api/posts/${photo.id}/like`, { method: 'POST', headers })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.post) {
        setDishPhotos((current) => current.map((item) => item.id === photo.id ? { ...item, ...data.post, post: true } : item).sort((a, b) => (b.likeCount - a.likeCount) || String(b.createdAt || '').localeCompare(String(a.createdAt || ''))))
        window.dispatchEvent(new Event('tasteChanged'))
      }
      return
    }
    if (kind === 'save') {
      const res = await fetch(`${API_BASE_URL}/api/posts/${photo.id}/save`, { method: 'POST', headers })
      if (res.ok) {
        setDishPhotos((current) => current.map((item) => item.id === photo.id ? { ...item, saved: !item.saved } : item))
        window.dispatchEvent(new Event('tasteChanged'))
      }
      return
    }
    if (kind === 'comment' && photoDraft.trim()) {
      const res = await fetch(`${API_BASE_URL}/api/posts/${photo.id}/comments`, { method: 'POST', headers, body: JSON.stringify({ text: photoDraft }) })
      if (res.ok) {
        setPhotoDraft('')
        setPhotoNote('Comment posted')
      }
    }
  }

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setFailed(false)
      try {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('offline')
        const params = new URLSearchParams({ name })
        const locationId = post?.restaurant_id || post?.restaurantId || post?.id
        if (locationId) params.set('id', String(locationId))
        if (post?.website) params.set('website', post.website)
        if (post?.menuUrl) params.set('menuUrl', post.menuUrl)
        if (post?.address) params.set('address', post.address)
        if (post?.city) params.set('city', post.city)
        if (post?.neighborhood) params.set('neighborhood', post.neighborhood)
        if (post?.lat != null) params.set('lat', String(post.lat))
        if (post?.lon != null) params.set('lng', String(post.lon))
        const token = localStorage.getItem('access_token')
        const res = await fetch(`${API_BASE_URL}/api/restaurant-menu?${params}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        })
        const data = await res.json().catch(() => ({}))
        if (cancelled) return
        if (!res.ok) {
          setMenu({ sections: [], source: 'unavailable', website: post?.website || null })
        } else {
          setMenu(data)
          const first = {}
          ;(data.sections || []).forEach((section) => { first[section.name] = true })
          setOpenSections(first)
        }
      } catch (err) {
        if (!cancelled && isOfflineError(err, typeof navigator === 'undefined' ? true : navigator.onLine)) {
          setFailed(true)
          setMenu((current) => (current?.sections?.length ? current : null))
        } else if (!cancelled) {
          setMenu({ sections: [], source: 'unavailable', website: post?.website || null })
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [name, post?.website, post?.menuUrl, post?.lat, post?.lon, reloadKey])

  useEffect(() => {
    const dish = post?.dish
    if (!dish || !menu) return
    const node = document.querySelector(`[data-dish="${CSS.escape(dish)}"]`)
    node?.scrollIntoView({ block: 'center' })
  }, [menu, post?.dish])

  const sections = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (menu?.sections || []).map((section) => ({
      ...section,
      items: (section.items || []).filter((item) => !q || `${cleanMenuText(item.name)} ${cleanMenuText(item.description)}`.toLowerCase().includes(q))
    })).filter((section) => section.items.length)
  }, [menu, query])

  useEffect(() => {
    const names = sections.flatMap((section) => section.items.map((item) => item.name)).slice(0, 24)
    if (!names.length) return undefined
    let cancelled = false
    const token = localStorage.getItem('access_token')
    Promise.all(names.map(async (dish) => {
      const params = new URLSearchParams({ restaurant: name, dish })
      const res = await fetch(`${API_BASE_URL}/api/dish-photos?${params}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      const data = await res.json().catch(() => ({}))
      return [dish, data.top?.photo || '']
    })).then((rows) => { if (!cancelled) setMenuPhotos(Object.fromEntries(rows)) }).catch(() => {})
    return () => { cancelled = true }
  }, [sections, name])

  const website = menu?.website || menu?.sourceUrl || post?.website || null
  const photos = [
    ...(post?.image ? [{ src: post.image, label: name }] : []),
    ...((menu?.reviews || []).filter((review) => review.photo).map((review) => ({
      src: String(review.photo).startsWith('/') ? `${API_BASE_URL}${review.photo}` : review.photo,
      label: review.dish
    })))
  ]

  async function save(kind, itemName, status) {
    const token = localStorage.getItem('access_token')
    if (!token) {
      setSaveNote('Log in to save this.')
      return
    }
    const res = await fetch(`${API_BASE_URL}/api/saves`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ kind, name: itemName, restaurant: name, status })
    })
    const data = await res.json()
    setSaveNote(res.ok ? 'Saved' : (data.error || 'Could not save'))
  }

  return (
    <div className="min-h-screen bg-[var(--paper)] pb-[calc(7.5rem+env(safe-area-inset-bottom))] text-[var(--ink)]">
      <div className="relative h-52">
        <PlacePhoto src={post?.image} attribution={post?.photoAttribution} className="h-52" eager testPhoto={testPhotoFor(`${post?.cuisine || ''} ${name}`)} />
        <button type="button" onClick={onBack} className="btn btn-quiet absolute left-4 top-[max(0.75rem,env(safe-area-inset-top))]">Back</button>
      </div>
      <div className="mx-auto max-w-lg px-5 py-6">
        <h1 className="title">{name}</h1>
        {menu?.verified ? <p className="meta mt-1">Verified menu</p> : null}
        <p className="meta mt-2">
          {[cuisineLabel(post?.cuisine), post?.neighborhood, post?.distanceMiles != null ? `${Number(post.distanceMiles).toFixed(1)} mi` : null, post?.rating ? Number(post.rating).toFixed(1) : null].filter(Boolean).join(' · ')}
        </p>
        <div className="mt-4 flex gap-2">
          {website && <a className="btn btn-primary inline-flex items-center" href={website} target="_blank" rel="noreferrer">Website</a>}
          {post?.phone && <a className="btn btn-quiet inline-flex items-center" href={`tel:${post.phone}`}>Call</a>}
          <button type="button" onClick={() => save('restaurant', name, 'want')} className="btn btn-quiet">Save</button>
        </div>
        {saveNote && <p className="text-sm text-amber-800 mt-2">{saveNote}</p>}
      </div>
      <div className="sticky top-0 z-20 mx-auto flex max-w-lg border-b border-[var(--line)] bg-[var(--paper)]" role="tablist" aria-label="Restaurant">
        {TABS.map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={tab === item}
            onClick={() => setTab(item)}
            className={`min-h-11 flex-1 text-sm font-semibold ${tab === item ? 'border-b-2 border-[var(--brand)] text-[var(--brand)]' : 'text-[var(--mute)]'}`}
          >
            {item}
          </button>
        ))}
      </div>

      {tab === 'Menu' && (
        <section className="mx-auto max-w-lg space-y-6 px-5 py-6">
          <label className="sr-only" htmlFor="menu-search">Search this menu</label>
          <div className="relative">
            <input id="menu-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search" className={`field ${query ? 'pr-11' : ''}`} />
            {query && (
              <button type="button" aria-label="Clear search" onClick={() => setQuery('')} className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center text-[var(--mute)]">
                <X aria-hidden="true" className="h-5 w-5" />
              </button>
            )}
          </div>
          {menuLoadState({ loading, failed, sectionCount: menu?.sections?.length || 0 }) === 'loading' && <div className="skeleton h-24" />}
          {menuLoadState({ loading, failed, sectionCount: menu?.sections?.length || 0 }) === 'error' && (
            <div className="space-y-3">
              <p className="meta">Can’t load this menu. Check your connection.</p>
              <button type="button" className="btn btn-quiet" onClick={() => setReloadKey((value) => value + 1)}>Try again</button>
            </div>
          )}
          {menuLoadState({ loading, failed, sectionCount: menu?.sections?.length || 0 }) === 'stale' && (
            <button type="button" className="meta" onClick={() => setReloadKey((value) => value + 1)}>Can’t refresh. Try again.</button>
          )}
          {menuLoadState({ loading, failed, unavailable: menu?.source === 'unavailable', sectionCount: menu?.sections?.length || 0 }) === 'unavailable' && (
            <div className="space-y-3">
              <p className="meta">Menu not online.</p>
              {website && <a className="btn btn-primary inline-flex items-center" href={website} target="_blank" rel="noreferrer">Website</a>}
            </div>
          )}
          {menuMatchState({
            loadState: menuLoadState({ loading, failed, unavailable: menu?.source === 'unavailable', sectionCount: menu?.sections?.length || 0 }),
            query,
            matchCount: sections.reduce((count, section) => count + section.items.length, 0)
          }) === 'no-match' && (
            <div className="space-y-3">
              <p className="meta">No matching dishes.</p>
              <button type="button" className="btn btn-quiet" onClick={() => setQuery('')}>Clear search</button>
            </div>
          )}
          {(menu?.worthOrdering || []).length > 0 && !query && (
            <div className="space-y-2">
              {menu.worthOrdering.map((item) => (
                <p key={item.name} className="flex justify-between text-sm"><span>{menuTitle(item.name)}</span><span title="Weighted score. People who use the whole scale count more.">{Number(item.community.score).toFixed(1)} · {item.community.count}</span></p>
              ))}
            </div>
          )}
          {sections.length > 0 && (
            <div className="sticky top-11 z-10 -mx-4 flex gap-2 overflow-x-auto bg-[var(--paper)] px-4 py-2">
              {sections.map((section) => (
                <button
                  key={section.name}
                  type="button"
                  onClick={() => {
                    setOpenSections((current) => ({ ...current, [section.name]: true }))
                    document.getElementById(`menu-section-${section.name}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }}
                  className="chip shrink-0"
                >
                  {menuTitle(section.name)}
                </button>
              ))}
            </div>
          )}
          {sections.map((section) => {
            const open = query ? true : openSections[section.name]
            return (
              <div key={section.name} id={`menu-section-${section.name}`} className="scroll-mt-24">
                <button type="button" className="flex min-h-11 w-full items-baseline justify-between text-left text-lg font-semibold" aria-expanded={!!open} onClick={() => setOpenSections((current) => ({ ...current, [section.name]: !current[section.name] }))}>
                  <span>{menuTitle(section.name)}</span>
                  <span className="meta">{section.items.length}</span>
                </button>
                {open && section.items.map((item) => (
                  <div key={item.name} data-dish={item.name} className="py-4">
                    <div className="flex items-baseline justify-between gap-4">
                      <div className="flex min-w-0 gap-3">
                        <PlacePhoto src={menuPhotos[item.name] ? (String(menuPhotos[item.name]).startsWith('/') ? `${API_BASE_URL}${menuPhotos[item.name]}` : menuPhotos[item.name]) : ''} testPhoto={testPhotoFor(item.name)} className="h-14 w-14 shrink-0 rounded-xl" />
                        <div className="min-w-0">
                        <div className="font-semibold text-[var(--ink)]">{menuTitle(item.name)}</div>
                        {cleanMenuText(item.description) && (
                          <button type="button" className={`meta mt-1 text-left ${expanded[item.name] ? '' : 'line-clamp-1'}`} aria-expanded={!!expanded[item.name]} onClick={() => setExpanded((current) => ({ ...current, [item.name]: !current[item.name] }))}>
                            {cleanMenuText(item.description)}
                          </button>
                        )}
                        {Array.isArray(item.dietaryLabels) && item.dietaryLabels.length > 0 && (
                          <p className="meta mt-1">{item.dietaryLabels.map((tag) => tag.label).join(' · ')}</p>
                        )}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="font-semibold">{formatPublishedPrice(item.price) || ''}</div>
                        {item.community?.score != null && (
                          <button
                            type="button"
                            className="meta"
                            aria-label={`View reviews for ${menuTitle(item.name)}`}
                            title="Weighted score. People who use the whole scale count more."
                            onClick={() => setReviewsDish(item.name)}
                          >
                            {Number(item.community.score).toFixed(1)} · {item.community.count}
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="mt-3 flex items-center gap-2">
                      <button type="button" onClick={() => setRatingDish(item.name)} className="btn btn-primary">Rate</button>
                      <button type="button" aria-label="Want to try" onClick={() => save('dish', item.name, 'want')} className="flex h-11 w-11 items-center justify-center rounded-full"><Bookmark aria-hidden="true" className="h-5 w-5" /></button>
                      <button type="button" aria-label="Visited" onClick={() => save('dish', item.name, 'visited')} className="flex h-11 w-11 items-center justify-center rounded-full"><Check aria-hidden="true" className="h-5 w-5" /></button>
                    </div>
                  </div>
                ))}
              </div>
            )
          })}
          {(menu?.sourceUrl || menu?.fetchedAt) && (
            <div className="pt-6">
              <button type="button" aria-label="Menu source" aria-expanded={showSource} onClick={() => setShowSource((open) => !open)} className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--line)]">
                <Info aria-hidden="true" className="h-4 w-4" />
              </button>
              {showSource && (
                <p className="mt-2 text-xs text-[var(--mute)]">
                  {menu.fetchedAt ? String(menu.fetchedAt).slice(0, 10) : ''}
                  {menu.sourceUrl && <> · <a className="underline" href={menu.sourceUrl} target="_blank" rel="noreferrer">Source</a></>}
                </p>
              )}
            </div>
          )}
        </section>
      )}

      {tab === 'Photos' && (
        <section className="p-4">
          {photos.length === 0 ? (
            <div className="py-8 text-center">
              <p>No photos.</p>
              <button type="button" onClick={() => setTab('Menu')} className="btn btn-primary mt-3">Rate</button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {photos.map((photo) => <PlacePhoto key={photo.src} src={photo.src} alt={photo.label || ''} className="h-36 w-full rounded-xl" />)}
            </div>
          )}
        </section>
      )}

      {reviewsDish && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3">
          <div className="surface max-h-[80vh] w-full max-w-md overflow-y-auto p-5" role="dialog" aria-label={`Reviews for ${menuTitle(reviewsDish)}`}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold">{menuTitle(reviewsDish)}</h2>
              <button type="button" className="btn btn-quiet" onClick={() => setReviewsDish(null)}>Close</button>
            </div>
            <PlacePhoto
              src={dishPhotos[0]?.photo ? (String(dishPhotos[0].photo).startsWith('/') ? `${API_BASE_URL}${dishPhotos[0].photo}` : dishPhotos[0].photo) : ''}
              testPhoto={testPhotoFor(reviewsDish)}
              className="mb-3 h-40 w-full rounded-2xl"
            />
            {dishPhotos.filter((photo) => photo.post).map((photo) => (
              <div key={photo.id} className="mb-3">
                <PlacePhoto src={String(photo.photo).startsWith('/') ? `${API_BASE_URL}${photo.photo}` : photo.photo} className="h-28 w-full rounded-2xl" />
                <div className="mt-2 flex gap-2">
                  <button type="button" className="btn btn-quiet" aria-pressed={!!photo.liked} onClick={() => photoAction(photo, 'like')}>{photo.liked ? 'Unlike' : 'Like'} · {photo.likeCount || 0}</button>
                  <button type="button" className="btn btn-quiet" aria-pressed={!!photo.saved} onClick={() => photoAction(photo, 'save')}>{photo.saved ? 'Unsave' : 'Save'}</button>
                </div>
                <form className="mt-2 flex gap-2" onSubmit={(event) => { event.preventDefault(); photoAction(photo, 'comment') }}>
                  <input value={photoDraft} onChange={(event) => setPhotoDraft(event.target.value)} placeholder="Comment" className="field" aria-label="Comment" />
                  <button type="submit" className="btn btn-primary">Send</button>
                </form>
                {photoNote && <p className="meta mt-1">{photoNote}</p>}
              </div>
            ))}
            {(menu?.reviews || []).filter((review) => review.dish === reviewsDish).length === 0 ? (
              <div className="space-y-3">
                <p className="meta">No reviews yet.</p>
                <button type="button" className="btn btn-primary" onClick={() => { setRatingDish(reviewsDish); setReviewsDish(null) }}>Rate</button>
              </div>
            ) : (menu.reviews || []).filter((review) => review.dish === reviewsDish).map((review) => (
              <article key={review.id} className="py-3">
                <p className="font-semibold">{Number(review.rating).toFixed(1)}</p>
                <p className="meta">{review.user?.name || review.user?.username || 'Diner'}</p>
                {review.note && <p className="mt-1 text-sm">{review.note}</p>}
                {review.photo && <img src={String(review.photo).startsWith('/') ? `${API_BASE_URL}${review.photo}` : review.photo} alt="" className="mt-2 h-28 w-full rounded-2xl object-cover" />}
              </article>
            ))}
          </div>
        </div>
      )}

      {ratingDish && (
        <DishRatingSheet
          dish={ratingDish}
          restaurant={name}
          area={post?.neighborhood || ''}
          onClose={() => setRatingDish(null)}
          onSaved={() => setRatingDish(null)}
        />
      )}
    </div>
  )
}

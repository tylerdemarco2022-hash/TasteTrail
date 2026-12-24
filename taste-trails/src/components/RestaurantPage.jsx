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

const TABS = ['Overview', 'Menu', 'Photos', 'Reviews']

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
  const [saveNote, setSaveNote] = useState('')
  const [expanded, setExpanded] = useState({})
  const [showSource, setShowSource] = useState(false)

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setFailed(false)
      try {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('offline')
        const params = new URLSearchParams({ name })
        if (post?.website) params.set('website', post.website)
        if (post?.menuUrl) params.set('menuUrl', post.menuUrl)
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
      items: (section.items || []).filter((item) => !q || `${item.name} ${item.description || ''}`.toLowerCase().includes(q))
    })).filter((section) => section.items.length)
  }, [menu, query])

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

      {tab === 'Overview' && (
        <section className="mx-auto max-w-lg space-y-3 p-4">
          <div className="py-2">
            <p className="text-sm">{post?.address || post?.location || 'Address not listed'}</p>
            {post?.hours && <p className="mt-2 text-sm">{post.hours}</p>}
          </div>
        </section>
      )}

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
                      <div className="shrink-0 text-right">
                        <div className="font-semibold">{formatPublishedPrice(item.price) || ''}</div>
                        <div className="meta" title={item.community?.score != null ? 'Weighted score. People who use the whole scale count more.' : undefined}>{item.community?.score != null ? `${Number(item.community.score).toFixed(1)} · ${item.community.count}` : ''}</div>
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

      {tab === 'Reviews' && (
        <section className="p-4 space-y-2">
          {(menu?.reviews || []).length === 0 ? (
            <div className="py-8 text-center">
              <p>No ratings.</p>
              <button type="button" onClick={() => setTab('Menu')} className="btn btn-primary mt-3">Rate</button>
            </div>
          ) : menu.reviews.map((review) => (
            <article key={review.id} className="py-3">
              <p className="font-semibold">{review.dish} · {Number(review.rating).toFixed(1)}</p>
              <p className="meta">{review.user?.name}</p>
              {review.note && <p className="text-sm mt-1">{review.note}</p>}
            </article>
          ))}
        </section>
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

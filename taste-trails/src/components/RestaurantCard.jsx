import { useEffect, useState } from 'react'
import { cuisineLabel } from '../services/cuisineLabel'
import { menuTitle } from '../services/menuPresentation'
import { testPhotoFor } from '../services/testPhoto'
import { usableRestaurantPhoto } from '../services/restaurantPhotos'

export function PlacePhoto({ src, attribution, className = '', alt = '', eager = false, testPhoto = '' }) {
  const [failed, setFailed] = useState(false)
  const [testFailed, setTestFailed] = useState(false)
  const photo = usableRestaurantPhoto(src)
  useEffect(() => { setFailed(false); setTestFailed(false) }, [photo, testPhoto])
  const showReal = Boolean(photo) && !failed
  const showTest = !showReal && Boolean(testPhoto) && !testFailed
  return (
    <div className={`relative overflow-hidden ${className} ${showReal || showTest ? '' : 'plate'}`} data-photo={showReal ? 'image' : showTest ? 'test' : 'fallback'}>
      {showReal ? <img src={photo} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" className="h-full w-full object-cover" onError={() => setFailed(true)} /> : null}
      {showTest ? <img src={testPhoto} alt="" loading={eager ? 'eager' : 'lazy'} decoding="async" className="h-full w-full object-cover" onError={() => setTestFailed(true)} /> : null}
      {showTest ? <span className="absolute bottom-2 left-2 rounded-full bg-black/70 px-2 py-1 text-[10px] font-semibold tracking-wide text-white">TEST PHOTO</span> : null}
      {showReal && attribution ? <p className="sr-only">{attribution}</p> : null}
    </div>
  )
}

export default function RestaurantCard({ place, onOpen }) {
  const distance = place.distanceMiles != null ? `${Number(place.distanceMiles).toFixed(1)} mi` : null
  const meta = [cuisineLabel(place.cuisine), distance].filter(Boolean).join(' · ')
  const rating = Number(place.communityScore ?? place.rating)
  const hasRating = Number.isFinite(rating) && rating > 0
  return (
    <article className="surface overflow-hidden">
      <button
        type="button"
        onClick={() => onOpen?.(place)}
        className="block w-full text-left"
        aria-label={`${place.name}${meta ? `, ${meta}` : ''}${hasRating ? `, ${rating.toFixed(1)}` : ', no rating'}${place.menuStatus === 'unavailable' ? ', menu not available online' : ''}`}
      >
        <PlacePhoto src={place.image} attribution={place.photoAttribution} className="aspect-[3/2] w-full" testPhoto={testPhotoFor(`${place.cuisine || ''} ${place.name || ''}`)} />
        <div className="flex items-baseline justify-between gap-4 px-4 py-4">
          <span className="min-w-0">
            <span className="block truncate text-lg font-semibold text-[var(--ink)]">{place.name}</span>
            {meta && <span className="mt-1 block truncate text-sm text-[var(--mute)]">{meta}</span>}
          </span>
          {hasRating && <span className="shrink-0 text-base font-semibold">{rating.toFixed(1)}</span>}
        </div>
      </button>
    </article>
  )
}

export function DishResult({ dish, onOpen }) {
  const score = dish.community?.score
  return (
    <button type="button" onClick={() => onOpen?.(dish)} className="flex min-h-16 w-full items-center justify-between gap-4 py-3 text-left">
      <span className="min-w-0">
        <span className="block truncate font-semibold">{menuTitle(dish.name)}</span>
        <span className="block truncate text-sm text-[var(--mute)]">{dish.restaurant?.name || dish.restaurant}</span>
      </span>
      <span className="shrink-0 text-right">
        {score != null ? (
          <span className="text-lg font-semibold" aria-label={`${Number(score).toFixed(1)} from ${dish.community.count} ratings`}>{Number(score).toFixed(1)}</span>
        ) : (
          <span className="sr-only">No rating</span>
        )}
      </span>
    </button>
  )
}

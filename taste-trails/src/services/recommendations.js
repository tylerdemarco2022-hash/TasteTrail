import { cravingKey, dishMatchesCraving, isDrinkItem } from './cravingMatch.js'
import { cleanMenuText, menuTitle } from './menuPresentation.js'
import { isRealFoodDish } from './menuQuality.js'
import { buildTasteProfile, categoryForDish, shuffle } from './tasteProfile.js'

export const SPONSORED_SLOT = {
  kind: 'sponsored',
  badge: 'Sponsored',
  label: 'Sponsored · Featured Partner',
  title: 'Featured Partner',
  detail: 'Sample partner placement'
}

function fold(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function dishKey(restaurant, dish) {
  return `${fold(restaurant)}|${fold(cleanMenuText(dish))}`
}

function milesBetween(lat1, lng1, lat2, lng2) {
  const toRad = (value) => (value * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return 3958.8 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

const DRINK_CATEGORY = /\b(wine|wines|beer|beers|cocktail|cocktails|spirits|scotch|cognac|port|sake|tea|coffee|beverage|beverages|bordeaux|champagne|prosecco|bubbles|rose|drafts?|bottles and cans|zero proof|sparkling|red wine|white wine|vodka|gin|rum|whiskey|whisky|tequila|liqueur|liquor)\b/i

function isDrinkRecommendation(item) {
  if (isDrinkItem(item)) return true
  const category = String(item?.category || '').trim()
  if (/^(red|white|rose|rosé)$/i.test(category)) return true
  if (DRINK_CATEGORY.test(category)) return true
  if (/^\d{4}\b/.test(String(item?.name || ''))) return true
  if (/\b(spritz|martini|negroni|margarita|mojito|old fashioned|manhattan)\b/i.test(String(item?.name || ''))) return true
  return false
}

function catalogDish(item) {
  const name = menuTitle(cleanMenuText(item?.name || item?.dish_name || ''))
  const restaurant = menuTitle(item?.restaurant || item?.restaurant_name || '')
  const category = cleanMenuText(item?.category || '')
  if (!name || !restaurant || !isRealFoodDish({ name, category }) || isDrinkRecommendation({ name, category })) return null
  return {
    name,
    restaurant,
    category,
    cuisine: item.cuisine || '',
    price: item.price ?? null,
    address: item.address || null,
    city: item.city || null,
    neighborhood: item.neighborhood || null,
    latitude: item.latitude ?? null,
    longitude: item.longitude ?? null,
    restaurantId: item.restaurantId || null
  }
}

function tasteFrom({ catalog, ratings, saves }) {
  const byKey = new Map(catalog.map((item) => [dishKey(item.restaurant, item.name), item]))
  const byRestaurant = new Map()
  for (const item of catalog) {
    const key = fold(item.restaurant)
    if (!byRestaurant.has(key)) byRestaurant.set(key, [])
    byRestaurant.get(key).push(item)
  }
  const seen = new Set()
  const restaurants = new Set()
  const categories = new Set()
  const cuisines = new Set()
  const cravings = new Set()

  function rememberDish(restaurant, dish) {
    const key = dishKey(restaurant, dish)
    seen.add(key)
    restaurants.add(fold(restaurant))
    const match = byKey.get(key)
    if (match?.category) categories.add(fold(match.category))
    if (match?.cuisine) cuisines.add(fold(match.cuisine))
    const craving = cravingKey(dish) || cravingKey(match?.category)
    if (craving) cravings.add(craving)
    const hay = fold(`${dish} ${match?.category || ''} ${match?.cuisine || ''}`)
    for (const token of ['burger', 'pasta', 'sushi', 'taco', 'steak', 'seafood', 'chicken', 'salad', 'pizza', 'dessert']) {
      if (hay.includes(token) || (token === 'taco' && hay.includes('tacos'))) cravings.add(token === 'taco' ? 'taco' : token)
    }
  }

  for (const rating of Array.isArray(ratings) ? ratings : []) {
    const restaurant = rating.restaurant_name || rating.restaurant
    const dish = rating.dish_name || rating.dish
    if (restaurant && dish) rememberDish(restaurant, dish)
  }
  for (const save of Array.isArray(saves) ? saves : []) {
    if (save.kind === 'restaurant' && save.name) {
      restaurants.add(fold(save.name))
      const items = byRestaurant.get(fold(save.name)) || []
      if (items[0]?.cuisine) cuisines.add(fold(items[0].cuisine))
    } else if (save.restaurant && (save.name || save.dish)) {
      rememberDish(save.restaurant, save.name || save.dish)
    }
  }

  return {
    seen,
    restaurants,
    categories,
    cuisines,
    cravings,
    hasTaste: restaurants.size + categories.size + cuisines.size + cravings.size > 0
  }
}

function tasteScore(item, taste) {
  let score = 0
  if (taste.categories.has(fold(item.category))) score += 4
  if (taste.cuisines.has(fold(item.cuisine))) score += 3
  if (taste.restaurants.has(fold(item.restaurant))) score += 2
  for (const craving of taste.cravings) {
    const hay = fold(`${item.name} ${item.category}`)
    if (hay.includes(craving) || dishMatchesCraving(item, craving)) score += 3
  }
  return score
}

function scoreMap(scores) {
  const map = new Map()
  for (const row of Array.isArray(scores) ? scores : []) {
    if (row?.score == null || !row.dish) continue
    map.set(dishKey(row.restaurant, row.dish), Number(row.score))
  }
  return map
}

function present(item) {
  return {
    name: item.name,
    restaurant: item.restaurant,
    category: item.category || null,
    cuisine: item.cuisine || null,
    price: item.price ?? null,
    score: item.score,
    address: item.address,
    city: item.city,
    neighborhood: item.neighborhood,
    latitude: item.latitude,
    longitude: item.longitude,
    restaurantId: item.restaurantId || null
  }
}

function takeDiverse(items, limit, usedRestaurants, picked) {
  const groups = new Map()
  for (const item of items) {
    const key = categoryForDish(item) || fold(item.cuisine) || 'other'
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(item)
  }
  const keys = [...groups.keys()]
  let added = true
  while (picked.length < limit && added) {
    added = false
    for (const key of keys) {
      if (picked.length >= limit) break
      const group = groups.get(key) || []
      while (group.length) {
        const item = group.shift()
        if (usedRestaurants.has(fold(item.restaurant))) continue
        if (picked.some((row) => dishKey(row.restaurant, row.name) === dishKey(item.restaurant, item.name))) continue
        usedRestaurants.add(fold(item.restaurant))
        picked.push(present(item))
        added = true
        break
      }
    }
  }
}

export function recommendForYou({
  catalog = [],
  ratings = [],
  saves = [],
  likes = [],
  scores = [],
  lat = null,
  lng = null,
  radiusMiles = 10,
  limit = 6,
  seed = 1
} = {}) {
  const dishes = (Array.isArray(catalog) ? catalog : []).map(catalogDish).filter((item) => item && !/^\(na\)\b/i.test(item.name))
  const taste = tasteFrom({ catalog: dishes, ratings, saves })
  const profile = buildTasteProfile({ likes, saves, ratings })
  const scoresByDish = scoreMap(scores)
  const originLat = Number(lat)
  const originLng = Number(lng)
  const hasOrigin = Number.isFinite(originLat) && Number.isFinite(originLng)

  const ranked = dishes
    .filter((item) => !taste.seen.has(dishKey(item.restaurant, item.name)))
    .map((item) => {
      const distance = hasOrigin && item.latitude != null && item.longitude != null
        ? milesBetween(originLat, originLng, Number(item.latitude), Number(item.longitude))
        : null
      const category = categoryForDish(item)
      return {
        ...item,
        categoryKey: category,
        score: scoresByDish.has(dishKey(item.restaurant, item.name)) ? scoresByDish.get(dishKey(item.restaurant, item.name)) : null,
        taste: profile.top.includes(category) ? (profile.weights[category] || 0) : 0,
        distanceMiles: distance,
        nearby: distance == null || distance <= radiusMiles
      }
    })
    .filter((item) => item.nearby)

  const shuffled = shuffle(ranked, seed)
  const matching = shuffled.filter((item) => item.taste > 0).sort((a, b) => b.taste - a.taste)
  const picked = []
  const usedRestaurants = new Set()
  const matchTarget = profile.strength === 'cold' ? 0 : Math.max(1, Math.round(limit * profile.matchShare))
  for (const item of matching) {
    if (picked.length >= matchTarget) break
    if (usedRestaurants.has(fold(item.restaurant))) continue
    usedRestaurants.add(fold(item.restaurant))
    picked.push(present(item))
  }
  takeDiverse(shuffled.filter((item) => !picked.some((row) => dishKey(row.restaurant, row.name) === dishKey(item.restaurant, item.name))), limit, usedRestaurants, picked)

  return {
    items: picked,
    sponsored: SPONSORED_SLOT,
    taste: { strength: profile.strength, signals: profile.signals, top: profile.top }
  }
}

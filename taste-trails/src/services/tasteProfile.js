import { dishMatchesCraving } from './cravingMatch.js'
import { cleanMenuText } from './menuPresentation.js'

export const TASTE_CATEGORIES = [
  { key: 'sushi', label: 'Sushi' },
  { key: 'burger', label: 'Burgers' },
  { key: 'pasta', label: 'Pasta' },
  { key: 'taco', label: 'Tacos' },
  { key: 'steak', label: 'Steak' },
  { key: 'seafood', label: 'Seafood' },
  { key: 'chicken', label: 'Chicken' },
  { key: 'salad', label: 'Salads' },
  { key: 'pizza', label: 'Pizza' },
  { key: 'dessert', label: 'Desserts' }
]

export function categoryForDish(item) {
  const dish = {
    name: cleanMenuText(item?.dish || item?.dish_name || item?.name || ''),
    category: cleanMenuText(item?.category || ''),
    restaurant: item?.restaurant || item?.restaurant_name || '',
    cuisine: item?.cuisine || ''
  }
  if (!dish.name && !dish.category) return ''
  const hit = TASTE_CATEGORIES.find((category) => dishMatchesCraving(dish, category.key))
  return hit?.key || ''
}

function addSignal(weights, item, amount) {
  const key = categoryForDish(item)
  if (!key || !(amount > 0)) return 0
  weights[key] = (weights[key] || 0) + amount
  return 1
}

export function buildTasteProfile({ likes = [], saves = [], ratings = [] } = {}) {
  const weights = {}
  let signals = 0
  for (const like of Array.isArray(likes) ? likes : []) signals += addSignal(weights, like, 2)
  for (const save of Array.isArray(saves) ? saves : []) {
    if (save?.kind === 'post') continue
    signals += addSignal(weights, { dish: save.name || save.dish, restaurant: save.restaurant, category: save.category }, 1.5)
  }
  for (const rating of Array.isArray(ratings) ? ratings : []) {
    const value = Number(rating.rating)
    if (!Number.isFinite(value) || value < 7) continue
    signals += addSignal(weights, rating, 1.5)
  }
  const ranked = TASTE_CATEGORIES
    .map((category) => ({ ...category, weight: weights[category.key] || 0 }))
    .filter((category) => category.weight > 0)
    .sort((a, b) => b.weight - a.weight || a.label.localeCompare(b.label))
  let strength = 'cold'
  let matchShare = 0
  if (signals >= 6) {
    strength = 'strong'
    matchShare = 0.8
  } else if (signals >= 3) {
    strength = 'medium'
    matchShare = 0.58
  } else if (signals >= 1) {
    strength = 'light'
    matchShare = 0.34
  }
  return {
    signals,
    strength,
    matchShare,
    weights,
    top: ranked.map((category) => category.key)
  }
}

export function mulberry32(seed) {
  let value = Number(seed) || 1
  return function random() {
    value |= 0
    value = value + 0x6D2B79F5 | 0
    let t = Math.imul(value ^ value >>> 15, 1 | value)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
  }
}

export function shuffle(list, seed) {
  const random = mulberry32(seed)
  const next = [...list]
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1))
    ;[next[i], next[j]] = [next[j], next[i]]
  }
  return next
}

export function rankFeedPosts(posts, profile, seed) {
  const list = Array.isArray(posts) ? [...posts] : []
  if (!profile || profile.strength === 'cold') return shuffle(list, seed)
  const matching = []
  const rest = []
  for (const post of list) {
    const key = categoryForDish(post)
    if (key && profile.top.includes(key)) matching.push(post)
    else rest.push(post)
  }
  const matchCount = Math.min(matching.length, Math.round(list.length * profile.matchShare))
  return [...matching.slice(0, matchCount), ...shuffle([...matching.slice(matchCount), ...rest], seed)]
}

export function orderCravings(cravings, profile, seed) {
  const list = Array.isArray(cravings) ? [...cravings] : []
  if (!profile || profile.strength === 'cold') return shuffle(list, seed)
  return list.sort((a, b) => (profile.weights?.[b.q] || 0) - (profile.weights?.[a.q] || 0))
}

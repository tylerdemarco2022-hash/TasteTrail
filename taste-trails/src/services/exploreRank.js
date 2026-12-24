import { cleanMenuText, menuTitle } from './menuPresentation.js'
import { cravingKey, cravingTitle } from './cravingMatch.js'

function keyFor(restaurant, dish) {
  return `${String(restaurant || '').trim().toLowerCase()}|${String(dish || '').trim().toLowerCase()}`
}

function sortName(name) {
  return menuTitle(cleanMenuText(name)).toLowerCase()
}

function nameHitsCraving(dish, query) {
  const key = cravingKey(query)
  if (!key) return 0
  const text = `${dish.name || ''} ${dish.category || ''}`.toLowerCase()
  if (text.includes(key)) return 1
  if (key === 'pasta' && /\b(spaghetti|ravioli|lasagna|lasagne|linguine|penne|fettuccine|gnocchi|carbonara)\b/.test(text)) return 1
  if (key === 'sushi' && /\b(sashimi|nigiri|maki|roll)\b/.test(text)) return 1
  if (key === 'taco' && /\btacos?\b/.test(text)) return 1
  return 0
}

export function rankExploreDishes(dishes, scores, query = '') {
  const byKey = new Map()
  for (const row of Array.isArray(scores) ? scores : []) {
    if (row?.score == null || !row.dish) continue
    byKey.set(keyFor(row.restaurant, row.dish), row)
  }
  return (Array.isArray(dishes) ? dishes : [])
    .filter((dish) => dish?.name || dish?.dish_name)
    .map((dish) => {
      const name = dish.dish_name || dish.name
      const restaurant = dish.restaurant_name || dish.restaurant?.name || dish.restaurant || ''
      const scored = byKey.get(keyFor(restaurant, name)) || byKey.get(keyFor(restaurant, cleanMenuText(name)))
      return {
        name,
        restaurant,
        cuisine: dish.cuisine || '',
        category: dish.category || '',
        price: dish.price ?? null,
        score: scored?.score ?? null,
        count: scored?.count ?? 0
      }
    })
    .sort((a, b) => {
      const aRated = a.score != null
      const bRated = b.score != null
      if (aRated !== bRated) return aRated ? -1 : 1
      if (aRated && bRated && b.score !== a.score) return b.score - a.score
      if (aRated && bRated && b.count !== a.count) return b.count - a.count
      const hit = nameHitsCraving(b, query) - nameHitsCraving(a, query)
      if (hit) return hit
      return sortName(a.name).localeCompare(sortName(b.name))
    })
}

export function topChoicesTitle(query, label) {
  return cravingTitle(query, label)
}

export const CRAVINGS = [
  { label: 'Burgers', q: 'burger' },
  { label: 'Pasta', q: 'pasta' },
  { label: 'Sushi', q: 'sushi' },
  { label: 'Tacos', q: 'taco' },
  { label: 'Steak', q: 'steak' },
  { label: 'Seafood', q: 'seafood' },
  { label: 'Chicken', q: 'chicken' },
  { label: 'Salads', q: 'salad' },
  { label: 'Pizza', q: 'pizza' },
  { label: 'Desserts', q: 'dessert' }
]

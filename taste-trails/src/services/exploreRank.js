import { cleanMenuText, menuTitle } from './menuPresentation.js'
import { isRealFoodDish } from './menuQuality.js'
import { cravingKey, cravingTitle, dishMatchesCraving, isDrinkItem } from './cravingMatch.js'

function keyFor(restaurant, dish) {
  return `${String(restaurant || '').trim().toLowerCase()}|${String(dish || '').trim().toLowerCase()}`
}

function sortName(name) {
  return menuTitle(cleanMenuText(name)).toLowerCase()
}

function nameHitsCraving(dish, query) {
  return dishMatchesCraving(dish, query) ? 1 : 0
}

export function rankExploreDishes(dishes, scores, query = '') {
  const byKey = new Map()
  for (const row of Array.isArray(scores) ? scores : []) {
    if (row?.score == null || !row.dish) continue
    byKey.set(keyFor(row.restaurant, row.dish), row)
    byKey.set(keyFor(row.restaurant, cleanMenuText(row.dish)), row)
  }
  const craving = cravingKey(query)
  return (Array.isArray(dishes) ? dishes : [])
    .filter((dish) => dish?.name || dish?.dish_name)
    .map((dish) => {
      const name = menuTitle(dish.dish_name || dish.name)
      const restaurant = menuTitle(dish.restaurant_name || dish.restaurant?.name || dish.restaurant || '')
      const category = cleanMenuText(dish.category || '')
      const scored = byKey.get(keyFor(restaurant, name)) || byKey.get(keyFor(dish.restaurant_name || dish.restaurant?.name || dish.restaurant || '', dish.dish_name || dish.name))
      return {
        name,
        restaurant,
        restaurantId: dish.restaurant_id || dish.restaurantId || dish.restaurant?.id || null,
        address: dish.address || dish.restaurant?.address || null,
        latitude: dish.latitude ?? dish.restaurant?.latitude ?? null,
        longitude: dish.longitude ?? dish.restaurant?.longitude ?? null,
        cuisine: dish.cuisine || '',
        category,
        price: dish.price ?? null,
        score: scored?.score ?? null,
        count: scored?.count ?? 0
      }
    })
    .filter((dish) => isRealFoodDish(dish) && !(craving && (isDrinkItem(dish) || !dishMatchesCraving(dish, query))))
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

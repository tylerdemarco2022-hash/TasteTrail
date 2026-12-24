function keyFor(restaurant, dish) {
  return `${String(restaurant || '').trim().toLowerCase()}|${String(dish || '').trim().toLowerCase()}`
}

export function rankExploreDishes(dishes, scores) {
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
      const scored = byKey.get(keyFor(restaurant, name))
      return {
        name,
        restaurant,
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
      return a.name.localeCompare(b.name)
    })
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

const CRAVING_PLACES = {
  burger: ['burger', 'burgers', 'american'],
  pasta: ['pasta', 'italian'],
  sushi: ['sushi', 'japanese'],
  taco: ['taco', 'tacos', 'mexican', 'taqueria'],
  steak: ['steak', 'steakhouse', 'steak house'],
  seafood: ['seafood', 'oyster', 'fish'],
  chicken: ['chicken'],
  salad: ['salad', 'salads'],
  pizza: ['pizza', 'pizzeria', 'italian'],
  dessert: ['dessert', 'desserts', 'bakery', 'ice cream', 'gelato']
}

const DRINK = /\b(wine|wines|beer|beers|cocktail|cocktails|spirits|sake|prosecco|champagne|malbec|cabernet|chardonnay|pinot|merlot|riesling|sauvignon|coffee|espresso|americano|latte|cappuccino|tea|soda|juice)\b/i

function fold(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function cravingKey(query) {
  const key = fold(query)
  if (CRAVING_PLACES[key]) return key
  const singular = key.endsWith('s') ? key.slice(0, -1) : key
  return CRAVING_PLACES[singular] ? singular : ''
}

export function isDrinkItem(item) {
  return DRINK.test(`${item?.category || ''} ${item?.name || item?.dish_name || ''}`)
}

export function placeMatchesCraving(item, query) {
  const key = cravingKey(query)
  if (!key || isDrinkItem(item)) return false
  const haystack = fold(`${item?.restaurant || item?.restaurant_name || ''} ${item?.cuisine || ''}`)
  if (!haystack) return false
  return CRAVING_PLACES[key].some((token) => haystack.split(' ').includes(token) || haystack.includes(token))
}

export function cravingTitle(query, label) {
  const name = String(label || '').trim()
  if (name) return `Top ${name} choices`
  const key = cravingKey(query)
  if (!key) return 'Top choices'
  return `Top ${key.charAt(0).toUpperCase()}${key.slice(1)} choices`
}

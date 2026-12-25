import { cleanMenuText, isMenuHeading, isPresentableDish } from './menuPresentation.js'

const CRAVING_PLACES = {
  burger: ['burger', 'burgers'],
  pasta: ['pasta', 'italian'],
  sushi: ['sushi', 'japanese'],
  taco: ['taco', 'tacos', 'mexican', 'taqueria'],
  steak: ['steak', 'steakhouse'],
  seafood: ['seafood'],
  chicken: ['chicken'],
  salad: ['salad', 'salads'],
  pizza: ['pizza', 'pizzeria'],
  dessert: ['dessert', 'desserts', 'bakery']
}

const DISH_PATTERNS = {
  burger: /\b(burgers?|cheeseburgers?)\b/,
  pasta: /\b(pasta|ziti|spaghetti|fettuccine|fettucine|penne|rigatoni|ravioli|lasagna|lasagne|linguine|gnocchi|carbonara|bolognese|alfredo|manicotti|tortellini|cavatappi|pappardelle|tagliatelle|mac(?:aroni)?(?:\s*(?:and|n)\s*|\s*&\s*)cheese)\b/,
  sushi: /\b(sushi|sashimi|nigiri|poke|chirashi)\b/,
  taco: /\b(tacos?)\b/,
  steak: /\b(steaks?|ribeye|rib eye|filet|sirloin|wagyu)\b/,
  seafood: /\b(seafood|salmon|shrimp|prawn|fish|tuna|crab|lobster|oyster|scallop|calamari|cod|halibut|mussel|clam)\b/,
  chicken: /\b(chicken)\b/,
  salad: /\b(salads?)\b/,
  pizza: /\b(pizzas?)\b/,
  dessert: /\b(desserts?|cakes?|brownies?|ice cream|gelato|cheesecake|pies?|cobbler|tiramisu|cookie|cookies)\b/
}

const DRINK = /\b(wine|wines|beer|beers|cocktail|cocktails|spirits|sake|prosecco|champagne|malbec|cabernet|chardonnay|pinot|merlot|riesling|sauvignon|coffee|espresso|americano|latte|cappuccino|tea|soda|juice|vodka|gin|rum|whiskey|whisky|bourbon|scotch|tequila|spritz|martini|cask strength)\b/i
const DRINK_CATEGORY = /\b(wine|wines|beer|beers|cocktail|cocktails|spirits|sake|beverage|beverages|drink|drinks|vodka|scotch|bourbon|coffee|tea)\b/i

function fold(value) {
  return cleanMenuText(value)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function cravingKey(query) {
  const key = fold(query)
  if (CRAVING_PLACES[key] || DISH_PATTERNS[key]) return key
  const singular = key.endsWith('s') ? key.slice(0, -1) : key
  return (CRAVING_PLACES[singular] || DISH_PATTERNS[singular]) ? singular : ''
}

export function isDrinkItem(item) {
  const name = cleanMenuText(item?.name || item?.dish_name || '')
  const category = cleanMenuText(item?.category || '')
  if (DRINK.test(`${category} ${name}`)) return true
  if (DRINK_CATEGORY.test(category)) return true
  if (/^(red|white|rose)$/i.test(category)) return true
  if (/^\d{4}\b/.test(name)) return true
  return false
}

function sushiSpot(item) {
  const hay = fold(`${item?.restaurant || item?.restaurant_name || ''} ${item?.cuisine || ''}`)
  return /\b(sushi|japanese)\b/.test(hay)
}

export function dishMatchesCraving(item, query) {
  const key = cravingKey(query)
  if (!key || !isPresentableDish(item) || isDrinkItem(item)) return false
  const text = fold(`${item?.name || item?.dish_name || ''} ${item?.category || ''}`)
  if (!text) return false
  if (DISH_PATTERNS[key]?.test(text)) return true
  if (key === 'sushi' && sushiSpot(item) && /\b(bento|maki|rolls?)\b/.test(text)) return true
  if (key === 'sushi' && /\brolls?\b/.test(text) && /\b(sushi|sashimi|nigiri|maki|tuna|salmon|eel|avocado|cucumber|spicy)\b/.test(text)) return true
  return false
}

export function placeMatchesCraving(item, query) {
  return dishMatchesCraving(item, query)
}

export function cravingTitle(query, label) {
  const name = String(label || '').trim()
  if (name) return `Top ${name} choices`
  const key = cravingKey(query)
  if (!key) return 'Top choices'
  return `Top ${key.charAt(0).toUpperCase()}${key.slice(1)} choices`
}

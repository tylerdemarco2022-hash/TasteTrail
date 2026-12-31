export const STANDARD_CATEGORIES = [
  'Appetizers',
  'Soups & Salads',
  'Sandwiches & Burgers',
  'Pizza & Pasta',
  'Seafood',
  'Steaks',
  'Sides',
  'Desserts',
  'Kids',
  'Brunch',
  'Drinks',
  'Entrées'
]

const DRINK_NAME = /\b(cocktail|mocktail|martini|spritz|negroni|margarita|sangria|mimosa|old fashioned|manhattan|whiskey|whisky|bourbon|vodka|gin|rum|tequila|mezcal|sake|cider|latte|espresso|cappuccino|lemonade|soda|ipa|lager|stout|pilsner|cabernet|pinot|chardonnay|prosecco|champagne|ros[eé]|aperol|beer|wine|cocktail)\b/i
const NOT_A_DRINK = /\b(wine sauce|red wine|white wine|beer batter|beer cheese|wine reduction)\b/i
const DESSERT = /\b(dessert|cake|pie|ice cream|gelato|tiramisu|cheesecake|brownie|cookie|pudding|sorbet|mousse|brulee|brûlée|panna cotta|affogato|donut|doughnut|cannoli|tart|cobbler|sundae|beignet|churro|flan|baklava|macaron|pudding)\b/i
const KIDS = /\b(kid|kids|child|children|kiddie)\b/i
const BRUNCH = /\b(brunch|benedict|omelette|omelet|pancake|waffle|french toast|huevos|frittata|shakshuka)\b/i
const SOUP_SALAD = /\b(soup|bisque|chowder|gazpacho|salad|caesar|wedge)\b/i
const SANDWICH = /\b(sandwich|burger|cheeseburger|panini|melt|po['’]? ?boy|poboy|banh mi|hoagie|grilled cheese|club sandwich|wrap)\b/i
const PASTA = /\b(pizza|pasta|spaghetti|fettuccine|linguine|ravioli|lasagna|lasagne|gnocchi|risotto|penne|rigatoni|bucatini|carbonara|bolognese|macaroni|noodle|ramen|pho|udon|pad thai|orzo)\b/i
const STEAK = /\b(ribeye|rib eye|ny strip|new york strip|sirloin|porterhouse|tomahawk|prime rib|filet mignon|fillet mignon|strip steak|hanger steak|skirt steak|flank steak)\b/i
const SEAFOOD = /\b(salmon|tuna|ahi|shrimp|prawn|crab|lobster|oyster|mussel|clam|scallop|branzino|halibut|cod|trout|sea bass|seabass|crudo|ceviche|calamari|octopus|swordfish|snapper|fish|seafood|paella|crudo)\b/i
const SIDE = /\b(fries|side of|mashed|potato|potatoes|asparagus|broccoli|brussels|brussel|spinach|carrot|carrots|onion rings|coleslaw|mac(?:aroni)? (?:and|&) cheese|rice|vegetable|veggies)\b/i
const APPETIZER = /\b(appetizer|starter|carpaccio|tartare|tartar|wings|nachos|dip|bruschetta|dumpling|spring roll|flauta|skewer|caviar|crudo|oyster)\b/i

export function isPublishedCategory(category) {
  const text = String(category || '').trim()
  if (!text) return false
  return !/^(menu|items|food|uncategorized|other)$/i.test(text)
}

export function classifyDish(item, { index = 0, total = 1 } = {}) {
  const name = String(item?.name || '')
  const description = String(item?.description || '')
  const text = `${name} ${description}`
  const early = total > 1 && index / total < 0.2
  const price = typeof item?.price === 'number' ? item.price : Number(String(item?.price || '').replace(/[^0-9.]/g, ''))
  if (KIDS.test(name) || KIDS.test(description)) return 'Kids'
  if (BRUNCH.test(name)) return 'Brunch'
  if (DRINK_NAME.test(name) && !NOT_A_DRINK.test(name)) return 'Drinks'
  if (DESSERT.test(name) || (DESSERT.test(description) && !STEAK.test(name) && !SEAFOOD.test(name))) return 'Desserts'
  if (SOUP_SALAD.test(name) || /\bsalad\b/i.test(description) && /\bsalad\b/i.test(name)) return 'Soups & Salads'
  if (SANDWICH.test(name)) return 'Sandwiches & Burgers'
  if (PASTA.test(name) && !/\bmac(?:aroni)? (?:and|&) cheese\b/i.test(name)) return 'Pizza & Pasta'
  if (APPETIZER.test(name) && !/\b(sea bass|salmon|lobster|halibut)\b/i.test(name)) return 'Appetizers'
  if (STEAK.test(name) || (/\bsteak\b/i.test(name) && !/\bfish\b/i.test(name))) return 'Steaks'
  if (/\bwagyu\b/i.test(name) && !APPETIZER.test(name) && !SANDWICH.test(name)) return 'Steaks'
  if (SEAFOOD.test(name)) return 'Seafood'
  if (SIDE.test(name) || (SIDE.test(description) && Number.isFinite(price) && price > 0 && price <= 14 && !/\b(steak|salmon|chicken|pasta)\b/i.test(name))) return 'Sides'
  if (early && Number.isFinite(price) && price > 0 && price < 16) return 'Appetizers'
  return 'Entrées'
}

export function applyMenuCategories(items) {
  const list = Array.isArray(items) ? items : []
  return list.map((item, index) => {
    if (!item?.name) return item
    if (isPublishedCategory(item.category)) return { ...item, categorySource: 'published' }
    return { ...item, category: classifyDish(item, { index, total: list.length }), categorySource: 'auto' }
  })
}

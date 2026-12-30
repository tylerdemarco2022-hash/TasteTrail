import { applyMenuCategories, STANDARD_CATEGORIES } from './menuCategories.js'

const KEEP_UPPER = new Set(['BBQ', 'BLT', 'NY', 'IPA', 'PB&J', 'GF', 'V', 'VG', 'MAC', 'USDA', 'WAGYU'])

const NAMED_ENTITIES = {
  amp: '&',
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
  nbsp: ' ',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  sbquo: '‚',
  bdquo: '„',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  egrave: 'è',
  eacute: 'é',
  ecirc: 'ê',
  agrave: 'à',
  aacute: 'á',
  acirc: 'â',
  ntilde: 'ñ',
  ograve: 'ò',
  oacute: 'ó',
  ocirc: 'ô',
  ugrave: 'ù',
  uacute: 'ú',
  ccedil: 'ç',
  iacute: 'í',
  iuml: 'ï'
}

const SECTION_HEADINGS = new Set([
  'snacks salads',
  'snacks and salads',
  'appetizers',
  'appetizer',
  'starters',
  'starter',
  'entrees',
  'entree',
  'sides',
  'side',
  'desserts',
  'dessert',
  'cocktails',
  'cocktail',
  'drinks',
  'drink',
  'wine list',
  'wines',
  'wine',
  'menu',
  'menus',
  'salads',
  'pasta',
  'sushi',
  'beverages',
  'beverage',
  'soups',
  'soup',
  'mains',
  'specials',
  'small plates',
  'shareables',
  'sharables'
])

export function decodeMenuText(value) {
  let text = String(value || '')
  for (let i = 0; i < 3; i += 1) {
    const next = text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, body) => {
      if (body[0] === '#') {
        const code = body[1] === 'x' || body[1] === 'X' ? Number.parseInt(body.slice(2), 16) : Number.parseInt(body.slice(1), 10)
        return Number.isFinite(code) ? String.fromCodePoint(code) : all
      }
      return NAMED_ENTITIES[body.toLowerCase()] || all
    })
    if (next === text) break
    text = next
  }
  return text
}

export function cleanMenuText(value) {
  return decodeMenuText(value)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[*•·\-]+\s*/, '')
    .replace(/(?:\s*[.\-–—…·]){2,}$/g, '')
    .trim()
}

function headingKey(value) {
  return cleanMenuText(value)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function isMenuHeading(value) {
  const key = headingKey(value)
  return Boolean(key) && SECTION_HEADINGS.has(key)
}

const NON_MENU_SECTIONS = new Set([
  'info',
  'information',
  'about',
  'about us',
  'hours',
  'hours of operation',
  'contact',
  'contact us',
  'location',
  'locations',
  'home',
  'order online',
  'menu info',
  'menu information'
])

export function isNonMenuSection(value) {
  const key = headingKey(value)
  if (!key) return false
  if (NON_MENU_SECTIONS.has(key)) return true
  return [...NON_MENU_SECTIONS].some((heading) => key === heading || key.endsWith(` ${heading}`))
}

export function isCodeArtifact(value) {
  const text = String(value || '')
  return /<\/?[a-z][\s\S]*>/i.test(text) || /\b(function|var|const|let)\b\s*[\w$]*\s*\(/.test(text) || /[{}]/.test(text)
}

const OPTION_HEADINGS = new Set([
  'burger choices',
  'cheeses',
  'cheese',
  'premium toppings',
  'toppings',
  'sauce options',
  'sauces',
  'add ons',
  'addons',
  'add on',
  'sides',
  'dressings',
  'dressing',
  'extras',
  'modifiers',
  'choices',
  'options'
])

const NAV_TEXT = new Set([
  'home',
  'about',
  'about us',
  'contact',
  'contact us',
  'privacy',
  'privacy policy',
  'terms',
  'terms of use',
  'order online',
  'order now',
  'sign in',
  'log in',
  'login',
  'cart',
  'checkout',
  'copyright',
  'follow us',
  'hours',
  'location',
  'locations',
  'reservations',
  'gift cards',
  'gift card'
])

const STANDALONE_SAUCE = /^(ranch|marinara|alfredo|ketchup|mustard|mayo|mayonnaise|aioli|pesto|salsa|queso|hollandaise|tzatziki|chimichurri|vinaigrette|blue cheese|honey mustard|bbq|barbecue)( sauce| dressing)?$/i

export function isOptionHeading(value) {
  return OPTION_HEADINGS.has(headingKey(value))
}

export function isNavText(value) {
  const key = headingKey(value)
  return NAV_TEXT.has(key) || /\b(copyright|all rights reserved|privacy policy)\b/i.test(cleanMenuText(value))
}

export function isStandaloneSauce(value) {
  return STANDALONE_SAUCE.test(cleanMenuText(value))
}

export function isPresentableDish(item) {
  const raw = item?.name || item?.dish_name || item || ''
  const name = cleanMenuText(raw)
  if (!name || isMenuHeading(name) || isCodeArtifact(raw)) return false
  if (isOptionHeading(name) || isNavText(name) || isStandaloneSauce(name)) return false
  if (/^\(na\)\b/i.test(name)) return false
  return true
}

function titleToken(token) {
  const whole = token.match(/^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/u)
  if (whole && KEEP_UPPER.has(whole[2].toUpperCase())) return `${whole[1]}${whole[2].toUpperCase()}${whole[3]}`
  return token.split(/([&-])/).map((part) => {
    if (!part || part === '&' || part === '-') return part
    const match = part.match(/^([^\p{L}\p{N}]*)([\p{L}\p{N}][\p{L}\p{N}'’]*)(.*)$/u)
    if (!match) return part
    const core = match[2]
    if (KEEP_UPPER.has(core.toUpperCase())) return `${match[1]}${core.toUpperCase()}${match[3]}`
    const lower = core.toLowerCase()
    return `${match[1]}${lower.charAt(0).toUpperCase()}${lower.slice(1)}${match[3]}`
  }).join('')
}

export function menuTitle(value) {
  const cleaned = cleanMenuText(value)
  const letters = cleaned.replace(/[^\p{L}]/gu, '')
  if (!letters || /[a-z]/.test(cleaned)) return cleaned
  return cleaned.split(/(\s+|\/)/).map((part) => (/^\s+$/.test(part) || part === '/' ? part : titleToken(part))).join('')
}

function formatAmount(amount) {
  const cents = Math.round(amount * 100)
  if (cents % 100 === 0) return `$${cents / 100}`
  return `$${(cents / 100).toFixed(2)}`
}

export function formatPublishedPrice(price) {
  if (price == null || price === '') return null
  if (typeof price === 'string') {
    const trimmed = cleanMenuText(price)
    if (!trimmed || /^\$?0(?:\.0+)?$/.test(trimmed)) return null
    if (!/\d/.test(trimmed)) return trimmed
    const match = trimmed.match(/^\$?\s*(\d+)(?:\.(\d{1,2}))?$/)
    if (!match) return trimmed
    const amount = Number(`${match[1]}.${match[2] || '0'}`)
    if (!Number.isFinite(amount) || amount <= 0 || amount > 5000) return null
    return formatAmount(amount)
  }
  const amount = Number(price)
  if (!Number.isFinite(amount) || amount <= 0 || amount > 5000) return null
  return formatAmount(amount)
}

export function priceLevelFromPrices(prices) {
  const amounts = (Array.isArray(prices) ? prices : [])
    .map((price) => {
      if (typeof price === 'number') return price
      if (typeof price !== 'string') return null
      const amount = Number(price.replace(/[^0-9.]/g, ''))
      return Number.isFinite(amount) ? amount : null
    })
    .filter((amount) => amount > 0 && amount <= 500)
    .sort((a, b) => a - b)
  if (amounts.length < 3) return null
  const mid = amounts[Math.floor(amounts.length / 2)]
  if (mid < 12) return 1
  if (mid < 22) return 2
  if (mid < 40) return 3
  return 4
}

export function menuLabelFromUrl(url) {
  const text = String(url || '').toLowerCase()
  if (!text) return null
  if (text.includes('dessert')) return 'Desserts'
  if (text.includes('brunch')) return 'Brunch'
  if (text.includes('lunch')) return 'Lunch'
  if (text.includes('dinner')) return 'Dinner'
  if (text.includes('cocktail') || text.includes('bar-bite') || text.includes('barbite')) return 'Bar'
  return null
}

export function groupPublishedSections(items) {
  const groups = new Map()
  function push(name, item, auto) {
    if (!groups.has(name)) groups.set(name, { name, items: [], auto })
    groups.get(name).items.push(item)
  }
  for (const item of applyMenuCategories(items)) {
    if (!item?.name) continue
    if (isNonMenuSection(item.category)) {
      push('Menu', item, false)
      continue
    }
    if (item.categorySource === 'published') {
      const menu = item.menu || menuLabelFromUrl(item.sourceUrl)
      const category = String(item.category || '').trim()
      const name = menu
        ? (category.toLowerCase() !== 'menu' && !category.toLowerCase().startsWith(menu.toLowerCase()) ? `${menu} · ${category}` : menu)
        : category
      push(isNonMenuSection(name) ? 'Menu' : name, item, false)
    } else {
      push(item.category || 'Entrées', item, true)
    }
  }
  const published = [...groups.values()].filter((section) => !section.auto && section.items.length)
  const auto = STANDARD_CATEGORIES
    .map((name) => groups.get(name))
    .filter((section) => section?.items?.length)
  return [...published, ...auto]
}

import { menuLinksFromHtml, parseMenuHtml, parseMenuText } from './menuDocumentParser.js'
import { imageFromHtml } from './restaurantPhotos.js'

export const MENU_HOSTS = [
  'toasttab.com', 'popmenu.com', 'popmenucloud.com', 'getbento.com', 'bentobox.com',
  'singleplatform.com', 'square.site', 'squareup.com', 'menufy.com', 'olo.com', 'chownow.com'
]

const BLOCKED_HOSTS = [
  'yelp.com', 'tripadvisor.', 'doordash.', 'ubereats.', 'grubhub.', 'instagram.', 'facebook.',
  'twitter.', 'tiktok.', 'x.com', 'wikipedia.org', 'foursquare.', 'maps.google.', 'google.com/maps',
  'yellowpages.', 'mapquest.', 'duckduckgo.com', 'restaurantji.com', 'foodeist.com',
  'allmenus.com', 'menupages.com', 'zomato.com', 'sirved.com', 'opentable.com'
]

const USER_AGENT = 'TasteTrail/1.0 (menu ingestion; +https://tastetrails.app)'

export function pathAllowed(robotsTxt, pathname) {
  const groups = []
  let current = null
  for (const raw of String(robotsTxt || '').split(/\r?\n/)) {
    const line = raw.split('#')[0].trim()
    if (!line) continue
    const split = line.indexOf(':')
    if (split < 0) continue
    const key = line.slice(0, split).trim().toLowerCase()
    const value = line.slice(split + 1).trim()
    if (key === 'user-agent') {
      current = { agents: [value.toLowerCase()], rules: [] }
      groups.push(current)
    } else if (current && (key === 'allow' || key === 'disallow')) {
      current.rules.push({ allow: key === 'allow', path: value })
    }
  }
  const specific = groups.filter((group) => group.agents.some((agent) => agent.includes('tastetrail')))
  const star = groups.filter((group) => group.agents.includes('*'))
  const rules = (specific.length ? specific : star).flatMap((group) => group.rules)
  let match = null
  for (const rule of rules) {
    if (!rule.path) continue
    if (pathname.startsWith(rule.path) && (!match || rule.path.length > match.path.length)) match = rule
  }
  return !match || match.allow
}

export function isBlockedHost(url) {
  const lower = String(url || '').toLowerCase()
  return BLOCKED_HOSTS.some((host) => lower.includes(host))
}

export function candidateMenuLinks(html, baseUrl) {
  const base = new URL(baseUrl)
  const links = []
  const seen = new Set()
  const pattern = /href\s*=\s*["']([^"']+)["']/gi
  let match = pattern.exec(String(html || ''))
  while (match) {
    let absolute = ''
    try { absolute = new URL(match[1], baseUrl).href.split('#')[0] } catch { absolute = '' }
    if (!absolute || seen.has(absolute) || !/^https?:/i.test(absolute) || isBlockedHost(absolute)) {
      match = pattern.exec(String(html || ''))
      continue
    }
    const host = new URL(absolute).hostname
    const path = absolute.toLowerCase()
    const menuHost = MENU_HOSTS.some((name) => host.endsWith(name))
    const sameSite = host === base.hostname || host.endsWith(`.${base.hostname}`)
    const hint = /menu|dinner|lunch|brunch|\bfood\b|\/eat/.test(path) || path.endsWith('.pdf')
    if ((sameSite && hint) || menuHost) {
      seen.add(absolute)
      const score = path.endsWith('.pdf') || menuHost ? 3 : /menu/.test(path) ? 2 : 1
      links.push({ url: absolute, score })
    }
    match = pattern.exec(String(html || ''))
  }
  for (const extra of menuLinksFromHtml(html, baseUrl)) {
    if (!seen.has(extra) && !isBlockedHost(extra)) links.push({ url: extra, score: 2 })
  }
  return links.sort((a, b) => b.score - a.score).map((link) => link.url).slice(0, 6)
}

export function websiteMatchesName(name, url) {
  const host = hostOf(url).replace(/^www\./, '').split('.')[0].replace(/[^a-z0-9]/g, '')
  if (!host) return false
  const compact = String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '')
  if (compact.length >= 4 && host.startsWith(compact.slice(0, 4))) return true
  const tokens = String(name || '').toLowerCase().split(/[^a-z0-9]+/).filter((token) => token.length >= 5 || /^\d{3,}$/.test(token))
  return tokens.some((token) => host.includes(token))
}

export function linksFromSearchHtml(html) {
  const found = []
  const encoded = /uddg=([^&"']+)/gi
  let match = encoded.exec(String(html || ''))
  while (match) {
    try { found.push(decodeURIComponent(match[1])) } catch { /* skip a broken result */ }
    match = encoded.exec(String(html || ''))
  }
  return found.filter((url) => /^https?:/i.test(url) && !isBlockedHost(url))
}

function hostOf(url) {
  try { return new URL(url).hostname } catch { return '' }
}

export function createFetcher({ fetchImpl = fetch, hostDelayMs = 800, concurrency = 4 } = {}) {
  const robots = new Map()
  const nextAt = new Map()
  let active = 0
  const waiting = []

  function limit(fn) {
    return new Promise((resolve, reject) => {
      const run = () => {
        active += 1
        Promise.resolve().then(fn).then(resolve, reject).finally(() => {
          active -= 1
          const next = waiting.shift()
          if (next) next()
        })
      }
      if (active < concurrency) run()
      else waiting.push(run)
    })
  }

  async function waitHost(host) {
    const now = Date.now()
    const start = Math.max(now, nextAt.get(host) || 0)
    nextAt.set(host, start + hostDelayMs)
    if (start > now) await new Promise((resolve) => setTimeout(resolve, start - now))
  }

  async function allowed(url) {
    const host = hostOf(url)
    if (!host) return false
    let entry = robots.get(host)
    if (!entry || entry.expires < Date.now()) {
      let text = ''
      try {
        await waitHost(host)
        const response = await fetchImpl(`https://${host}/robots.txt`, {
          headers: { 'User-Agent': USER_AGENT, Accept: 'text/plain' },
          redirect: 'follow',
          signal: AbortSignal.timeout(8000)
        })
        text = response?.ok ? await response.text() : ''
      } catch {
        text = ''
      }
      entry = { text, expires: Date.now() + 24 * 60 * 60 * 1000 }
      robots.set(host, entry)
    }
    return pathAllowed(entry.text, new URL(url).pathname || '/')
  }

  async function get(url) {
    return limit(async () => {
      if (!(await allowed(url))) return { blocked: true }
      const host = hostOf(url)
      await waitHost(host)
      const response = await fetchImpl(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/pdf,*/*' },
        redirect: 'follow',
        signal: AbortSignal.timeout(12000)
      })
      if (!response?.ok) return { ok: false, status: response?.status || 0 }
      const type = String(response.headers?.get?.('content-type') || '')
      const buffer = Buffer.from(await response.arrayBuffer())
      const pdf = buffer.subarray(0, 4).toString() === '%PDF' || type.includes('pdf')
      return pdf
        ? { ok: true, kind: 'pdf', buffer, url, type }
        : { ok: true, kind: 'html', html: buffer.toString('utf8'), url, type }
    })
  }

  return { get, allowed }
}

function itemsFromDocument(document, pdfParser) {
  if (!document?.ok) return []
  if (document.kind === 'pdf') return []
  return parseMenuHtml(document.html)
}

export async function crawlRestaurantMenu(place, options = {}) {
  const fetchImpl = options.fetchImpl || fetch
  const fetcher = options.fetcher || createFetcher({ fetchImpl, hostDelayMs: options.hostDelayMs ?? 800, concurrency: options.concurrency ?? 4 })
  const pdfParser = options.pdfParser
  let website = place.website || place.websites?.[0] || null
  const seeds = [...(place.menuUrls || []), ...(place.menuUrl ? [place.menuUrl] : []), ...(website ? [website] : [])]
  if (!seeds.length && options.allowSearch !== false) {
    const city = place.city || place.address || ''
    const query = `${place.name} ${city} restaurant`.trim()
    try {
      const response = await fetchImpl(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
        signal: AbortSignal.timeout(12000)
      })
      const html = response?.ok ? await response.text() : ''
      const links = linksFromSearchHtml(html).filter((url) => websiteMatchesName(place.name, url))
      website = links[0] || null
      if (website) seeds.push(website)
    } catch {
      website = null
    }
  }
  let best = []
  let sourceUrl = null
  let image = null
  const seen = new Set()
  for (const seed of seeds.slice(0, 3)) {
    if (!seed || seen.has(seed) || isBlockedHost(seed)) continue
    seen.add(seed)
    let document
    try { document = await fetcher.get(seed) } catch { continue }
    if (document?.blocked || !document?.ok) continue
    let items = []
    let pageUrl = document.url
    if (document.kind === 'pdf' && pdfParser) {
      try { items = parseMenuText(await pdfParser(document.buffer)) } catch { items = [] }
    } else if (document.kind === 'html') {
      items = itemsFromDocument(document)
      image = image || imageFromHtml(document.html, document.url)
      for (const link of candidateMenuLinks(document.html, document.url)) {
        if (seen.has(link) || items.length >= 3) continue
        seen.add(link)
        try {
          const next = await fetcher.get(link)
          if (!next?.ok) continue
          const parsed = next.kind === 'pdf' && pdfParser ? parseMenuText(await pdfParser(next.buffer)) : parseMenuHtml(next.html || '')
          if (parsed.length > items.length) {
            items = parsed
            pageUrl = link
            image = imageFromHtml(next.html || '', link) || image
          }
        } catch { /* try the next published page */ }
      }
    }
    if (items.length > best.length) {
      best = items
      sourceUrl = pageUrl
    }
    if (best.length >= 3) break
  }
  return {
    items: best.slice(0, 80).map((item) => ({
      name: item.name,
      description: item.description || null,
      category: item.category || null,
      price: item.price ?? null
    })),
    sourceUrl,
    website,
    image
  }
}

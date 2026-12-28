const US_STATES = {
  al: 'Alabama', ak: 'Alaska', az: 'Arizona', ar: 'Arkansas', ca: 'California',
  co: 'Colorado', ct: 'Connecticut', de: 'Delaware', dc: 'District of Columbia',
  fl: 'Florida', ga: 'Georgia', hi: 'Hawaii', id: 'Idaho', il: 'Illinois',
  in: 'Indiana', ia: 'Iowa', ks: 'Kansas', ky: 'Kentucky', la: 'Louisiana',
  me: 'Maine', md: 'Maryland', ma: 'Massachusetts', mi: 'Michigan', mn: 'Minnesota',
  ms: 'Mississippi', mo: 'Missouri', mt: 'Montana', ne: 'Nebraska', nv: 'Nevada',
  nh: 'New Hampshire', nj: 'New Jersey', nm: 'New Mexico', ny: 'New York',
  nc: 'North Carolina', nd: 'North Dakota', oh: 'Ohio', ok: 'Oklahoma', or: 'Oregon',
  pa: 'Pennsylvania', ri: 'Rhode Island', sc: 'South Carolina', sd: 'South Dakota',
  tn: 'Tennessee', tx: 'Texas', ut: 'Utah', vt: 'Vermont', va: 'Virginia',
  wa: 'Washington', wv: 'West Virginia', wi: 'Wisconsin', wy: 'Wyoming'
}

const STATE_NAMES = new Set(Object.values(US_STATES).map((name) => name.toLowerCase()))
const SETTLEMENT = new Set(['city', 'town', 'village', 'hamlet', 'municipality', 'suburb'])

export function isZipQuery(query) {
  return /^\d{5}(?:-\d{4})?$/.test(String(query || '').trim())
}

export function parseCityState(query) {
  const text = String(query || '').trim().replace(/\s+/g, ' ')
  if (!text || isZipQuery(text)) return null
  const comma = text.match(/^(.+?),\s*([A-Za-z]{2}|[A-Za-z][A-Za-z .]+)$/)
  const spaced = comma ? null : text.match(/^(.+?)\s+([A-Za-z]{2})$/)
  const match = comma || spaced
  if (!match) return null
  const city = match[1].trim()
  const stateRaw = match[2].trim()
  const state = US_STATES[stateRaw.toLowerCase()] || (STATE_NAMES.has(stateRaw.toLowerCase()) ? stateRaw : null)
  if (!city || !state || isZipQuery(city)) return null
  return { city, state }
}

function finiteCoord(value, limit) {
  const number = Number(value)
  return Number.isFinite(number) && Math.abs(number) <= limit ? number : null
}

function hitKind(hit) {
  return String(hit?.addresstype || hit?.type || '').toLowerCase()
}

export function pickGeocodeHit(hits, query) {
  const list = Array.isArray(hits) ? hits : []
  if (!list.length) return null
  if (isZipQuery(query)) {
    return list.find((hit) => hitKind(hit) === 'postcode') || list[0]
  }
  const parsed = parseCityState(query)
  if (!parsed) return list[0]
  const city = parsed.city.toLowerCase()
  const settlements = list.filter((hit) => SETTLEMENT.has(hitKind(hit)))
  const named = settlements.find((hit) => {
    const label = `${hit.name || ''} ${hit.display_name || ''}`.toLowerCase()
    return label.includes(city)
  })
  if (named) return named
  if (settlements[0]) return settlements[0]
  return list.find((hit) => hitKind(hit) !== 'county' && !/\bcounty\b/i.test(hit.display_name || '')) || list[0]
}

export function nominatimUrl(query) {
  const text = String(query || '').trim()
  const parsed = parseCityState(text)
  if (parsed) {
    const params = new URLSearchParams({
      format: 'jsonv2',
      limit: '5',
      city: parsed.city,
      state: parsed.state,
      country: 'United States'
    })
    return `https://nominatim.openstreetmap.org/search?${params}`
  }
  const params = new URLSearchParams({
    format: 'jsonv2',
    limit: isZipQuery(text) ? '1' : '5',
    q: text
  })
  return `https://nominatim.openstreetmap.org/search?${params}`
}

export async function geocodePlace(query, fetchImpl, headers = {}) {
  const text = String(query || '').trim()
  if (text.length < 2) return null
  const response = await fetchImpl(nominatimUrl(text), {
    headers,
    signal: AbortSignal.timeout(12000)
  })
  if (!response?.ok) return null
  const payload = await response.json()
  const hit = pickGeocodeHit(payload, text)
  const latitude = finiteCoord(hit?.lat, 90)
  const longitude = finiteCoord(hit?.lon, 180)
  if (latitude == null || longitude == null) return null
  return { latitude, longitude, label: hit.display_name || text }
}

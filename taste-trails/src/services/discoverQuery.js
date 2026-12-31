export const DEFAULT_DISCOVER_CITY = 'Charlotte, NC'

export function discoverSearch(coords) {
  const latitude = Number(coords?.latitude)
  const longitude = Number(coords?.longitude)
  const located = Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180
  if (located) {
    return {
      params: { lat: String(latitude), lon: String(longitude), radius: '3' },
      label: ''
    }
  }
  return {
    params: { q: DEFAULT_DISCOVER_CITY, radius: '3' },
    label: 'Charlotte'
  }
}

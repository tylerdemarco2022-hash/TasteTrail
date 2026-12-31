export function discoverMatchState({ loading = false, failed = false, placeCount = 0, visibleCount = 0, cuisine = '', finding = false } = {}) {
  if (failed && placeCount === 0) return 'error'
  if (loading && placeCount === 0) return 'loading'
  if (placeCount === 0 && !finding) return 'empty'
  if (placeCount > 0 && visibleCount === 0 && cuisine) return 'no-match'
  return 'ready'
}

export function menuMatchState({ loadState = 'empty', query = '', matchCount = 0 } = {}) {
  if (loadState === 'loading' || loadState === 'error' || loadState === 'unavailable') return loadState
  if ((loadState === 'ready' || loadState === 'stale') && String(query).trim() && matchCount === 0) return 'no-match'
  return loadState
}

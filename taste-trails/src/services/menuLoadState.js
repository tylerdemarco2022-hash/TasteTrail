export function menuLoadState({ loading = false, failed = false, unavailable = false, sectionCount = 0 } = {}) {
  const count = Number(sectionCount) || 0
  if (loading && count === 0) return 'loading'
  if (failed && count === 0) return 'error'
  if (failed) return 'stale'
  if (unavailable && count === 0) return 'unavailable'
  if (count === 0) return 'empty'
  return 'ready'
}

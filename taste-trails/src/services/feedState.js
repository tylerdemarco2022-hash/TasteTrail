export function feedViewState({ loading = false, failed = false, postCount = 0 } = {}) {
  const count = Number(postCount) || 0
  if (loading && count === 0) return 'loading'
  if (failed && count === 0) return 'error'
  if (failed) return 'stale'
  if (count === 0) return 'empty'
  return 'ready'
}

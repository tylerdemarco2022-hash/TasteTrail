export function ratingPhrase(score) {
  const value = Math.round(Number(score) * 10) / 10
  if (!Number.isFinite(value) || value < 1 || value > 10) return ''
  return `${value.toFixed(1)} out of 10`
}

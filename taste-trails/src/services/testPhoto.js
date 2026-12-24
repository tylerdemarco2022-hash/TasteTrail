const RULES = [
  ['burger', /\b(burger|burgers)\b/],
  ['pasta', /\b(pasta|spaghetti|ravioli|lasagna|linguine|penne|noodle|noodles)\b/],
  ['sushi', /\b(sushi|sashimi|nigiri|maki)\b/],
  ['tacos', /\b(taco|tacos)\b/],
  ['steak', /\b(steak|ribeye|filet|sirloin|wagyu)\b/],
  ['seafood', /\b(seafood|salmon|shrimp|fish|tuna|crab|lobster|oyster|scallop)\b/],
  ['chicken', /\b(chicken)\b/],
  ['salad', /\b(salad|salads)\b/],
  ['pizza', /\b(pizza)\b/],
  ['dessert', /\b(dessert|desserts|cake|brownie|ice cream|gelato)\b/]
]

export function testPhotoFor(text) {
  const hay = String(text || '').toLowerCase()
  const match = RULES.find(([, pattern]) => pattern.test(hay))
  return `/test-photos/${match ? match[0] : 'plate'}.jpg`
}

export function isUserPhoto(src) {
  const value = String(src || '')
  return value.startsWith('/api/media/') || value.includes('/api/media/')
}

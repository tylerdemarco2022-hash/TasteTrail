function titleWord(word) {
  if (/^[A-Z0-9]{2,4}$/.test(word)) return word
  const lower = word.toLowerCase()
  return lower.charAt(0).toUpperCase() + lower.slice(1)
}

export function cuisineLabel(value) {
  const first = String(value || '').split(/[;,|]/)[0].replace(/_/g, ' ').trim()
  if (!first) return ''
  return first
    .split(/(\s+|-)/)
    .map((part) => (/^\s+$/.test(part) || part === '-' ? part : titleWord(part)))
    .join('')
}

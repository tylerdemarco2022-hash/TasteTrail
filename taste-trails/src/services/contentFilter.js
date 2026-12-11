const BLOCKED = [
  /\b(?:fuck|shit|bitch|asshole|bastard)\b/i,
  /\b(?:nigger|faggot|retard)\b/i,
  /\b(?:kill yourself|kys)\b/i
]

export function objectionableText(value) {
  const text = String(value || '')
  return BLOCKED.some((pattern) => pattern.test(text))
}

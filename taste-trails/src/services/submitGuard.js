export const SAVE_FAILED = "Couldn't save right now. Check your connection and try again."

export function createSubmitGuard() {
  let locked = false
  return {
    tryStart() {
      if (locked) return false
      locked = true
      return true
    },
    finish() {
      locked = false
    }
  }
}

export function saveErrorMessage(error, fallback = SAVE_FAILED) {
  const message = String(error?.message || error || '').trim()
  if (!message || /failed to fetch|networkerror|offline|load failed/i.test(message)) return fallback
  return message
}

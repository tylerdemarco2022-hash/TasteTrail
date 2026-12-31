import crypto from 'crypto'

const sessions = new Map()
const SESSION_MS = 12 * 60 * 60 * 1000

function adminIdentity() {
  return String(process.env.ADMIN_EMAIL || process.env.ADMIN_USERNAME || '').trim().toLowerCase()
}

function adminPassword() {
  return String(process.env.ADMIN_PASSWORD || '')
}

export function adminConfigured() {
  return Boolean(adminIdentity() && adminPassword())
}

function digest(value) {
  return crypto.createHash('sha256').update(String(value)).digest()
}

function safeEqual(left, right) {
  const a = digest(left)
  const b = digest(right)
  return crypto.timingSafeEqual(a, b)
}

export function verifyAdminCredentials(username, password) {
  if (!adminConfigured()) return false
  const identityOk = safeEqual(String(username || '').trim().toLowerCase(), adminIdentity())
  const passwordOk = safeEqual(String(password || ''), adminPassword())
  return identityOk && passwordOk
}

export function issueAdminSession() {
  const token = crypto.randomBytes(32).toString('hex')
  sessions.set(token, Date.now() + SESSION_MS)
  return token
}

export function readAdminSession(token) {
  const expires = sessions.get(String(token || ''))
  if (!expires) return false
  if (expires < Date.now()) {
    sessions.delete(token)
    return false
  }
  return true
}

export function clearAdminSession(token) {
  sessions.delete(String(token || ''))
}

export function adminSetupNote() {
  return 'Admin login is closed until ADMIN_EMAIL or ADMIN_USERNAME and ADMIN_PASSWORD are set on the server.'
}

export function requireAdmin(req, res, next) {
  if (!adminConfigured()) {
    return res.status(503).json({ error: adminSetupNote() })
  }
  const header = String(req.headers.authorization || '')
  const token = header.startsWith('Bearer ') ? header.slice(7) : ''
  if (!token) return res.status(401).json({ error: 'Admin sign-in required' })
  if (!readAdminSession(token)) return res.status(403).json({ error: 'Admin session is not valid' })
  return next()
}

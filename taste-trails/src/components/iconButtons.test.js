import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8')
}

function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const file = path.join(dir, name)
    if (fs.statSync(file).isDirectory()) walk(file, out)
    else if (file.endsWith('.jsx')) out.push(file)
  }
  return out
}

function extractButtons(src) {
  const found = []
  let i = 0
  while (i < src.length) {
    const start = src.indexOf('<button', i)
    if (start === -1) break
    let j = start + 7
    let quote = null
    let brace = 0
    let endOpen = -1
    for (; j < src.length; j++) {
      const c = src[j]
      if (quote) {
        if (c === quote && src[j - 1] !== '\\') quote = null
        continue
      }
      if (c === '"' || c === "'" || c === '`') { quote = c; continue }
      if (c === '{') brace++
      else if (c === '}') brace = Math.max(0, brace - 1)
      else if (c === '>' && brace === 0) { endOpen = j; break }
    }
    if (endOpen === -1) break
    const openTag = src.slice(start, endOpen + 1)
    if (openTag.endsWith('/>')) {
      found.push({ start, openTag, inner: '' })
      i = endOpen + 1
      continue
    }
    let depth = 1
    let k = endOpen + 1
    while (k < src.length && depth > 0) {
      const nextOpen = src.indexOf('<button', k)
      const nextClose = src.indexOf('</button>', k)
      if (nextClose === -1) break
      if (nextOpen !== -1 && nextOpen < nextClose) { depth++; k = nextOpen + 7 }
      else { depth--; k = nextClose + 9 }
    }
    found.push({ start, openTag, inner: src.slice(endOpen + 1, k - 9) })
    i = k
  }
  return found
}

function removeHidden(inner) {
  return inner
    .replace(/<([A-Za-z][A-Za-z0-9]*)\b[^>]*aria-hidden="true"[^>]*\/>/g, ' ')
    .replace(/<([A-Za-z][A-Za-z0-9]*)\b[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/\1>/g, ' ')
}

function expressionName(expr) {
  if (/alt=""/.test(expr) && /charAt\(/.test(expr)) return ''
  const noTags = expr.replace(/<[^>]+>/g, ' ')
  const literals = [...noTags.matchAll(/['"`]([^'"`]+)['"`]/g)].map((match) => match[1])
  const words = noTags.replace(/[^\p{L}\p{N}]+/gu, ' ')
  return `${words} ${literals.join(' ')}`.trim()
}

function visibleName(inner) {
  const shown = removeHidden(inner)
  const noTags = shown.replace(/<[^>]+>/g, ' ')
  let text = ''
  let i = 0
  while (i < noTags.length) {
    if (noTags[i] !== '{') { text += noTags[i]; i++; continue }
    let depth = 0
    let expr = ''
    let j = i
    for (; j < noTags.length; j++) {
      if (noTags[j] === '{') depth++
      else if (noTags[j] === '}') {
        depth--
        if (depth === 0) { j++; break }
      }
      expr += noTags[j]
    }
    text += ` ${expressionName(expr)} `
    i = j
  }
  return text.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

function unlabeledIconButtons(src) {
  return extractButtons(src).flatMap((button) => {
    if (/aria-label=|aria-labelledby=/.test(button.openTag)) return []
    if (/<img\b[^>]*\salt=(?:"[^"]*[A-Za-z0-9][^"]*"|\{)/.test(button.inner) && !/alt=""/.test(button.inner)) return []
    if (visibleName(button.inner)) return []
    const line = src.slice(0, button.start).split('\n').length
    return [`line ${line}`]
  })
}

test('icon-only buttons have a spoken name', () => {
  const misses = []
  for (const file of [...walk(path.join(root, 'components')), path.join(root, 'App.jsx')]) {
    const src = fs.readFileSync(file, 'utf8')
    for (const where of unlabeledIconButtons(src)) {
      misses.push(`${path.relative(root, file)} ${where}`)
    }
  }
  assert.deepEqual(misses, [])
})

test('decorative icons inside buttons stay silent', () => {
  const exposed = []
  for (const file of [...walk(path.join(root, 'components')), path.join(root, 'App.jsx')]) {
    const src = fs.readFileSync(file, 'utf8')
    for (const button of extractButtons(src)) {
      for (const icon of button.inner.matchAll(/<(svg|[A-Z][A-Za-z0-9]*)\b([^>]*)>/g)) {
        if (icon[1] === 'PlacePhoto' || icon[1] === 'StarRating') continue
        if (/aria-hidden=/.test(icon[2])) continue
        const line = src.slice(0, button.start).split('\n').length
        exposed.push(`${path.relative(root, file)} line ${line} ${icon[1]}`)
      }
    }
  }
  assert.deepEqual(exposed, [])
})

test('feed, menu, and settings controls tell VoiceOver what they do', () => {
  const feed = read('components/PhotoFeed.jsx')
  assert.match(feed, /aria-label=\{post\.liked \? 'Unlike post' : 'Like post'\}/)
  assert.match(feed, /aria-pressed=\{!!post\.liked\}/)
  assert.match(feed, /<Heart aria-hidden="true"/)
  assert.match(feed, /aria-label="Comments"/)
  assert.match(feed, /<MessageCircle aria-hidden="true"/)
  assert.match(feed, /aria-label=\{post\.saved \? 'Unsave post' : 'Save post'\}/)
  assert.match(feed, /aria-pressed=\{!!post\.saved\}/)
  assert.match(feed, /<Bookmark aria-hidden="true"/)
  assert.match(feed, /aria-label="Post actions" aria-expanded=\{menu\?\.id === post\.id\}/)
  assert.match(feed, /<MoreHorizontal aria-hidden="true"/)
  assert.match(feed, /aria-label=\{preview \? 'Change photo' : 'Add photo'\}/)

  const menu = read('components/RestaurantPage.jsx')
  assert.match(menu, /aria-label="Want to try"/)
  assert.match(menu, /<Bookmark aria-hidden="true"/)
  assert.match(menu, /aria-label="Visited"/)
  assert.match(menu, /<Check aria-hidden="true"/)
  assert.match(menu, /aria-label="Menu source" aria-expanded=\{showSource\}/)
  assert.match(menu, /<Info aria-hidden="true"/)

  const settings = read('components/Settings.jsx')
  assert.match(settings, /aria-label="Close"/)
  assert.match(settings, /<X aria-hidden="true"/)
  assert.match(settings, /aria-label="Change photo"/)
  assert.match(settings, /<Camera aria-hidden="true"/)
  assert.match(settings, /aria-label=\{label\}/)
  assert.match(settings, /aria-pressed=\{accentColor === value\}/)

  const header = read('components/Header.jsx')
  assert.match(header, /aria-label=\{notificationCount > 0 \? `Notifications, \$\{notificationCount\} new` : 'Notifications'\}/)
  assert.match(header, /<Bell aria-hidden="true"/)
  assert.match(header, /aria-label="Account"/)
  assert.match(header, /aria-expanded=\{showProfileMenu\}/)
})

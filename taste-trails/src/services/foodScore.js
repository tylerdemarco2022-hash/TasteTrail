function round1(value) {
  return Math.round(value * 10) / 10
}

export function bayesianScore(values, { priorMean = null, priorWeight = 5 } = {}) {
  const ratings = (Array.isArray(values) ? values : [])
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value) && value >= 1 && value <= 10)
  if (!ratings.length) return { average: null, count: 0, score: null }
  const average = ratings.reduce((sum, value) => sum + value, 0) / ratings.length
  const weight = Number(priorWeight)
  const prior = Number(priorMean)
  if (!Number.isFinite(prior) || !Number.isFinite(weight) || weight <= 0) {
    return { average: round1(average), count: ratings.length, score: round1(average) }
  }
  const count = ratings.length
  const score = (count / (count + weight)) * average + (weight / (count + weight)) * prior
  return { average: round1(average), count, score: round1(score) }
}

function mean(values) {
  if (!values.length) return null
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

const NEUTRAL_WEIGHT = 0.7
const WEIGHT_SHRINK = 6

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value))
}

export function raterWeight({ count = 0, mean: average = null, stdev = null, agreement = null } = {}) {
  if (!count) return NEUTRAL_WEIGHT
  let evidence = NEUTRAL_WEIGHT
  if (count >= 3 && stdev != null) {
    const spread = clamp(stdev / 1.6, 0, 1)
    evidence = 0.2 + 0.8 * spread
    if (average > 8) evidence *= 1 - 0.35 * clamp((average - 8) / 2, 0, 1)
    if (agreement != null) {
      const agree = clamp(1 - agreement / 3, 0, 1)
      evidence = evidence * 0.7 + agree * 0.3
    }
  }
  const weight = (count * evidence + WEIGHT_SHRINK * NEUTRAL_WEIGHT) / (count + WEIGHT_SHRINK)
  return Math.round(clamp(weight, 0.2, 1) * 1000) / 1000
}

export function summarizeRater(ratings, dishTotals) {
  const values = (ratings || []).map((row) => Number(row.rating)).filter((value) => value >= 1 && value <= 10)
  const count = values.length
  if (!count) return { count: 0, mean: null, stdev: null, agreement: null, weight: NEUTRAL_WEIGHT }
  const average = mean(values)
  let stdev = null
  if (count >= 2) {
    const variance = values.reduce((sum, value) => sum + (value - average) ** 2, 0) / count
    stdev = Math.sqrt(variance)
  }
  const deviations = []
  for (const row of ratings || []) {
    const bucket = dishTotals?.get(row.key)
    if (!bucket || bucket.count - 1 < 3) continue
    const others = (bucket.sum - Number(row.rating)) / (bucket.count - 1)
    deviations.push(Math.abs(Number(row.rating) - others))
  }
  const agreement = deviations.length ? mean(deviations) : null
  return {
    count,
    mean: average,
    stdev,
    agreement,
    weight: raterWeight({ count, mean: average, stdev, agreement })
  }
}

export function buildRaterProfiles(records) {
  const totals = new Map()
  const byUser = new Map()
  for (const row of records || []) {
    const rating = Number(row.rating)
    if (!(rating >= 1 && rating <= 10) || !row.userId || !row.key) continue
    if (!totals.has(row.key)) totals.set(row.key, { sum: 0, count: 0 })
    const bucket = totals.get(row.key)
    bucket.sum += rating
    bucket.count += 1
    if (!byUser.has(row.userId)) byUser.set(row.userId, [])
    byUser.get(row.userId).push({ ...row, rating })
  }
  const profiles = new Map()
  for (const [userId, ratings] of byUser) profiles.set(userId, summarizeRater(ratings, totals))
  return profiles
}

export function adjustRating(raw, profile, globalMean = 7) {
  const value = Number(raw)
  if (!(value >= 1 && value <= 10)) return null
  if (!profile || profile.count < 4 || profile.stdev == null || profile.stdev < 0.5) return value
  const normalized = globalMean + ((value - profile.mean) / profile.stdev) * 1.5
  const trust = profile.count / (profile.count + WEIGHT_SHRINK)
  return clamp(trust * normalized + (1 - trust) * value, 1, 10)
}

export function weightedBayesianScore(entries, { priorMean = 7, priorWeight = 5 } = {}) {
  const rows = (entries || []).filter((row) => Number(row.raw) >= 1 && Number(row.raw) <= 10 && Number(row.weight) > 0)
  if (!rows.length) return { average: null, count: 0, score: null }
  const average = mean(rows.map((row) => Number(row.raw)))
  const weightSum = rows.reduce((sum, row) => sum + Number(row.weight), 0)
  const weighted = rows.reduce((sum, row) => sum + Number(row.adjusted) * Number(row.weight), 0) / weightSum
  const prior = Number(priorMean)
  const priorN = Number(priorWeight)
  const score = Number.isFinite(prior) && priorN > 0
    ? (weightSum / (weightSum + priorN)) * weighted + (priorN / (weightSum + priorN)) * prior
    : weighted
  return { average: round1(average), count: rows.length, score: round1(score) }
}

export function scoreWeightedGroups(records, { priorWeight = 5 } = {}) {
  const list = (records || []).filter((row) => Number(row.rating) >= 1 && Number(row.rating) <= 10 && row.key && row.userId)
  const profiles = buildRaterProfiles(list)
  const globalMean = mean(list.map((row) => Number(row.rating))) ?? 7
  const groups = new Map()
  for (const row of list) {
    if (!groups.has(row.key)) groups.set(row.key, { ...row, entries: [] })
    const profile = profiles.get(row.userId)
    groups.get(row.key).entries.push({
      raw: Number(row.rating),
      adjusted: adjustRating(row.rating, profile, globalMean),
      weight: profile?.weight ?? NEUTRAL_WEIGHT
    })
  }
  return [...groups.values()]
    .map((group) => ({
      key: group.key,
      restaurant: group.restaurant || null,
      dish: group.dish || null,
      area: group.area || null,
      ...weightedBayesianScore(group.entries, { priorMean: globalMean, priorWeight })
    }))
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || b.count - a.count)
}

export function scoreGroups(rows, { priorWeight = 5 } = {}) {
  const list = Array.isArray(rows) ? rows : []
  const priorMean = mean(list.map((row) => Number(row.rating)).filter((value) => value >= 1 && value <= 10))
  const groups = new Map()
  for (const row of list) {
    const rating = Number(row.rating)
    if (!(rating >= 1 && rating <= 10) || !row.key) continue
    if (!groups.has(row.key)) groups.set(row.key, { ...row, values: [] })
    groups.get(row.key).values.push(rating)
  }
  return [...groups.values()]
    .map((group) => ({
      key: group.key,
      restaurant: group.restaurant || null,
      dish: group.dish || null,
      area: group.area || null,
      ...bayesianScore(group.values, { priorMean, priorWeight })
    }))
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || b.count - a.count)
}

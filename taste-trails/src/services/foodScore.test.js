import test from 'node:test'
import assert from 'node:assert/strict'
import { bayesianScore, buildRaterProfiles, raterWeight, scoreGroups, weightedBayesianScore } from './foodScore.js'

test('food score stays empty without ratings and shrinks a single perfect score', () => {
  assert.deepEqual(bayesianScore([]), { average: null, count: 0, score: null })
  const lone = bayesianScore([10], { priorMean: 7, priorWeight: 5 })
  assert.equal(lone.average, 10)
  assert.equal(lone.count, 1)
  assert.ok(lone.score < 10)
  assert.ok(lone.score > 7)

  const established = bayesianScore(Array.from({ length: 40 }, () => 9.2), { priorMean: 7, priorWeight: 5 })
  assert.equal(established.average, 9.2)
  assert.ok(established.score > 8.9)
})

test('a dish with one rating does not outrank a well reviewed dish', () => {
  const rows = [
    { key: 'new', restaurant: 'New Place', dish: 'Steak', rating: 10, area: 'Charlotte' },
    ...Array.from({ length: 12 }, () => ({
      key: 'known',
      restaurant: 'Known Place',
      dish: 'Steak',
      rating: 8.5,
      area: 'Charlotte'
    })),
    ...Array.from({ length: 20 }, () => ({
      key: 'everyday',
      restaurant: 'Everyday',
      dish: 'Salad',
      rating: 6,
      area: 'Fort Mill'
    }))
  ]
  const dishes = scoreGroups(rows)
  const known = dishes.find((row) => row.key === 'known')
  const fresh = dishes.find((row) => row.key === 'new')
  assert.ok(known.score > fresh.score)
  assert.equal(fresh.average, 10)
  assert.equal(dishes.some((row) => row.score == null), false)

  const areas = scoreGroups([
    ...Array.from({ length: 10 }, () => ({ key: 'Charlotte', area: 'Charlotte', rating: 8.4 })),
    { key: 'Greenwood', area: 'Greenwood', rating: 10 },
    ...Array.from({ length: 10 }, () => ({ key: 'Other', area: 'Other', rating: 6 }))
  ])
  assert.ok(areas.find((row) => row.key === 'Charlotte').score > areas.find((row) => row.key === 'Greenwood').score)
})

test('an always-10 rater counts less than a varied rater, and a new rater stays near neutral', () => {
  const crowd = ['a', 'b', 'c', 'd']
  const records = [
    ...crowd.map((userId) => ({ userId, key: 'shared', rating: 8 })),
    ...Array.from({ length: 12 }, (_, index) => ({ userId: 'steady', key: `own-${index}`, rating: 10 })),
    { userId: 'steady', key: 'shared', rating: 10 },
    ...[4, 5, 6, 7, 8, 9, 6, 7, 8, 5, 9, 7].map((rating, index) => ({ userId: 'varied', key: `dish-${index}`, rating })),
    { userId: 'varied', key: 'shared', rating: 8 },
    { userId: 'new', key: 'first', rating: 10 }
  ]
  const profiles = buildRaterProfiles(records)
  assert.ok(profiles.get('steady').weight < profiles.get('varied').weight)
  assert.ok(profiles.get('steady').weight < 0.45)
  assert.ok(profiles.get('new').weight > 0.6 && profiles.get('new').weight < 0.8)
  assert.equal(raterWeight({ count: 1, mean: 10, stdev: null, agreement: null }) > 0.6, true)

  const loneInflated = weightedBayesianScore([{ raw: 10, adjusted: 10, weight: profiles.get('steady').weight }], { priorMean: 7, priorWeight: 5 })
  const loneTrusted = weightedBayesianScore([{ raw: 10, adjusted: 10, weight: 1 }], { priorMean: 7, priorWeight: 5 })
  const established = weightedBayesianScore(Array.from({ length: 8 }, () => ({ raw: 8.5, adjusted: 8.5, weight: 1 })), { priorMean: 7, priorWeight: 5 })
  assert.ok(loneInflated.score < loneTrusted.score)
  assert.ok(loneTrusted.score < 8.5)
  assert.ok(loneTrusted.score > 7)
  assert.ok(established.score > loneTrusted.score)
  assert.equal(established.count, 8)
  assert.equal(loneTrusted.count, 1)
})

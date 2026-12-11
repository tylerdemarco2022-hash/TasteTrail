import { createIngestionPipeline } from '../src/services/ingestionPipeline.js'

const args = process.argv.slice(2)

function flag(name, fallback = null) {
  const index = args.indexOf(`--${name}`)
  return index >= 0 ? args[index + 1] : fallback
}

const city = flag('city')
const radius = Number(flag('radius', '10'))
if (!city) {
  console.error('Usage: npm run seed -- --city "Charlotte, NC" --radius 10')
  process.exit(1)
}

const pipeline = createIngestionPipeline({ log: true, concurrency: 4, hostDelayMs: 600 })
pipeline.start()
const geo = await pipeline.seed({ query: city, radius })
console.log(`Discovering ${geo.label} within ${radius} miles`)
const summary = await pipeline.drain({ timeoutMs: Number(flag('timeout', String(15 * 60 * 1000))) })
const local = pipeline.report(geo.latitude, geo.longitude, radius)
console.log(JSON.stringify({ city, ...local, catalog: summary }, null, 2))
pipeline.stop()
process.exit(0)

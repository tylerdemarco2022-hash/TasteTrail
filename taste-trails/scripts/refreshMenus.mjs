import { createIngestionPipeline } from '../src/services/ingestionPipeline.js'

const pipeline = createIngestionPipeline()
pipeline.refreshVisited()
pipeline.start()
const summary = await pipeline.drain({ timeoutMs: 20 * 60 * 1000 })
console.log(JSON.stringify(summary, null, 2))
pipeline.stop()
process.exit(0)

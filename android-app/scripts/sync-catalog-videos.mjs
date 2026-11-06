import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

// BE and Dictionary publish one registry, never maintain separate card lists.
const source = new URL('../../backend/data/catalog_videos_south_ou2026.json', import.meta.url)
const target = new URL('../public/videos/sol/south/catalog-videos.json', import.meta.url)
const registry = await readFile(source)
const parsed = JSON.parse(registry.toString('utf8'))
if (parsed.version !== 1 || !Array.isArray(parsed.items)) throw Error('Invalid catalog video registry')
if (process.argv.includes('--check')) {
  if (!registry.equals(await readFile(target))) throw Error('Dictionary manifest is out of sync; run npm run assets')
} else {
  await mkdir(new URL('.', target), { recursive: true })
  await writeFile(target, registry)
}
console.log(`Catalog video registry ready: ${parsed.items.length} entries (${fileURLToPath(target)})`)

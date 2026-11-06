import { readFile, writeFile, readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
const sha = data => createHash('sha256').update(data).digest('hex')
const paths = ['models/signtext/meta.json', 'models/signtext/weights.bin', 'models/holistic_landmarker.task', 'motion/retargeting/harry.glb', 'videos/sol/south/catalog-videos.json', 'data/text-simplifier.v1.json']
for (const name of await readdir('public/mediapipe/wasm')) if (/\.(js|wasm)$/.test(name)) paths.push('mediapipe/wasm/' + name)
const entries = []
for (const path of paths.sort()) { const data = await readFile('public/' + path); entries.push({ path, size: data.byteLength, sha256: sha(data) }) }
const model = JSON.parse(await readFile('public/models/signtext/meta.json', 'utf8'))
await writeFile('public/offline-assets.json', JSON.stringify({ version: sha(JSON.stringify(entries)), modelVersion: model.modelVersion, entries }, null, 2) + '\n')
console.log('Offline manifest ready:', entries.length, 'public assets')

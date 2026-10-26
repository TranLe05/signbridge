// Chuẩn bị asset chạy nhận diện trên thiết bị (không commit vì lớn, tải/copy lại khi dev hoặc build):
//  - wasm của MediaPipe Tasks Vision: copy từ node_modules -> public/mediapipe/wasm
//  - holistic_landmarker.task (~14 MB): tải từ kho model chính thức của MediaPipe -> public/models
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'

const WASM_SRC = 'node_modules/@mediapipe/tasks-vision/wasm'
const WASM_DST = 'public/mediapipe/wasm'
const TASK_DST = 'public/models/holistic_landmarker.task'
const TASK_URL =
  'https://storage.googleapis.com/mediapipe-models/holistic_landmarker/holistic_landmarker/float16/1/holistic_landmarker.task'

mkdirSync(WASM_DST, { recursive: true })
cpSync(WASM_SRC, WASM_DST, { recursive: true })

if (!existsSync(TASK_DST)) {
  mkdirSync('public/models', { recursive: true })
  const res = await fetch(TASK_URL)
  if (!res.ok) throw new Error(`Không tải được holistic_landmarker.task: HTTP ${res.status}`)
  writeFileSync(TASK_DST, Buffer.from(await res.arrayBuffer()))
  console.log('Đã tải holistic_landmarker.task')
}
console.log('Asset nhận diện sẵn sàng')

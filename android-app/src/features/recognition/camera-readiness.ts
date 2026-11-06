/** Start once per camera stream, when actual playing frames become available. */
export function startWhenCameraReady(video: HTMLVideoElement, start: () => void): () => void {
  let active = true
  let started = false
  const events = ['loadeddata', 'canplay', 'playing'] as const
  function ready() {
    if (!active || started || video.readyState < 2 || video.paused || video.ended) return
    started = true
    start()
  }
  for (const event of events) video.addEventListener(event, ready)
  ready()
  return () => {
    active = false
    for (const event of events) video.removeEventListener(event, ready)
  }
}

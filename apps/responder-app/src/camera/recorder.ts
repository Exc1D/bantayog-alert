import { isPhoneFull, savePart, saveVideo, type Video } from './videos'

/** MP4 opens on every phone and computer. Not every phone can make it. */
const TYPES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm']
/** At most this much is lost when the phone dies. */
const PART_MS = 4_000
const HOW = {
  /** About 250 MB an hour. */
  ...{ videoBitsPerSecond: 500_000, audioBitsPerSecond: 48_000 },
  /** A piece is only written at a whole picture. By itself that can take ten seconds. */
  videoKeyFrameIntervalDuration: 2_000,
}

/**
 * Keeps what the office sees on this phone. `onStopped`: it cannot, the phone is full.
 * The live picture goes on without it. Gives back how to end it.
 */
export function record(
  stream: MediaStream,
  about: Pick<Video, 'uid' | 'what'>,
  onStopped: () => void,
): () => void {
  const mimeType = TYPES.find((type) => MediaRecorder.isTypeSupported(type)) ?? ''
  const recorder = new MediaRecorder(stream, { mimeType, ...HOW })
  let video: Video = {
    ...{ ...about, id: crypto.randomUUID(), at: Date.now(), ms: 0, bytes: 0 },
    mimeType: recorder.mimeType.split(';')[0] ?? mimeType,
  }
  let parts = 0
  let writing = Promise.resolve()

  async function write(part: Blob, at: number) {
    if (await isPhoneFull()) throw new Error('no room left')
    await savePart(video.id, parts, part)
    parts += 1
    video = { ...video, ms: at - video.at, bytes: video.bytes + part.size }
    await saveVideo(video)
  }
  function stop() {
    if (recorder.state !== 'inactive') recorder.stop()
  }
  recorder.addEventListener('dataavailable', ({ data }) => {
    if (data.size === 0) return
    const at = Date.now()
    // One after the other: a video with its pieces mixed up does not play.
    writing = writing
      .then(() => write(data, at))
      .catch((err: unknown) => {
        console.error('[videos] cannot keep it on this phone', err)
        if (recorder.state === 'inactive') return
        stop()
        onStopped()
      })
  })
  recorder.start(PART_MS)
  return stop
}

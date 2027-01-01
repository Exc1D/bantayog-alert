import type { Watch } from '../data/job'

/** Every address the two could reach each other by. A slow server must not hold it up. */
const GATHER_MS = 2_000
/** They never found each other: the page is gone, or a network is in between. */
const CONNECT_MS = 20_000
/** A lift, a tunnel. After that the office starts a new try by itself. */
const LOST_MS = 10_000

/** Sharp enough to read a street sign, and little enough for a weak signal. */
const VIDEO_BITS = 600_000

function gathered(peer: RTCPeerConnection): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      if (peer.iceGatheringState === 'complete') resolve()
    }
    peer.addEventListener('icegatheringstatechange', done)
    setTimeout(resolve, GATHER_MS)
    done()
  })
}

async function saveData(peer: RTCPeerConnection): Promise<void> {
  const video = peer.getSenders().find(({ track }) => track?.kind === 'video')
  if (!video) return
  const how = video.getParameters()
  await video.setParameters({
    ...how,
    encodings: how.encodings.map((one) => ({ ...one, maxBitrate: VIDEO_BITS })),
  })
}

export interface Viewer {
  answer: string
  hangUp: () => void
}

export interface Hears {
  /** Whether the picture gets there right now. An answer to the office is not a picture. */
  onLive: (isLive: boolean) => void
  /** That is over. `isLost`: not because they closed the page. */
  onGone: (isLost: boolean) => void
}

/** Shows the picture to one page at the office. */
export async function showTo(
  { offer, iceServers }: Watch,
  stream: MediaStream,
  { onLive, onGone }: Hears,
): Promise<Viewer> {
  const peer = new RTCPeerConnection({ iceServers })
  let timer = setTimeout(gone, CONNECT_MS, true)
  let isGone = false
  function gone(isLost: boolean) {
    clearTimeout(timer)
    if (isGone) return
    isGone = true
    peer.close()
    onGone(isLost)
  }
  const hangUp = () => {
    gone(false)
  }
  peer.addEventListener('connectionstatechange', () => {
    const { connectionState: state } = peer
    if (state === 'failed' || state === 'closed') gone(true)
    if (state === 'connected') {
      clearTimeout(timer)
      onLive(true)
    }
    if (state === 'disconnected') {
      clearTimeout(timer)
      onLive(false)
      timer = setTimeout(gone, LOST_MS, true)
    }
  })
  // It carries nothing. When the page at the office closes, it is the first to say so.
  peer.addEventListener('datachannel', ({ channel }) => {
    channel.addEventListener('close', hangUp)
  })
  try {
    stream.getTracks().forEach((track) => peer.addTrack(track, stream))
    await peer.setRemoteDescription({ type: 'offer', sdp: offer })
    await peer.setLocalDescription(await peer.createAnswer())
    await saveData(peer)
    await gathered(peer)
    return { answer: peer.localDescription?.sdp ?? '', hangUp }
  } catch (err) {
    hangUp()
    throw err
  }
}

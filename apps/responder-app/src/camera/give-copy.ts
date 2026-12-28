import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'

/** A hour of video does not fit into the memory of a phone, so it goes in pieces. */
const PIECE_BYTES = 3 * 1024 * 1024

async function toBase64(piece: Blob): Promise<string> {
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      resolve(reader.result as string)
    }
    reader.onerror = () => {
      reject(reader.error ?? new Error('cannot read the video'))
    }
    reader.readAsDataURL(piece)
  })
  return url.slice(url.indexOf(',') + 1)
}

/** The only folder that other apps may read from: android/app/src/main/res/xml/file_paths.xml. */
const COPIES = { path: 'videos', directory: Directory.Cache }

async function shareFromApp(file: Blob, name: string): Promise<void> {
  // The last copy. Whoever got it may still have been reading until now.
  await Filesystem.rmdir({ ...COPIES, recursive: true }).catch(() => undefined)
  const place = { ...COPIES, path: `${COPIES.path}/${name}` }
  await Filesystem.writeFile({ ...place, data: '', recursive: true })
  for (let at = 0; at < file.size; at += PIECE_BYTES) {
    await Filesystem.appendFile({
      ...{ ...place, data: await toBase64(file.slice(at, at + PIECE_BYTES)) },
    })
  }
  const { uri } = await Filesystem.getUri(place)
  await Share.share({ files: [uri] })
}

function download(file: Blob, name: string): void {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = name
  link.click()
  setTimeout(() => {
    URL.revokeObjectURL(link.href)
  }, 60_000)
}

/** Closed without choosing anybody. */
const isChangedMind = (err: unknown) =>
  err instanceof Error && (err.name === 'AbortError' || /cancel/i.test(err.message))

/** Bluetooth, a cable, a message: however their office wants to have it. */
export async function giveCopy(file: Blob, name: string): Promise<void> {
  const copy = new File([file], name, { type: file.type })
  try {
    if (Capacitor.isNativePlatform()) await shareFromApp(file, name)
    // Not on every computer.
    else if ((navigator as Partial<Navigator>).canShare?.({ files: [copy] })) {
      await navigator.share({ files: [copy] })
    } else download(file, name)
  } catch (err) {
    if (!isChangedMind(err)) throw err
  }
}

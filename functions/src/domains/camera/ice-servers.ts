import { z } from 'zod'

/**
 * The picture goes from the phone straight to the office: nobody pays for that, and
 * nobody keeps it. For that the two only have to find each other (STUN, free). Some
 * mobile networks do not let them; then it goes through Cloudflare's relay (TURN).
 */
const DIRECT: IceServer[] = [{ urls: ['stun:stun.cloudflare.com:3478'] }]

const answer = z.object({
  iceServers: z.array(
    z.object({
      urls: z.array(z.string()),
      username: z.string().optional(),
      credential: z.string().optional(),
    }),
  ),
})
type IceServer = z.infer<typeof answer>['iceServers'][number]

const HOUR_MS = 60 * 60_000
/** Longer than any job, counted from the last moment it is handed out. */
const LASTS_S = 13 * 60 * 60
const PATIENCE_MS = 4_000

let known: { servers: IceServer[]; until: number } | undefined

async function askCloudflare(keyId: string, token: string): Promise<IceServer[]> {
  const url = `https://rtc.live.cloudflare.com/v1/turn/keys/${keyId}/credentials/generate-ice-servers`
  const response = await fetch(url, {
    ...{ method: 'POST', body: JSON.stringify({ ttl: LASTS_S }) },
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(PATIENCE_MS),
  })
  if (!response.ok) throw new Error(`the relay said ${String(response.status)}`)
  return answer.parse(await response.json()).iceServers
}

/** TURN_KEY_ID and TURN_KEY_API_TOKEN: from the Cloudflare dashboard, Realtime, TURN Server. */
export async function iceServers(): Promise<IceServer[]> {
  const { TURN_KEY_ID, TURN_KEY_API_TOKEN } = process.env
  if (!TURN_KEY_ID || !TURN_KEY_API_TOKEN) return DIRECT
  if (known && known.until > Date.now()) return known.servers
  try {
    const servers = await askCloudflare(TURN_KEY_ID, TURN_KEY_API_TOKEN)
    known = { servers, until: Date.now() + HOUR_MS }
    return servers
  } catch (err) {
    console.error('[camera] no relay, only the direct way', err)
    return DIRECT
  }
}

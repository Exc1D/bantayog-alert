import type { DocumentData, Firestore, Transaction } from 'firebase-admin/firestore'
import { sendFcmToResponder } from '../ops/fcm-send.js'
import { isActiveTeamStatus } from './dispatch-scope.js'

/**
 * A team that asked for more help cannot see the other teams. Without this it stands
 * there and does not know if anybody comes. Every change of a team runs through here,
 * whoever made it, so that what it reads is never older than the truth.
 */
type HelpState = 'called' | 'coming' | 'there' | 'cannot_come'

const STATES: Record<string, HelpState> = {
  pending: 'called',
  escalated: 'called',
  accepted: 'coming',
  acknowledged: 'coming',
  en_route: 'coming',
  on_scene: 'there',
}
/** The best news first. */
const BEST: HelpState[] = ['there', 'coming', 'called']

interface Help {
  state: HelpState
  who: string[]
}
interface Told extends Help {
  dispatchId: string
  reportId: string
  uid: string
}

const agencyOf = (team: DocumentData) =>
  (team.assignedTo as { agencyId?: string } | undefined)?.agencyId ?? ''

/** Only who was sent after they asked: the others were there or on their way already. */
function helpFor(asker: DocumentData, others: DocumentData[]): Help | null {
  const asked = Number(asker.backupRequestedAt)
  const sent = others.filter((team) => Number(team.dispatchedAt) > asked)
  const state = BEST.find((one) => sent.some(({ status }) => STATES[status as string] === one))
  if (state) {
    const them = sent.filter(({ status }) => STATES[status as string] === state)
    return { state, who: [...new Set(them.map(agencyOf))].sort() }
  }
  const before = asker.help as (Help & { at: number }) | undefined
  const isWaiting = before && before.at > asked && before.state !== 'there'
  return isWaiting ? { state: 'cannot_come', who: before.who } : null
}

/** The names people know: BFP, PNP, Daet MDRRMO. */
async function namesOf(tx: Transaction, db: Firestore, ids: string[]): Promise<string[]> {
  const agencies = await Promise.all(ids.map((id) => tx.get(db.collection('agencies').doc(id))))
  return agencies.map((agency, i) => {
    const { shortCode, displayName } = agency.data() ?? {}
    const code = shortCode === 'OTHER' ? undefined : (shortCode as string | undefined)
    return code ?? (displayName as string | undefined) ?? (ids[i] ?? '').toUpperCase()
  })
}

const isSame = (a: Help, b: Help) => a.state === b.state && a.who.join() === b.who.join()

export async function updateHelpComing(
  db: Firestore,
  { reportId, now }: { reportId: string; now: number },
): Promise<Told[]> {
  return db.runTransaction(async (tx) => {
    const { docs } = await tx.get(db.collection('dispatches').where('reportId', '==', reportId))
    const askers = docs.filter((doc) => {
      const { status, backupRequestedAt } = doc.data()
      return isActiveTeamStatus(status) && backupRequestedAt !== undefined
    })
    const found = await Promise.all(
      askers.map(async (doc) => {
        const others = docs.filter(({ id }) => id !== doc.id).map((other) => other.data())
        const help = helpFor(doc.data(), others)
        if (!help) return []
        // Kept from last time, these are names already.
        const who = help.state === 'cannot_come' ? help.who : await namesOf(tx, db, help.who)
        return [{ doc, help: { ...help, who } }]
      }),
    )
    return found.flat().flatMap(({ doc, help }) => {
      const asker = doc.data()
      const before = asker.help as (Help & { at: number }) | undefined
      if (before && before.at > Number(asker.backupRequestedAt) && isSame(before, help)) return []
      tx.update(doc.ref, { help: { ...help, at: now } })
      const { uid } = asker.assignedTo as { uid: string }
      return [{ ...help, dispatchId: doc.id, reportId, uid }]
    })
  })
}

const NEWS: Partial<
  Record<HelpState, (who: string) => { en: [string, string]; fil: [string, string] }>
> = {
  coming: (who) => ({
    en: ['More help is coming', `${who} said yes. They are coming to you.`],
    fil: ['May parating na tulong', `Pumayag ang ${who}. Papunta na sila sa inyo.`],
  }),
  cannot_come: (who) => ({
    en: ['The other team cannot come', `${who} cannot come. Call the office.`],
    fil: [
      'Hindi makakapunta ang isa pang team',
      `Hindi makakapunta ang ${who}. Tawagan ang opisina.`,
    ],
  }),
}

/** After the transaction. Only what they would want to be woken for: hands are full there. */
export async function pushHelpComing(told: Told[]): Promise<void> {
  await Promise.all(
    told.map(async ({ state, who, uid, dispatchId, reportId }) => {
      const words = NEWS[state]?.(who.join(', '))
      if (!words) return
      const [title, body] = words.en
      const [filTitle, filBody] = words.fil
      await sendFcmToResponder({
        ...{ uid, title, body, fil: { title: filTitle, body: filBody } },
        data: { kind: 'news', dispatchId, reportId },
      })
    }),
  )
}

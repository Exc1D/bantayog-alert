import type { MyReport } from '../components/MapTab/types.js'
import type { MessageKey } from './translations.js'

export const TRACKING_STAGE_IDS = [
  'saved',
  'received',
  'being_reviewed',
  'response_coordinated',
  'addressed',
] as const

export type TrackingStageId = (typeof TRACKING_STAGE_IDS)[number] | 'not_accepted'
export type TrackingStageState = 'reached' | 'current' | 'upcoming'

export interface TrackingStage {
  id: TrackingStageId
  state: TrackingStageState
  detail?: MessageKey
}

/** When a status was reached, as requestLookup returns it. */
export interface StatusHistoryEntry {
  status: string
  at: number
}

// Every text here is a message key; the screen translates it.
// What the citizen most wants to know is that a person saw the report and
// when help moved: plain titles for each step, with its real time.
const HISTORY_TITLES: Partial<Record<string, MessageKey>> = {
  awaiting_verify: 'track.history.seen',
  verified: 'track.history.verified',
  assigned: 'track.fine.assigned',
  acknowledged: 'track.history.confirmed',
  en_route: 'track.history.onTheWay',
  on_scene: 'track.history.atScene',
}

// "Report received" (the submit time) already covers these.
const RECEIPT_STATUSES = new Set(['draft_inbox', 'new'])

export interface TrackingNarrativeEvent {
  at: number
  detail: MessageKey
  title: MessageKey
}

export interface TrackingTimeline {
  currentStage: TrackingStageId
  events: TrackingNarrativeEvent[]
  explanation: MessageKey
  fineStatus: MessageKey
  headline: MessageKey
  nextStep: MessageKey
  stages: TrackingStage[]
}

interface StatusConfig {
  currentStage: TrackingStageId
  explanation: MessageKey
  fineStatus: MessageKey
  headline: MessageKey
  nextStep: MessageKey
  reachedStages: readonly TrackingStageId[]
}

const DEFAULT_CONFIG: StatusConfig = {
  currentStage: 'received',
  explanation: 'track.explain.unavailable',
  fineStatus: 'track.fine.unavailable',
  headline: 'track.head.received',
  nextStep: 'track.next.checkAgain',
  reachedStages: ['saved'],
}

const STATUS_CONFIG: Record<string, StatusConfig> = {
  queued: {
    currentStage: 'saved',
    explanation: 'track.explain.autoSend',
    fineStatus: 'track.fine.savedOffline',
    headline: 'track.head.savedPhone',
    nextStep: 'track.next.keepDevice',
    reachedStages: [],
  },
  draft_inbox: {
    currentStage: 'saved',
    explanation: 'track.explain.autoSend',
    fineStatus: 'track.fine.savedOffline',
    headline: 'track.head.savedPhone',
    nextStep: 'track.next.keepDevice',
    reachedStages: [],
  },
  new: {
    currentStage: 'received',
    explanation: 'track.explain.reachedSystem',
    fineStatus: 'track.fine.received',
    headline: 'track.head.received',
    nextStep: 'track.next.watchVerify',
    reachedStages: ['saved'],
  },
  awaiting_verify: {
    currentStage: 'being_reviewed',
    explanation: 'track.explain.operatorChecking',
    fineStatus: 'track.fine.awaitingVerify',
    headline: 'track.head.received',
    nextStep: 'track.next.watchVerify',
    reachedStages: ['saved', 'received'],
  },
  verified: {
    currentStage: 'being_reviewed',
    explanation: 'track.explain.beingHandled',
    fineStatus: 'track.fine.verified',
    headline: 'track.head.verified',
    nextStep: 'track.next.watchResponder',
    reachedStages: ['saved', 'received'],
  },
  reopened: {
    currentStage: 'being_reviewed',
    explanation: 'track.explain.reopened',
    fineStatus: 'track.fine.reopened',
    headline: 'track.head.reviewAgain',
    nextStep: 'track.next.watchNext',
    reachedStages: ['saved', 'received'],
  },
  assigned: {
    currentStage: 'response_coordinated',
    explanation: 'track.explain.staySafe',
    fineStatus: 'track.fine.assigned',
    headline: 'track.head.assigned',
    nextStep: 'track.next.callIfChanges',
    reachedStages: ['saved', 'received', 'being_reviewed'],
  },
  acknowledged: {
    currentStage: 'response_coordinated',
    explanation: 'track.explain.staySafe',
    fineStatus: 'track.fine.acknowledged',
    headline: 'track.head.assigned',
    nextStep: 'track.next.callIfChanges',
    reachedStages: ['saved', 'received', 'being_reviewed'],
  },
  en_route: {
    currentStage: 'response_coordinated',
    explanation: 'track.explain.staySafe',
    fineStatus: 'track.fine.enRoute',
    headline: 'track.head.onTheWay',
    nextStep: 'track.next.keepCode',
    reachedStages: ['saved', 'received', 'being_reviewed'],
  },
  on_scene: {
    currentStage: 'response_coordinated',
    explanation: 'track.explain.onScene',
    fineStatus: 'track.fine.onScene',
    headline: 'track.head.onScene',
    nextStep: 'track.next.stayClear',
    reachedStages: ['saved', 'received', 'being_reviewed'],
  },
  resolved: {
    currentStage: 'addressed',
    explanation: 'track.explain.complete',
    fineStatus: 'track.fine.resolved',
    headline: 'track.head.resolved',
    nextStep: 'track.next.helped',
    reachedStages: ['saved', 'received', 'being_reviewed', 'response_coordinated'],
  },
  closed: {
    currentStage: 'addressed',
    explanation: 'track.explain.complete',
    fineStatus: 'track.fine.closed',
    headline: 'track.head.resolved',
    nextStep: 'track.next.helped',
    reachedStages: ['saved', 'received', 'being_reviewed', 'response_coordinated'],
  },
  rejected: {
    currentStage: 'not_accepted',
    explanation: 'track.explain.notConfirmed',
    fineStatus: 'track.fine.notAccepted',
    headline: 'track.head.notVerified',
    nextStep: 'track.next.resubmitClearer',
    reachedStages: ['saved', 'received', 'being_reviewed'],
  },
  cancelled: {
    currentStage: 'addressed',
    explanation: 'track.explain.withdrawn',
    fineStatus: 'track.fine.withdrawn',
    headline: 'track.head.withdrawn',
    nextStep: 'track.next.resubmitNew',
    reachedStages: ['saved', 'received'],
  },
  cancelled_false_report: {
    currentStage: 'addressed',
    explanation: 'track.explain.withdrawn',
    fineStatus: 'track.fine.withdrawn',
    headline: 'track.head.withdrawn',
    nextStep: 'track.next.resubmitNew',
    reachedStages: ['saved', 'received'],
  },
  merged_as_duplicate: {
    currentStage: 'addressed',
    explanation: 'track.explain.merged',
    fineStatus: 'track.fine.merged',
    headline: 'track.head.merged',
    nextStep: 'track.next.mainRecord',
    reachedStages: ['saved', 'received', 'being_reviewed'],
  },
}

function buildStages(config: StatusConfig): TrackingStage[] {
  const stageIds: readonly TrackingStageId[] =
    config.currentStage === 'not_accepted'
      ? ['saved', 'received', 'being_reviewed', 'not_accepted']
      : TRACKING_STAGE_IDS
  const reached = new Set(config.reachedStages)

  return stageIds.map((id) => {
    if (id === config.currentStage) {
      return { id, state: 'current', detail: config.fineStatus }
    }
    return { id, state: reached.has(id) ? 'reached' : 'upcoming' }
  })
}

function historyEvents(history: readonly StatusHistoryEntry[]): TrackingNarrativeEvent[] {
  const seen = new Set<string>()
  const events: TrackingNarrativeEvent[] = []
  for (const entry of history) {
    if (RECEIPT_STATUSES.has(entry.status) || seen.has(entry.status)) continue
    seen.add(entry.status)
    const config = STATUS_CONFIG[entry.status] ?? DEFAULT_CONFIG
    events.push({
      at: entry.at,
      detail: config.explanation,
      title: HISTORY_TITLES[entry.status] ?? config.headline,
    })
  }
  return events
}

function buildEvents(
  report: MyReport,
  config: StatusConfig,
  history: readonly StatusHistoryEntry[],
): TrackingNarrativeEvent[] {
  const isSaved = config.currentStage === 'saved'
  const events: TrackingNarrativeEvent[] = [
    {
      at: report.submittedAt,
      detail: isSaved ? 'track.event.storedSafely' : 'track.event.recorded',
      title: isSaved ? 'track.head.savedPhone' : 'track.event.received',
    },
  ]

  // The history read and the live status can disagree for a moment: never show
  // a step the live status has not reached yet.
  const lastStatusAt = report.lastStatusAt
  const settled = lastStatusAt ? history.filter((entry) => entry.at <= lastStatusAt) : history
  events.push(...historyEvents(settled))

  // The history has not caught up, is offline, or comes from an older server:
  // date the current status from the report itself.
  const isCurrentDated = settled.some((entry) => entry.status === report.status)
  if (!isCurrentDated && lastStatusAt && lastStatusAt > report.submittedAt) {
    events.push({
      at: lastStatusAt,
      detail: config.explanation,
      title: HISTORY_TITLES[report.status] ?? config.headline,
    })
  }

  return events
}

export function buildTrackingTimeline(
  report: MyReport,
  history: readonly StatusHistoryEntry[] = [],
): TrackingTimeline {
  const config = STATUS_CONFIG[report.status] ?? DEFAULT_CONFIG
  return {
    currentStage: config.currentStage,
    events: buildEvents(report, config, history),
    explanation: config.explanation,
    fineStatus: config.fineStatus,
    headline: config.headline,
    nextStep: config.nextStep,
    stages: buildStages(config),
  }
}

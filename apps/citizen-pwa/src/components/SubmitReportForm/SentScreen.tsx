import { skyForHour, type Sky } from '@bantayog/shared-ui/sky'
import { useEffect } from 'react'
import { MessageSquare, Phone, Share2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useLanguage } from '../../hooks/useLanguage.js'
import { hasOwnHotline, useMunicipalityContact } from '../../hooks/useMunicipalityContact.js'
import type { SubmissionState } from '../../hooks/useSubmissionMachine.js'
import { useToast } from '../../hooks/useToast.js'
import { shareText } from '../../lib/share-text.js'
import { useHaptics } from '../../lib/haptics.js'
import { useRinging } from '../../lib/ringing.js'
import type { Draft } from '../../services/draft-store.js'
import { buildSmsReportBody } from '../../services/sms-report-body.js'
import type { MessageKey } from '../../utils/translations.js'
import type { BantayMood } from '@bantayog/shared-ui/bantay'
import { RingOffer } from '../RingOffer.js'
import { SceneHeader } from '../SceneHeader.js'
import { nearestTown } from './place.js'
import { QUESTION_CLASS, ReportScreen } from './ReportHeader.js'

type Outcome = Exclude<SubmissionState, 'idle' | 'submitting'>

const TEXTS: Record<Outcome, { title: MessageKey; body: MessageKey }> = {
  server_confirmed: { title: 'sent.title', body: 'sent.body' },
  queued: { title: 'sent.queued', body: 'sent.queuedBody' },
  failed_retryable: { title: 'sent.retry', body: 'sent.retryBody' },
  failed_terminal: { title: 'sent.failed', body: 'sent.failedBody' },
}

/** Someone is trapped or hurt: a report on its own brings nobody faster, a saved one brings nobody. */
const UNSENT_URGENT = { title: 'sent.unsentUrgent', body: 'sent.unsentUrgentBody' } as const
const URGENT_TEXTS: typeof TEXTS = {
  server_confirmed: { title: 'sent.urgent', body: 'sent.urgentBody' },
  queued: UNSENT_URGENT,
  failed_retryable: UNSENT_URGENT,
  failed_terminal: TEXTS.failed_terminal,
}

const NEXT_STEPS: readonly { title: MessageKey; body: MessageKey }[] = [
  { title: 'sent.next.read', body: 'sent.next.readBody' },
  { title: 'sent.next.help', body: 'sent.next.helpBody' },
  { title: 'sent.next.follow', body: 'sent.next.followBody' },
]

/** Bantay is only glad when the report arrived and nobody is waiting for rescue. */
function sceneFor(outcome: Outcome, isUrgent: boolean): { sky: Sky; mood: BantayMood } {
  if (outcome === 'failed_terminal') return { sky: 'emergency', mood: 'alarm' }
  if (outcome === 'server_confirmed') {
    if (isUrgent) return { sky: 'emergency', mood: 'alert' }
    return { sky: skyForHour(new Date().getHours()), mood: 'happy' }
  }
  return isUrgent ? { sky: 'emergency', mood: 'alarm' } : { sky: 'active', mood: 'alert' }
}

export function SendingScreen() {
  const { t } = useLanguage()
  return (
    <ReportScreen>
      <SceneHeader
        isAlertNamed={false}
        title={t('sent.sending')}
        sky="active"
        mood="alert"
        isCompact
      >
        <p role="status" className="mt-1">
          {t('sent.sendingBody')}
        </p>
      </SceneHeader>
    </ReportScreen>
  )
}

function needsRescue({ triage }: Draft): boolean {
  return triage?.peopleInjured === true || triage?.peopleTrapped === true
}

/** The office to call, and the one that has the report. */
function useOffice(draft: Draft) {
  // Without a typed town the server decides whose report it is, so only the
  // number to call is guessed here, never who received the report.
  const townId = draft.municipalityId ?? (draft.location && nearestTown(draft.location)?.id)
  const contact = useMunicipalityContact(townId)
  const isNamed = draft.municipalityId && hasOwnHotline(contact, draft.municipalityId)
  return { contact, receiver: isNamed ? contact.label : 'MDRRMO' }
}

/** What happened to the report, and the one best thing to do next. */
export function SentScreen({
  outcome,
  draft,
  secret,
  onRetry,
}: {
  outcome: Outcome
  draft: Draft
  secret: string | null
  onRetry: () => void
}) {
  const { t } = useLanguage()
  const { success } = useHaptics()
  const { contact, receiver } = useOffice(draft)
  const isUrgent = needsRescue(draft)
  const hasArrived = outcome === 'server_confirmed'
  const { title, body } = (isUrgent ? URGENT_TEXTS : TEXTS)[outcome]
  const office = hasArrived ? receiver : contact.label

  useEffect(() => {
    if (hasArrived) success()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the news changes
  }, [hasArrived])

  return (
    <ReportScreen>
      <SceneHeader title={t(title, { office })} {...sceneFor(outcome, isUrgent)} isCompact>
        <p role={hasArrived ? 'status' : 'alert'} className="mt-1">
          {t(body, { office })}
        </p>
      </SceneHeader>
      <div className="grid grid-cols-1 gap-7 px-4 pb-10 pt-5 text-surface-900">
        {hasArrived ? (
          <Arrived draft={draft} secret={secret} isUrgent={isUrgent} contact={contact} />
        ) : (
          <>
            <SendAnotherWay
              {...contact}
              isUrgent={isUrgent}
              smsBody={buildSmsReportBody(draft)}
              onRetry={outcome === 'failed_terminal' ? null : onRetry}
            />
            <Codes publicRef={draft.publicRef} secret={null} />
          </>
        )}
        <Link to="/" className="btn btn--secondary btn--full no-underline">
          {t('sent.home')}
        </Link>
      </div>
    </ReportScreen>
  )
}

function Arrived({
  draft: { publicRef },
  secret,
  isUrgent,
  contact,
}: {
  draft: Draft
  secret: string | null
  isUrgent: boolean
  contact: { hotline: string; label: string }
}) {
  const { t } = useLanguage()
  // The page of the report stays one tap away. A phone that does not ring misses the answer.
  const ringing = useRinging()
  const isMain = !isUrgent && ringing !== 'ask' && ringing !== 'off'
  return (
    <>
      {isUrgent ? <CallNow {...contact} /> : null}
      <Link
        to={`/track/${encodeURIComponent(publicRef)}`}
        className={`btn btn--full no-underline ${isMain ? 'btn--primary' : 'btn--secondary'}`}
      >
        {t('sent.track')}
      </Link>
      <RingOffer about="report" isQuiet={isUrgent} />
      <Codes publicRef={publicRef} secret={secret} />
      <WhatHappensNext />
      {isUrgent ? null : <CallOffice {...contact} />}
    </>
  )
}

function Call911({ isLarge = false }: { isLarge?: boolean }) {
  const { t } = useLanguage()
  return (
    <a
      href="tel:911"
      className={`btn btn--red btn--full no-underline ${isLarge ? 'min-h-16 text-xl' : ''}`}
    >
      <Phone size={isLarge ? 24 : 20} aria-hidden="true" />
      {t('fast.call911')}
    </a>
  )
}

function CallNow({ hotline, label }: { hotline: string; label: string }) {
  return (
    <div className="-mb-4 grid grid-cols-1 gap-3">
      <Call911 isLarge />
      <CallOffice hotline={hotline} label={label} />
    </div>
  )
}

function CallOffice({ hotline, label }: { hotline: string; label: string }) {
  const { t } = useLanguage()
  return (
    <a
      href={`tel:${hotline.replace(/[^\d+]/g, '')}`}
      className="btn btn--secondary btn--full text-center no-underline"
    >
      <Phone size={20} aria-hidden="true" className="shrink-0" />
      {t('home.contacts.callLabel', { label })}
    </a>
  )
}

/**
 * The app could not send it yet: a call or a text may still get through. When
 * someone is hurt or trapped those come first, and trying the app again last.
 */
function SendAnotherWay({
  hotline,
  label,
  isUrgent,
  smsBody,
  onRetry,
}: {
  hotline: string
  label: string
  isUrgent: boolean
  smsBody: string
  onRetry: (() => void) | null
}) {
  const { t } = useLanguage()
  const retry = onRetry ? (
    <button
      type="button"
      onClick={onRetry}
      className={`btn btn--full ${isUrgent ? 'btn--secondary' : 'btn--primary'}`}
    >
      {t('sent.tryNow')}
    </button>
  ) : null
  const text = <TextOffice hotline={hotline} smsBody={smsBody} isMain={isUrgent} />
  const call = <CallOffice hotline={hotline} label={label} />
  if (isUrgent) {
    return (
      <div className="grid grid-cols-1 gap-3">
        <Call911 isLarge />
        {text}
        {call}
        {retry}
      </div>
    )
  }
  return (
    <div className="grid grid-cols-1 gap-3">
      {retry}
      <Call911 />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-3">
        {call}
        {text}
      </div>
    </div>
  )
}

function TextOffice({
  hotline,
  smsBody,
  isMain,
}: {
  hotline: string
  smsBody: string
  isMain: boolean
}) {
  const { t } = useLanguage()
  const number = hotline.replace(/[^\d+]/g, '')
  // iPhones expect "&" before the text, every other phone "?".
  const separator = /iPad|iPhone|iPod/.test(navigator.userAgent) ? '&' : '?'
  return (
    <a
      href={`sms:${number}${separator}body=${encodeURIComponent(smsBody)}`}
      className={`btn btn--full min-h-14 text-center no-underline ${isMain ? 'btn--primary' : 'btn--secondary'}`}
    >
      <MessageSquare size={20} aria-hidden="true" className="shrink-0" />
      {t('sent.sms')}
    </a>
  )
}

/** Easier to copy by hand. The lookup screen ignores the spaces. */
function inFours(code: string): string {
  return code.replace(/(.{4})(?=.)/g, '$1 ')
}

function Codes({ publicRef, secret }: { publicRef: string; secret: string | null }) {
  const { t } = useLanguage()
  const { toast } = useToast()

  async function keepCopy(code: string): Promise<void> {
    const text = t('sent.copyText', {
      ref: publicRef,
      code,
      link: `${window.location.origin}/track/${encodeURIComponent(publicRef)}`,
    })
    // The share sheet can send it to a relative or a notes app.
    const result = await shareText(text)
    if (result === 'copied') toast(t('secret.copied'), 'success')
    if (result === 'failed') toast(t('secret.copyFailed'), 'error')
  }

  return (
    <section
      aria-label={t('sent.codes')}
      className="rounded-3xl bg-surface-100 p-4 text-base [&_p]:m-0"
    >
      <p>
        {t('sent.reportNumber')} <span className="font-mono text-lg font-bold">{publicRef}</span>
      </p>
      {secret ? (
        <>
          <p className="mt-4 font-bold">{t('secret.title')}</p>
          <code className="mt-1.5 flex min-h-12 items-center break-all rounded-2xl bg-white px-4 font-mono text-[min(1.125rem,5vw)] font-bold">
            {inFours(secret)}
          </code>
          <p className="mt-2 text-sm leading-snug text-surface-700">{t('secret.save')}</p>
          <button
            type="button"
            onClick={() => void keepCopy(secret)}
            className="btn btn--secondary btn--full mt-3"
          >
            <Share2 size={20} aria-hidden="true" />
            {t('sent.keepCopy')}
          </button>
        </>
      ) : null}
    </section>
  )
}

function WhatHappensNext() {
  const { t } = useLanguage()
  return (
    <section aria-labelledby="sent-next">
      <h2 id="sent-next" className={QUESTION_CLASS}>
        {t('sent.next')}
      </h2>
      <ol className="m-0 mt-3 grid list-none grid-cols-1 gap-4 p-0">
        {NEXT_STEPS.map(({ title, body }, index) => (
          <li key={title} className="flex gap-3">
            <span
              aria-hidden="true"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FFC93C] font-display text-xl font-extrabold"
            >
              {index + 1}
            </span>
            <span className="min-w-0 break-words">
              <span className="block text-base font-bold leading-tight">{t(title)}</span>
              <span className="block text-[0.9375rem] leading-snug text-surface-700">
                {t(body)}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}

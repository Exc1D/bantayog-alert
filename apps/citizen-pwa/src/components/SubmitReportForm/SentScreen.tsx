import { useEffect, useState, type ReactNode } from 'react'
import { Copy, MessageSquare, Phone } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useFcmToken } from '../../hooks/useFcmToken.js'
import { useLanguage } from '../../hooks/useLanguage.js'
import { hasOwnHotline, useMunicipalityContact } from '../../hooks/useMunicipalityContact.js'
import type { SubmissionState } from '../../hooks/useSubmissionMachine.js'
import { useToast } from '../../hooks/useToast.js'
import { useHaptics } from '../../lib/haptics.js'
import type { Draft } from '../../services/draft-store.js'
import { buildSmsReportBody } from '../../services/sms-report-body.js'
import type { MessageKey } from '../../utils/translations.js'
import type { BantayMood } from '../HomeTab/Bantay.js'
import { skyForHour, type Sky } from '../HomeTab/TownScene.js'
import { useAccount } from '../ProfileTab/useAccount.js'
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

const NEXT_STEPS: readonly { title: MessageKey; body: MessageKey }[] = [
  { title: 'sent.next.read', body: 'sent.next.readBody' },
  { title: 'sent.next.help', body: 'sent.next.helpBody' },
  { title: 'sent.next.follow', body: 'sent.next.followBody' },
]

/** Bantay is only glad when the report arrived and nobody is waiting for rescue. */
function sceneFor(outcome: Outcome, isUrgent: boolean): { sky: Sky; mood: BantayMood } {
  if (outcome === 'failed_terminal') return { sky: 'emergency', mood: 'alarm' }
  if (outcome === 'server_confirmed' && !isUrgent) {
    return { sky: skyForHour(new Date().getHours()), mood: 'happy' }
  }
  return { sky: 'active', mood: 'alert' }
}

export function SendingScreen() {
  const { t } = useLanguage()
  return (
    <ReportScreen>
      <SceneHeader title={t('sent.sending')} sky="active" mood="alert" isCompact>
        <p role="status" className="mt-1">
          {t('sent.sendingBody')}
        </p>
      </SceneHeader>
    </ReportScreen>
  )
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
  // Without a typed town the server decides whose report it is, so only the
  // number to call is guessed here, never who received the report.
  const townId = draft.municipalityId ?? (draft.location && nearestTown(draft.location)?.id)
  const contact = useMunicipalityContact(townId)
  const receiver =
    draft.municipalityId && hasOwnHotline(contact, draft.municipalityId) ? contact.label : 'MDRRMO'
  const { peopleInjured = false, peopleTrapped = false } = draft.triage ?? {}
  const isUrgent = peopleInjured || peopleTrapped
  const hasArrived = outcome === 'server_confirmed'
  const { title, body } = TEXTS[outcome]

  useEffect(() => {
    if (hasArrived) success()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the news changes
  }, [hasArrived])

  return (
    <ReportScreen>
      <SceneHeader title={t(title)} {...sceneFor(outcome, isUrgent)} isCompact>
        <p role={hasArrived ? 'status' : 'alert'} className="mt-1">
          {t(body, { office: hasArrived ? receiver : contact.label })}
        </p>
      </SceneHeader>
      <div className="grid grid-cols-1 gap-7 px-4 pb-10 pt-5 text-surface-900">
        {hasArrived ? (
          <Link
            to={`/track/${encodeURIComponent(draft.publicRef)}`}
            className="btn btn--primary btn--full no-underline"
          >
            {t('sent.track')}
          </Link>
        ) : (
          <SendAnotherWay
            hotline={contact.hotline}
            office={contact.label}
            smsBody={buildSmsReportBody(draft)}
          >
            {outcome === 'failed_terminal' ? null : (
              <button type="button" onClick={onRetry} className="btn btn--primary btn--full">
                {t('sent.tryNow')}
              </button>
            )}
          </SendAnotherWay>
        )}
        <Codes publicRef={draft.publicRef} secret={hasArrived ? secret : null} />
        {hasArrived ? <WhatHappensNext /> : null}
        {hasArrived ? <NotificationOffer /> : null}
        <Link to="/" className="btn btn--secondary btn--full no-underline">
          {t('sent.home')}
        </Link>
      </div>
    </ReportScreen>
  )
}

/** The app could not send it yet: a call or a text may still get through. */
function SendAnotherWay({
  hotline,
  office,
  smsBody,
  children,
}: {
  hotline: string
  office: string
  smsBody: string
  children: ReactNode
}) {
  const { t } = useLanguage()
  const number = hotline.replace(/[^\d+]/g, '')
  // iPhones expect "&" before the text, every other phone "?".
  const separator = /iPad|iPhone|iPod/.test(navigator.userAgent) ? '&' : '?'
  return (
    <div className="grid grid-cols-1 gap-3">
      {children}
      <a href="tel:911" className="btn btn--red btn--full no-underline">
        <Phone size={20} aria-hidden="true" />
        {t('fast.call911')}
      </a>
      <div className="grid grid-cols-2 gap-3">
        <a href={`tel:${number}`} className="btn btn--secondary text-center no-underline">
          <Phone size={20} aria-hidden="true" className="shrink-0" />
          {t('home.contacts.callLabel', { label: office })}
        </a>
        <a
          href={`sms:${number}${separator}body=${encodeURIComponent(smsBody)}`}
          className="btn btn--secondary text-center no-underline"
        >
          <MessageSquare size={20} aria-hidden="true" className="shrink-0" />
          {t('sent.sms')}
        </a>
      </div>
    </div>
  )
}

function Codes({ publicRef, secret }: { publicRef: string; secret: string | null }) {
  const { t } = useLanguage()
  const { toast } = useToast()

  async function copy(code: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(code)
      toast(t('secret.copied'), 'success')
    } catch {
      toast(t('secret.copyFailed'), 'error')
    }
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
          <div className="mt-1.5 flex gap-2">
            <code className="flex min-h-12 min-w-0 flex-1 items-center break-all rounded-2xl bg-white px-4 font-mono text-lg font-bold">
              {secret}
            </code>
            <button
              type="button"
              aria-label={t('secret.copyAria')}
              onClick={() => void copy(secret)}
              className="chunky flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-0 bg-brand-600 pb-1 text-white"
            >
              <Copy size={22} aria-hidden="true" />
            </button>
          </div>
          <p className="mt-2 text-sm leading-snug text-surface-700">{t('secret.save')}</p>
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
            <span>
              <span className="block text-base font-bold leading-tight">{t(title)}</span>
              <span className="block text-[15px] leading-snug text-surface-700">{t(body)}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}

/** Only for people with an account: notifications are tied to one. */
function NotificationOffer() {
  const { t } = useLanguage()
  const { isRegistered } = useAccount()
  const { permission, requestPermission } = useFcmToken()
  const [isAsking, setIsAsking] = useState(false)
  const [hasError, setHasError] = useState(false)

  async function ask(): Promise<void> {
    setIsAsking(true)
    const isOn = await requestPermission().catch(() => false)
    setHasError(!isOn)
    setIsAsking(false)
  }

  if (!isRegistered || (permission !== 'default' && !hasError)) return null
  return (
    <section className="rounded-3xl bg-surface-100 p-4 [&_p]:m-0">
      <p className={QUESTION_CLASS}>{t('notify.title')}</p>
      <p className="mt-1 text-base leading-snug">{t('notify.body')}</p>
      {hasError ? (
        <p role="alert" className="mt-2 text-base font-bold text-danger-600">
          {t('notify.error')}
        </p>
      ) : null}
      <button
        type="button"
        onClick={() => void ask()}
        disabled={isAsking}
        className="btn btn--primary btn--full mt-3"
      >
        {isAsking ? t('notify.asking') : hasError ? t('common.tryAgain') : t('notify.accept')}
      </button>
    </section>
  )
}

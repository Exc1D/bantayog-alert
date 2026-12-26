import { useEffect, useRef } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useLanguage } from '../../hooks/useLanguage.js'
import { useSubmissionMachine } from '../../hooks/useSubmissionMachine.js'
import type { Draft } from '../../services/draft-store.js'
import { CheckStep } from './CheckStep.js'
import { FastReport } from './FastReport.js'
import { SendingScreen, SentScreen } from './SentScreen.js'
import {
  EMPTY_STEP1_DATA,
  useReportWizard,
  type Step1Data,
  type Step2Data,
} from './useReportWizard.js'
import { WhatStep } from './WhatStep.js'
import { WhereStep } from './WhereStep.js'

type Wizard = ReturnType<typeof useReportWizard>

export function SubmitReportForm() {
  const navigate = useNavigate()
  const { t } = useLanguage()
  const [searchParams] = useSearchParams()
  const { key } = useLocation()
  const wizard = useReportWizard({
    linkedNeed: searchParams.get('need'),
    linkedType: searchParams.get('type'),
    onNavigateHome: () => {
      // "default" is the first page of the visit: there is nothing behind it.
      if (key === 'default') void navigate('/')
      else void navigate(-1)
    },
  })

  if (!wizard.hasLoadedSnapshot) {
    return (
      <div role="status" aria-label={t('wizard.loading')} className="min-h-[100dvh] bg-white" />
    )
  }

  if (wizard.draft) {
    return (
      <Submission
        draft={wizard.draft}
        secret={wizard.secret}
        onSuccess={wizard.handleSubmissionSuccess}
      />
    )
  }

  if (wizard.fastReportPreset) {
    return (
      <FastReport
        preset={wizard.fastReportPreset}
        onBack={wizard.handleFastBack}
        onSubmit={(what, where) => void wizard.handleFastSubmit(what, where)}
        isSubmitting={wizard.isCreatingDraft}
        hasError={wizard.hasDraftError}
      />
    )
  }

  return <Questions wizard={wizard} />
}

/** The three questions of the full report, one screen each. */
function Questions({ wizard }: { wizard: Wizard }) {
  const { step1, step2 } = wizard.formData
  if (wizard.step === 1 || !step1) {
    return (
      <WhatStep
        initial={step1 ?? EMPTY_STEP1_DATA}
        onChange={wizard.handleStep1Change}
        onNext={wizard.handleStep1Next}
        onBack={wizard.handleStep1Back}
        onStartFastReport={wizard.startFastReport}
      />
    )
  }

  if (wizard.step === 2 || !step2) {
    return (
      <WhereStep
        {...(step2 ? { initial: step2 } : {})}
        onNext={wizard.handleStep2Next}
        onBack={() => {
          wizard.goToStep(1)
        }}
      />
    )
  }

  if (wizard.editing) return <EditScreen wizard={wizard} what={step1} where={step2} />

  return (
    <CheckStep
      what={step1}
      where={step2}
      onEdit={wizard.editStep}
      onBack={() => {
        wizard.goToStep(2)
      }}
      onSubmit={() => void wizard.handleStep3Submit()}
      isSubmitting={wizard.isCreatingDraft}
      hasError={wizard.hasDraftError}
    />
  )
}

/**
 * Only the answer the person asked to change, then straight back to the check
 * page. Leaving with Back keeps the old answer.
 */
function EditScreen({
  wizard,
  what,
  where,
}: {
  wizard: Wizard
  what: Step1Data
  where: Step2Data
}) {
  if (wizard.editing === 1) {
    return <WhatStep initial={what} onNext={wizard.handleStep1Next} onBack={wizard.leaveEdit} />
  }
  return <WhereStep initial={where} onNext={wizard.handleStep2Next} onBack={wizard.leaveEdit} />
}

function Submission({
  draft,
  secret,
  onSuccess,
}: {
  draft: Draft
  secret: string | null
  onSuccess: () => void
}) {
  const machine = useSubmissionMachine({
    draft,
    onSuccess,
    onTerminal: () => {
      console.warn('[Submission] gave up after the last retry')
    },
  })

  // The person already agreed and tapped Send. The ref stops a second send
  // under React Strict Mode.
  const hasStartedRef = useRef(false)
  useEffect(() => {
    if (hasStartedRef.current) return
    hasStartedRef.current = true
    void machine.submit()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (machine.state === 'idle' || machine.state === 'submitting') return <SendingScreen />
  return (
    <SentScreen outcome={machine.state} draft={draft} secret={secret} onRetry={machine.retryNow} />
  )
}

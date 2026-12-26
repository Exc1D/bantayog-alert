import { useEffect, useRef } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useLanguage } from '../../hooks/useLanguage.js'
import { useSubmissionMachine } from '../../hooks/useSubmissionMachine.js'
import type { Draft } from '../../services/draft-store.js'
import { CheckStep } from './CheckStep.js'
import { FastReport } from './FastReport.js'
import { SendingScreen, SentScreen } from './SentScreen.js'
import { EMPTY_STEP1_DATA, useReportWizard } from './useReportWizard.js'
import { WhatStep } from './WhatStep.js'
import { WhereStep } from './WhereStep.js'

export function SubmitReportForm() {
  const navigate = useNavigate()
  const { t } = useLanguage()
  const [searchParams] = useSearchParams()
  const wizard = useReportWizard({
    linkedNeed: searchParams.get('need'),
    linkedType: searchParams.get('type'),
    onNavigateHome: () => {
      void navigate('/')
    },
  })
  const { step1, step2 } = wizard.formData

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

  return (
    <CheckStep
      what={step1}
      where={step2}
      onEdit={wizard.goToStep}
      onBack={() => {
        wizard.goToStep(2)
      }}
      onSubmit={() => void wizard.handleStep3Submit()}
      isSubmitting={wizard.isCreatingDraft}
      hasError={wizard.hasDraftError}
    />
  )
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

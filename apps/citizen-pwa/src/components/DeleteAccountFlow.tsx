import { useState, useCallback, useEffect, useRef } from 'react'
import { requestDataErasureAndSignOut } from '../services/erasure.js'
import { useLanguage } from '../hooks/useLanguage.js'

interface Props {
  onGoodbye: () => void
}

type Step = 'idle' | 'warn' | 'confirm' | 'submitting'

export function DeleteAccountFlow({ onGoodbye }: Props) {
  const [step, setStep] = useState<Step>('idle')
  const [typed, setTyped] = useState('')
  const [error, setError] = useState<string | null>(null)
  const confirmInputRef = useRef<HTMLInputElement | null>(null)
  const { language, t } = useLanguage()

  const handleConfirm = useCallback(() => {
    void (async () => {
      setStep('submitting')
      setError(null)
      try {
        await requestDataErasureAndSignOut()
        onGoodbye()
      } catch {
        setError(t('account.deleteFailed'))
        setStep('confirm')
      }
    })()
  }, [onGoodbye, t])

  const goIdle = useCallback(() => {
    setStep('idle')
    setTyped('')
    setError(null)
  }, [])

  // Escape key closes dialog (but not while submitting)
  useEffect(() => {
    if (step === 'idle' || step === 'submitting') return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') goIdle()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
    }
  }, [step, goIdle])

  // Focus the confirmation input when entering confirm step
  useEffect(() => {
    if (step === 'confirm') {
      confirmInputRef.current?.focus()
    }
  }, [step])

  if (step === 'idle') {
    return (
      <button
        type="button"
        lang={language}
        onClick={(e) => {
          e.stopPropagation()
          setStep('warn')
          setTyped('')
          setError(null)
        }}
        className="block min-h-14 w-full border-0 bg-transparent px-0 py-3.5 text-left text-base font-bold text-danger-600"
      >
        {t('account.delete')}
      </button>
    )
  }

  return (
    <div
      lang={language}
      className="fixed inset-0 z-modal flex items-end sm:items-center justify-center bg-surface-950/60"
      role="presentation"
      onClick={(e) => {
        if (step !== 'submitting' && e.target === e.currentTarget) goIdle()
      }}
    >
      {step === 'warn' ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-warn-title"
          className="bg-white rounded-t-3xl sm:rounded-3xl w-full sm:max-w-sm p-6 shadow-xl"
        >
          <h2
            id="delete-warn-title"
            className="m-0 mb-3 font-display text-2xl font-extrabold leading-tight text-surface-900"
          >
            {t('account.deleteTitle')}
          </h2>
          <p className="text-[0.9375rem] leading-snug text-surface-900 mb-2">
            {t('account.deleteIntro')}
          </p>
          <ul className="text-[0.9375rem] leading-snug text-surface-900 mb-4 pl-5 space-y-1 list-disc">
            <li>{t('account.deleteRemovesContact')}</li>
            <li>{t('account.deletePosts')}</li>
            <li>{t('account.deleteAnonymizes')}</li>
            <li>{t('account.deleteSignsOut')}</li>
          </ul>
          <p className="text-[0.9375rem] leading-snug text-surface-900 mb-6">
            {t('account.deleteFinal')}
          </p>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => {
                setStep('confirm')
                setTyped('')
                setError(null)
              }}
              className="btn btn--red btn--full"
            >
              {t('account.deleteContinue')}
            </button>
            <button
              // eslint-disable-next-line jsx-a11y/no-autofocus
              autoFocus
              type="button"
              onClick={goIdle}
              className="btn btn--secondary btn--full"
            >
              {t('common.cancel')}
            </button>
          </div>
        </div>
      ) : (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-confirm-title"
          className="bg-white rounded-t-3xl sm:rounded-3xl w-full sm:max-w-sm p-6 shadow-xl"
        >
          <h2
            id="delete-confirm-title"
            className="m-0 mb-3 font-display text-2xl font-extrabold leading-tight text-surface-900"
          >
            {t('account.deleteSure')}
          </h2>
          <label
            htmlFor="delete-confirm"
            className="block mb-2 text-base font-bold text-surface-900"
          >
            {t('account.deleteTypeLabel')}
          </label>
          <input
            id="delete-confirm"
            ref={confirmInputRef}
            placeholder={t('account.deleteTypePlaceholder')}
            value={typed}
            disabled={step === 'submitting'}
            onChange={(e) => {
              setTyped(e.target.value)
            }}
            autoComplete="off"
            className="min-h-[52px] w-full rounded-2xl border-2 border-surface-200 px-4 text-base font-mono focus:border-danger-500 focus:outline-none mb-4 disabled:opacity-50 disabled:cursor-not-allowed"
          />
          {error && (
            <p role="alert" className="mb-4 text-[0.9375rem] font-bold text-danger-600">
              {error}
            </p>
          )}
          <div className="flex flex-col gap-2">
            <button
              type="button"
              disabled={typed !== 'DELETE' || step === 'submitting'}
              onClick={handleConfirm}
              className="btn btn--red btn--full"
            >
              {step === 'submitting' ? t('account.deleting') : t('account.deleteConfirm')}
            </button>
            <button
              type="button"
              disabled={step === 'submitting'}
              aria-busy={step === 'submitting'}
              onClick={() => {
                if (step !== 'submitting') goIdle()
              }}
              className="btn btn--secondary btn--full"
            >
              {t('common.cancel')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

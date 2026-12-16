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
        className="min-h-11 flex items-center text-sm font-medium bg-transparent border-none p-0 cursor-pointer text-left text-danger-600"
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
          className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-sm p-6 shadow-xl"
        >
          <h2 id="delete-warn-title" className="text-base font-bold text-surface-900 mb-3">
            {t('account.deleteTitle')}
          </h2>
          <p className="text-sm text-surface-600 mb-2">{t('account.deleteIntro')}</p>
          <ul className="text-sm text-surface-600 mb-4 pl-5 space-y-1 list-disc">
            <li>{t('account.deleteRemovesContact')}</li>
            <li>{t('account.deleteAnonymizes')}</li>
            <li>{t('account.deleteSignsOut')}</li>
          </ul>
          <p className="text-sm text-surface-500 mb-6">{t('account.deleteFinal')}</p>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => {
                setStep('confirm')
                setTyped('')
                setError(null)
              }}
              className="w-full h-12 rounded-xl bg-danger-600 text-white font-semibold text-sm border-none cursor-pointer"
            >
              {t('account.deleteContinue')}
            </button>
            <button
              // eslint-disable-next-line jsx-a11y/no-autofocus
              autoFocus
              type="button"
              onClick={goIdle}
              className="w-full h-12 rounded-xl bg-surface-100 text-surface-700 font-semibold text-sm border-none cursor-pointer"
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
          className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-sm p-6 shadow-xl"
        >
          <h2 id="delete-confirm-title" className="text-base font-bold text-surface-900 mb-4">
            {t('account.deleteSure')}
          </h2>
          <label
            htmlFor="delete-confirm"
            className="block text-sm font-medium text-surface-700 mb-2"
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
            className="w-full h-12 rounded-xl border-2 border-surface-200 px-4 text-sm font-mono focus:border-danger-500 focus:outline-none mb-4 disabled:opacity-50 disabled:cursor-not-allowed"
          />
          {error && (
            <p role="alert" className="text-xs text-danger-600 mb-4">
              {error}
            </p>
          )}
          <div className="flex flex-col gap-2">
            <button
              type="button"
              disabled={typed !== 'DELETE' || step === 'submitting'}
              onClick={handleConfirm}
              className="w-full h-12 rounded-xl bg-danger-600 text-white font-semibold text-sm border-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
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
              className="w-full h-12 rounded-xl bg-surface-100 text-surface-700 font-semibold text-sm border-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {t('common.cancel')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

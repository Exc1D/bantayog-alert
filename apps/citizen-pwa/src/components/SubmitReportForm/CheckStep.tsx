import { useState, type ComponentType, type ReactNode } from 'react'
import { MapPin, Phone } from 'lucide-react'
import { useLanguage } from '../../hooks/useLanguage.js'
import type { RescueDetails } from '../../services/rescue-details.js'
import { getHazardTypePresentation } from '../../utils/status-registry.js'
import { ErrorNote } from '../ErrorNote.js'
import { ConsentCheck } from './ConsentCheck.js'
import { nearestTown } from './place.js'
import { BottomBar, ReportHeader, ReportScreen } from './ReportHeader.js'
import type { Step1Data, Step2Data } from './useReportWizard.js'

type Translate = ReturnType<typeof useLanguage>['t']

function describeRescue(rescue: RescueDetails | undefined, t: Translate): string {
  const count = rescue?.peopleNeedingHelp
  return [
    count === undefined ? '' : count === 1 ? t('step3.onePerson') : t('step3.nPeople', { count }),
    ...(rescue?.vulnerableGroups ?? []).map((group) => t(`rescue.vulnerable.${group}`)),
    rescue?.peoplePosition ? t(`rescue.position.${rescue.peoplePosition}`) : '',
  ]
    .filter(Boolean)
    .join(', ')
}

function describePlace(where: Step2Data, t: Translate): string {
  if (where.locationMethod === 'manual') {
    return [where.barangayId, where.municipalityLabel].filter(Boolean).join(', ')
  }
  const town = nearestTown(where.location)?.label ?? t('town.province')
  return t(where.locationConfidence === 'exact' ? 'step3.here' : 'step3.near', { town })
}

/** One answer, and the way back to change it. */
function Row({
  icon: Icon,
  color,
  label,
  onChange,
  children,
}: {
  icon: ComponentType<{ size?: number }>
  color: string
  label: string
  onChange: () => void
  children: ReactNode
}) {
  const { t } = useLanguage()
  return (
    <li className="flex gap-3 py-4 text-base leading-snug text-surface-900 [&_p]:m-0">
      <span
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white"
        style={{ backgroundColor: color }}
      >
        <Icon size={26} />
      </span>
      <div className="min-w-0 flex-1 break-words">{children}</div>
      <button
        type="button"
        onClick={onChange}
        aria-label={t('step3.changeAria', { what: label })}
        className="-mt-1 min-h-11 shrink-0 self-start border-0 bg-transparent px-1 text-base font-bold text-brand-600 underline underline-offset-4"
      >
        {t('common.change')}
      </button>
    </li>
  )
}

function WhatRow({ what, onChange }: { what: Step1Data; onChange: () => void }) {
  const { t } = useLanguage()
  const hazard = getHazardTypePresentation(what.reportType)
  const needs = [
    what.peopleTrapped ? t('fast.trapped') : '',
    what.peopleInjured ? t('fast.injured') : '',
  ].filter(Boolean)
  const rescue = needs.length > 0 ? describeRescue(what.rescue, t) : ''
  return (
    <Row
      icon={hazard.icon}
      color={hazard.colorToken}
      label={t(hazard.labelKey)}
      onChange={onChange}
    >
      <p className="font-display text-xl font-extrabold">{t(hazard.labelKey)}</p>
      <p className="mt-0.5">{what.description}</p>
      <p className={`mt-1.5 font-bold ${needs.length > 0 ? 'text-danger-600' : ''}`}>
        {needs.join('. ') || t('step3.nobody')}
      </p>
      {rescue ? <p>{rescue}</p> : null}
      <p className={`mt-1.5 ${what.photoFile ? '' : 'text-surface-700'}`}>
        {t(what.photoFile ? 'step3.withPhoto' : 'step3.noPhoto')}
      </p>
    </Row>
  )
}

export function CheckStep({
  what,
  where,
  onEdit,
  onBack,
  onSubmit,
  isSubmitting,
  hasError,
}: {
  what: Step1Data
  where: Step2Data
  onEdit: (step: 1 | 2) => void
  onBack: () => void
  onSubmit: () => void
  isSubmitting: boolean
  hasError: boolean
}) {
  const { t } = useLanguage()
  const [hasConsent, setHasConsent] = useState(false)

  function editWhere(): void {
    onEdit(2)
  }

  return (
    <ReportScreen>
      <ReportHeader title={t('step3.title')} step={3} onBack={onBack} />
      <ul
        aria-label={t('step3.summary')}
        className="m-0 list-none divide-y divide-surface-200 px-4 pt-2"
      >
        <WhatRow
          what={what}
          onChange={() => {
            onEdit(1)
          }}
        />
        <Row icon={MapPin} color="#0D7377" label={t('step3.place')} onChange={editWhere}>
          <p className="font-bold">{describePlace(where, t)}</p>
          <p className={where.nearestLandmark ? '' : 'text-surface-700'}>
            {where.nearestLandmark ?? t('step3.noLandmark')}
          </p>
        </Row>
        <Row icon={Phone} color="#25292A" label={t('contact.phone')} onChange={editWhere}>
          <p className="font-bold">{where.reporterMsisdn}</p>
          <p className="text-surface-700">{t('contact.phoneWhy')}</p>
        </Row>
      </ul>
      <div className="px-4 pb-6">
        <ConsentCheck textKey="step3.consent" isChecked={hasConsent} onChange={setHasConsent} />
        <p className="m-0 mt-2 text-sm leading-snug text-surface-700">{t('step3.falseWarning')}</p>
      </div>
      <BottomBar
        missing={hasConsent ? null : 'consent.missing'}
        label={isSubmitting ? t('common.sending') : t('fast.send')}
        onGo={onSubmit}
        isRed
        isBusy={isSubmitting}
      >
        {hasError ? <ErrorNote message="report.saveFailed" /> : null}
      </BottomBar>
    </ReportScreen>
  )
}

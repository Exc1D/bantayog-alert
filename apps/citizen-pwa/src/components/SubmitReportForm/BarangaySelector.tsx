import { useMemo } from 'react'
import { useLanguage } from '../../hooks/useLanguage.js'
import { FALLBACK_BARANGAYS, MUNICIPALITY_LABELS } from './location-constants.js'

interface BarangaySelectorProps {
  municipalityId: string
  value: string
  onChange: (barangayId: string) => void
}

export function BarangaySelector({ municipalityId, value, onChange }: BarangaySelectorProps) {
  const { t } = useLanguage()
  const barangayOptions = useMemo(() => {
    if (!municipalityId) return []
    return FALLBACK_BARANGAYS.filter(
      (b) => MUNICIPALITY_LABELS[municipalityId] === b.municipality,
    ).sort((a, b) => a.name.localeCompare(b.name))
  }, [municipalityId])

  if (!municipalityId) {
    return null
  }

  return (
    <div className="field-group">
      <label htmlFor="report-barangay" className="field-label">
        {t('area.barangay')}
        <span className="field-label-optional"> {t('common.optional')}</span>
      </label>
      <select
        id="report-barangay"
        name="barangay"
        className="text-select"
        value={value}
        onChange={(e) => {
          onChange(e.target.value)
        }}
      >
        <option value="">{t('area.selectBarangay')}</option>
        {barangayOptions.map((b) => (
          <option key={b.name} value={b.name}>
            {b.name}
          </option>
        ))}
      </select>
    </div>
  )
}

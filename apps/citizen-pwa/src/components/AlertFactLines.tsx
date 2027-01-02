import type { AlertDoc } from '@bantayog/shared-types'

/** For which barangays or road, until when, for whom. Spans only, for inside a button. */
export function AlertFactLines({
  alert: { facts = [] },
  className,
}: {
  alert: Pick<AlertDoc, 'facts'>
  className: string
}) {
  return facts.map((fact) => (
    <span key={fact} className={`block font-bold leading-snug text-surface-900 ${className}`}>
      {fact}
    </span>
  ))
}

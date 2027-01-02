import type { Incident } from '../../lib/incidents'
import {
  AskAgencyDialog,
  CloseDialog,
  JoinDialog,
  NotRealDialog,
  OffMapDialog,
  ReopenDialog,
} from './dialogs'
import { CorrectDialog } from './CorrectDialog'
import { PhoneAnswers } from './PhoneAnswers'
import { AskProvinceDialog } from './ProvinceHelp'
import { SetPlaceDialog } from './PlaceDoubt'

const WINDOWS = {
  notReal: NotRealDialog,
  join: JoinDialog,
  agency: AskAgencyDialog,
  close: CloseDialog,
  reopen: ReopenDialog,
  place: SetPlaceDialog,
  facts: CorrectDialog,
  offMap: OffMapDialog,
  calls: PhoneAnswers,
  province: AskProvinceDialog,
}

export type Question = keyof typeof WINDOWS
export type Ask = (what: Question) => () => void

/**
 * Every window about one incident. They live here, and not next to their buttons,
 * because a button leaves the page as soon as someone else changes the incident.
 * The window has to stay long enough to say so.
 */
export function IncidentWindow({
  what,
  ...props
}: {
  what: Question
  incident: Incident
  onClose: () => void
}) {
  const Asked = WINDOWS[what]
  return <Asked {...props} />
}

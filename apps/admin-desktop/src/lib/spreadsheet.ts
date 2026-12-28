import type { Incident } from './incidents'
import { clock, peopleAtRisk, doneStatus, typeName } from './words'

// A cell that starts with one of these runs as a formula in Excel, and citizens
// write the descriptions.
const FORMULA = /^[=+\-@\t\r]/

function cell(value: string): string {
  const safe = FORMULA.test(value) ? `'${value}` : value
  return `"${safe.replaceAll('"', '""')}"`
}

const NOT_READ = 'not loaded yet'

const HEAD = [
  'Reported',
  'What',
  'Town',
  'Barangay',
  'Danger',
  'People',
  'Now',
  'Description',
  'ID',
]

/** The list as a CSV file, which Excel and Google Sheets open directly. */
export function toSpreadsheet(incidents: Incident[]): string {
  const rows = incidents.map((incident) => [
    clock(incident.reportedAt),
    typeName(incident.type),
    incident.town,
    incident.barangay,
    incident.partial ? NOT_READ : incident.severity,
    incident.partial ? NOT_READ : (peopleAtRisk(incident.lifeSafety) ?? ''),
    doneStatus(incident.status),
    incident.description,
    incident.id,
  ])
  // The mark at the start makes Excel read ñ correctly.
  return `\uFEFF${[HEAD, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`
}

export function saveFile(name: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}

/**
 * Rescue details are read the same way here and on the server. Call
 * pickRescueDetails wherever these answers cross a storage boundary (wizard
 * snapshot, draft, outbox payload): the server checks triage strictly, so one
 * bad value would get the whole report rejected, and a rejected report stops
 * being retried. Dropping the detail is always safer.
 */
export { pickRescueDetails, type RescueDetails } from '@bantayog/shared-validators'

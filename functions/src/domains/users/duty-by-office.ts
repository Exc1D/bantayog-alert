/**
 * Who may be sent, as set by an office. The database rules let somebody who is not ready
 * change their own record only when it says why. Without a reason their phone could not be
 * registered, so it would never ring.
 */
export const dutyByOffice = (availabilityStatus: string) => ({
  availabilityStatus,
  availabilityReason: availabilityStatus === 'available' ? null : 'Set by the office',
})

import { useState } from 'react'
import { recall, remember } from '../lib/remember'
import { RIDES, type RideId } from './rides'

const STORE = 'ride'
const isRide = (value: unknown): value is RideId => typeof value === 'string' && value in RIDES

const OF_AGENCY: [RegExp, RideId][] = [
  [/bfp|fire/i, 'fire_truck'],
  [/pnp|police/i, 'patrol_car'],
  [/pcg|coast/i, 'boat'],
  [/red.?cross|prc|rhu|health|hospital|ems/i, 'ambulance'],
]

/** What they picked, or what their agency most likely drives. Only this phone knows. */
export function rideOf(agency = ''): RideId {
  const picked = recall(STORE)
  if (isRide(picked)) return picked
  return OF_AGENCY.find(([name]) => name.test(agency))?.[1] ?? 'rescue_truck'
}

export function useMyRide(agency?: string): [ride: RideId, pick: (ride: RideId) => void] {
  const [picked, setPicked] = useState<RideId | null>(null)
  return [
    picked ?? rideOf(agency),
    (ride) => {
      remember(STORE, ride)
      setPicked(ride)
    },
  ]
}

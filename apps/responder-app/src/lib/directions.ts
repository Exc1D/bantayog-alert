import type { Shelter } from '@bantayog/shared-validators'
import type { Incident } from '../data/incident'

/** On Android the phone's own map app, which can work without signal. */
const hasGeoLinks = () => /android/i.test(navigator.userAgent)

export function directionsUrl({
  location,
  pin,
  landmark,
  barangay,
  town,
}: Pick<Incident, 'location' | 'pin' | 'landmark' | 'barangay' | 'town'>): string | null {
  // The pin of a town is its middle: look for the words instead.
  const words = [landmark, barangay, town, 'Camarines Norte'].filter(Boolean).join(', ')
  const isExact = location && pin !== 'town'
  if (!isExact && !barangay && !landmark) return null
  const place = encodeURIComponent(
    isExact ? `${String(location.lat)},${String(location.lng)}` : words,
  )
  if (hasGeoLinks()) return `geo:0,0?q=${place}`
  return `https://www.google.com/maps/dir/?api=1&destination=${place}`
}

export const wayTo = ({ name, barangay = '', landmark, location }: Shelter): string | null =>
  directionsUrl({
    ...{ pin: location ? 'exact' : 'town', town: '', barangay },
    landmark: [name, landmark].filter(Boolean).join(', '),
    ...(location && { location }),
  })

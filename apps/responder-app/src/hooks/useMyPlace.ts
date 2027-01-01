import { useEffect, useState } from 'react'

export interface Place {
  lat: number
  lng: number
}

/**
 * Where this phone is, for "3 km from you". Never asks for permission by itself:
 * a question from the browser on top of an emergency is one question too many.
 */
export function useMyPlace(): Place | null {
  const [place, setPlace] = useState<Place | null>(null)
  useEffect(() => {
    let watch: number | undefined
    let isOver = false
    const geo = navigator.geolocation as Geolocation | undefined
    const permissions = navigator.permissions as Permissions | undefined
    if (!geo || !permissions) return
    permissions
      .query({ name: 'geolocation' })
      .then(({ state }) => {
        if (isOver || state !== 'granted') return
        watch = geo.watchPosition(
          ({ coords }) => {
            setPlace({ lat: coords.latitude, lng: coords.longitude })
          },
          (err) => {
            console.warn('[place] this phone does not know where it is', err.message)
          },
          { maximumAge: 60_000 },
        )
      })
      .catch((err: unknown) => {
        console.warn('[place] cannot ask for the permission', err)
      })
    return () => {
      isOver = true
      if (watch !== undefined) geo.clearWatch(watch)
    }
  }, [])
  return place
}

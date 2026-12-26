import { afterEach, describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { setHomeTown } from '../../hooks/useHomeTown.js'
import { MUNICIPALITY_LABELS } from '../SubmitReportForm/location-constants.js'
import { TownScene, type Sky } from './TownScene.js'
import { TOWN_VIEWS } from './town-views.js'

afterEach(() => {
  localStorage.clear()
})

const drawing = (sky: Sky) => render(<TownScene sky={sky} gifts={[]} />).container.innerHTML

describe('the view of each town', () => {
  it('gives every town its own landmark', () => {
    expect(Object.keys(TOWN_VIEWS).sort()).toEqual(Object.keys(MUNICIPALITY_LABELS).sort())
    const landmarks = Object.values(TOWN_VIEWS).map(({ Landmark }) => Landmark)
    expect(new Set(landmarks).size).toBe(landmarks.length)
  })

  it('draws nobody out on the water while there is a warning, or at night', () => {
    setHomeTown('daet')
    const surfer = 'M106 197 Q120 190 134 184'
    expect(drawing('day')).toContain(surfer)
    for (const sky of ['active', 'emergency', 'fog', 'night'] as const) {
      expect(drawing(sky)).not.toContain(surfer)
    }
  })
})

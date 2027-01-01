import { SIGNAL_LEVELS, stormSky, type Sky } from '@bantayog/shared-ui/sky'
import { afterEach, describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { setHomeTown } from '../../hooks/useHomeTown.js'
import { MUNICIPALITY_LABELS } from '../SubmitReportForm/location-constants.js'
import { TownScene } from './TownScene.js'
import { TOWN_VIEWS } from '@bantayog/shared-ui/town-views'

afterEach(() => {
  localStorage.clear()
})

const drawing = (sky: Sky, showsDamage = false) =>
  render(<TownScene sky={sky} gifts={[]} showsDamage={showsDamage} />).container.innerHTML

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

  it('draws every signal differently, with the boats ashore and the camp packed up', () => {
    const storms = SIGNAL_LEVELS.map(stormSky)
    for (const town of Object.keys(TOWN_VIEWS)) {
      setHomeTown(town)
      expect(new Set(storms.map((sky) => drawing(sky, true))).size).toBe(storms.length)
    }
    const umbrella = 'M-44 -48 Q-20 -86 22 -57'
    setHomeTown('vinzons')
    expect(drawing('day')).toContain(umbrella)
    expect(drawing('storm1')).not.toContain(umbrella)
  })

  it('draws no broken roof or pole where no words explain the picture', () => {
    const snappedPole = 'M0 4 V-52'
    setHomeTown('daet')
    expect(drawing('storm4', true)).toContain(snappedPole)
    expect(drawing('storm4')).not.toContain(snappedPole)
  })
})

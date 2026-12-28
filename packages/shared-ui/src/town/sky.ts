// The sky over the towns: by the clock, by the state of the town, or by the wind signal.

export const SIGNAL_LEVELS = [1, 2, 3, 4, 5] as const
export type SignalLevel = (typeof SIGNAL_LEVELS)[number]

/** The sky for each PAGASA wind signal. */
export type StormSky = `storm${SignalLevel}`

const STORM_SKIES = {
  1: 'storm1',
  2: 'storm2',
  3: 'storm3',
  4: 'storm4',
  5: 'storm5',
} as const satisfies Record<SignalLevel, StormSky>

export function stormSky(level: SignalLevel): StormSky {
  return STORM_SKIES[level]
}

export function levelOfSky(sky: string): SignalLevel | undefined {
  return SIGNAL_LEVELS.find((level) => sky === stormSky(level))
}

export type Sky = 'morning' | 'day' | 'sunset' | 'night' | 'fog' | 'active' | 'emergency' | StormSky

export interface Palette {
  sky: string
  glow: string
  orb: string
  cloud: string
  far: string
  sea: string
  wave: string
  hill: string
  hillShade: string
  lamp: string
}

export const PALETTES: Record<Sky, Palette> = {
  morning: {
    sky: '#FFD98A',
    glow: '#FFEBC0',
    orb: '#FF9F45',
    cloud: '#FFF7E6',
    far: '#7CC4A4',
    sea: '#2BA6A6',
    wave: '#8FE0D6',
    hill: '#5DB057',
    hillShade: '#479447',
    lamp: '#FFF3B0',
  },
  day: {
    sky: '#5CC8F2',
    glow: '#A6E4FA',
    orb: '#FFD23F',
    cloud: '#FFFFFF',
    far: '#58B58C',
    sea: '#1888B8',
    wave: '#8ADCF5',
    hill: '#58B24E',
    hillShade: '#43953F',
    lamp: '#FFF3B0',
  },
  sunset: {
    sky: '#FF7E5F',
    glow: '#FFB56B',
    orb: '#FFE27A',
    cloud: '#FFD3BA',
    far: '#8E4B7E',
    sea: '#5B3F8C',
    wave: '#F59AA0',
    hill: '#3F7A55',
    hillShade: '#2E6144',
    lamp: '#FFF3B0',
  },
  night: {
    sky: '#14264D',
    glow: '#1F3A6E',
    orb: '#FBF1CF',
    cloud: '#2C4A82',
    far: '#1C3B5E',
    sea: '#0F3355',
    wave: '#3C6F9E',
    hill: '#23573F',
    hillShade: '#194432',
    lamp: '#FFE27A',
  },
  // Bantay cannot see the town, so nobody should read this as fine weather.
  fog: {
    sky: '#8FA3AD',
    glow: '#A9BAC2',
    orb: '#C3D0D6',
    cloud: '#B9C7CE',
    far: '#7B929D',
    sea: '#637D8A',
    wave: '#8AA2AE',
    hill: '#5D7568',
    hillShade: '#4C6257',
    lamp: '#FFF3B0',
  },
  active: {
    sky: '#F59E1B',
    glow: '#FFC65C',
    orb: '#FFE9A8',
    cloud: '#FFDC96',
    far: '#B8692B',
    sea: '#8A4B22',
    wave: '#F0B061',
    hill: '#5F7F3A',
    hillShade: '#4A672B',
    lamp: '#FFF3B0',
  },
  emergency: {
    sky: '#5C0A10',
    glow: '#8A1A1C',
    orb: '#C4452F',
    cloud: '#430609',
    far: '#3D080C',
    sea: '#2E0A0F',
    wave: '#6E2026',
    hill: '#241519',
    hillShade: '#190D10',
    lamp: '#FFE27A',
  },
  // PAGASA's wind signals: heavier cloud each time, with the signal's own
  // colour on the horizon. From No. 3 the power is out, so no window is lit.
  storm1: {
    sky: '#86AFC4',
    glow: '#BFE6F7',
    orb: '#6C93A8',
    cloud: '#50778C',
    far: '#5E8C90',
    sea: '#3F7489',
    wave: '#CFE8F0',
    hill: '#4E8F55',
    hillShade: '#3D7747',
    lamp: '#FFE27A',
  },
  storm2: {
    sky: '#7C8C8C',
    glow: '#BFAA58',
    orb: '#56707C',
    cloud: '#3C5461',
    far: '#4B6A6A',
    sea: '#33596A',
    wave: '#CBDDE2',
    hill: '#437848',
    hillShade: '#33623B',
    lamp: '#FFE27A',
  },
  storm3: {
    sky: '#6E5B50',
    glow: '#F5922F',
    orb: '#43515C',
    cloud: '#28353F',
    far: '#33484C',
    sea: '#26434F',
    wave: '#BFD0D6',
    hill: '#3F7049',
    hillShade: '#315A3A',
    lamp: '#2E3A42',
  },
  storm4: {
    sky: '#5B2A2C',
    glow: '#DB3A2E',
    orb: '#3B2B34',
    cloud: '#211A22',
    far: '#2A2C33',
    sea: '#264350',
    wave: '#AFC0C7',
    hill: '#3B6248',
    hillShade: '#2D4D38',
    lamp: '#1F282E',
  },
  storm5: {
    sky: '#40265E',
    glow: '#9A4FD6',
    orb: '#2B2142',
    cloud: '#160F26',
    far: '#211D38',
    sea: '#26325A',
    wave: '#B3B6D2',
    hill: '#3A5A54',
    hillShade: '#2B4742',
    lamp: '#1A1E2A',
  },
}

export function skyForHour(hour: number): Sky {
  if (hour >= 5 && hour < 10) return 'morning'
  if (hour >= 10 && hour < 16) return 'day'
  if (hour >= 16 && hour < 19) return 'sunset'
  return 'night'
}

// Landmarks keep their own colours by day and dim with the sky.
export const DIMMED: Partial<Record<Sky, string>> = {
  night: 'brightness(.7) saturate(.85)',
  fog: 'brightness(.85) saturate(.35)',
  emergency: 'brightness(.34) saturate(.7)',
  storm1: 'brightness(.96) saturate(.88)',
  storm2: 'brightness(.92) saturate(.82)',
  storm3: 'brightness(.86) saturate(.78)',
  storm4: 'brightness(.8) saturate(.74)',
  storm5: 'brightness(.78) saturate(.72)',
}

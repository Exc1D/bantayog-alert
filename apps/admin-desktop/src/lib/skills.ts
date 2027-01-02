import type { Skill } from '@bantayog/shared-validators'

export const SKILL: Record<Skill, { short: string; long: string }> = {
  medical: { short: 'Medic', long: 'Medic: first aid or an ambulance' },
  water: { short: 'Water rescue', long: 'Water rescue: a boat, or a strong swimmer' },
  tools: {
    short: 'Cutting and ropes',
    long: 'Cutting and ropes: gets people out of cars or rubble',
  },
  roads: { short: 'Clears roads', long: 'Clears roads: a chainsaw or heavy machines' },
}

/** Who is better for this kind of incident than somebody else of the same agency. */
export const SKILLED_FOR: Partial<Record<string, Skill[]>> = {
  medical: ['medical'],
  accident: ['medical', 'tools'],
  flood: ['water'],
  storm_surge: ['water'],
  landslide: ['tools', 'roads'],
  structural: ['tools'],
  earthquake: ['tools', 'medical'],
  typhoon: ['roads'],
}

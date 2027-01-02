/** What a responder can do that not everybody at their agency can. Their office says so. */
export const SKILLS = ['medical', 'water', 'tools', 'roads'] as const
export type Skill = (typeof SKILLS)[number]

/** Only what this version knows, always in the same order. */
export const skillsOf = (saved: unknown): Skill[] =>
  SKILLS.filter((skill) => Array.isArray(saved) && saved.includes(skill))

/**
 * What the responder app says for a team by itself. The office hears about these in
 * another way, so they are not something that somebody still has to react to.
 */
export const TEAM_WORDS = {
  /** After an SOS, which has its own answer. */
  safe: 'I am safe now',
  /** The place moved after they got to the old one. */
  toNewPlace: 'We go to the new place',
  atNewPlace: 'We are at the new place',
} as const

/**
 * What a team can say with one tap, and what the office writes down with one tap when
 * the team says it by radio. The same words, so the phone has them in Filipino too.
 */
export const HOW_IT_ENDED = [
  'Everyone here was helped',
  'Taken to the hospital',
  'The danger is over',
  'Handed over to another team',
  'Nobody and nothing was found here',
] as const
export const HELP_NEEDED = [
  'Ambulance',
  'Firefighters',
  'Police',
  'Rescue boat or tools',
  'More people',
] as const
export const SEEN_THERE = [
  'The road is blocked. We look for another way',
  'There are more people than we were told',
  'We cannot find the place',
  'It is worse here than reported',
] as const

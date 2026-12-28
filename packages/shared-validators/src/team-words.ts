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

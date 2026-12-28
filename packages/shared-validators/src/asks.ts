/**
 * What an office can ask its people with one tap, in both languages: the alert that
 * wakes the phone and the two apps must say the same. Every answer is one tap too.
 */
export const READY_ASKS = {
  photo: { kind: 'photo', en: 'Show us the place.', fil: 'Ipakita sa amin ang lugar.' },
  road: { kind: 'yes_no', en: 'Is the road open?', fil: 'Madadaanan ba ang kalsada?' },
  water: { kind: 'yes_no', en: 'Is the water still rising?', fil: 'Tumataas pa ba ang tubig?' },
  people: {
    kind: 'how_many',
    en: 'How many people need help there?',
    fil: 'Ilang tao ang kailangan ng tulong diyan?',
  },
  see: {
    kind: 'yes_no',
    en: 'Can you see it from where you are?',
    fil: 'Nakikita mo ba ito mula sa kinaroroonan mo?',
  },
} as const satisfies Record<string, { kind: string; en: string; fil: string }>

export type ReadyAsk = keyof typeof READY_ASKS

/** `task`: not a question, but something to do. */
export const ASK_KINDS = ['yes_no', 'how_many', 'photo', 'task'] as const
export type AskKind = (typeof ASK_KINDS)[number]

/** Not the last word on a task: "Done" comes later. */
export const ON_IT = 'OK, doing it'

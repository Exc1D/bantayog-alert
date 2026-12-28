import type { Job, Stage } from '../data/job'
import type { Words } from '../lib/filipino'
import type { DrillId } from './patches'

/** Made-up calls that nobody can take for a real one, each to try one thing. */
export interface Drill {
  title: Words
  teaches: Words
  /** What the caller says. */
  words: Words
  /** One of them is where it is. The others are for the question at the end. */
  places: readonly [Words, Words, Words]
  /** What the office or the phone does on the way there. */
  onTheWay?: 'moves' | 'no_signal'
  /** What has to be done at the scene before "done". */
  must?: 'backup' | 'sos'
  atScene: Words
  won: Words
  people?: Job['people']
}

export const DRILLS: Record<DrillId, Drill> = {
  cat: {
    title: 'Cat on the roof',
    teaches: 'The four taps of every job',
    words: 'She climbed up. Now she only shouts at us.',
    places: ['The bakery', 'The town hall', 'The barber shop'],
    atScene: 'The cat is down? Tap the green button, and say how it ended.',
    won: 'The cat is down. She did not say thank you.',
  },
  carabao: {
    title: 'Carabao asleep on the road',
    teaches: 'The place changes on the way',
    words: 'We asked it to move. It said no.',
    places: ['The old bridge', 'The basketball court', 'The rice mill'],
    onTheWay: 'moves',
    atScene: 'It is awake and walking home? Tap the green button.',
    won: 'The carabao is home, and asleep again.',
  },
  kite: {
    title: 'Giant kite on the church tower',
    teaches: 'The signal goes away',
    words: 'It took three uncles to fly it. Now it flies alone.',
    places: ['The church', 'The fish port', 'The plaza'],
    onTheWay: 'no_signal',
    atScene: 'The kite is free? Tap the green button.',
    won: 'The kite is free. The three uncles want it back.',
  },
  tricycle: {
    title: 'Tricycle deep in the mud',
    teaches: 'Asking for more help',
    words: 'It is in up to the seat. The driver is still sitting in it.',
    places: ['The market', 'The rice field', 'The school'],
    must: 'backup',
    atScene: 'Too heavy for you. Tap "Tell the office", and ask for more people.',
    won: 'The tricycle is out. So is most of the mud.',
    people: { trapped: false, injured: false, peopleNeedingHelp: 1 },
  },
  geese: {
    title: 'Angry geese at the gate',
    teaches: 'Sending an SOS',
    words: 'There are nine of them. They know what they want.',
    places: ['The gate of the school', 'The seawall', 'The chapel'],
    must: 'sos',
    atScene: 'The geese are after you! Hold SOS until it is sent.',
    won: 'You got away from the geese. We tell nobody.',
  },
}
export const DRILL_IDS = Object.keys(DRILLS) as DrillId[]

export const COACH: Partial<Record<Stage, Words>> = {
  asked: 'Read what and where. Then answer.',
  said_yes: 'You leave now? Tap the green button.',
  on_the_way: 'You are there? Tap the green button.',
}

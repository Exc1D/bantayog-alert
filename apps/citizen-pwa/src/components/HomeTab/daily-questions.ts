import type { Language } from '../../utils/translations.js'

export interface DailyQuestion {
  question: string
  options: readonly [string, string]
  answer: 0 | 1
  why: string
}

// General preparedness advice that does not change with the forecast. Like the
// rest of the Filipino text, it still needs an MDRRMO and native-speaker review.
export const DAILY_QUESTIONS: readonly Record<Language, DailyQuestion>[] = [
  {
    en: {
      question: 'The ground shakes while you are indoors. What first?',
      options: ['Run outside', 'Duck, cover and hold'],
      answer: 1,
      why: 'Most injuries come from falling things. Get under a sturdy table and hold on until it stops.',
    },
    fil: {
      question: 'Lumindol habang nasa loob ka. Ano ang una?',
      options: ['Tumakbo palabas', 'Duck, cover and hold'],
      answer: 1,
      why: 'Mga nahuhulog na bagay ang madalas makasakit. Sumilong sa matibay na mesa at kumapit hanggang tumigil.',
    },
  },
  {
    en: {
      question: 'How deep must fast floodwater be to knock you down?',
      options: ['Just above the ankle', 'Up to the chest'],
      answer: 0,
      why: 'About 15 cm of fast water can sweep an adult off their feet. Turn around and find another way.',
    },
    fil: {
      question: 'Gaano kalalim ang rumaragasang baha para matumba ka?',
      options: ['Lampas-bukung-bukong lang', 'Hanggang dibdib'],
      answer: 0,
      why: 'Kaya kang itumba ng mga 15 cm na rumaragasang tubig. Bumalik at humanap ng ibang daan.',
    },
  },
  {
    en: {
      question: 'Oil in the frying pan catches fire. What do you do?',
      options: ['Cover it with a lid', 'Pour water on it'],
      answer: 0,
      why: 'Water makes burning oil explode. Turn off the stove if you can, and cover the pan.',
    },
    fil: {
      question: 'Nagliyab ang mantika sa kawali. Ano ang gagawin?',
      options: ['Takpan', 'Buhusan ng tubig'],
      answer: 0,
      why: 'Sasabog ang nagliliyab na mantika kapag binuhusan ng tubig. Patayin ang kalan kung kaya, at takpan ang kawali.',
    },
  },
  {
    en: {
      question: 'You are at the beach and feel a long, strong quake. Now what?',
      options: ['Wait for a warning', 'Go to high ground now'],
      answer: 1,
      why: 'A tsunami can arrive within minutes. The shaking is your warning.',
    },
    fil: {
      question: 'Nasa dalampasigan ka at lumindol nang malakas at matagal. Ano na?',
      options: ['Hintayin ang babala', 'Pumunta agad sa mataas na lugar'],
      answer: 1,
      why: 'Maaaring dumating ang tsunami sa loob ng ilang minuto. Ang lindol mismo ang babala.',
    },
  },
  {
    en: {
      question: 'How much drinking water should one person have each day?',
      options: ['About 1 liter', 'About 4 liters'],
      answer: 1,
      why: 'That covers drinking and basic washing. Store at least three days for everyone at home.',
    },
    fil: {
      question: 'Gaano karaming tubig ang dapat nakahanda para sa isang tao bawat araw?',
      options: ['Mga 1 litro', 'Mga 4 na litro'],
      answer: 1,
      why: 'Para ito sa inumin at paghuhugas. Mag-imbak ng pang-tatlong araw para sa lahat sa bahay.',
    },
  },
  {
    en: {
      question: 'In the middle of a typhoon, the wind suddenly stops. Is it over?',
      options: ['Yes, go outside', 'No, stay inside'],
      answer: 1,
      why: 'It may be the eye. The strong wind can return quickly, from the other direction.',
    },
    fil: {
      question: 'Sa gitna ng bagyo, biglang tumigil ang hangin. Tapos na ba?',
      options: ['Oo, lumabas na', 'Hindi, manatili sa loob'],
      answer: 1,
      why: 'Maaaring mata ito ng bagyo. Mabilis na babalik ang malakas na hangin mula sa kabilang direksyon.',
    },
  },
  {
    en: {
      question: 'The house is full of smoke. How do you get out?',
      options: ['Crawl low', 'Stand and run'],
      answer: 0,
      why: 'Cleaner, cooler air stays near the floor. Cover your nose and mouth.',
    },
    fil: {
      question: 'Puno ng usok ang bahay. Paano ka lalabas?',
      options: ['Gumapang nang mababa', 'Tumayo at tumakbo'],
      answer: 0,
      why: 'Mas malinis at mas malamig ang hangin malapit sa sahig. Takpan ang ilong at bibig.',
    },
  },
  {
    en: {
      question: 'You walked in floodwater with a cut on your foot. What now?',
      options: ['Let it dry', 'Wash it and see a health worker'],
      answer: 1,
      why: 'Floodwater can carry leptospirosis. Medicine works best when you go early.',
    },
    fil: {
      question: 'Lumusong ka sa baha nang may sugat sa paa. Ano na?',
      options: ['Patuyuin lang', 'Hugasan at magpatingin'],
      answer: 1,
      why: 'Maaaring may leptospirosis sa baha. Mas mabisa ang gamot kapag maagang nagpatingin.',
    },
  },
  {
    en: {
      question: 'New cracks in the hillside and leaning trees. What does it mean?',
      options: ['The soil is just dry', 'A landslide may be coming'],
      answer: 1,
      why: 'Leave right away, warn the neighbors, and report it from somewhere safe.',
    },
    fil: {
      question: 'May bagong bitak sa gilid ng bundok at nakahilig na mga puno. Ano ito?',
      options: ['Tuyo lang ang lupa', 'Maaaring gumuho ang lupa'],
      answer: 1,
      why: 'Umalis agad, balaan ang mga kapitbahay, at iulat ito mula sa ligtas na lugar.',
    },
  },
  {
    en: {
      question: 'A power line has fallen on the road. What do you do?',
      options: ['Stay far away and report it', 'Move it with a stick'],
      answer: 0,
      why: 'It can still be live, and wet ground carries electricity. Keep everyone back.',
    },
    fil: {
      question: 'May bumagsak na kawad ng kuryente sa daan. Ano ang gagawin?',
      options: ['Lumayo at iulat', 'Itabi gamit ang patpat'],
      answer: 0,
      why: 'Maaaring may kuryente pa ito, at dumadaloy ang kuryente sa basang lupa. Palayuin ang lahat.',
    },
  },
  {
    en: {
      question: 'Signal is weak after a disaster. What gets through best?',
      options: ['A long call', 'A short text'],
      answer: 1,
      why: 'Texts need less signal and less battery, and leave the lines open for emergencies.',
    },
    fil: {
      question: 'Mahina ang signal pagkatapos ng sakuna. Ano ang mas madaling makalusot?',
      options: ['Mahabang tawag', 'Maikling text'],
      answer: 1,
      why: 'Mas kaunting signal at baterya ang kailangan ng text, at naiiwang bukas ang linya para sa emergency.',
    },
  },
  {
    en: {
      question: 'Water is about to enter the house. What about the electricity?',
      options: ['Switch it off early', 'Leave it on for light'],
      answer: 0,
      why: 'Turn off the main switch while the floor is still dry. Never touch it when you are wet.',
    },
    fil: {
      question: 'Papasok na ang tubig sa bahay. Paano ang kuryente?',
      options: ['Patayin nang maaga', 'Iwang bukas para may ilaw'],
      answer: 0,
      why: 'Patayin ang main switch habang tuyo pa ang sahig. Huwag itong hawakan kapag basa ka.',
    },
  },
]

/** Calendar days since 1970 on this phone's clock, so a new day starts at midnight here. */
export function localDay(now: number): number {
  const date = new Date(now)
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000)
}

export function questionForDay(day: number, language: Language): DailyQuestion {
  const entry = DAILY_QUESTIONS[day % DAILY_QUESTIONS.length]
  if (!entry) throw new Error(`No daily question for day ${String(day)}`)
  return entry[language]
}

export type TownGift = 'flowers' | 'boat' | 'carabao' | 'kite'

// Paws needed. Few enough that the first gift comes with the first answer.
const TOWN_GIFTS: readonly { gift: TownGift; paws: number }[] = [
  { gift: 'flowers', paws: 1 },
  { gift: 'boat', paws: 3 },
  { gift: 'carabao', paws: 7 },
  { gift: 'kite', paws: 14 },
]

export function earnedGifts(paws: number): TownGift[] {
  return TOWN_GIFTS.filter((entry) => paws >= entry.paws).map(({ gift }) => gift)
}

export function nextGift(paws: number): { gift: TownGift; pawsLeft: number } | null {
  const next = TOWN_GIFTS.find((entry) => paws < entry.paws)
  return next ? { gift: next.gift, pawsLeft: next.paws - paws } : null
}

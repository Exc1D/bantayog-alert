// What people here call each kind of incident, whatever the citizen typed.
const SAID: Record<string, string> = {
  baha: 'flood',
  sunog: 'fire',
  apoy: 'fire',
  lindol: 'earthquake',
  bagyo: 'typhoon',
  daluyong: 'storm surge',
  guho: 'landslide',
  pagguho: 'landslide',
  aksidente: 'accident',
  banggaan: 'accident',
  nabangga: 'accident',
  medikal: 'medical',
  sugatan: 'medical',
  krimen: 'crime',
  nakawan: 'crime',
  gulo: 'crime',
}

const split = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []

/**
 * Every typed word has to start a word in the text, in any order: "fire da"
 * finds a fire in Daet. A Filipino word for a kind of incident finds that kind,
 * and only that: "baha" is a flood, never "bahay".
 */
export function matches(words: string, typed: string): boolean {
  const text = split(words)
  const number = /^[\d\s+]+$/.test(typed)
  return split(number ? typed.replace(/\s/g, '') : typed).every((word) => {
    const kind = SAID[word]
    if (kind) return text.includes(word) || kind.split(' ').every((part) => text.includes(part))
    return text.some((one) => one.startsWith(word))
  })
}

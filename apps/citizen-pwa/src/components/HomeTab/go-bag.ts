import { useState } from 'react'
import { readFromPhone, saveToPhone } from '../../lib/phone-store.js'

const STORAGE_KEY = 'bantayog_go_bag'

/** Where the bag beside Bantay jumps to. */
export const GO_BAG_SECTION_ID = 'go-bag'

export const GO_BAG_ITEMS = [
  'water',
  'food',
  'light',
  'medicine',
  'firstAid',
  'papers',
  'power',
  'radio',
  'whistle',
  'clothes',
  'hygiene',
  'cash',
] as const

export type GoBagItem = (typeof GO_BAG_ITEMS)[number]

export interface GoBag {
  packed: readonly GoBagItem[]
  toggle: (item: GoBagItem) => void
}

function readPacked(): GoBagItem[] {
  const saved = readFromPhone(STORAGE_KEY)
  return Array.isArray(saved) ? GO_BAG_ITEMS.filter((item) => saved.includes(item)) : []
}

/** What the person says is in their bag. Kept on this phone only. */
export function useGoBag(): GoBag {
  const [packed, setPacked] = useState(readPacked)
  const toggle = (item: GoBagItem) => {
    const next = GO_BAG_ITEMS.filter((id) => (id === item) !== packed.includes(id))
    setPacked(next)
    saveToPhone(STORAGE_KEY, next)
  }
  return { packed, toggle }
}

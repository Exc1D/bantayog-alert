import { useState } from 'react'
import {
  Banknote,
  BatteryCharging,
  Check,
  Cookie,
  Droplets,
  FileText,
  Flashlight,
  HeartPulse,
  Megaphone,
  Pill,
  Radio,
  Shirt,
  SprayCan,
} from 'lucide-react'
import { useLanguage } from '../../hooks/useLanguage.js'
import { useHaptics } from '../../lib/haptics.js'
import { readFromPhone, saveToPhone } from '../../lib/phone-store.js'

const STORAGE_KEY = 'bantayog_go_bag'

const ITEMS = [
  { id: 'water', labelKey: 'home.bag.water', Icon: Droplets },
  { id: 'food', labelKey: 'home.bag.food', Icon: Cookie },
  { id: 'light', labelKey: 'home.bag.light', Icon: Flashlight },
  { id: 'medicine', labelKey: 'home.bag.medicine', Icon: Pill },
  { id: 'firstAid', labelKey: 'home.bag.firstAid', Icon: HeartPulse },
  { id: 'papers', labelKey: 'home.bag.papers', Icon: FileText },
  { id: 'power', labelKey: 'home.bag.power', Icon: BatteryCharging },
  { id: 'radio', labelKey: 'home.bag.radio', Icon: Radio },
  { id: 'whistle', labelKey: 'home.bag.whistle', Icon: Megaphone },
  { id: 'clothes', labelKey: 'home.bag.clothes', Icon: Shirt },
  { id: 'hygiene', labelKey: 'home.bag.hygiene', Icon: SprayCan },
  { id: 'cash', labelKey: 'home.bag.cash', Icon: Banknote },
] as const

function readPacked(): string[] {
  const saved = readFromPhone(STORAGE_KEY)
  return Array.isArray(saved) ? ITEMS.map(({ id }) => id).filter((id) => saved.includes(id)) : []
}

export function GoBagCard() {
  const { t } = useLanguage()
  const haptics = useHaptics()
  const [packed, setPacked] = useState(readPacked)
  const isReady = packed.length === ITEMS.length

  const toggle = (id: string) => {
    const next = packed.includes(id) ? packed.filter((item) => item !== id) : [...packed, id]
    setPacked(next)
    saveToPhone(STORAGE_KEY, next)
    haptics.light()
  }

  return (
    <section aria-labelledby="go-bag-title" className="rounded-[28px] bg-[#FFE3A3] p-5">
      <h2
        id="go-bag-title"
        className="m-0 font-display text-[22px] font-extrabold leading-tight text-[#4A2A00]"
      >
        {t(isReady ? 'home.bag.readyTitle' : 'home.bag.title')}
      </h2>
      <p role="status" className="mt-1 text-sm font-semibold text-[#6B4300]">
        {isReady
          ? t('home.bag.readyBody')
          : t('home.bag.progress', { count: packed.length, total: ITEMS.length })}
      </p>
      <div aria-hidden="true" className="mt-3 flex gap-1">
        {ITEMS.map(({ id }, index) => (
          <span
            key={id}
            className={`h-2 flex-1 rounded-full ${index < packed.length ? 'bg-[#E8503A]' : 'bg-[#F5C766]'}`}
          />
        ))}
      </div>
      <ul className="m-0 mt-4 grid list-none grid-cols-4 gap-x-2 gap-y-3 p-0">
        {ITEMS.map(({ id, labelKey, Icon }) => {
          const isPacked = packed.includes(id)
          return (
            <li key={id}>
              <button
                type="button"
                aria-pressed={isPacked}
                onClick={() => {
                  toggle(id)
                }}
                className="flex w-full flex-col items-center gap-1.5 border-0 bg-transparent p-0 text-[13px] font-semibold leading-tight text-[#4A2A00]"
              >
                <span
                  className={`chunky relative flex h-14 w-14 items-center justify-center rounded-2xl ${
                    isPacked
                      ? 'bg-[#0D7377] text-white [--edge:#074B4E]'
                      : 'bg-white text-[#8A5A00] [--edge:#E8BE62]'
                  }`}
                >
                  <Icon size={26} aria-hidden="true" />
                  {isPacked ? (
                    <span className="absolute -right-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#E8503A] text-white">
                      <Check size={15} strokeWidth={3.5} aria-hidden="true" />
                    </span>
                  ) : null}
                </span>
                {t(labelKey)}
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

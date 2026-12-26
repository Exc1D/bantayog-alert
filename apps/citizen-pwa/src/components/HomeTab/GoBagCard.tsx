import {
  Banknote,
  BatteryCharging,
  Check,
  ChevronDown,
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
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useLanguage } from '../../hooks/useLanguage.js'
import { useHaptics } from '../../lib/haptics.js'
import { Backpack } from './Backpack.js'
import { GO_BAG_ITEMS, GO_BAG_SECTION_ID, type GoBag, type GoBagItem } from './go-bag.js'

const ICONS: Record<GoBagItem, LucideIcon> = {
  water: Droplets,
  food: Cookie,
  light: Flashlight,
  medicine: Pill,
  firstAid: HeartPulse,
  papers: FileText,
  power: BatteryCharging,
  radio: Radio,
  whistle: Megaphone,
  clothes: Shirt,
  hygiene: SprayCan,
  cash: Banknote,
}

const TOTAL = GO_BAG_ITEMS.length

function BagSummary({ packed, isEmergency }: { packed: GoBag['packed']; isEmergency: boolean }) {
  const { t } = useLanguage()
  const missing = GO_BAG_ITEMS.filter((item) => !packed.includes(item))
  const isReady = missing.length === 0
  if (isEmergency) {
    // A checklist now, not a game: no score, just what is still missing.
    const items = missing.map((item) => t(`home.bag.${item}`)).join(', ')
    return (
      <>
        <h2 id="go-bag-title" className={TITLE_CLASS}>
          {t('home.bag.goTitle')}
        </h2>
        {isReady ? null : (
          <p className="mt-1 text-sm font-semibold text-[#6B4300]">
            {t('home.bag.missing', { items })}
          </p>
        )}
      </>
    )
  }
  return (
    <>
      <h2 id="go-bag-title" className={TITLE_CLASS}>
        {t(isReady ? 'home.bag.readyTitle' : 'home.bag.title')}
      </h2>
      <p role="status" className="mt-1 text-sm font-semibold text-[#6B4300]">
        {isReady
          ? t('home.bag.readyBody')
          : t('home.bag.progress', { count: packed.length, total: TOTAL })}
      </p>
    </>
  )
}

const TITLE_CLASS = 'm-0 font-display text-[1.375rem] font-extrabold leading-tight text-[#4A2A00]'

/** One row in an emergency: the list opens on a tap, so the news stays near the top. */
function FoldedBag({ packed, onOpen }: { packed: GoBag['packed']; onOpen: () => void }) {
  const { t } = useLanguage()
  return (
    <button
      type="button"
      id={GO_BAG_SECTION_ID}
      aria-expanded={false}
      onClick={onOpen}
      className="flex min-h-[72px] w-full items-center gap-3 rounded-[28px] border-0 bg-[#FFE3A3] px-4 py-2 text-left text-[#4A2A00]"
    >
      <Backpack packed={packed} className="h-14 w-auto shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block font-display text-xl font-extrabold leading-tight">
          {t('home.bag.goTitle')}
        </span>
        <span className="block text-sm font-semibold">{t('home.bag.open')}</span>
      </span>
      <ChevronDown size={24} aria-hidden="true" className="shrink-0" />
    </button>
  )
}

export function GoBagCard({ bag, isEmergency }: { bag: GoBag; isEmergency: boolean }) {
  const { t } = useLanguage()
  const haptics = useHaptics()
  const { packed, toggle } = bag
  const { hash } = useLocation()
  useEffect(() => {
    if (hash === `#${GO_BAG_SECTION_ID}`) {
      document.getElementById(GO_BAG_SECTION_ID)?.scrollIntoView({ block: 'start' })
    }
  }, [hash])
  // A link to the bag asks for the list itself.
  const [isOpen, setIsOpen] = useState(hash === `#${GO_BAG_SECTION_ID}`)
  if (isEmergency && !isOpen) {
    return (
      <FoldedBag
        packed={packed}
        onOpen={() => {
          setIsOpen(true)
        }}
      />
    )
  }
  return (
    <section
      id={GO_BAG_SECTION_ID}
      aria-labelledby="go-bag-title"
      className="rounded-[28px] bg-[#FFE3A3] p-5"
    >
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <BagSummary packed={packed} isEmergency={isEmergency} />
        </div>
        <Backpack
          key={packed.length}
          packed={packed}
          className={`h-24 w-auto shrink-0 ${isEmergency || packed.length === 0 ? '' : 'bantay-hop'}`}
        />
      </div>
      <ul className="m-0 mt-4 grid list-none grid-cols-4 gap-x-2 gap-y-3 p-0">
        {GO_BAG_ITEMS.map((item) => {
          const Icon = ICONS[item]
          const isPacked = packed.includes(item)
          return (
            <li key={item}>
              <button
                type="button"
                aria-pressed={isPacked}
                onClick={() => {
                  toggle(item)
                  haptics.light()
                }}
                className="flex w-full flex-col items-center gap-1.5 border-0 bg-transparent p-0 text-[0.8125rem] font-semibold leading-tight text-[#4A2A00]"
              >
                <span
                  className={`chunky relative flex h-14 w-14 items-center justify-center rounded-2xl pb-1 ${
                    isPacked ? 'bg-[#1E7B34] text-white' : 'bg-white text-[#8A5A00]'
                  }`}
                >
                  <Icon size={26} aria-hidden="true" />
                  {isPacked ? (
                    <span className="absolute -right-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full border-2 border-[#1E7B34] bg-white text-[#1E7B34]">
                      <Check size={14} strokeWidth={4} aria-hidden="true" />
                    </span>
                  ) : null}
                </span>
                {t(`home.bag.${item}`)}
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

import { useCallback, useState } from 'react'
import { collection, query, where } from 'firebase/firestore'
import { Landmark, UserPlus } from 'lucide-react'
import { db } from '../app/firebase'
import { addOfficeAccount, officeAccount, saveAgency } from '../data/actions'
import { useLive } from '../data/LiveData'
import { useNow } from '../data/useNow'
import { useLiveQuery } from '../data/useLiveQuery'
import { agencyCode, type Agency } from '../lib/incidents'
import { toOffice, type OfficeAccount, type OfficeRole } from '../lib/offices'
import { isHotline } from '../lib/hotline-form'
import { TOWNS, townName } from '../lib/scope'
import { ago } from '../lib/words'
import { useAction } from '../ui/Notices'
import { Button, Dialog, DialogButtons, Field, Getting, Page, Select, Tag } from '../ui/ui'
import { Deletions } from './Deletions'
import { Nothing } from './Nothing'
import { AccountDialog } from './people/AccountDialog'
import { AddDialog } from './people/AddDialog'

const ROLES: { value: OfficeRole; label: string; hint: string }[] = [
  {
    value: 'provincial_superadmin',
    label: 'Province (PDRRMO)',
    hint: 'Sees all 12 towns and manages every account.',
  },
  { value: 'municipal_admin', label: 'Town (MDRRMO)', hint: 'Runs the incidents of one town.' },
  { value: 'agency_admin', label: 'Agency', hint: 'Sends the agency’s own people when asked.' },
]

const needs = (role: OfficeRole) => ({
  agency: role === 'agency_admin',
  town: role !== 'provincial_superadmin',
})

const OFFICE_ROLES = ROLES.map(({ value }) => value)

function AddOffice({ onClose }: { onClose: () => void }) {
  const [role, setRole] = useState<OfficeRole | ''>('')
  return (
    <AddDialog
      // Another kind of office asks other questions.
      title="Add an office account"
      button="Add account"
      ask={role ? needs(role) : { agency: false, town: false }}
      missing={role ? undefined : 'Choose what kind of office.'}
      add={async (person) => {
        if (!role) return
        const { agencyId, municipalityId, ...rest } = person
        const ask = needs(role)
        await addOfficeAccount({
          ...{ ...rest, role },
          ...(ask.agency && agencyId && { agencyId }),
          ...(ask.town && municipalityId && { municipalityId }),
        })
      }}
      onClose={onClose}
    >
      <Select
        label="Kind of office"
        value={role}
        onChange={(value) => {
          setRole(ROLES.find((one) => one.value === value)?.value ?? '')
        }}
        options={[
          { value: '', label: 'Choose…' },
          ...ROLES.map(({ value, label }) => ({ value, label })),
        ]}
      />
      {role && (
        <p className="text-[14px] text-soft">{ROLES.find(({ value }) => value === role)?.hint}</p>
      )}
    </AddDialog>
  )
}

const CODES = [
  { value: 'BFP', label: 'Fire (BFP)' },
  { value: 'PNP', label: 'Police (PNP)' },
  { value: 'PCG', label: 'Coast Guard (PCG)' },
  { value: 'RED_CROSS', label: 'Red Cross' },
  { value: 'DPWH', label: 'Roads (DPWH)' },
  { value: 'OTHER', label: 'Something else' },
] as const

function missingIn(name: string, phone: string): string | undefined {
  if (name.trim() === '') return 'Write its name.'
  if (phone.trim() === '' || isHotline(phone)) return undefined
  return 'Write the full phone number, like (054) 721-1216.'
}

const NO_AGENCY: Omit<Agency, 'id'> = { name: '', code: '' }

function AgencyDialog({ agency, onClose }: { agency: Agency | null; onClose: () => void }) {
  const start = agency ?? NO_AGENCY
  const [name, setName] = useState(start.name)
  const [code, setCode] = useState(start.code)
  const [townId, setTownId] = useState('')
  const [phone, setPhone] = useState(start.phone ?? '')
  const [busy, run] = useAction()
  const kind = CODES.find(({ value }) => value === code)
  const missing = kind ? missingIn(name, phone) : 'Choose what kind of agency.'
  const save = async () => {
    if (!kind) return
    const what = {
      ...{ displayName: name.trim(), shortCode: kind.value, contactPhone: phone.trim() },
      ...(agency && { agencyId: agency.id }),
      ...(!agency && townId && { municipalityId: townId }),
    }
    if (await run(() => saveAgency(what), `${name.trim()} was saved.`)) onClose()
  }
  return (
    <Dialog title={agency ? `Change ${agency.name}` : 'Add an agency'} onClose={onClose}>
      <div className="space-y-4">
        <Select
          label="Kind of agency"
          value={code}
          onChange={setCode}
          options={[{ value: '', label: 'Choose…' }, ...CODES]}
        />
        {!agency && (
          <Select
            label="Where it works"
            value={townId}
            onChange={setTownId}
            options={[
              { value: '', label: 'The whole province' },
              ...TOWNS.map(({ id, label }) => ({ value: id, label })),
            ]}
          />
        )}
        <Field
          label="Name"
          hint="As the towns know it, like “BFP Daet”."
          autoComplete="off"
          maxLength={100}
          value={name}
          onChange={(e) => {
            setName(e.target.value)
          }}
        />
        <Field
          label="Phone number of the office (optional)"
          hint="For when nobody there has this app open. Not a person's own number: everybody with an account can read it."
          type="tel"
          autoComplete="off"
          maxLength={40}
          value={phone}
          onChange={(e) => {
            setPhone(e.target.value)
          }}
        />
      </div>
      <DialogButtons missing={missing}>
        <Button onClick={onClose}>Go back</Button>
        <Button look="act" busy={busy} disabled={missing !== undefined} onClick={() => void save()}>
          Save
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

function OfficeRow({ office, onManage }: { office: OfficeAccount; onManage: () => void }) {
  const { scope, agencies } = useLive()
  const agency = agencies.get(office.agencyId)
  const where = [
    office.agencyId && (agency?.name ?? agencyCode(agency, office.agencyId)),
    office.townId && townName(office.townId),
  ]
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line bg-panel p-3">
      <div className="min-w-0 flex-1 basis-56">
        <p className="font-bold">
          {office.name} {office.paused && <Tag tone="warn">Paused</Tag>}
        </p>
        <p className="break-words text-[14px] text-soft">
          {[...where, office.email].filter(Boolean).join(' · ')}
        </p>
      </div>
      {office.uid === scope.uid ? (
        // Nobody can lock the province out by mistake.
        <span className="px-2 text-[14px] text-quiet">This is you</span>
      ) : (
        <Button look="bare" className="px-3" onClick={onManage}>
          Account<span className="sr-only"> of {office.name}</span>
        </Button>
      )}
    </li>
  )
}

/** What a town needs to reach them: a number, and somebody who has the app open. */
function AgencyFacts({ agency: { id, phone } }: { agency: Agency }) {
  const { agenciesSeen } = useLive()
  const now = useNow(60_000)
  const seen = agenciesSeen?.[id]
  return (
    <span className="tnum block text-[14px] font-normal text-soft">
      {phone ?? <span className="text-warn">No phone number</span>}
      {agenciesSeen && ` · ${seen ? `Last here ${ago(seen, now)}` : 'Has not opened this app yet'}`}
    </span>
  )
}

function Agencies() {
  const { agencies } = useLive()
  const [editing, setEditing] = useState<Agency | 'new' | null>(null)
  const list = [...agencies.values()].sort((a, b) => a.name.localeCompare(b.name))
  return (
    <section aria-label="Agencies" className="mb-7">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-[17px] font-bold">
          Agencies <Tag>{list.length}</Tag>
          <span className="text-[14px] font-normal text-quiet">Towns can ask these for help.</span>
        </h2>
        <Button
          onClick={() => {
            setEditing('new')
          }}
        >
          <Landmark size={18} aria-hidden="true" /> Add an agency
        </Button>
      </div>
      {list.length === 0 && (
        <Nothing title="No agencies yet.">
          Add them first. Every responder belongs to an agency.
        </Nothing>
      )}
      <ul className="space-y-2">
        {list.map((agency) => (
          <li
            key={agency.id}
            className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line bg-panel p-3"
          >
            <p className="min-w-0 flex-1 font-bold">
              {agency.name}{' '}
              <span className="text-[14px] font-normal text-soft">
                {agencyCode(agency, agency.id)}
              </span>
              <AgencyFacts agency={agency} />
            </p>
            <Button
              look="bare"
              className="px-3"
              onClick={() => {
                setEditing(agency)
              }}
            >
              Change<span className="sr-only"> {agency.name}</span>
            </Button>
          </li>
        ))}
      </ul>
      {editing && (
        <AgencyDialog
          agency={editing === 'new' ? null : editing}
          onClose={() => {
            setEditing(null)
          }}
        />
      )}
    </section>
  )
}

/** Who may use this app, and for which office. Only the province sees it. */
export default function OfficesScreen() {
  const { items, ready, failed } = useLiveQuery(
    'offices',
    () => query(collection(db, 'users'), where('role', 'in', OFFICE_ROLES)),
    toOffice,
  )
  const [adding, setAdding] = useState(false)
  const [managing, setManaging] = useState<OfficeAccount | null>(null)
  const close = useCallback(() => {
    setManaging(null)
  }, [])
  const offices = items
    .filter(({ active, paused }) => active || paused)
    .sort((a, b) => a.name.localeCompare(b.name))
  return (
    <Page
      title="Offices"
      hint="Who may use this app, and the agencies that help."
      action={
        <Button
          look="act"
          onClick={() => {
            setAdding(true)
          }}
        >
          <UserPlus size={18} aria-hidden="true" /> Add an office account
        </Button>
      }
    >
      {!ready && (
        <Getting>
          {failed ? 'We cannot see the accounts right now.' : 'Getting the accounts…'}
        </Getting>
      )}
      {ready &&
        ROLES.map(({ value, label, hint }) => {
          const rows = offices.filter(({ role }) => role === value)
          return (
            <section key={value} aria-label={label} className="mb-7">
              <h2 className="mb-2 flex flex-wrap items-center gap-2 text-[17px] font-bold">
                {label} <Tag>{rows.length}</Tag>
                <span className="text-[14px] font-normal text-quiet">{hint}</span>
              </h2>
              {rows.length === 0 && <p className="text-[14px] text-soft">Nobody yet.</p>}
              <ul className="space-y-2">
                {rows.map((office) => (
                  <OfficeRow
                    key={office.uid}
                    office={office}
                    onManage={() => {
                      setManaging(office)
                    }}
                  />
                ))}
              </ul>
            </section>
          )
        })}
      <Agencies />
      <Deletions />
      {adding && (
        <AddOffice
          onClose={() => {
            setAdding(false)
          }}
        />
      )}
      {managing && (
        <AccountDialog
          account={managing}
          now={items.find(({ uid }) => uid === managing.uid)}
          ask={needs(managing.role)}
          control={officeAccount}
          onClose={close}
        />
      )}
    </Page>
  )
}

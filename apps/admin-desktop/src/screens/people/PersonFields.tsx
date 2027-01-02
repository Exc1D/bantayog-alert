import { SKILLS, type Skill } from '@bantayog/shared-validators'
import { useLive } from '../../data/LiveData'
import { TOWNS } from '../../lib/scope'
import { SKILL } from '../../lib/skills'
import { Field, Select, TickRow } from '../../ui/ui'
import type { Needs, PersonForm } from './person'

const CHOOSE = { value: '', label: 'Choose…' }

/** The same questions for everybody who gets an account. */
export function PersonFields({
  form,
  onChange,
  ask,
}: {
  form: PersonForm
  onChange: (form: PersonForm) => void
  /** What this admin may choose. The rest is already decided. */
  ask: Needs
}) {
  const { agencies } = useLive()
  const set = (change: Partial<PersonForm>) => {
    onChange({ ...form, ...change })
  }
  return (
    <>
      <Field
        label="Full name"
        autoComplete="off"
        maxLength={100}
        value={form.name}
        onChange={(e) => {
          set({ name: e.target.value })
        }}
      />
      <Field
        label="Email"
        hint="They sign in with this. We send a link to it, to choose their own password."
        type="email"
        autoComplete="off"
        value={form.email}
        onChange={(e) => {
          set({ email: e.target.value })
        }}
      />
      <Field
        label="Mobile number"
        hint="So you can call them."
        type="tel"
        autoComplete="off"
        placeholder="0917 123 4567"
        value={form.mobile}
        onChange={(e) => {
          set({ mobile: e.target.value })
        }}
      />
      {ask.agency && (
        <Select
          label="Agency"
          value={form.agencyId}
          onChange={(agencyId) => {
            set({ agencyId })
          }}
          options={[
            CHOOSE,
            ...[...agencies.values()].map(({ id, name }) => ({ value: id, label: name })),
          ]}
        />
      )}
      {ask.town && (
        <Select
          label="Town they work in"
          value={form.townId}
          onChange={(townId) => {
            set({ townId })
          }}
          options={[CHOOSE, ...TOWNS.map(({ id, label }) => ({ value: id, label }))]}
        />
      )}
      {form.skills && (
        <Skills
          skills={form.skills}
          onChange={(skills) => {
            set({ skills })
          }}
        />
      )}
    </>
  )
}

function Skills({ skills, onChange }: { skills: Skill[]; onChange: (skills: Skill[]) => void }) {
  return (
    <fieldset>
      <legend className="text-[14px] font-semibold text-soft">What can they do?</legend>
      {SKILLS.map((skill) => (
        <TickRow
          key={skill}
          label={SKILL[skill].long}
          checked={skills.includes(skill)}
          onChange={() => {
            const isOn = (one: Skill) => skills.includes(one) !== (one === skill)
            onChange(SKILLS.filter(isOn))
          }}
        />
      ))}
      <p className="text-[13px] text-quiet">
        The app puts them higher in the list when this is needed. Tick only what is sure.
      </p>
    </fieldset>
  )
}

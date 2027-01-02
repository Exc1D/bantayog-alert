import { Tick } from './ui'

/** One choice out of a few, each on its own line. */
export function Options<T extends string>({
  name,
  options,
  value,
  onChange,
}: {
  name: string
  options: { value: T; label: string; hint?: string }[]
  value: T | undefined
  onChange: (value: T) => void
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-soft">{name}</legend>
      {options.map((option) => (
        <label
          key={option.value}
          className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 ${option.value === value ? 'border-info bg-info/10' : 'border-line hover:bg-raised'}`}
        >
          <Tick
            type="radio"
            name={name}
            checked={option.value === value}
            onChange={() => {
              onChange(option.value)
            }}
          />
          <span>
            <span className="block font-semibold">{option.label}</span>
            {option.hint && <span className="block text-[14px] text-soft">{option.hint}</span>}
          </span>
        </label>
      ))}
    </fieldset>
  )
}

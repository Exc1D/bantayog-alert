import { Button, Dialog } from '../ui/ui'

interface Row<T> {
  key: string
  name: string
  /** Where they are and since when. */
  line: string
  about: T
}

/** Many need somebody at once. They are called one by one, in this order. */
export function CallList<T>({
  title,
  rows,
  onAnswer,
  onClose,
}: {
  title: string
  rows: Row<T>[]
  onAnswer: (about: T) => void
  onClose: () => void
}) {
  return (
    <Dialog title={title} onClose={onClose}>
      <ul className="divide-y divide-line">
        {rows.map(({ key, name, line, about }) => (
          <li key={key} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
            <p className="min-w-0 flex-1 basis-40">
              <strong className="block">{name}</strong>
              <span className="text-[14px] text-soft">{line}</span>
            </p>
            <Button
              onClick={() => {
                onAnswer(about)
              }}
            >
              Call and answer<span className="sr-only"> {name}</span>
            </Button>
          </li>
        ))}
      </ul>
      <Button look="bare" className="mt-2 w-full" onClick={onClose}>
        Close
      </Button>
    </Dialog>
  )
}

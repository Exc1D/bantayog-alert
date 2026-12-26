import type { ReactNode } from 'react'

/** List, open incident and map, side by side or one at a time on a small screen. */
export function ListLayout({
  top,
  list,
  map,
  detail,
}: {
  top?: ReactNode
  list: ReactNode
  map: ReactNode
  detail: ReactNode
}) {
  // The open incident is the main area; without one, the list is.
  const Pane = detail ? 'aside' : 'main'
  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      {top}
      {list && (
        <Pane
          aria-label="Incidents"
          id={detail ? undefined : 'main-content'}
          className="relative min-h-0 w-full flex-1 overflow-y-auto border-r border-line p-4 lg:w-[380px] lg:flex-none"
        >
          {!detail && <h1 className="sr-only">Incidents</h1>}
          {list}
        </Pane>
      )}
      {detail}
      {map && (
        <section aria-label="Map" className="min-h-0 min-w-0 flex-1 border-l border-line">
          {map}
        </section>
      )}
    </div>
  )
}

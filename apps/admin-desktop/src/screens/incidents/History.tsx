import { useState } from 'react'
import { loadHistory } from '../../data/actions'
import { useNames } from '../../data/useLook'
import { historyWords, type HistoryLine } from '../../lib/history'
import { clock } from '../../lib/words'

/** Who did what and when, read only when someone opens it. */
export function History({ incidentId }: { incidentId: string }) {
  const names = useNames()
  const [lines, setLines] = useState<HistoryLine[] | 'failed'>()
  return (
    <details
      className="rounded-xl border border-line bg-panel"
      onToggle={(e) => {
        if (!e.currentTarget.open) return
        loadHistory(incidentId).then(setLines, () => {
          setLines('failed')
        })
      }}
    >
      <summary className="min-h-12 cursor-pointer px-4 py-3 font-semibold">
        Everything that happened, and who did it
      </summary>
      <div className="border-t border-line px-4 py-3 text-[14px]">
        {lines === undefined && <p className="text-soft">Loading…</p>}
        {lines === 'failed' && (
          <p className="text-warn">It could not be loaded. Close this and open it again.</p>
        )}
        {Array.isArray(lines) && (
          <ol className="space-y-2">
            {lines.map((line, i) => {
              const words = historyWords(line, names.agency)
              return (
                words && (
                  <li key={`${String(line.at)}-${String(i)}`} className="flex gap-3">
                    <time className="tnum w-32 shrink-0 text-quiet">{clock(line.at)}</time>
                    <span className="min-w-0">{words}</span>
                  </li>
                )
              )
            })}
          </ol>
        )}
      </div>
    </details>
  )
}

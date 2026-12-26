import { useEffect } from 'react'
import { create } from 'zustand'

/**
 * How many live reports Home last saw, so the other tabs do not smile over a
 * flood. Home already pays for the reads; nobody asks the database again.
 */
export const useLiveReports = create<{ townId: string; count: number }>(() => ({
  townId: '',
  count: 0,
}))

export function useShareLiveReports(townId: string | undefined, count: number): void {
  useEffect(() => {
    useLiveReports.setState({ townId: townId ?? '', count })
  }, [townId, count])
}

export function useLiveReportCount(townId: string | undefined): number {
  return useLiveReports((live) => (live.townId === townId ? live.count : 0))
}

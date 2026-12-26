import { useEffect } from 'react'

/** Names the page for screen readers and the phone's list of open apps. */
export function usePageTitle(title: string): void {
  useEffect(() => {
    document.title = title ? `${title} | Bantayog Alert` : 'Bantayog Alert'
  }, [title])
}

import type { ReactNode } from 'react'
import { Download, Phone, RotateCw } from 'lucide-react'
import { useVersionGate } from '../hooks/useVersionGate'
import styles from '../screens/Page.module.css'
import { Button, ButtonLink } from './ui'

function isValidHttpsUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:'
  } catch {
    return false
  }
}

interface Props {
  children: ReactNode
}

export function VersionGate({ children }: Props) {
  const { blocked, updateUrl } = useVersionGate()

  if (blocked) {
    return (
      <main className={styles.page}>
        <h1 role="alert">This app is too old to use</h1>
        <p className={styles.text}>
          Get the newest one. Until then, take calls by phone.
          <br />
          Kunin ang pinakabagong bersyon. Tumawag muna sa telepono.
        </p>
        {updateUrl && isValidHttpsUrl(updateUrl) && (
          <ButtonLink look="go" icon={Download} href={updateUrl}>
            Get the new app
          </ButtonLink>
        )}
        <Button
          icon={RotateCw}
          onClick={() => {
            location.reload()
          }}
        >
          Try again
        </Button>
        <ButtonLink look="call" icon={Phone} href="tel:911">
          Call 911
        </ButtonLink>
      </main>
    )
  }

  return <>{children}</>
}

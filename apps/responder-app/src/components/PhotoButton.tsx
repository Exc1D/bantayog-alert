import { useRef, type ComponentProps, type ReactNode } from 'react'
import { Camera } from 'lucide-react'
import { SteadyButton } from './ui'
import styles from './ui.module.css'

interface Props extends Pick<ComponentProps<typeof SteadyButton>, 'look' | 'start'> {
  /** Straight to the camera. Without it a photo they have already will do. */
  isNow?: boolean
  onPhoto: (file: File) => void
  children: ReactNode
}

export function PhotoButton({ isNow = false, onPhoto, children, ...look }: Props) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <SteadyButton icon={Camera} onClick={() => input.current?.click()} {...look}>
        {children}
      </SteadyButton>
      <input
        ref={input}
        type="file"
        accept="image/*"
        {...(isNow && { capture: 'environment' })}
        className={styles.hidden}
        tabIndex={-1}
        aria-hidden="true"
        data-testid="photo"
        onChange={({ target }) => {
          const file = target.files?.[0]
          if (file) onPhoto(file)
        }}
      />
    </>
  )
}

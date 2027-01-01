import type { DrillId, Patches } from './patches'
import { PATCHES } from './patch-art'
import styles from './Practice.module.css'

const look = (patch: Patches[DrillId]) =>
  patch ? (patch.isSharp ? styles.sharp : styles.earned) : styles.missing

export function PatchBadge({ id, patch }: { id: DrillId; patch: Patches[DrillId] }) {
  const Patch = PATCHES[id]
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      className={`${styles.patch ?? ''} ${look(patch) ?? ''}`}
    >
      <Patch />
    </svg>
  )
}

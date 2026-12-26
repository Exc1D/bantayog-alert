import { useEffect, useRef, useState } from 'react'
import { Camera, X } from 'lucide-react'
import { useLanguage } from '../../hooks/useLanguage.js'
import type { MessageKey } from '../../utils/translations.js'

const BYTES_PER_MB = 1024 * 1024
const MAX_PHOTO_BYTES = 20 * BYTES_PER_MB
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

/** Draws the photo small: a 12 MP original in an <img> can crash a cheap phone. */
function PhotoPreview({ file }: { file: File }) {
  const { t } = useLanguage()
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const canDraw = typeof createImageBitmap === 'function'

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canDraw || !canvas || !context) return

    let isCancelled = false
    createImageBitmap(file)
      .then((bitmap) => {
        if (!isCancelled) {
          canvas.width = 480
          canvas.height = Math.max(1, Math.round((bitmap.height / bitmap.width) * canvas.width))
          context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
        }
        bitmap.close()
      })
      .catch((err: unknown) => {
        console.warn('[PhotoPreview] could not draw the photo', err)
      })
    return () => {
      isCancelled = true
    }
  }, [canDraw, file])

  return canDraw ? (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={t('step1.photoPreview')}
      className="h-full w-full object-cover"
    />
  ) : (
    <p className="m-0 flex h-full items-center justify-center px-14 text-center text-base font-bold text-surface-900">
      {file.name}
    </p>
  )
}

export function PhotoField({
  photo,
  onChange,
}: {
  photo: File | null
  onChange: (photo: File | null) => void
}) {
  const { t } = useLanguage()
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [error, setError] = useState<{ key: MessageKey; size?: string } | null>(null)

  function choose(file: File | null): void {
    const problem = !file
      ? null
      : !ALLOWED_MIME_TYPES.has(file.type)
        ? { key: 'step1.errorPhotoType' as const }
        : file.size > MAX_PHOTO_BYTES
          ? {
              key: 'step1.errorPhotoSize' as const,
              size: (file.size / BYTES_PER_MB).toFixed(1),
            }
          : null
    setError(problem)
    onChange(problem ? null : file)
    // Otherwise choosing the same photo again would do nothing.
    if ((problem || !file) && inputRef.current) inputRef.current.value = ''
  }

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label={t('step1.uploadPhoto')}
        className="hidden"
        onChange={(event) => {
          choose(event.target.files?.[0] ?? null)
        }}
      />
      {photo ? (
        <div className="relative h-48 overflow-hidden rounded-3xl bg-surface-100">
          <PhotoPreview file={photo} />
          <button
            type="button"
            aria-label={t('step1.removePhoto')}
            onClick={() => {
              choose(null)
            }}
            className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full border-0 bg-white text-surface-900"
          >
            <X size={22} aria-hidden="true" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            inputRef.current?.click()
          }}
          className="flex w-full items-center gap-3 rounded-3xl border-0 bg-surface-100 p-4 text-left text-surface-900 active:bg-surface-200"
        >
          <span className="chunky flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#FFC93C] pb-1">
            <Camera size={28} aria-hidden="true" />
          </span>
          <span>
            <span className="block text-[1.0625rem] font-bold leading-tight">
              {t('step1.tapPhoto')}
            </span>
            <span className="mt-0.5 block text-sm leading-snug text-surface-700">
              {t('step1.photoSafe')}
            </span>
          </span>
        </button>
      )}
      {error ? (
        <p role="alert" className="m-0 mt-2 text-base font-bold text-danger-600">
          {t(error.key, error.size ? { size: error.size } : undefined)}
        </p>
      ) : null}
    </div>
  )
}

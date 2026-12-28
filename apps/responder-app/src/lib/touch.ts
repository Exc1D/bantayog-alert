/** Two centimetres. A thumb in a glove is less, and a body against the screen is more. */
const FINGER_PX = 130

type Contact = Pick<PointerEvent, 'width' | 'height'>
export const isBody = ({ width, height }: Contact) => Math.max(width, height) > FINGER_PX

/** Where a wide touch gets its own answer, and is not only thrown away. */
export const ANSWERS_BODY = 'data-answers-body'

/** The phone lies on their chest with the screen on: a body must not press any button. */
export function ignoreBody(onIgnored: () => void): () => void {
  let isIgnored = false
  const down = (event: PointerEvent) => {
    const { target } = event
    isIgnored = isBody(event) && !(target instanceof Element && target.closest(`[${ANSWERS_BODY}]`))
    if (!isIgnored) return
    event.stopPropagation()
    onIgnored()
  }
  const click = (event: MouseEvent) => {
    // A keyboard or a screen reader has no finger to measure.
    if (!isIgnored || event.detail === 0) return
    event.stopPropagation()
    event.preventDefault()
  }
  window.addEventListener('pointerdown', down, true)
  window.addEventListener('click', click, true)
  return () => {
    window.removeEventListener('pointerdown', down, true)
    window.removeEventListener('click', click, true)
  }
}

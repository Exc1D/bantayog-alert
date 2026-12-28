/** Whether a practice is on the screen right now. A real call that ends it has to say so. */
let isOn = false

export const isPracticing = () => isOn

export function practiceStarts(): () => void {
  isOn = true
  return () => {
    isOn = false
  }
}

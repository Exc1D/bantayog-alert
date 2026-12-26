// Draws the town as a picture people can send to a family chat: the same scene
// as on Home, one sentence, and when it was true. Made on the phone, so it
// needs no server and works without signal.

const WIDTH = 1080
/** The scene is drawn 390 units wide, and stands on the bottom edge. */
const SCENE_WIDTH = 390
const SCENE_BOTTOM = 300
const PICTURE = 1230
/** A plain strip under the picture that says whose it is. */
const FOOTER = 120
/** Another, dark, that says what the wind in the picture can do. */
const WIND = { top: 82, line: 44, bottom: 30 }
const MARGIN = 48
const PADDING = 56
/** Any taller and it would cover Bantay and the landmark. */
const MAX_BUBBLE = 660
const INK = '#25292A'

export interface TownCard {
  /** The scene and Bantay, as they stand on the screen now. */
  scene: SVGSVGElement
  bantay: SVGSVGElement
  town: string
  title: string
  /** Read even on a small thumbnail: no reports is not the same as no danger. */
  warning: string
  body: string
  /** Where the news comes from and when it was true. */
  source: string
  /** Said when the water in the picture could be taken for a map. */
  notMap: string
  /** A picture in a chat cannot correct itself. */
  checkAgain: string
  /** What the wind of a PAGASA signal can do. */
  wind: WindNote | null
}

export interface WindNote {
  level: number
  color: string
  ink: string
  title: string
  text: string
  /** What to do about it. */
  advice: string
}

async function toImage(
  svg: SVGSVGElement,
  width: number,
  height: number,
  viewBox?: string,
): Promise<HTMLImageElement> {
  const copy = svg.cloneNode(true) as SVGSVGElement
  copy.setAttribute('width', String(width))
  copy.setAttribute('height', String(height))
  if (viewBox) copy.setAttribute('viewBox', viewBox)
  copy.removeAttribute('class')
  const image = new Image()
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`
  await image.decode()
  return image
}

function linesOf(context: CanvasRenderingContext2D, text: string, width: number): string[] {
  return text.split('\n').flatMap((paragraph) => wrap(context, paragraph, width))
}

function wrap(context: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/)) {
    const longer = line ? `${line} ${word}` : word
    if (line && context.measureText(longer).width > width) {
      lines.push(line)
      line = word
    } else {
      line = longer
    }
  }
  return line ? [...lines, line] : lines
}

interface Block {
  text: string
  size: number
  /** SIZE stands for the size, which depends on how much there is to say. */
  font: string
  color: string
  lineHeight: number
  /** Room above it. */
  gap: number
}

function blocksFor({ town, title, warning, body, source }: TownCard): Block[] {
  const titleSize = title.length > 40 ? 78 : 96
  const blocks = [
    {
      text: town,
      size: 40,
      font: '700 SIZE Inter, sans-serif',
      color: '#0B6468',
      lineHeight: 48,
      gap: 0,
    },
    {
      text: title,
      size: titleSize,
      font: '800 SIZE "Baloo 2", Inter, sans-serif',
      color: INK,
      lineHeight: titleSize * 1.05,
      gap: 8,
    },
    {
      text: warning,
      size: 44,
      font: '700 SIZE Inter, sans-serif',
      color: INK,
      lineHeight: 54,
      gap: 16,
    },
    {
      text: body,
      size: 40,
      font: '500 SIZE Inter, sans-serif',
      color: INK,
      lineHeight: 54,
      gap: 20,
    },
    {
      text: source,
      size: 34,
      font: '700 SIZE Inter, sans-serif',
      color: '#414849',
      lineHeight: 44,
      gap: 24,
    },
  ]
  return blocks.filter(({ text }) => text)
}

/** The words in lines, a little smaller each time until the picture below has room. */
function layOut(context: CanvasRenderingContext2D, card: TownCard) {
  for (let scale = 1; ; scale -= 0.06) {
    const blocks = blocksFor(card).map(({ text, size, lineHeight, gap, font, color }) => {
      const scaledFont = font.replace('SIZE', `${String(Math.round(size * scale))}px`)
      context.font = scaledFont
      const lines = linesOf(context, text, WIDTH - 2 * (MARGIN + PADDING))
      return { font: scaledFont, color, lines, lineHeight: lineHeight * scale, gap: gap * scale }
    })
    const height = blocks.reduce(
      (total, { gap, lines, lineHeight }) => total + gap + lines.length * lineHeight,
      2 * PADDING,
    )
    if (height <= MAX_BUBBLE || scale < 0.6) return { blocks, height }
  }
}

/** The speech bubble, as tall as its words. */
function drawBubble(context: CanvasRenderingContext2D, card: TownCard): void {
  const width = WIDTH - 2 * MARGIN
  const { blocks, height } = layOut(context, card)
  context.fillStyle = '#fff'
  context.beginPath()
  context.roundRect(MARGIN, MARGIN, width, height, 64)
  context.fill()
  const tail = MARGIN + height - 2
  context.beginPath()
  context.moveTo(720, tail)
  context.lineTo(800, tail)
  context.quadraticCurveTo(800, tail + 44, 814, tail + 66)
  context.quadraticCurveTo(750, tail + 50, 720, tail)
  context.fill()

  context.textBaseline = 'middle'
  let y = MARGIN + PADDING
  for (const { font, color, lines, lineHeight, gap } of blocks) {
    context.font = font
    context.fillStyle = color
    y += gap
    for (const line of lines) {
      context.fillText(line, MARGIN + PADDING, y + lineHeight / 2)
      y += lineHeight
    }
  }
}

function drawPill(context: CanvasRenderingContext2D, text: string): void {
  if (!text) return
  context.font = '600 30px Inter, sans-serif'
  const width = context.measureText(text).width + 48
  const top = PICTURE - 60 - 28
  context.fillStyle = 'rgb(37 41 42 / 0.85)'
  context.beginPath()
  context.roundRect(MARGIN, top, width, 60, 30)
  context.fill()
  context.fillStyle = '#fff'
  context.fillText(text, MARGIN + 24, top + 32)
}

const WIND_LEFT = MARGIN + 128
const WIND_FONT = '700 34px Inter, sans-serif'

/** The lines of the wind strip, each with its colour, and how tall they make it. */
function layOutWind(context: CanvasRenderingContext2D, wind: WindNote | null) {
  if (!wind) return { lines: [], height: 0 }
  context.font = WIND_FONT
  const inside = WIDTH - MARGIN - WIND_LEFT
  const lines = [
    ...linesOf(context, wind.text, inside).map((line) => ({ line, color: '#fff' })),
    ...linesOf(context, wind.advice, inside).map((line) => ({ line, color: '#FFD54A' })),
  ]
  return { lines, height: WIND.top + lines.length * WIND.line + WIND.bottom }
}

function drawWind(context: CanvasRenderingContext2D, wind: WindNote | null): void {
  if (!wind) return
  const { lines, height } = layOutWind(context, wind)
  context.fillStyle = INK
  context.fillRect(0, PICTURE, WIDTH, height)
  context.fillStyle = wind.color
  context.beginPath()
  context.roundRect(MARGIN, PICTURE + 35, 100, 100, 26)
  context.fill()
  context.fillStyle = wind.ink
  context.font = '800 66px "Baloo 2", Inter, sans-serif'
  context.textAlign = 'center'
  context.fillText(String(wind.level), MARGIN + 50, PICTURE + 89)
  context.textAlign = 'left'
  context.fillStyle = '#fff'
  context.font = '600 28px Inter, sans-serif'
  context.fillText(wind.title, WIND_LEFT, PICTURE + 38)
  context.font = WIND_FONT
  lines.forEach(({ line, color }, index) => {
    context.fillStyle = color
    context.fillText(line, WIND_LEFT, PICTURE + WIND.top + index * WIND.line)
  })
}

/** Whose picture this is, and where to see if it is still true. */
function drawFooter(context: CanvasRenderingContext2D, checkAgain: string): void {
  const top = context.canvas.height - FOOTER
  const middle = top + FOOTER / 2 + 2
  context.fillStyle = '#fff'
  context.fillRect(0, top, WIDTH, FOOTER)
  context.fillStyle = '#0B6468'
  context.font = '800 46px "Baloo 2", Inter, sans-serif'
  context.fillText('Bantayog Alert', MARGIN, middle)
  context.textAlign = 'right'
  context.font = '500 28px Inter, sans-serif'
  context.fillText(checkAgain, WIDTH - MARGIN, middle - 19)
  context.font = '700 30px Inter, sans-serif'
  context.fillText(window.location.host, WIDTH - MARGIN, middle + 19)
}

export async function drawTownCard(card: TownCard): Promise<File> {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This browser cannot draw pictures')
  canvas.width = WIDTH
  // The wind's words make it taller, so they never squeeze the picture. Setting
  // the size clears the canvas, so the words are measured first.
  canvas.height = PICTURE + layOutWind(context, card.wind).height + FOOTER

  const sceneHeight = (PICTURE * SCENE_WIDTH) / WIDTH
  const viewBox = `0 ${String(SCENE_BOTTOM - sceneHeight)} ${String(SCENE_WIDTH)} ${String(sceneHeight)}`
  const { width, height } = card.bantay.viewBox.baseVal
  const bantayHeight = 430
  const bantayWidth = (bantayHeight * width) / height
  const [scene, bantay] = await Promise.all([
    toImage(card.scene, WIDTH, PICTURE, viewBox),
    toImage(card.bantay, bantayWidth, bantayHeight),
    document.fonts.load('800 96px "Baloo 2"'),
  ])
  context.drawImage(scene, 0, 0, WIDTH, PICTURE)
  context.drawImage(bantay, WIDTH - bantayWidth - 40, PICTURE - bantayHeight - 8)
  drawBubble(context, card)
  drawPill(context, card.notMap)
  drawWind(context, card.wind)
  drawFooter(context, card.checkAgain)

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/jpeg', 0.9)
  })
  if (!blob) throw new Error('The picture could not be made')
  return new File([blob], 'bantayog-alert.jpg', { type: 'image/jpeg' })
}

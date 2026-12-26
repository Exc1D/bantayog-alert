// Draws the town as a picture people can send to a family chat: the same scene
// as on Home, one sentence, and when it was true. Made on the phone, so it
// needs no server and works without signal.

const WIDTH = 1080
const HEIGHT = 1350
/** The scene is drawn 390 units wide, and stands on the bottom edge. */
const SCENE_WIDTH = 390
const SCENE_BOTTOM = 300
/** A plain strip under the picture that says whose it is. */
const FOOTER = 104
const PICTURE = HEIGHT - FOOTER
const MARGIN = 48
const PADDING = 56
const INK = '#25292A'

export interface TownCard {
  /** The scene and Bantay, as they stand on the screen now. */
  scene: SVGSVGElement
  bantay: SVGSVGElement
  town: string
  title: string
  body: string
  /** Where the news comes from and when it was true. */
  source: string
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
  font: string
  color: string
  lineHeight: number
  /** Room above it. */
  gap: number
}

function blocksFor({ town, title, body, source }: TownCard): Block[] {
  const titleSize = title.length > 40 ? 78 : 96
  const blocks = [
    { text: town, font: '700 40px Inter, sans-serif', color: '#0B6468', lineHeight: 48, gap: 0 },
    {
      text: title,
      font: `800 ${String(titleSize)}px "Baloo 2", Inter, sans-serif`,
      color: INK,
      lineHeight: titleSize * 1.05,
      gap: 8,
    },
    { text: body, font: '500 40px Inter, sans-serif', color: INK, lineHeight: 54, gap: 20 },
    { text: source, font: '700 34px Inter, sans-serif', color: '#414849', lineHeight: 44, gap: 24 },
  ]
  return blocks.filter(({ text }) => text)
}

/** The speech bubble, as tall as its words. */
function drawBubble(context: CanvasRenderingContext2D, card: TownCard): void {
  const width = WIDTH - 2 * MARGIN
  const blocks = blocksFor(card).map((block) => {
    context.font = block.font
    return { ...block, lines: linesOf(context, block.text, width - 2 * PADDING) }
  })
  const height = blocks.reduce(
    (total, { gap, lines, lineHeight }) => total + gap + lines.length * lineHeight,
    2 * PADDING,
  )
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

/** Whose picture this is, so nobody has to ask where it came from. */
function drawName(context: CanvasRenderingContext2D): void {
  const middle = PICTURE + FOOTER / 2 + 2
  context.fillStyle = '#fff'
  context.fillRect(0, PICTURE, WIDTH, FOOTER)
  context.fillStyle = '#0B6468'
  context.font = '800 46px "Baloo 2", Inter, sans-serif'
  context.fillText('Bantayog Alert', MARGIN, middle)
  context.font = '600 32px Inter, sans-serif'
  context.textAlign = 'right'
  context.fillText(window.location.host, WIDTH - MARGIN, middle)
}

export async function drawTownCard(card: TownCard): Promise<File> {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This browser cannot draw pictures')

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
  drawName(context)

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/jpeg', 0.9)
  })
  if (!blob) throw new Error('The picture could not be made')
  return new File([blob], 'bantayog-alert.jpg', { type: 'image/jpeg' })
}

<script lang="ts">
  // A closer look at the pixels of the current view. It never takes the pointer, so every gesture of the preview stays.
  import { lensZoom } from '../lib/geometry.ts'
  interface Point { x: number; y: number }
  interface Props {
    at: Point; centred: boolean // the point looked at, in preview pixels
    width: number; height: number // of the preview
    art: HTMLElement; result: HTMLCanvasElement; w: number; h: number; z: number; dpr: number
    source: HTMLImageElement | undefined; sourceRect: number[]; crop: number[] // where the original lies, in result pixels
    reveal: number // result pixels of the original shown from the left: 0 in After, w in a covered Before
    before: boolean; whole: boolean // the grid editor's Before shows the original beyond the result too
    lines: string; grid: boolean
    tick: unknown // anything else that moves the picture under the lens
  }
  let { at, centred, width, height, art, result, w, h, z, dpr, source, sourceRect, crop, reveal, before, whole, lines, grid, tick }: Props = $props()

  const size = $derived(Math.round(Math.min(240, Math.min(width, height) * .6)))
  const gap = 20
  const left = $derived(centred ? at.x - size / 2 : at.x + gap + size <= width ? at.x + gap : Math.max(0, at.x - gap - size))
  const top = $derived(centred ? at.y - size / 2 : at.y - gap - size >= 0 ? at.y - gap - size : Math.max(0, Math.min(height - size, at.y + gap)))

  function draw(canvas: HTMLCanvasElement) {
    $effect(() => {
      void tick
      const edge = Math.round(size * dpr), zoom = lensZoom(z, dpr, edge)
      canvas.width = canvas.height = edge
      const ctx = canvas.getContext('2d')!, stage = canvas.parentElement!.getBoundingClientRect(), box = art.getBoundingClientRect()
      const cx = (stage.left + at.x - box.left) / box.width * w, cy = (stage.top + at.y - box.top) / box.height * h
      const ox = Math.round(edge / 2 - cx * zoom), oy = Math.round(edge / 2 - cy * zoom)
      const rect = (r: number[]) => [ox + r[0] * zoom, oy + r[1] * zoom, r[2] * zoom, r[3] * zoom] as const
      const paint = (name: string) => getComputedStyle(canvas).getPropertyValue(name)
      const all = [0, 0, w, h]
      const line = Math.max(1, Math.round(dpr))
      // The checker belongs to the picture: it starts at the same corner and is enlarged with it.
      const tile = Object.assign(document.createElement('canvas'), { width: 2, height: 2 }), side = 12 * zoom * dpr / z
      const dots = tile.getContext('2d')!
      dots.fillStyle = paint('--checker-a')
      dots.fillRect(0, 0, 2, 2)
      dots.fillStyle = paint('--checker-b')
      dots.fillRect(1, 0, 1, 1)
      dots.fillRect(0, 1, 1, 1)
      const pattern = ctx.createPattern(tile, 'repeat')!
      pattern.setTransform(new DOMMatrix([side, 0, 0, side, ox, oy]))
      const checker = () => {
        ctx.imageSmoothingEnabled = false
        ctx.fillStyle = pattern
        ctx.fillRect(...rect(all))
      }
      ctx.fillStyle = paint('--stage-bg')
      ctx.fillRect(0, 0, edge, edge)
      checker()
      if (!before) {
        ctx.drawImage(result, ...rect(all))
        if (grid) {
          ctx.fillStyle = 'rgb(0 0 0 / 35%)'
          for (let x = 1; x < w; x++) ctx.fillRect(ox + x * zoom, oy, line, h * zoom)
          for (let y = 1; y < h; y++) ctx.fillRect(ox, oy + y * zoom, w * zoom, line)
        }
      }
      if (reveal && source?.complete) {
        ctx.save()
        if (!whole) {
          ctx.beginPath()
          ctx.rect(...rect([0, 0, reveal, h]))
          ctx.clip()
          checker() // hides the result behind a transparent original
          ctx.beginPath()
          ctx.rect(...rect(crop))
          ctx.clip()
        }
        const [x, y, iw, ih] = rect(sourceRect)
        ctx.imageSmoothingEnabled = iw < source.naturalWidth || ih < source.naturalHeight
        ctx.drawImage(source, x, y, iw, ih)
        if (before && grid && lines) {
          const path = new Path2D(), kx = iw / source.naturalWidth, ky = ih / source.naturalHeight
          path.addPath(new Path2D(lines), new DOMMatrix([kx, 0, 0, ky, x, y]))
          for (const [stroke, wide] of [['rgb(0 0 0 / 40%)', 3], ['rgb(255 255 255 / 75%)', 1]] as const) {
            ctx.strokeStyle = stroke
            ctx.lineWidth = wide * dpr
            ctx.stroke(path)
          }
        }
        ctx.restore()
        if (reveal < w) {
          ctx.fillStyle = '#fff'
          ctx.fillRect(Math.round(ox + reveal * zoom) - line, oy, 2 * line, h * zoom)
        }
      }
    })
  }
</script>

<canvas class="lens" aria-hidden="true" {@attach draw} style:left="{left}px" style:top="{top}px" style:width="{size}px" style:height="{size}px"></canvas>

<style>
  .lens {
    position: absolute; pointer-events: none; border-radius: 16px;
    outline: 2px solid #fff; box-shadow: 0 0 0 3px rgb(0 0 0 / 40%), 0 8px 24px rgb(0 0 0 / 35%);
  }
</style>

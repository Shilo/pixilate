export const INK = [30, 48, 67, 255]
export const CASE = [216, 128, 54, 255]
export const SKY = [226, 232, 220, 255]
export const CLEAR = [0, 0, 0, 0]
export const targetW = 13
export const targetH = 10

// A side-mounted radio antenna with a narrow shaft between thicker collars.
// One missing source column gives the negative control the same coarse anchors.
export function radio(width: number, height: number, background: number[], rise: number, collar: number, cut: boolean) {
  const data = new Uint8ClampedArray(width * height * 4)
  function rect(x: number, y: number, w: number, h: number, color: number[]) {
    for (let v = y; v < y + h; v++) {
      for (let u = x; u < x + w; u++) data.set(color, (v * width + u) * 4)
    }
  }
  rect(0, 0, width, height, background)
  rect(3, 6, 9, 18, INK)
  rect(4, 12, 7, 11, CASE)

  const shaftY = (x: number) => 10 + Math.floor((x - 12) * rise / 12)
  for (let x = 12; x < 33; x++) {
    if (cut && x === 22) continue
    const thickness = x < 18 || x >= 24 ? collar : 1
    rect(x, shaftY(x) - Math.floor((thickness - 1) / 2), 1, thickness, INK)
  }
  rect(30, shaftY(32) - 1, 3, collar + 2, INK)
  return { width, height, data }
}

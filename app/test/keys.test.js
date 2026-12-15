import { describe, expect, it } from 'vitest'
import { quickKey } from '../src/lib/keys.ts'

const press = (key, code = '', more = {}) => quickKey({ key, code, ctrlKey: false, metaKey: false, altKey: false, repeat: false, isComposing: false, shiftKey: false, ...more })

describe('single-key shortcuts', () => {
  it('picks styles with 1 to 6 and views, grid lines and the magnifier with letters', () => {
    expect(['1', '6', '7', '0'].map(k => press(k))).toEqual([1, 6, null, null])
    expect(['b', 'S', 'a', 'l', 'g', 'm', 'x'].map(k => press(k))).toEqual(['before', 'split', 'after', 'loop', 'grid', 'magnifier', null])
  })
  it('follows the letter on the key, and the place of the key where there is none', () => {
    expect(press('a', 'KeyQ')).toBe('after') // French
    expect(press('q', 'KeyA')).toBe(null)
    expect(press('&', 'Digit1')).toBe(1)
    expect(press('и', 'KeyB')).toBe('before') // Russian
    expect(press('Tab', 'Tab')).toBe(null)
  })
  it('steps through the views with the left and right arrows, and leaves Shift for moving the picture', () => {
    expect([press('ArrowLeft'), press('ArrowRight'), press('ArrowRight', '', { shiftKey: true }), press('ArrowUp')]).toEqual(['previous', 'next', null, null])
  })
  it('leaves browser shortcuts, held keys, text composition and the zoom keys alone', () => {
    for (const more of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { repeat: true }, { isComposing: true }]) expect(press('s', 'KeyS', more)).toBe(null)
    expect([press('+', 'Digit1'), press('-', 'Digit6'), press(' ', 'Space')]).toEqual([null, null, null])
  })
})

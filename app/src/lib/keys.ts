import type { View } from './types.ts'

export const VIEWS = ['before', 'after', 'split', 'loop'] as const
// Letters under the left hand or named after the English word; the numbers 1 to 6 pick a style.
export const KEYS = { before: 'B', split: 'S', after: 'A', loop: 'L', grid: 'G', magnifier: 'M' } as const

/** What a single key asks for, or null: a style number from 1 to 6, a view, a step to the view beside this one, the grid lines or the magnifier.
 * Keyboards without Latin letters, or with symbols in the number row, fall back to the key's place. */
export function quickKey(e: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'repeat' | 'isComposing'>): number | View | 'grid' | 'magnifier' | 'previous' | 'next' | null {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.isComposing) return null
  if (!e.shiftKey && e.key === 'ArrowLeft') return 'previous' // Shift and an arrow moves the picture
  if (!e.shiftKey && e.key === 'ArrowRight') return 'next'
  if (e.key.length !== 1 || '+-=_ '.includes(e.key)) return null
  const k = /[a-z0-9]/i.test(e.key) ? e.key.toUpperCase() : e.code.replace(/^(Key|Digit|Numpad)/, '')
  if (/^[1-6]$/.test(k)) return Number(k)
  return (Object.keys(KEYS) as (keyof typeof KEYS)[]).find(name => KEYS[name] === k) ?? null
}

import { createSubscriber } from 'svelte/reactivity'
import { createWhisper, localeName, type WhisperVars } from 'whisper-i18n'
import { browser } from 'whisper-i18n/browser'
import en from '../locales/en.json'

export type MessageKey = keyof typeof en

// English is available synchronously, including in helpers used outside the browser.
const i18n = createWhisper<typeof en>()
i18n.addDictionary('en', en)
i18n.registerLoader(import.meta.glob(['../locales/*.json', '!../locales/en.json']))
const language = browser(i18n, { persistKey: 'pixilate.locale' })

// Calls through copy helpers and getters share the same Svelte subscription.
const track = createSubscriber(i18n.subscribe)

export function t(key: MessageKey, params?: WhisperVars): string {
  track()
  return i18n.t(key, params)
}

export function currentLocale(): string {
  track()
  return i18n.getLocale() || 'en'
}

export const locales = i18n.getLocales().sort((a, b) => localeName(a, 'en').localeCompare(localeName(b, 'en'), 'en'))
export const browserLocale = () => language.detectLocale() || 'en'

export function languageLabel(id: string) {
  const native = localeName(id)
  const local = localeName(id, currentLocale())
  return native === local ? native : `${native} · ${local}`
}

// An empty selection follows the browser even if an explicit pick would show the same language.
export function languageChoice(): string {
  track()
  return language.getChoice() ?? ''
}

export const startLanguage = () => language.init({ fallback: 'en' })
export const pickLanguage = (id: string) => id ? language.setLocale(id) : language.resetLocale()

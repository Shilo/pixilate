import { localeName } from 'whisper-i18n'
import { currentLocale, languageChoice, locales, pickLanguage, t } from './i18n.ts'
import type { Submenu } from './menu.ts'

/**
 * The Language row. Its label adds the English word to the translated one, so someone who cannot read the
 * current language still finds it. Automatic names the browser's language; each language is written in its
 * own script, with its name in the current language beside it.
 */
export function languageMenu(automatic: string, onresult: (loaded: boolean) => void): Submenu {
  const word = t('language')
  const here = currentLocale()
  const choice = languageChoice()
  const pick = (id: string) => async () => onresult(await pickLanguage(id) !== false)
  return {
    label: word === 'Language' ? word : `${word} · Language`,
    icon: 'globe',
    value: localeName(here),
    items: [
      { label: t('automatic'), value: localeName(automatic), checked: choice === '', run: pick('') },
      'sep',
      ...locales.map(id => {
        const own = localeName(id)
        const local = localeName(id, here)
        return { label: own, lang: id, value: own === local ? undefined : local, checked: choice === id, run: pick(id) }
      }),
    ],
  }
}

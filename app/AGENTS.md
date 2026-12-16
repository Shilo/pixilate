Use American English spelling in English UI text, documentation, and new code. Preserve existing identifiers and translation keys for compatibility.

Interface text lives in `src/locales/en.json`; edit only that file by hand. To translate, run `npx whisper-i18n todo`, follow `node_modules/whisper-i18n/skills/whisper-translate/SKILL.md`, apply with `npx whisper-i18n apply <file>`, commit `src/locales/whisper-i18n.lock` with the locale files, and `npm run check` must pass.

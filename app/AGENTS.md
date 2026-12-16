Use American English spelling in English UI text, documentation, and new code. Preserve existing identifiers and translation keys for compatibility.

User-facing text comes from `src/locales/en.json` (whisper-i18n). After changing it, update the other languages with `node_modules/whisper-i18n/skills/whisper-translate/SKILL.md`; `npm run check` must pass.

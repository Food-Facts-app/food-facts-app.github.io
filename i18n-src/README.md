# Translations

Rows are `[English, Română, Español, Français, Deutsch, Italiano, Português]`.
`{0}`, `{1}`… stand for numbers, dates or names; captured parts are translated too.

- `rows-ui.js`: screens, sheets, buttons and messages shared by both versions
- `rows-insights.js`: weight insight sentences
- `rows-web.js`: website-only text (AI connection, website help and FAQ)
- `rows-claude.js`: Claude-version-only text
- `engine.js`: picks the language and translates the page as it renders

To change a translation, edit the rows, then rebuild both versions:

    node i18n-src/rebuild.js i18n-src/.. . ../plate-count.html

(`rebuild.js` reads `<dir>/i18n/*.js`; run it from a folder laid out that way, or adjust the paths.)
Bump the app version afterwards so phones pick up the change.

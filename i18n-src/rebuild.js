// Rebuild the translation bundle and refresh it in both versions.
// Usage (from plate-count-web): node i18n-src/rebuild.js
const fs = require('fs'), path = require('path');
const SRC = __dirname, WEB = path.join(SRC, '..'), ART = path.join(WEB, '..', 'plate-count.html');
const I = f => fs.readFileSync(path.join(SRC, f), 'utf8');
const bundle = '/* Plate Count translations, generated: do not edit by hand. */\n'
  + ['rows-ui.js', 'rows-insights.js', 'rows-web.js', 'rows-claude.js', 'rows-ru.js'].map(I).join('\n') + '\n' + I('engine.js');
const webFile = path.join(WEB, 'i18n.js');
const old = fs.readFileSync(webFile, 'utf8');
fs.writeFileSync(webFile, bundle);
if (fs.existsSync(ART)) {
  let art = fs.readFileSync(ART, 'utf8');
  const inline = s => s.replace(/<\/script/gi, () => '<\/script');
  if (!art.includes(inline(old))) throw new Error('old bundle not found in the Claude version');
  art = art.replace(inline(old), () => inline(bundle));
  fs.writeFileSync(ART, art);
}
console.log('rebuilt', bundle.length, 'bytes');

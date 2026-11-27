// Rebuild the translation bundle and refresh it in both versions.
// Usage: node rebuild-i18n.js <scratchDir> <webDir> <artifactFile>
const fs = require('fs'), path = require('path');
const [S, WEBDIR, ART] = process.argv.slice(2);
const I = f => fs.readFileSync(path.join(S, 'i18n', f), 'utf8');
const bundle = '/* Plate Count translations, generated: do not edit by hand. */\n'
  + ['rows-ui.js', 'rows-insights.js', 'rows-web.js', 'rows-claude.js'].map(I).join('\n') + '\n' + I('engine.js');
const webFile = path.join(WEBDIR, 'i18n.js');
const old = fs.readFileSync(webFile, 'utf8');
fs.writeFileSync(webFile, bundle);
let art = fs.readFileSync(ART, 'utf8');
const oldInline = old.replace(/<\/script/gi, () => '<\\/script');
if (!art.includes(oldInline)) throw new Error('old bundle not found in the Claude version');
art = art.replace(oldInline, () => bundle.replace(/<\/script/gi, () => '<\\/script'));
fs.writeFileSync(ART, art);
console.log('rebuilt', bundle.length, 'bytes');

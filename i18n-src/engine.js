/* Plate Count translations.
   Rows are [English, Română, Español, Français, Deutsch, Italiano, Português]; Russian lives in window.PC_RU, keyed by the English text.
   {0}, {1}… stand for numbers, dates or names; captured parts are translated too.
   The page is translated as it renders: text nodes plus placeholder / aria-label / title. */
(function () {
  'use strict';
  var LANGS = { en: 'English', ro: 'Română', es: 'Español', fr: 'Français', de: 'Deutsch', it: 'Italiano', pt: 'Português', ru: 'Русский' };
  var ENGLISH_NAMES = { en: 'English', ro: 'Romanian', es: 'Spanish', fr: 'French', de: 'German', it: 'Italian', pt: 'Portuguese', ru: 'Russian' };
  var LOCALES = { en: 'en-GB', ro: 'ro-RO', es: 'es-ES', fr: 'fr-FR', de: 'de-DE', it: 'it-IT', pt: 'pt-PT', ru: 'ru-RU' };
  var ORDER = ['ro', 'es', 'fr', 'de', 'it', 'pt', 'ru'];
  var lang = 'en';
  try { var saved = localStorage.getItem('platecount.lang'); if (saved && LANGS[saved]) lang = saved; else throw 0; }
  catch (e) {
    var prefs = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en']);
    for (var i = 0; i < prefs.length; i++) { var c = String(prefs[i] || '').slice(0, 2).toLowerCase(); if (LANGS[c]) { lang = c; break; } }
  }
  document.documentElement.lang = lang;

  var exact = new Map(), patterns = [];
  var api = window.PC_I18N = {
    lang: lang, langs: LANGS, locale: LOCALES[lang], englishName: ENGLISH_NAMES[lang],
    setLang: function (l) { try { localStorage.setItem('platecount.lang', l); } catch (e) {} location.reload(); },
    t: function (s) { return s; }
  };
  if (lang === 'en') return;
  var col = 1 + ORDER.indexOf(lang);
  var rows = window.PC_ROWS || [], RU = window.PC_RU || {};
  var esc = function (s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); };
  rows.forEach(function (r) {
    var en = r[0], tr = lang === 'ru' ? RU[en] : r[col];
    if (!en || !tr) return;
    if (/\{\d\}/.test(en)) {
      var order = [];
      var src = '^' + en.split(/(\{\d\})/).map(function (part) {
        var m = /^\{(\d)\}$/.exec(part);
        if (m) { order.push(+m[1]); return '(.+?)'; }
        return esc(part);
      }).join('') + '$';
      patterns.push({ re: new RegExp(src), order: order, tr: tr, len: en.length });
    } else exact.set(en, tr);
  });
  // most specific templates first: longer literal text wins over short generic ones
  patterns.sort(function (a, b) { return b.len - a.len; });

  function translate(s, depth) {
    if (!s || depth > 6) return s;
    var core = s.trim();
    if (!core || !/[A-Za-z]/.test(core)) return s;
    var hit = exact.get(core);
    if (hit == null) {
      for (var i = 0; i < patterns.length; i++) {
        var p = patterns[i], m = p.re.exec(core);
        if (m) {
          var vals = {};
          p.order.forEach(function (idx, k) { vals[idx] = translate(m[k + 1], depth + 1); });
          hit = p.tr.replace(/\{(\d)\}/g, function (_, d) { return vals[d] != null ? vals[d] : ''; });
          break;
        }
      }
    }
    if (hit == null) return s;
    var lead = s.match(/^\s*/)[0], trail = s.match(/\s*$/)[0];
    return lead + hit + trail;
  }
  api.t = function (s) { return translate(s, 0); };

  var SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, INPUT: 1, svg: 1, SVG: 1, CODE: 1, PRE: 1 };
  var ATTRS = ['placeholder', 'aria-label', 'title'];
  function skipEl(el) { return !el || SKIP[el.nodeName] || (el.closest && el.closest('[data-no-i18n]')); }
  function doText(n) {
    if (skipEl(n.parentNode)) return;
    var v = n.nodeValue, t = translate(v, 0);
    if (t !== v) n.nodeValue = t;
  }
  function doAttrs(el) {
    // form fields keep their typed text, but their placeholder and label are translated
    if (!el || el.nodeName === 'SCRIPT' || el.nodeName === 'STYLE' || (el.closest && el.closest('[data-no-i18n]'))) return;
    for (var i = 0; i < ATTRS.length; i++) {
      var a = el.getAttribute(ATTRS[i]);
      if (a) { var t = translate(a, 0); if (t !== a) el.setAttribute(ATTRS[i], t); }
    }
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) return doText(root);
    if (root.nodeType !== 1) return;
    doAttrs(root);
    if (skipEl(root)) return;
    var w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, null), n;
    while ((n = w.nextNode())) { if (n.nodeType === 3) doText(n); else doAttrs(n); }
  }
  function start() {
    walk(document.body);
    new MutationObserver(function (ms) {
      for (var i = 0; i < ms.length; i++) {
        var m = ms[i];
        if (m.type === 'characterData') doText(m.target);
        else if (m.type === 'attributes') doAttrs(m.target);
        else for (var j = 0; j < m.addedNodes.length; j++) walk(m.addedNodes[j]);
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

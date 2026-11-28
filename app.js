(() => {
'use strict';
const I18N = window.PC_I18N || { lang: 'en', locale: 'en-GB', langs: { en: 'English' }, englishName: 'English', setLang() {}, t: s => s };
const LOC = I18N.locale;
const langLine = () => I18N.lang !== 'en' ? '\n\nWrite every food name, note, assumption, headline and point in ' + I18N.englishName + '.' : '';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : d; };
const parseNum = v => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : 0; };
const r1 = n => Math.round(n * 10) / 10;
const fmt = n => Math.round(n).toLocaleString(LOC);
const fmtIn = n => (n ? String(r1(n)) : '');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const keyOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dateOf = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const todayKey = () => keyOf(new Date());
const shiftKey = (k, n) => { const d = dateOf(k); d.setDate(d.getDate() + n); return keyOf(d); };

const MEALS = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['snack', 'Snacks']];
const mealLabel = id => (MEALS.find(m => m[0] === id) || MEALS[3])[1];
function mealForNow() { const h = new Date().getHours(); if (h >= 4 && h < 11) return 'breakfast'; if (h >= 11 && h < 16) return 'lunch'; if (h >= 17 && h < 23) return 'dinner'; return 'snack'; }

const DEFAULTS = { goal: 2000, protein: 0, carbs: 0, fat: 0 };
const state = { days: {}, products: {}, settings: { ...DEFAULTS }, selected: todayKey(), mode: 'loading', recent: [] };

/* ---------- storage: this device ---------- */
const LS_KEY = 'platecount.v1';
function lsLoad() { try { const j = JSON.parse(localStorage.getItem(LS_KEY) || 'null'); if (j) { state.days = j.days || {}; state.products = j.products || {}; state.settings = { ...DEFAULTS, ...(j.settings || {}) }; } } catch (e) {} }
let lsWarned = false;
function lsSave() {
  try { localStorage.setItem(LS_KEY, JSON.stringify({ days: state.days, products: state.products, settings: state.settings })); return true; }
  catch (e) { if (!lsWarned) { lsWarned = true; toast('Couldn’t save: this browser’s storage is full or blocked.'); } return false; }
}
async function initStore() {
  lsLoad(); state.mode = 'local';
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
  render();
}
function saveDay() { lsSave(); }
function saveProduct() { lsSave(); }
function saveSettings() { lsSave(); }
function dayEntries(k) { const d = state.days[k]; return d && Array.isArray(d.entries) ? d.entries : []; }
function setDayEntries(k, entries) { state.days = { ...state.days, [k]: { ...(state.days[k] || {}), date: k, entries } }; saveDay(k); render(); }
function setDayWeight(k, w) {
  const d = { ...(state.days[k] || {}), date: k, entries: dayEntries(k) };
  if (w) d.weight = w; else delete d.weight;
  state.days = { ...state.days, [k]: d }; saveDay(k); render();
}

/* ---------- AI connection: bring your own AI ---------- */
const AI_KEY = 'platecount.ai';
const PROVIDERS = {
  puter: { name: 'Puter', short: 'P', tag: 'Free, no key', blurb: 'Sign in with a free Puter account. It includes a monthly AI allowance, so there is no key to find and nothing to pay.' },
  openrouter: { name: 'OpenRouter', short: 'OR', tag: 'Free models', blurb: 'One login for GPT, Gemini, Claude, Llama and more. Pay-as-you-go credits on your OpenRouter account, and some models are free.', keyUrl: 'https://openrouter.ai/settings/keys' },
  gemini: { name: 'Google Gemini', short: 'G', tag: 'Free tier', blurb: 'Use a Gemini API key from Google AI Studio. Google offers a free tier with daily limits.', keyUrl: 'https://aistudio.google.com/app/apikey' },
  openai: { name: 'OpenAI', short: 'O', tag: 'Paid', blurb: 'Use an OpenAI API key. Billed to your OpenAI platform account, which is separate from a ChatGPT subscription.', keyUrl: 'https://platform.openai.com/api-keys' },
  anthropic: { name: 'Anthropic', short: 'A', tag: 'Paid', blurb: 'Use a Claude API key from the Claude Console. Billed to that account, separate from a Claude subscription.', keyUrl: 'https://console.anthropic.com/settings/keys' }
};
const PUTER_MODELS = [
  { id: 'gemini-3.5-flash', name: 'Gemini 3.5 Flash · fast and good with photos' },
  { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash Lite · uses the least allowance' },
  { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash' }
];
/* Puter: users sign in with their own free Puter account, which pays for their AI use. The script loads only for people who pick it. */
let puterLoad = null;
function loadPuter() {
  if (window.puter) return Promise.resolve(window.puter);
  if (!puterLoad) puterLoad = new Promise((res, rej) => {
    const el = document.createElement('script'); el.src = 'https://js.puter.com/v2/';
    el.onload = () => { if (window.puter) { window.puter.quiet = true; res(window.puter); } else rej(new AIError('network')); };
    el.onerror = () => { puterLoad = null; el.remove(); rej(new AIError('network', 'Couldn’t load Puter.')); };
    document.head.appendChild(el);
  });
  return puterLoad;
}
async function puterSignedIn() { try { const p = await loadPuter(); return !!(p.auth && await p.auth.isSignedIn()); } catch (e) { return false; } }
const ANTHROPIC_MODELS = [
  { id: 'claude-opus-5-5', name: 'Claude Opus 5.5 · most accurate' },
  { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5 · balanced' },
  { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5 · cheapest and fastest' }
];
let ai = loadAI();
// Earlier versions could save an OpenRouter model that can't answer in text (a music generator or a :batch model). Ask to pick again.
if (ai.provider === 'openrouter' && /(:batch$|lyria|veo|image|tts)/.test(String(ai.model || '').replace(/^[^/]+\//, ''))) { ai.model = ''; try { localStorage.setItem('platecount.ai', JSON.stringify(ai)); } catch (e) {} }
function loadAI() { try { return JSON.parse(localStorage.getItem(AI_KEY) || 'null') || {}; } catch (e) { return {}; } }
function saveAIConfig() { try { localStorage.setItem(AI_KEY, JSON.stringify(ai)); } catch (e) {} renderAI(); }
function aiReady() { return !!(ai.provider && ai.key && ai.model && PROVIDERS[ai.provider]); }
function aiLabel() { return aiReady() ? PROVIDERS[ai.provider].name : 'AI'; }
function renderAI() {
  const on = aiReady();
  $('#aiDot').classList.toggle('on', on);
  $('#aiName').textContent = on ? PROVIDERS[ai.provider].name.replace('Google ', '') : 'Connect AI';
}
function aiAvailable() {
  if (!aiReady()) return 'No AI is connected yet. Connect one under “Connect AI” at the top, or copy and paste with any AI app instead.';
  return null;
}

class AIError extends Error { constructor(code, msg) { super(msg || code); this.code = code; } }
let aiCtl = null, aiTok = 0;
async function blobToB64(blob) {
  const b = new Uint8Array(await blob.arrayBuffer()); let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s);
}
async function httpJSON(url, opts) {
  const r = await fetch(url, opts || {});
  let body = null; try { body = await r.json(); } catch (e) {}
  if (!r.ok) {
    let msg = body && ((body.error && (body.error.message || body.error)) || body.message);
    if (msg && typeof msg !== 'string') msg = JSON.stringify(msg);
    const code = r.status === 401 || r.status === 403 ? 'auth' : r.status === 402 ? 'credits' : r.status === 429 ? 'rate_limited' : r.status >= 500 ? 'upstream' : 'bad_request';
    throw new AIError(code, msg || ('HTTP ' + r.status));
  }
  return body;
}
function chatText(b) {
  const ch = b && b.choices && b.choices[0];
  if (!ch) throw new AIError('upstream', b && b.error && b.error.message);
  const m = ch.message || {};
  if (typeof m.content === 'string' && m.content) return m.content;
  if (Array.isArray(m.content)) return m.content.map(p => p.text || '').join('');
  if (m.refusal) throw new AIError('refused');
  return '';
}
function geminiThinking(model) {
  const m = String(model || '').toLowerCase();
  if (/^gemini-2\.5-pro/.test(m)) return { thinkingBudget: 128 }; // 2.5 Pro can't turn thinking off; 128 is its minimum
  if (/^gemini-2\.5/.test(m)) return { thinkingBudget: 0 };
  if (/^gemini-[3-9]/.test(m) || /latest$/.test(m)) return { thinkingLevel: 'low' };
  return null; // 2.0 and older don't think
}
function waitFor(ms, signal) {
  return new Promise((res, rej) => {
    const t = setTimeout(res, ms);
    if (signal) signal.addEventListener('abort', () => { clearTimeout(t); rej(new DOMException('Aborted', 'AbortError')); }, { once: true });
  });
}
const SYSTEM = 'You are the nutrition estimation engine inside a calorie-tracking app. Always answer with a single JSON value and nothing else.';
const CALL = {
  async openrouter(prompt, img, signal) {
    const content = [{ type: 'text', text: prompt }];
    if (img) content.push({ type: 'image_url', image_url: { url: `data:${img.mime};base64,${img.b64}` } });
    const body = { messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content }], max_tokens: 6000 };
    // Free models are shared by everyone and often busy: let OpenRouter fall back to the other free models.
    const fb = (ai.fallbacks || []).filter(m => m && m !== ai.model).slice(0, 2);
    if (fb.length) body.models = [ai.model, ...fb]; else body.model = ai.model;
    const req = { method: 'POST', signal, body: JSON.stringify(body),
      headers: { Authorization: 'Bearer ' + ai.key, 'Content-Type': 'application/json', 'X-Title': 'Plate Count', 'HTTP-Referer': location.origin } };
    for (let retries = 0; ; retries++) {
      try { return chatText(await httpJSON('https://openrouter.ai/api/v1/chat/completions', req)); }
      catch (e) {
        if (e.code === 'rate_limited' && /per-?day|per day|daily/i.test(e.message || '')) throw new AIError('daily_limit', e.message);
        if (retries < 2 && (e.code === 'rate_limited' || e.code === 'upstream')) { await waitFor(e.code === 'rate_limited' ? 5000 : 2000 * (retries + 1), signal); continue; }
        throw e;
      }
    }
  },
  async openai(prompt, img, signal) {
    const content = [{ type: 'text', text: prompt }];
    if (img) content.push({ type: 'image_url', image_url: { url: `data:${img.mime};base64,${img.b64}` } });
    return chatText(await httpJSON('https://api.openai.com/v1/chat/completions', {
      method: 'POST', signal,
      headers: { Authorization: 'Bearer ' + ai.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: ai.model, messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content }], response_format: { type: 'json_object' }, max_completion_tokens: 6000 })
    }));
  },
  async gemini(prompt, img, signal) {
    const parts = [{ text: prompt }];
    if (img) parts.push({ inline_data: { mime_type: img.mime, data: img.b64 } });
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(ai.model)}:generateContent?key=${encodeURIComponent(ai.key)}`;
    const send = thinking => {
      const generationConfig = { responseMimeType: 'application/json' };
      if (thinking) generationConfig.thinkingConfig = thinking;
      return httpJSON(url, { method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: SYSTEM }] }, contents: [{ role: 'user', parts }], generationConfig }) });
    };
    // Gemini 2.5+ models think before answering by default, which makes a food estimate take 10-40 s. Keep thinking minimal.
    let thinking = geminiThinking(ai.model), retries = 0, b;
    while (!b) {
      try { b = await send(thinking); }
      catch (e) {
        // A model that doesn't accept this thinking setting: send again without it.
        if (e.code === 'bad_request' && thinking && /think/i.test(e.message)) { thinking = null; continue; }
        // Free-tier models are often briefly overloaded (503) or limited per minute (429). Wait and retry up to twice.
        const daily = /per ?day|PerDay|limit: ?0/i.test(e.message || '');
        if (retries < 2 && (e.code === 'upstream' || (e.code === 'rate_limited' && !daily))) {
          retries++; await waitFor(e.code === 'rate_limited' ? 5000 : 1500 * retries, signal); continue;
        }
        throw e;
      }
    }
    const c = b && b.candidates && b.candidates[0];
    if (!c || !c.content) throw new AIError('refused', (b && b.promptFeedback && b.promptFeedback.blockReason) || '');
    return (c.content.parts || []).map(p => p.text || '').join('');
  },
  async puter(prompt, img, signal, image) {
    const p = await loadPuter();
    const opts = { model: ai.model, normalize: true, signal };
    const text = SYSTEM + '\n\n' + prompt;
    let r;
    try {
      r = image ? await p.ai.chat(text, new File([image], 'food.jpg', { type: img.mime }), opts) : await p.ai.chat(text, opts);
    } catch (e) {
      if (e && e.name === 'AbortError') throw e;
      const m = String((e && (e.message || e.code || (e.error && (e.error.message || e.error.code)))) || e || '');
      const code = /insufficient_funds|402|credit/i.test(m) ? 'credits' : /too_many|429|rate/i.test(m) ? 'rate_limited'
        : /auth|sign|verification|401|403/i.test(m) ? 'auth' : /too_large|413|bad_request|400/i.test(m) ? 'bad_request' : 'upstream';
      throw new AIError(code, m);
    }
    const c = r && r.message && r.message.content;
    if (typeof c === 'string') return c;
    if (Array.isArray(c)) return c.map(x => (x && x.text) || '').join('');
    return typeof r === 'string' ? r : String((r && r.toString && r.toString()) || '');
  },
  async anthropic(prompt, img, signal) {
    const content = [];
    if (img) content.push({ type: 'image', source: { type: 'base64', media_type: img.mime, data: img.b64 } });
    content.push({ type: 'text', text: prompt });
    const body = { model: ai.model, max_tokens: 16000, system: SYSTEM, messages: [{ role: 'user', content }] };
    const headers = { 'Content-Type': 'application/json', 'x-api-key': ai.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' };
    // Opus 5.5 and Sonnet 5.5: let the API retry a refused request on a suitable fallback model.
    if (ai.model === 'claude-opus-5-5' || ai.model === 'claude-sonnet-5-5') { headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'; body.fallbacks = 'default'; }
    const b = await httpJSON('https://api.anthropic.com/v1/messages', { method: 'POST', signal, headers, body: JSON.stringify(body) });
    if (b.stop_reason === 'refusal') throw new AIError('refused');
    return (b.content || []).filter(x => x.type === 'text').map(x => x.text).join('');
  }
};
async function askJSON(prompt, image) {
  prompt += langLine();
  if (!aiReady()) throw new AIError('not_connected');
  aiCtl = new AbortController();
  const signal = aiCtl.signal;
  try {
    const img = image ? { mime: image.type || 'image/jpeg', b64: await blobToB64(image) } : null;
    const text = await CALL[ai.provider](prompt, img, signal, image);
    const v = parseLoose(text);
    if (v == null) throw new AIError('invalid_json');
    return v;
  } catch (e) {
    if (e && e.name === 'AbortError') throw new AIError('cancelled');
    if (e instanceof AIError) throw e;
    throw new AIError('network', String((e && e.message) || e));
  }
}
function aiErrorText(e) {
  const who = aiLabel();
  switch (e && e.code) {
    case 'cancelled': return null;
    case 'not_connected': return 'No AI is connected. Tap “Connect AI” at the top.';
    case 'auth': return `${who} didn’t accept your key or login. Reconnect under the AI button at the top.`;
    case 'credits': return `Your ${who} account is out of credits. Add some there, or pick a free model under the AI button.`;
    case 'daily_limit': return `You’ve used today’s free requests on ${who}. Try again tomorrow, or switch to Puter under the AI button, which is also free.`;
    case 'rate_limited':
      if (ai.provider === 'openrouter' && /:free$/.test(ai.model || '')) return `${who}’s free models are busy right now. Wait a minute and try again, or switch to Puter under the AI button, which is also free.`;
      return `${who} is busy or you hit a rate limit. Wait a moment, then try again.`;
    case 'refused': return 'The AI declined this one. Try a clearer photo of just the food.';
    case 'invalid_json': return 'The answer came back in the wrong format. Try again, or pick a different model under the AI button.';
    case 'bad_request': return 'The AI rejected the request' + (e.message ? `: ${String(e.message).slice(0, 160)}` : '.') + ' Try a different model under the AI button.';
    case 'network': return 'Couldn’t reach the AI. Check your connection and try again.';
    default: return `${who} had a problem. Try again in a moment.`;
  }
}

/* model lists, so new models show up without an app update */
function verCmp(a, b) {
  const n = s => (s.match(/\d+(?:\.\d+)?/g) || ['0']).map(Number), x = n(a), y = n(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (y[i] || 0) - (x[i] || 0); if (d) return d; }
  return 0;
}
async function listModels(provider, key) {
  if (provider === 'openrouter') {
    const k = await httpJSON('https://openrouter.ai/api/v1/key', { headers: { Authorization: 'Bearer ' + key } });
    const freeOnly = !!(k && k.data && k.data.is_free_tier);
    const b = await httpJSON('https://openrouter.ai/api/v1/models');
    const list = (b.data || []).filter(m => {
      const arch = m.architecture || {}, mods = arch.input_modalities || [], out = arch.output_modalities || ['text'];
      // Only models that read photos and answer in plain text: no music, image or speech generators, and no delayed :batch versions.
      return mods.includes('image') && mods.includes('text') && out.length === 1 && out[0] === 'text'
        && /^(google|openai|anthropic|meta-llama|mistralai|x-ai|qwen)\//.test(m.id) && !/(:batch$|audio|image|lyria|veo|search|research|tts)/.test(m.id.replace(/^[^/]+\//, ''));
    }).map(m => {
      const free = /:free$/.test(m.id) || (m.pricing && Number(m.pricing.prompt) === 0 && Number(m.pricing.completion) === 0);
      return { id: m.id, name: (m.name || m.id) + (free ? ' · free' : ''), free, created: m.created || 0 };
    }).sort((a, b) => (b.free - a.free) || (b.created - a.created)).slice(0, 80);
    list.freeOnly = freeOnly;
    return list;
  }
  if (provider === 'openai') {
    const b = await httpJSON('https://api.openai.com/v1/models', { headers: { Authorization: 'Bearer ' + key } });
    return (b.data || []).filter(m => /^(gpt-|o\d)/.test(m.id) && !/(audio|realtime|tts|transcribe|search|image|instruct|codex|nano|\d{4}-\d{2}-\d{2})/.test(m.id))
      .map(m => ({ id: m.id, name: m.id, created: m.created || 0 })).sort((a, b) => b.created - a.created);
  }
  if (provider === 'gemini') {
    const b = await httpJSON('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=' + encodeURIComponent(key));
    return (b.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent') && /gemini/.test(m.name) && !/(tts|image|live|embedding|audio|robotics|computer|exp)/.test(m.name))
      .map(m => ({ id: m.name.replace(/^models\//, ''), name: m.displayName || m.name })).sort((a, b) => verCmp(a.id, b.id));
  }
  if (provider === 'anthropic') {
    await httpJSON('https://api.anthropic.com/v1/models', { headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' } });
    return ANTHROPIC_MODELS.slice();
  }
  return [];
}
function pickDefault(provider, models) {
  // An OpenRouter account without credits can only use free models.
  if (provider === 'openrouter' && models.freeOnly) {
    const free = models.filter(m => m.free).map(m => m.id);
    const best = free.find(i => /^google\/gem(ini|ma)/.test(i)) || free[0];
    if (best) return best;
  }
  const ids = models.map(m => m.id);
  const prefs = {
    openrouter: [/^google\/gemini-[\d.]+-flash$/, /^openai\/gpt-[\d.]+-mini$/, /^anthropic\/claude-.*haiku/],
    openai: [/^gpt-[\d.]+-mini$/, /^gpt-[\d.]+$/, /^gpt-4o-mini$/],
    gemini: [/^gemini-[\d.]+-flash$/, /^gemini-[\d.]+-flash/],
    anthropic: [/^claude-opus-5-5$/]
  };
  for (const re of prefs[provider] || []) { const c = ids.filter(i => re.test(i)).sort(verCmp); if (c.length) return c[0]; }
  return ids[0] || '';
}

/* OpenRouter login (OAuth with PKCE): the key it returns bills the person's own OpenRouter account */
function b64url(bytes) { let s = ''; bytes.forEach(b => { s += String.fromCharCode(b); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
async function startOpenRouterLogin() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  try { localStorage.setItem('platecount.pkce', verifier); } catch (e) {}
  const cb = location.origin + location.pathname;
  location.href = `https://openrouter.ai/auth?callback_url=${encodeURIComponent(cb)}&code_challenge=${challenge}&code_challenge_method=S256`;
}
async function finishOpenRouterLogin() {
  const params = new URLSearchParams(location.search), code = params.get('code');
  if (!code) return false;
  history.replaceState(null, '', location.pathname);
  let verifier = null;
  try { verifier = localStorage.getItem('platecount.pkce'); localStorage.removeItem('platecount.pkce'); } catch (e) {}
  if (!verifier) { showMsg('Login didn’t finish', 'This browser lost track of the login, which can happen on iPhone when the app was opened from the home screen. Try again in Safari, or paste an OpenRouter key instead.'); return true; }
  const tok = loading('Finishing login', 'Connecting your OpenRouter account…');
  try {
    const b = await httpJSON('https://openrouter.ai/api/v1/auth/keys', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: 'S256' }) });
    if (tok !== aiTok) return true;
    if (!b || !b.key) throw new AIError('auth');
    openConnect('openrouter', b.key);
  } catch (e) { if (tok === aiTok) showMsg('Login didn’t finish', aiErrorText(e) || 'Try again.'); }
  return true;
}
function puterReady(s) {
  s.busy = false; s.key = 'puter'; s.models = PUTER_MODELS.slice(); s.status = 'ok';
  if (!s.models.some(m => m.id === s.model)) s.model = s.models[0].id;
  drawSheet();
}
function pickPuter() {
  const s = sheet; s.sel = 'puter'; s.key = ''; s.model = ai.provider === 'puter' ? ai.model : ''; s.models = null; s.status = ''; s.busy = false; drawSheet();
  // Load the script now so the sign-in popup can open straight from the button tap.
  puterSignedIn().then(yes => { if (yes && sheet === s && s.sel === 'puter') puterReady(s); });
}
function openConnect(sel, key) {
  const same = sel && ai.provider === sel;
  openSheet({ type: 'connect', sel: sel || (ai.provider || ''), key: key || (same || !sel ? ai.key || '' : ''), model: same || !sel ? ai.model || '' : '', models: null, status: '', busy: false });
  if (sheet.sel === 'puter') pickPuter();
  else if (sheet.sel && sheet.key) checkKey();
}
async function checkKey() {
  const s = sheet; if (!s || s.type !== 'connect') return;
  const key = (s.key || '').trim();
  if (!key) return toast('Paste your key first.');
  s.busy = true; s.status = 'Checking…'; drawSheet();
  try {
    const models = await listModels(s.sel, key);
    if (sheet !== s) return;
    if (!models.length) throw new AIError('bad_request', 'No suitable models found on this account.');
    s.models = models; s.key = key;
    if (!models.some(m => m.id === s.model)) s.model = pickDefault(s.sel, models);
    s.status = 'ok';
  } catch (e) {
    if (sheet !== s) return;
    s.models = null; s.status = e.code === 'auth' ? 'That key wasn’t accepted. Check it and try again.' : (aiErrorText(e) || 'Couldn’t check the key.');
  }
  s.busy = false; drawSheet();
}

/* ---------- Open Food Facts ---------- */
async function fetchOFF(code) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 9000);
  try {
    const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,product_name_en,brands,nutriments,serving_quantity,quantity`, { signal: ctl.signal });
    if (!r.ok) return null;
    const b = await r.json();
    if (b.status !== 1 || !b.product) return null;
    const pr = b.product, n = pr.nutriments || {};
    let kcal = num(n['energy-kcal_100g']);
    if (!kcal && n.energy_100g) kcal = num(n.energy_100g) / 4.184;
    if (!kcal) return null;
    return {
      name: String(pr.product_name || pr.product_name_en || '').trim() || 'Product ' + code,
      brand: String(pr.brands || '').split(',')[0].trim(),
      unit: /\d\s*(ml|cl|l)\b/i.test(pr.quantity || '') ? 'ml' : 'g',
      per100: { kcal: r1(kcal), p: r1(num(n.proteins_100g)), c: r1(num(n.carbohydrates_100g)), f: r1(num(n.fat_100g)) },
      serving: num(pr.serving_quantity) || null, source: 'Open Food Facts'
    };
  } finally { clearTimeout(t); }
}

/* ---------- live barcode scanner ---------- */
function validCode(c) {
  if (!/^\d+$/.test(c) || ![8, 12, 13, 14].includes(c.length)) return false;
  const d = c.split('').map(Number), check = d.pop();
  let sum = 0; d.reverse().forEach((x, i) => { sum += x * (i % 2 === 0 ? 3 : 1); });
  return (10 - sum % 10) % 10 === check;
}
let scan = null, frameCanvas = null, zx = null;
function decodeCanvasOnce(c) {
  const Z = window.ZXing; if (!Z) return null;
  if (!zx) {
    const hints = new Map();
    hints.set(Z.DecodeHintType.TRY_HARDER, true);
    hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E]);
    zx = { reader: new Z.MultiFormatReader(), hints };
  }
  const { data, width, height } = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height);
  const lum = new Uint8ClampedArray(width * height);
  for (let i = 0, j = 0; i < lum.length; i++, j += 4) lum[i] = (data[j] * 299 + data[j + 1] * 587 + data[j + 2] * 114) / 1000;
  try { return zx.reader.decode(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.RGBLuminanceSource(lum, width, height))), zx.hints).getText(); }
  catch (e) { return null; }
}
function decodeFrame(v) {
  const vw = v.videoWidth, vh = v.videoHeight; if (!vw) return null;
  const cw = Math.round(vw * 0.85), ch = Math.round(vh * 0.5), sc = Math.min(1, 1000 / cw);
  if (!frameCanvas) frameCanvas = document.createElement('canvas');
  frameCanvas.width = Math.round(cw * sc); frameCanvas.height = Math.round(ch * sc);
  frameCanvas.getContext('2d', { willReadFrequently: true }).drawImage(v, (vw - cw) / 2, (vh - ch) / 2, cw, ch, 0, 0, frameCanvas.width, frameCanvas.height);
  return decodeCanvasOnce(frameCanvas);
}
async function openScanner() {
  $('#scanner').hidden = false; document.body.classList.add('locked');
  const msg = $('#scanMsg'); msg.textContent = 'Point the camera at a barcode';
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { msg.textContent = 'Live scanning isn’t available in this browser. Take a photo instead.'; return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    if ($('#scanner').hidden) { stream.getTracks().forEach(t => t.stop()); return; }
    const v = $('#scanVideo'); v.srcObject = stream; await v.play().catch(() => {});
    scan = { stream, stop: false, hits: {}, timer: 0 };
    let native = null;
    try { if ('BarcodeDetector' in window) native = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] }); } catch (e) { native = null; }
    const loop = async () => {
      if (!scan || scan.stop) return;
      let code = null;
      try { if (v.readyState >= 2) { if (native) { const r = await native.detect(v); code = r[0] && r[0].rawValue; } else code = decodeFrame(v); } } catch (e) {}
      if (!scan || scan.stop) return;
      if (code && validCode(code)) {
        scan.hits[code] = (scan.hits[code] || 0) + 1;
        if (scan.hits[code] >= 2) { closeScanner(); try { navigator.vibrate && navigator.vibrate(30); } catch (e) {} lookupCode(code); return; }
      }
      scan.timer = setTimeout(loop, native ? 90 : 140);
    };
    loop();
  } catch (e) {
    msg.textContent = e && e.name === 'NotAllowedError' ? 'Camera access is blocked. Allow it in your browser settings, or take a photo instead.' : 'Couldn’t start the camera. Take a photo instead.';
  }
}
let cam = null;
async function openCamera(kind) {
  const ov = $('#cam'), msg = $('#camMsg'), v = $('#camVideo');
  ov.hidden = false; document.body.classList.add('locked');
  $('#camLib').dataset.file = kind;
  msg.textContent = kind === 'label' ? 'Fill the frame with the nutrition table' : 'Fit the whole plate in the frame';
  $('#shutter').disabled = true;
  if (!cam) cam = { kind, facing: 'environment', stream: null };
  cam.kind = kind;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { msg.textContent = 'This browser can’t open the camera here. Tap Photos to pick or take a picture.'; return; }
  try {
    if (cam.stream) cam.stream.getTracks().forEach(t => t.stop());
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: cam.facing }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
    if (ov.hidden) { stream.getTracks().forEach(t => t.stop()); return; }
    cam.stream = stream; v.srcObject = stream;
    v.classList.toggle('mirror', cam.facing === 'user');
    await v.play().catch(() => {});
    $('#shutter').disabled = false;
  } catch (e) {
    msg.textContent = e && e.name === 'NotAllowedError'
      ? 'Camera access is blocked. Allow it in your browser’s site settings, or tap Photos.'
      : 'Couldn’t start the camera. Tap Photos to pick or take a picture.';
  }
}
function closeCamera() {
  if (cam && cam.stream) { cam.stream.getTracks().forEach(t => t.stop()); cam.stream = null; }
  const v = $('#camVideo'); v.srcObject = null;
  $('#cam').hidden = true; if (!sheet && $('#scanner').hidden) document.body.classList.remove('locked');
}
async function snapPhoto() {
  const v = $('#camVideo');
  if (!cam || !cam.stream || !v.videoWidth) return;
  const f = $('#camFlash'); f.classList.add('on'); requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove('on')));
  try { navigator.vibrate && navigator.vibrate(15); } catch (e) {}
  const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
  const ctx = c.getContext('2d');
  if (cam.facing === 'user') { ctx.translate(c.width, 0); ctx.scale(-1, 1); }
  ctx.drawImage(v, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9));
  const kind = cam.kind;
  closeCamera();
  if (blob) onFile(kind, blob).catch(err => { console.error(err); showMsg('That didn’t work', 'Couldn’t use that photo. Try again.'); });
}
function closeScanner() {
  if (scan) { scan.stop = true; clearTimeout(scan.timer); scan.stream.getTracks().forEach(t => t.stop()); scan = null; }
  const v = $('#scanVideo'); v.srcObject = null;
  $('#scanner').hidden = true; if (!sheet) document.body.classList.remove('locked');
}

const REGIONAL = 'Dishes may be regional or homemade from any cuisine (for example Romanian or Moldovan plăcinte, sarmale, mămăligă, cozonac). Assume a typical home recipe and a typical piece or portion size for that dish where it comes from, and keep the dish name in the words the person used.';
const ITEM_JSON ='{"items":[{"name":"short food name","grams":number,"kcal":number,"protein":number,"carbs":number,"fat":number,"assumption":"a few words on what you assumed (size, filling, cooking), or empty"}],"note":"one short sentence on the biggest uncertainty"}';
const PLATE_PROMPT = hint => `You are a careful nutrition estimator. The image is a photo of a meal someone is about to eat.${hint ? ` They add: "${hint}".` : ''}
Identify each distinct food and drink. For each, estimate the portion in grams (ml for drinks) from visual cues: a dinner plate is about 26 cm, also use cutlery, hands and packaging. Estimate calories and macros (grams of protein, carbs, fat) for that portion, counting likely cooking oil, butter, dressings and sauces. Be realistic, not conservative: photo estimates usually miss hidden fat. List cooking oil, butter, dressings and sauces as their own items (for example "Sunflower oil (cooking)", 10 g) instead of folding them into the food, so the person can adjust them. ${REGIONAL}
Reply with only JSON: ${ITEM_JSON}
If the image shows no food, reply {"items":[],"note":"what the photo shows instead"}.`;
const TEXT_PROMPT = text => `You are a careful nutrition estimator. Someone describes what they ate: """${text.slice(0, 1500)}"""
Split it into separate foods. Use the amounts and counts they give (if they say "4 plăcinte", that is four pieces: report the total grams and nutrition for all four, and put the count in the name, like "Plăcinte ×4"); where none are given, assume a typical single portion. ${REGIONAL} They may write in any language, with misspellings or local names (for example "hamon" means jamón, cured ham). If a word is unclear, pick the most likely food, say so briefly in "assumption", and move on; never deliberate at length. Estimate grams (ml for drinks), calories and macros (grams of protein, carbs, fat) for each.
Reply with only JSON: ${ITEM_JSON}
If it describes no food, reply {"items":[],"note":"why"}.`;
const LABEL_PROMPT = `The image shows a packaged food or drink, ideally its nutrition facts table. Read the values per 100 g (or per 100 ml for drinks). If the label only lists per-serving values, convert them to per 100 using the serving size. If no nutrition table is readable but you recognise the exact product, give typical values for it and set "estimated" to true.
Reply with only JSON: {"name":"product name","brand":"brand or empty string","barcode":"the digits under the barcode if visible, else empty string","unit":"g" or "ml","per100":{"kcal":number,"protein":number,"carbs":number,"fat":number},"servingGrams":number or null,"estimated":boolean}`;
const CODE_PROMPT = 'Read the barcode number in this image (the digits printed under the bars, usually 8, 12 or 13 digits). Reply with only JSON: {"barcode":"digits, or empty string if none is readable"}';

function normItems(arr) {
  if (!Array.isArray(arr)) return [];
  return arr.slice(0, 25).map(x => mkItem({ name: String((x && x.name) || 'Food').slice(0, 80), grams: num(x && x.grams), kcal: num(x && x.kcal), p: num(x && x.protein), c: num(x && x.carbs), f: num(x && x.fat), note: String((x && x.assumption) || '').slice(0, 140) }));
}
function mkItem(o) {
  const it = { name: o.name || '', grams: num(o.grams), kcal: num(o.kcal), p: num(o.p), c: num(o.c), f: num(o.f), note: o.note || '' };
  it.orig = it.grams;
  it.base = it.grams > 0 ? { kcal: it.kcal / it.grams, p: it.p / it.grams, c: it.c / it.grams, f: it.f / it.grams } : null;
  return it;
}
function setItemGrams(it, g) {
  it.grams = g;
  if (it.base) { it.kcal = it.base.kcal * g; it.p = it.base.p * g; it.c = it.base.c * g; it.f = it.base.f * g; }
}
function parseLoose(t) {
  t = String(t || '').replace(/[“”„]/g, '"').replace(/[‘’]/g, "'").trim();
  const tryP = s => { try { return JSON.parse(s); } catch (e) { return null; } };
  let v = tryP(t); if (v) return v;
  const m = t.match(/```(?:json)?\s*([\s\S]*?)```/i); if (m && (v = tryP(m[1].trim()))) return v;
  const a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a >= 0 && b > a && (v = tryP(t.slice(a, b + 1)))) return v;
  return null;
}
function otherPrompt(s) {
  const base = s.kind === 'photo' ? PLATE_PROMPT((s.hint || '').trim()).replace('The image is a photo', 'The attached image is a photo') : TEXT_PROMPT((s.text || '').trim());
  return base + langLine() + '\n\nPut the JSON in one code block and write nothing else.';
}

/* ---------- goals: Mifflin-St Jeor + weight trend ---------- */
const ACTIVITY = [[1.2, 'Mostly sitting'], [1.375, 'Light: walking, 1–2 workouts a week'], [1.55, 'Moderate: 3–5 workouts a week'], [1.725, 'Very active: hard training most days'], [1.9, 'Physical job plus training']];
const RATES = [[-0.75, 'Lose 0.75 kg a week'], [-0.5, 'Lose 0.5 kg a week'], [-0.25, 'Lose 0.25 kg a week'], [0, 'Maintain my weight'], [0.25, 'Gain 0.25 kg a week']];
function calcTdee(pf) {
  const a = parseNum(pf.age), h = parseNum(pf.height), w = parseNum(pf.weight);
  if (!(a >= 14 && a <= 100 && h >= 120 && h <= 230 && w >= 30 && w <= 300)) return null;
  const male = pf.sex === 'male', act = Number(pf.activity) || 1.375, rate = Number(pf.rate) || 0;
  const tdee = (10 * w + 6.25 * h - 5 * a + (male ? 5 : -161)) * act;
  const floor = male ? 1500 : 1200;
  let target = Math.round((tdee + rate * 1100) / 10) * 10;
  const clamped = target < floor; if (clamped) target = floor;
  return { tdee: Math.round(tdee / 10) * 10, target, protein: Math.round(w * (rate < 0 ? 1.8 : 1.6)), clamped, floor };
}
function latestWeight() {
  const ks = Object.keys(state.days).filter(k => num(state.days[k] && state.days[k].weight)).sort();
  const k = ks[ks.length - 1]; return k ? { k, w: num(state.days[k].weight) } : null;
}
function weekId() { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return keyOf(d); }
function trendSuggestion() {
  const tk = todayKey(), avgW = (from, to) => { const v = []; for (let i = from; i <= to; i++) { const w = num(state.days[shiftKey(tk, -i)] && state.days[shiftKey(tk, -i)].weight); if (w) v.push(w); } return v.length >= 2 ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const recent = avgW(0, 6), prev = avgW(7, 13);
  if (recent == null || prev == null) return null;
  const intake = []; for (let i = 1; i <= 14; i++) { const k = totals(dayEntries(shiftKey(tk, -i))).kcal; if (k >= 600) intake.push(k); }
  if (intake.length < 8) return null;
  const avgIn = intake.reduce((a, b) => a + b, 0) / intake.length, change = recent - prev;
  const tdee = avgIn - change * 1100;
  const pf = state.settings.profile || {}, rate = Number(pf.rate) || 0, floor = pf.sex === 'male' ? 1500 : 1200;
  const target = Math.max(floor, Math.round((tdee + rate * 1100) / 50) * 50);
  return { avgIn, change, tdee: Math.round(tdee / 10) * 10, target, rate };
}
function normProduct(x) {
  const p = (x && x.per100) || {};
  return { name: String((x && x.name) || '').slice(0, 80), brand: String((x && x.brand) || '').slice(0, 60), unit: x && x.unit === 'ml' ? 'ml' : 'g', per100: { kcal: num(p.kcal), p: num(p.protein), c: num(p.carbs), f: num(p.fat) }, serving: num(x && x.servingGrams) || null, estimated: !!(x && x.estimated) };
}

/* ---------- images & barcodes ---------- */
async function loadBitmap(file) {
  if (window.createImageBitmap) { try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) {} }
  const url = URL.createObjectURL(file);
  const img = new Image(); img.src = url; await img.decode(); return img;
}
async function prepImage(file, max) {
  try {
    const bmp = await loadBitmap(file);
    const w = bmp.width || bmp.naturalWidth, h = bmp.height || bmp.naturalHeight;
    const s = Math.min(1, max / Math.max(w, h));
    const c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(h * s);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.86));
    if (!blob) throw new Error('Could not read that photo.');
    return { canvas: c, blob, url: URL.createObjectURL(blob) };
  } catch (e) {
    // Never fall back to the original file: it may carry location and device details.
    throw new Error('Could not read that photo.');
  }
}
function variant(src, scale, rot) {
  const w = Math.round(src.width * scale), h = Math.round(src.height * scale);
  const c = document.createElement('canvas'); const ctx = c.getContext('2d', { willReadFrequently: true });
  if (rot) { c.width = h; c.height = w; ctx.translate(h, 0); ctx.rotate(Math.PI / 2); } else { c.width = w; c.height = h; }
  ctx.drawImage(src, 0, 0, w, h);
  return c;
}
function decodeBarcode(canvas) {
  const Z = window.ZXing;
  if (!Z || !canvas) return null;
  const hints = new Map();
  hints.set(Z.DecodeHintType.TRY_HARDER, true);
  hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E, Z.BarcodeFormat.CODE_128]);
  const reader = new Z.MultiFormatReader();
  const tries = [[0.6, 0], [1, 0], [0.35, 0], [0.6, 1], [1, 1]];
  for (const [sc, rot] of tries) {
    try {
      const c = variant(canvas, sc, rot);
      const { data, width, height } = c.getContext('2d').getImageData(0, 0, c.width, c.height);
      const lum = new Uint8ClampedArray(width * height);
      for (let i = 0, j = 0; i < lum.length; i++, j += 4) lum[i] = (data[j] * 299 + data[j + 1] * 587 + data[j + 2] * 114) / 1000;
      const bmp = new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.RGBLuminanceSource(lum, width, height)));
      const res = reader.decode(bmp, hints);
      const t = res && res.getText();
      if (t && /^\d{6,14}$/.test(t)) return t;
    } catch (e) { /* not found at this scale */ }
  }
  return null;
}

/* ---------- main render ---------- */
function totals(list) { return list.reduce((a, e) => ({ kcal: a.kcal + num(e.kcal), p: a.p + num(e.p), c: a.c + num(e.c), f: a.f + num(e.f) }), { kcal: 0, p: 0, c: 0, f: 0 }); }
function dayLabel(k) {
  const t = todayKey();
  if (k === t) return 'Today';
  if (k === shiftKey(t, -1)) return 'Yesterday';
  return dateOf(k).toLocaleDateString(LOC, { weekday: 'short', day: 'numeric', month: 'short' });
}
const SRC_ICON = {
  photo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 8a2 2 0 0 1 2-2h2l1.5-2h7L17 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="4"/></svg>',
  barcode: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 5v14M7 5v14M10 5v14M14 5v14M16 5v14M20 5v14"/></svg>',
  text: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/></svg>',
  quick: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  other: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z"/></svg>'
};

function goals() {
  const g = num(state.settings.goal, 2000) || 2000, s = state.settings;
  return { kcal: g, p: num(s.protein) || Math.round(g * 0.25 / 4), c: num(s.carbs) || Math.round(g * 0.45 / 4), f: num(s.fat) || Math.round(g * 0.30 / 9) };
}
const reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
function setRing(bar, frac, C) {
  if (!bar._ready) { bar.getBoundingClientRect(); bar._ready = true; }
  bar.style.strokeDashoffset = (C * (1 - Math.max(0, Math.min(1, frac)))).toFixed(1);
  bar.style.opacity = frac > 0 ? '1' : '0';
}
function countTo(el, to, f) {
  const from = el._v || 0; el._v = to;
  cancelAnimationFrame(el._raf);
  if (reduceMotion || Math.abs(from - to) < 0.5) { el.textContent = f(to); return; }
  const t0 = performance.now(), d = 900;
  const step = now => { const k = Math.min(1, (now - t0) / d), e = 1 - Math.pow(1 - k, 3); el.textContent = f(from + (to - from) * e); if (k < 1) el._raf = requestAnimationFrame(step); };
  el._raf = requestAnimationFrame(step);
}

function render() {
  const k = state.selected, entries = dayEntries(k), t = totals(entries);
  const goal = num(state.settings.goal, 2000) || 2000;
  $('#goalBtn').textContent = 'Goal ' + fmt(goal);
  renderDates();

  // summary (updated in place so the rings and numbers animate)
  const G = goals(), over = t.kcal > goal, diff = goal - t.kcal;
  setRing($('#kBar'), t.kcal / goal, 389.6);
  $('#kRing').classList.toggle('over', over);
  $('#kRing').setAttribute('aria-label', `${fmt(t.kcal)} of ${fmt(goal)} kilocalories`);
  countTo($('#kVal'), t.kcal, fmt);
  $('#kOf').textContent = `of ${fmt(goal)} kcal`;
  const kl = $('#kLeft'); kl.classList.toggle('over', over);
  countTo(kl, Math.abs(diff), v => fmt(v) + (over ? ' kcal over' : ' kcal left'));
  $('#sFoods').textContent = entries.length;
  countTo($('#sPct'), t.kcal / goal * 100, v => Math.round(v) + '%');
  [['#mP', t.p, G.p], ['#mC', t.c, G.c], ['#mF', t.f, G.f]].forEach(([sel, v, g]) => {
    const el = $(sel), o = v > g * 1.05;
    setRing(el.querySelector('.bar'), g ? v / g : 0, 226.2);
    el.classList.toggle('over', o);
    countTo(el.querySelector('.v span'), v, fmt);
    el.querySelector('.of').textContent = o ? `${fmt(v - g)} g over` : `of ${fmt(g)} g`;
  });

  // recent
  // most-eaten foods first, boosted when they're usually eaten at this time of day
  const stats = new Map(), slot = k === todayKey() ? mealForNow() : null;
  Object.keys(state.days).forEach(dk => dayEntries(dk).forEach(e => {
    const n = String(e.name || '').trim().toLowerCase(); if (!n) return;
    let s = stats.get(n); if (!s) { s = { e, count: 0, meals: {} }; stats.set(n, s); }
    s.count++; s.meals[e.meal] = (s.meals[e.meal] || 0) + 1;
    if ((e.t || 0) > (s.e.t || 0)) s.e = e;
  }));
  const recent = [...stats.values()]
    .map(s => ({ e: s.e, score: s.count * 10 + (slot && s.meals[slot] ? 100 + s.meals[slot] * 5 : 0) + (s.e.t || 0) / 1e11 }))
    .sort((a, b) => b.score - a.score).slice(0, 10).map(x => x.e);
  state.recent = recent;
  $('#recentSec').hidden = !recent.length;
  $('#recent').innerHTML = recent.map((e, i) => `<button class="chip" data-act="recent" data-i="${i}">${esc(e.name)}<b class="num">${fmt(e.kcal)}</b></button>`).join('');

  // meals
  if (!entries.length) {
    $('#meals').innerHTML = `<div class="empty"><strong>${k === todayKey() ? 'Nothing logged yet today' : 'Nothing logged this day'}</strong>Photograph your plate, snap a barcode, or type what you ate. Everything you add shows up here by meal.</div>`;
  } else {
    $('#meals').innerHTML = MEALS.map(([id, label]) => {
      const list = entries.filter(e => (e.meal || 'snack') === id);
      if (!list.length) return '';
      const mt = totals(list);
      return `<div class="meal"><div class="meal-h"><span>${label}</span><span class="num">${fmt(mt.kcal)} kcal</span></div>${list.map(e => `
        <button class="row" data-act="edit" data-id="${esc(e.id)}">
          <span class="src" aria-hidden="true">${SRC_ICON[e.src] || SRC_ICON.text}</span>
          <span class="nm"><div>${esc(e.name)}</div><small class="num">${e.grams ? fmt(e.grams) + ' g · ' : ''}P ${fmt(e.p)} · C ${fmt(e.c)} · F ${fmt(e.f)}</small></span>
          <span class="kc num">${fmt(e.kcal)}</span>
        </button>`).join('')}</div>`;
    }).join('');
  }

  // week
  const tk = todayKey(), keys = [];
  for (let i = 6; i >= 0; i--) keys.push(shiftKey(tk, -i));
  const vals = keys.map(x => totals(dayEntries(x)).kcal);
  const max = Math.max(goal * 1.2, ...vals);
  const logged = vals.filter(v => v > 0);
  $('#weekAvg').textContent = logged.length ? `avg ${fmt(logged.reduce((a, b) => a + b, 0) / logged.length)} kcal` : '';
  $('#bars').innerHTML = `<div class="goal-line" style="bottom:calc(${(goal / max * 100).toFixed(1)}% * (96 - 20) / 96 + 20px)" aria-hidden="true"></div>` + keys.map((x, i) => {
    const v = vals[i], h = v ? Math.max(4, v / max * 76) : 3;
    const lab = dateOf(x).toLocaleDateString(LOC, { weekday: 'short' }).slice(0, 2);
    return `<button class="bar-b ${x === k ? 'sel' : ''}" data-act="selDay" data-d="${x}" aria-label="${esc(dayLabel(x))}: ${fmt(v)} kcal"><i class="${!v ? 'zero' : v > goal ? 'over' : ''}" style="height:${h.toFixed(1)}px"></i><span>${lab}</span></button>`;
  }).join('');

  renderWeight();
  if (state.tab && state.tab !== 'today') renderTab();

  // footer
  $('#foot').textContent = state.mode === 'loading' ? 'Loading your log…'
    : 'Saved on this phone. Use “Backup & data” to move it to another phone.';
}

function renderWeight() {
  const tk = todayKey(), pts = [];
  for (let i = 89; i >= 0; i--) { const k = shiftKey(tk, -i), w = num(state.days[k] && state.days[k].weight); if (w) pts.push({ x: 89 - i, k, w }); }
  const last = latestWeight();
  $('#wNow').innerHTML = `<strong>${last ? last.w.toFixed(1) : '—'}</strong><span>kg</span>${last ? `<em class="w-when">latest · ${last.k === tk ? 'today' : esc(dayLabel(last.k))}</em>` : ''}`;
  const sel = state.selected, selW = num(state.days[sel] && state.days[sel].weight), wSel = $('#wSel');
  const logBtn = document.querySelector('.wcard [data-act="logWeight"]');
  if (logBtn) logBtn.textContent = sel === tk ? 'Log weight' : 'Log for ' + dateOf(sel).toLocaleDateString(LOC, { day: 'numeric', month: 'short' });
  if (sel !== tk) { wSel.hidden = false; wSel.innerHTML = selW ? `${esc(dayLabel(sel))}: <b>${selW.toFixed(1)} kg</b>` : `No weight logged for ${esc(dayLabel(sel))}.`; }
  else wSel.hidden = true;
  const ins = pts.length >= 2 ? weightInsights() : null;
  $('#insBtn').hidden = false; $('#insDot').className = ins ? ins.status : 'early';
  const pf = state.settings.profile;
  $('#pfLine').innerHTML = pf && pf.age && pf.height
    ? `<span>${fmt(pf.height)} cm · ${fmt(pf.age)} yrs · ${esc(actShort(pf.activity))}</span><em>Edit</em>`
    : '<span>Add your height, age and how much you move</span><em>Set up</em>';
  const dEl = $('#wDelta');
  if (pts.length >= 2) {
    const d = pts[pts.length - 1].w - pts[0].w;
    dEl.textContent = `${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d).toFixed(1)} kg in ${pts[pts.length - 1].x - pts[0].x} days`;
    const ws = pts.map(p => p.w); let lo = Math.min(...ws), hi = Math.max(...ws);
    if (hi - lo < 1) { const m = (hi + lo) / 2; lo = m - 0.5; hi = m + 0.5; }
    const x0 = pts[0].x, xr = Math.max(1, pts[pts.length - 1].x - x0), X = x => 4 + (x - x0) / xr * 268, Y = w => 10 + (hi - w) / (hi - lo) * 52;
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.w).toFixed(1)}`).join('');
    const area = `${line}L${X(pts[pts.length - 1].x).toFixed(1)},70L${X(pts[0].x).toFixed(1)},70Z`;
    const e = pts[pts.length - 1];
    $('#wChart').innerHTML = `<svg class="spark" viewBox="0 0 310 76" role="img" aria-label="Weight since ${esc(dayLabel(pts[0].k))}, from ${pts[0].w.toFixed(1)} to ${e.w.toFixed(1)} kg">
      <line class="gd" x1="4" x2="272" y1="10" y2="10"/><line class="gd" x1="4" x2="272" y1="62" y2="62"/>
      <text x="278" y="13">${hi.toFixed(1)}</text><text x="278" y="65">${lo.toFixed(1)}</text>
      <path class="ar" d="${area}" opacity=".6"/><path class="ln" d="${line}"/>
      <circle class="pt" cx="${X(e.x).toFixed(1)}" cy="${Y(e.w).toFixed(1)}" r="4.5"/>
      ${pts.map(p => `<rect class="hit" data-act="wPoint" data-k="${p.k}" x="${(X(p.x) - 9).toFixed(1)}" y="0" width="18" height="76"/>`).join('')}
    </svg><p class="w-read" id="wRead">Since ${esc(dayLabel(pts[0].k))}. Tap the chart to see a day.</p>`;
  } else {
    dEl.textContent = '';
    $('#wChart').innerHTML = `<p class="w-read" style="margin-top:8px">Log your weight a few times a week. After two weeks of weigh-ins and food logs, Plate Count suggests a calorie goal based on your real trend.</p>`;
  }
  const s = trendSuggestion(), goal = num(state.settings.goal, 2000) || 2000;
  let dismissed = null; try { dismissed = localStorage.getItem('platecount.dismiss'); } catch (e) {}
  if (s && Math.abs(s.target - goal) >= 100 && dismissed !== weekId()) {
    const ch = s.change, rateTxt = (RATES.find(r => r[0] === s.rate) || RATES[3])[1].toLowerCase().replace(' my ', ' your ');
    $('#wSuggest').innerHTML = `<div class="suggest"><p>Over the last two weeks you averaged <b>${fmt(s.avgIn)} kcal</b> a day and your weight moved <b>${ch > 0 ? '+' : ch < 0 ? '−' : ''}${Math.abs(ch).toFixed(1)} kg a week</b>. That puts your maintenance near ${fmt(s.tdee)} kcal. To ${esc(rateTxt)}, about <b>${fmt(s.target)} kcal</b> a day fits.</p>
      <div class="sheet-foot"><button class="btn" data-act="dismissSuggest">Not now</button><button class="btn primary" data-act="useSuggest" data-v="${s.target}">Use ${fmt(s.target)} kcal</button></div></div>`;
  } else $('#wSuggest').innerHTML = '';
}

const ACT_SHORT = { 1.2: 'Mostly sitting', 1.375: 'Lightly active', 1.55: 'Active', 1.725: 'Very active', 1.9: 'Athlete' };
const ACT_DESC = { 1.2: 'Desk job, little walking', 1.375: 'Daily walks or 1–2 workouts a week', 1.55: '3–5 workouts a week', 1.725: 'Hard training 6–7 days a week', 1.9: 'Physical job plus training' };
function actShort(v) { return ACT_SHORT[Number(v)] || 'Lightly active'; }
function profileDraft() {
  const pf = { sex: 'female', activity: 1.375, rate: 0, ...(state.settings.profile || {}) };
  const lw = latestWeight(); if (lw) pf.weight = lw.w;
  return pf;
}
function openProfile() { openSheet({ type: 'profile', pf: profileDraft() }); }
function profileOut(pf) {
  const r = calcTdee(pf);
  if (!r) return '<p style="margin:0">Fill in your age, height and weight to see your daily goal.</p>';
  return `<div class="big"><strong class="num">${fmt(r.target)}</strong><span>kcal a day</span></div>
    <p class="num">Maintenance about ${fmt(r.tdee)} kcal · Protein ${fmt(r.protein)} g a day</p>
    ${r.clamped ? `<p>We don’t suggest going below ${fmt(r.floor)} kcal; a slower pace is easier to keep.</p>` : ''}`;
}
function maybeAskProfile(delay) {
  let asked = false; try { asked = localStorage.getItem('platecount.profileAsked') === '1'; } catch (e) {}
  if (asked || (state.settings.profile && state.settings.profile.age)) return;
  setTimeout(() => { if (!sheet && !(state.settings.profile && state.settings.profile.age)) openProfile(); }, delay || 350);
}
let lastStripSel = null;
function renderDates() {
  const k = state.selected, tk = todayKey(), goal = num(state.settings.goal, 2000) || 2000, d = dateOf(k);
  $('#dayTitle').textContent = k === tk ? 'Today' : k === shiftKey(tk, -1) ? 'Yesterday' : d.toLocaleDateString(LOC, { weekday: 'long' });
  $('#daySub').textContent = d.toLocaleDateString(LOC, { weekday: k === tk || k === shiftKey(tk, -1) ? 'long' : undefined, day: 'numeric', month: 'long', year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined });
  $('#todayBtn').hidden = k === tk;
  const pick = $('#datePick'); pick.max = tk; if (pick.value !== k) pick.value = k;
  let start = shiftKey(tk, -27), end = tk;
  if (k < start) { start = shiftKey(k, -3); end = shiftKey(k, 24) < tk ? shiftKey(k, 24) : tk; }
  const html = [];
  for (let x = start; x <= end; x = shiftKey(x, 1)) {
    const kc = totals(dayEntries(x)).kcal, dx = dateOf(x);
    html.push(`<button class="ds${x === tk ? ' today' : ''}" data-act="selDay" data-d="${x}"${x === k ? ' aria-current="date"' : ''} aria-label="${esc(dayLabel(x))}${kc ? ', ' + fmt(kc) + ' kcal' : ''}"><small>${dx.toLocaleDateString(LOC, { weekday: 'short' }).slice(0, 3)}</small><b>${dx.getDate()}</b><i class="${kc ? (kc > goal * 1.05 ? 'over' : 'on') : ''}"></i></button>`);
  }
  const strip = $('#dateStrip'), keepX = strip.scrollLeft; strip.innerHTML = html.join(''); strip.scrollLeft = keepX;
  if (lastStripSel !== k) {
    const first = lastStripSel === null; lastStripSel = k;
    const sel = strip.querySelector('[aria-current]');
    if (sel) { const left = sel.offsetLeft - strip.clientWidth / 2 + sel.offsetWidth / 2; if (first || reduceMotion) strip.scrollLeft = left; else strip.scrollTo({ left, behavior: 'smooth' }); if (first) setTimeout(() => { if (strip.scrollLeft < 1 && left > 1) strip.scrollLeft = left; }, 300); }
  }
}

function weightInsights() {
  const tk = todayKey(), pts = [];
  for (let i = 89; i >= 0; i--) { const k = shiftKey(tk, -i), w = num(state.days[k] && state.days[k].weight); if (w) pts.push({ k, w }); }
  if (pts.length < 2) return null;
  const first = pts[0], last = pts[pts.length - 1];
  const days = Math.max(1, Math.round((dateOf(last.k) - dateOf(first.k)) / 864e5));
  const change = last.w - first.w, weekly = change / days * 7;
  const pf = state.settings.profile || {}, rate = Number(pf.rate) || 0, G = goals();
  const logged = [];
  for (let k = first.k; k <= last.k; k = shiftKey(k, 1)) { const t = totals(dayEntries(k)); if (t.kcal >= 600) logged.push({ k, ...t, weekend: [0, 6].includes(dateOf(k).getDay()) }); }
  const span = days + 1, mean = (a, f) => a.length ? a.reduce((s, x) => s + x[f], 0) / a.length : 0;
  const avgK = mean(logged, 'kcal'), avgP = mean(logged, 'p');
  const we = logged.filter(x => x.weekend), wd = logged.filter(x => !x.weekend);
  const weekendJump = we.length && wd.length ? mean(we, 'kcal') - mean(wd, 'kcal') : 0;
  const implied = change * 7700 / days;
  const aim = rate < 0 ? 'lose' : rate > 0 ? 'gain' : 'maintain';
  let status;
  if (days < 7) status = 'early';
  else if (aim === 'lose') status = weekly <= -1.2 ? 'fast' : weekly <= Math.min(-0.1, rate * 0.4) ? 'great' : weekly < 0.15 ? 'slow' : 'off';
  else if (aim === 'gain') status = weekly >= 0.8 ? 'fast' : weekly >= 0.1 ? 'great' : weekly > -0.15 ? 'slow' : 'off';
  else status = Math.abs(weekly) <= 0.25 ? 'great' : 'off';
  const kg = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + ' kg';
  const day = k => dateOf(k).toLocaleDateString(LOC, { day: 'numeric', month: 'short' });
  const up = change > 0, why = [], todo = [];
  let headline;
  if (status === 'great') {
    headline = aim === 'lose' ? `Great work: you’re down ${Math.abs(change).toFixed(1)} kg in ${days} days, about ${Math.abs(weekly).toFixed(1)} kg a week. That’s a healthy, sustainable pace.`
      : aim === 'gain' ? `Nice: you’re up ${change.toFixed(1)} kg in ${days} days, a steady pace for building.`
      : `Well done: your weight has stayed steady (${kg(change)} in ${days} days). That’s exactly what maintaining looks like.`;
    if (logged.length) why.push(`You averaged ${fmt(avgK)} kcal on the days you logged, close to your goal of ${fmt(G.kcal)}.`);
    if (logged.length / span >= 0.7) why.push(`You logged food on ${logged.length} of ${span} days. Consistent logging is the habit that makes this work.`);
    if (avgP >= G.p * 0.85 && logged.length) why.push(`Protein averaged ${fmt(avgP)} g a day, which keeps you full and protects muscle.`);
    todo.push('Keep doing what you’re doing; no changes needed.');
    todo.push('Judge progress by the 2-week trend, not single days. Small daily ups and downs are normal.');
    if (aim === 'lose') todo.push('Every few kilos, update your weight in your profile so your goal stays accurate.');
  } else if (status === 'early') {
    headline = `Your weight changed ${kg(change)} between ${day(first.k)} and ${day(last.k)}, but that’s too short a window to read much into.`;
    why.push('Body weight swings 1–2 kg from day to day with water, salt, carbs and the timing of meals and the bathroom.');
    if (Math.abs(change) >= 1) why.push(`A ${Math.abs(change).toFixed(1)} kg change in ${days} day${days > 1 ? 's' : ''} is almost certainly mostly water, not fat.`);
    todo.push('Weigh yourself 3–4 mornings a week, after the bathroom and before eating.');
    todo.push('Give it two weeks before drawing conclusions; the trend is what matters.');
  } else {
    headline = status === 'fast' ? (aim === 'lose' ? `You’re losing quickly: ${kg(change)} in ${days} days, about ${Math.abs(weekly).toFixed(1)} kg a week.` : `You’re gaining quickly: ${kg(change)} in ${days} days.`)
      : status === 'slow' ? `Progress is slower than your goal: ${kg(change)} in ${days} days.`
      : `Your weight went ${up ? 'up' : 'down'} ${Math.abs(change).toFixed(1)} kg in ${days} days${aim === 'maintain' ? ', more than normal day-to-day swings' : aim === 'lose' ? ', the opposite of your goal' : ''}.`;
    if (Math.abs(implied) > 1000 && (!logged.length || Math.abs((avgK - G.kcal) * (up ? 1 : -1)) < Math.abs(implied) * 0.6)) {
      why.push(`${up ? 'Gaining' : 'Losing'} ${Math.abs(change).toFixed(1)} kg of fat in ${days} days would take about ${fmt(Math.abs(implied))} kcal a day ${up ? 'more' : 'less'} than you burn, far more than your logs show. Most of this is likely water, salt or food still being digested, not fat.`);
      why.push(`It may also be a typo: check your weigh-ins on ${day(first.k)} (${first.w.toFixed(1)} kg) and ${day(last.k)} (${last.w.toFixed(1)} kg).`);
    }
    if (logged.length && up && avgK > G.kcal * 1.05) why.push(`You averaged ${fmt(avgK)} kcal on logged days, about ${fmt(avgK - G.kcal)} above your goal.`);
    if (logged.length && !up && aim !== 'lose' && avgK < G.kcal * 0.9) why.push(`You averaged ${fmt(avgK)} kcal, about ${fmt(G.kcal - avgK)} below your goal.`);
    if (logged.length / span < 0.6) why.push(`You logged food on ${logged.length} of ${span} days. Unlogged days often hold the extra calories.`);
    if (up && weekendJump > 300) why.push(`Weekends averaged ${fmt(weekendJump)} kcal more than weekdays.`);
    if (up && why.length < 3) why.push('Hidden calories are easy to miss: cooking oil, drinks, sauces and small snacks.');
    if (up && pf.sex !== 'male' && why.length < 3) why.push('Water retention around your period can add 1–2 kg for a few days.');
    if (up && why.length < 3) why.push('A salty or carb-heavy meal can add 1–2 kg of water overnight, and it passes within days.');
    if (status === 'fast' && aim === 'lose') {
      todo.push(`Eat a little more, around ${fmt(G.kcal + 200)} kcal a day; losing faster than about 1% of your weight a week can cost muscle.`);
      todo.push(`Keep protein near ${fmt(G.p)} g a day.`);
      todo.push('If you’re losing this fast without trying, check in with a doctor.');
    } else {
      todo.push(`Aim for about ${fmt(G.kcal)} kcal a day and log every day, including drinks and cooking oil.`);
      if (logged.length && avgP < G.p * 0.8) todo.push(`Raise protein toward ${fmt(G.p)} g a day (you’re at about ${fmt(avgP)} g); it keeps hunger down.`);
      todo.push('Add a daily 20–30 minute walk; it adds up over a week.');
      if (todo.length < 3) todo.push('Don’t slash calories to “fix” a bad week. Small, steady changes work better.');
    }
  }
  if (status !== 'early' && pts.length < 3) why.splice(Math.min(why.length, 2), 0, 'This is based on only two weigh-ins, and a single day can be off by 1–2 kg of water. A few more will make the picture more reliable.');
  return { status, headline, why: why.slice(0, 3), todo: todo.slice(0, 3), change, weekly, days, avgK, logged: logged.length, span, goal: G.kcal, pts, aim, rate, avgP };
}
const INS_BADGE = { great: 'On track', early: 'Too early to tell', slow: 'Slower than planned', off: 'Off track', fast: 'Faster than planned' };

/* ---------- tabs: Today · History · Account · Settings ---------- */
const WEB = typeof aiReady === 'function';
const TABS = ['today', 'history', 'account', 'settings'];
state.tab = 'today'; state.histQ = '';
const ICON = {
  photo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8a2 2 0 0 1 2-2h2l1.5-2h7L17 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="4"/></svg>',
  barcode: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 5v14M7 5v14M10 5v14M14 5v14M16 5v14M20 5v14"/></svg>',
  type: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>',
  quick: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
  library: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/></svg>',
  person: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>'
};
function showTab(t) {
  if (!TABS.includes(t)) t = 'today';
  state.tab = t;
  TABS.forEach(x => { $('#view-' + x).hidden = x !== t; });
  document.querySelectorAll('.tabbar .tab[data-t]').forEach(b => { if (b.dataset.t === t) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  renderTab();
  window.scrollTo(0, 0);
}
function renderTab() {
  if (state.tab === 'history') renderHistory();
  else if (state.tab === 'account') renderAccount();
  else if (state.tab === 'settings') renderSettings();
}
const grow = (act, label, value, extra) => `<button class="grow${extra && extra.cls ? ' ' + extra.cls : ''}" data-act="${act}"${extra && extra.data ? ' ' + extra.data : ''}><span class="gl">${label}</span>${value != null && value !== '' ? `<span class="gv">${value}</span>` : ''}<span class="chev" aria-hidden="true"></span></button>`;
function loggedDays() { return Object.keys(state.days).filter(k => dayEntries(k).length); }

function renderHistory() {
  const tk = todayKey(), goal = goals().kcal, q = (state.histQ || '').trim().toLowerCase();
  const avgOver = n => { const v = []; for (let i = 0; i < n; i++) { const t = totals(dayEntries(shiftKey(tk, -i))).kcal; if (t > 0) v.push(t); } return v.length ? { avg: v.reduce((a, b) => a + b, 0) / v.length, n: v.length } : null; };
  const s7 = avgOver(7), s30 = avgOver(30), days = loggedDays(), foods = days.reduce((a, k) => a + dayEntries(k).length, 0);
  $('#histStats').innerHTML = `
    <div><b class="num">${s7 ? fmt(s7.avg) : '—'}</b><small>7-day average kcal${s7 ? ` · ${s7.n}/7 days` : ''}</small></div>
    <div><b class="num">${s30 ? fmt(s30.avg) : '—'}</b><small>30-day average kcal${s30 ? ` · ${s30.n}/30 days` : ''}</small></div>
    <div><b class="num">${fmt(days.length)}</b><small>days logged</small></div>
    <div><b class="num">${fmt(foods)}</b><small>foods logged · goal ${fmt(goal)} kcal</small></div>`;
  const list = $('#histList');
  if (q) {
    const hits = [];
    Object.keys(state.days).sort().reverse().forEach(k => dayEntries(k).forEach(e => { if (String(e.name || '').toLowerCase().includes(q)) hits.push({ k, e }); }));
    list.innerHTML = hits.length ? `<div class="group">${hits.slice(0, 80).map(({ k, e }) => `<button class="grow" data-act="openDay" data-d="${k}"><span class="gl">${esc(e.name)}<small class="gsub">${esc(dayLabel(k))} · ${mealLabel(e.meal || 'snack')}</small></span><span class="gv num">${fmt(e.kcal)} kcal</span><span class="chev" aria-hidden="true"></span></button>`).join('')}</div>`
      : `<div class="empty"><strong>No matches</strong>Nothing you’ve logged is called “${esc(state.histQ.trim())}”.</div>`;
    return;
  }
  const keys = Object.keys(state.days).filter(k => k <= tk && (dayEntries(k).length || num(state.days[k] && state.days[k].weight))).sort().reverse().slice(0, 120);
  if (!keys.length) { list.innerHTML = '<div class="empty"><strong>No history yet</strong>Days you log food or weight on will appear here, newest first.</div>'; return; }
  let html = '', month = '';
  keys.forEach(k => {
    const d = dateOf(k), m = d.toLocaleDateString(LOC, { month: 'long', year: 'numeric' });
    if (m !== month) { if (month) html += '</div>'; month = m; html += `<p class="faq-h">${esc(m.toUpperCase())}</p><div class="group">`; }
    const es = dayEntries(k), t = totals(es), w = num(state.days[k] && state.days[k].weight), pct = Math.min(100, t.kcal / goal * 100), over = t.kcal > goal * 1.05;
    html += `<button class="grow hday" data-act="openDay" data-d="${k}">
      <span class="dd"><small>${d.toLocaleDateString(LOC, { weekday: 'short' })}</small><b class="num">${d.getDate()}</b></span>
      <span class="gl">${es.length ? `<span class="num">${fmt(t.kcal)} kcal</span>${k === tk ? ' <small class="today-tag">Today</small>' : ''}<span class="hbar"><i class="${over ? 'over' : ''}" style="width:${pct.toFixed(1)}%"></i></span>` : '<span class="muted-t">No food logged</span>'}
        <small class="gsub num">${es.length ? `${es.length} food${es.length > 1 ? 's' : ''} · P ${fmt(t.p)} · C ${fmt(t.c)} · F ${fmt(t.f)}` : ''}${w ? `${es.length ? ' · ' : ''}${w.toFixed(1)} kg` : ''}</small></span>
      <span class="chev" aria-hidden="true"></span></button>`;
  });
  list.innerHTML = html + '</div>';
}

function renderAccount() {
  const pf = state.settings.profile || {}, G = goals(), name = '';
  const initials = name ? name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase() : '';
  const days = loggedDays(), foods = days.reduce((a, k) => a + dayEntries(k).length, 0);
  const wk = Object.keys(state.days).filter(k => num(state.days[k] && state.days[k].weight)).sort();
  const wChange = wk.length >= 2 ? num(state.days[wk[wk.length - 1]].weight) - num(state.days[wk[0]].weight) : null;
  const lw = latestWeight(), has = pf.age && pf.height;
  const rate = (RATES.find(r => r[0] === Number(pf.rate || 0)) || RATES[3])[1];
  $('#acctBody').innerHTML = `
    <div class="acct-head">
      <div class="avatar" aria-hidden="true">${ICON.person}</div>
      <div class="acct-name">Your account</div>
      <p class="acct-note">No name, email or sign-up. Your log stays ${WEB ? 'on this phone' : 'private to your Claude account'}.</p>
      <div class="acct-stats">
        <div><b class="num">${fmt(days.length)}</b><small>days logged</small></div>
        <div><b class="num">${fmt(foods)}</b><small>foods logged</small></div>
        <div><b class="num">${wChange == null ? '—' : (wChange > 0 ? '+' : wChange < 0 ? '−' : '') + Math.abs(wChange).toFixed(1)}</b><small>kg since first weigh-in</small></div>
      </div>
    </div>
    <p class="faq-h">ABOUT YOU</p>
    <div class="group">
      ${has ? grow('profile', 'Sex', pf.sex === 'male' ? 'Male' : 'Female') + grow('profile', 'Age', fmt(pf.age) + ' yrs') + grow('profile', 'Height', fmt(pf.height) + ' cm')
        + grow('profile', 'Weight now', lw ? lw.w.toFixed(1) + ' kg' : '—') + grow('profile', 'Activity', esc(actShort(pf.activity))) + grow('profile', 'Goal', esc(rate))
        : grow('profile', 'Set up your profile', 'Height, weight, activity')}
    </div>
    <p class="faq-h">DAILY GOALS</p>
    <div class="group">
      ${grow('settings', 'Calories', fmt(G.kcal) + ' kcal')}${grow('settings', 'Protein', fmt(G.p) + ' g')}${grow('settings', 'Carbs', fmt(G.c) + ' g')}${grow('settings', 'Fat', fmt(G.f) + ' g')}
    </div>
    <p class="faq-h">WEIGHT</p>
    <div class="group">
      ${grow('insights', 'Weight insights', '')}${grow('logWeightToday', 'Log today’s weight', lw && lw.k === todayKey() ? lw.w.toFixed(1) + ' kg' : '')}
    </div>
    ${WEB ? `<p class="faq-h">AI</p><div class="group">${grow('connect', 'AI connection', aiReady() ? esc(PROVIDERS[ai.provider].name) : 'Not connected')}</div>` : ''}`;
}

function themePref() { try { return localStorage.getItem('platecount.theme') || 'system'; } catch (e) { return 'system'; } }
const HOST_THEME = document.documentElement.getAttribute('data-theme');
function applyTheme(p) {
  const root = document.documentElement;
  if (p === 'light' || p === 'dark') root.setAttribute('data-theme', p);
  else if (HOST_THEME) root.setAttribute('data-theme', HOST_THEME); else root.removeAttribute('data-theme');
}
function renderSettings() {
  const p = themePref();
  $('#setBody').innerHTML = `
    <p class="faq-h">APPEARANCE</p>
    <div class="seg three-seg" role="group" aria-label="Appearance">
      ${[['system', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => `<button data-act="theme" data-v="${v}" aria-pressed="${p === v}">${l}</button>`).join('')}
    </div>
    <p class="faq-h">TRACKING</p>
    <div class="group">
      ${grow('settings', 'Daily goals', fmt(goals().kcal) + ' kcal')}${grow('profile', 'About you', '')}
    </div>
    ${WEB ? `<p class="faq-h">AI</p><div class="group">${grow('connect', 'AI connection', aiReady() ? esc(PROVIDERS[ai.provider].name) : 'Not connected')}</div>` : ''}
    ${WEB ? `<p class="faq-h">DATA</p><div class="group">${grow('data', 'Backup & data', 'Download, restore, erase')}</div>` : ''}
    <p class="faq-h">LANGUAGE</p>
    <div class="group">
      ${Object.keys(I18N.langs).map(c => `<button class="grow" data-act="setLang" data-v="${c}"><span class="gl" data-no-i18n>${I18N.langs[c]}</span>${c === I18N.lang ? '<span class="gv" aria-label="selected">✓</span>' : ''}</button>`).join('')}
    </div>
    <p class="faq-h">HELP</p>
    <div class="group">
      ${grow('help', 'How to use & FAQ', '')}
      ${WEB ? '<a class="grow" href="privacy.html"><span class="gl">Privacy</span><span class="chev" aria-hidden="true"></span></a>' : ''}
    </div>`;
}

/* ---------- sheets ---------- */
let sheet = null;
function openSheet(s) {
  const w = $('#sheetWrap'), el = w.querySelector('.sheet');
  clearTimeout(closeT); w.classList.remove('closing'); el.style.transform = '';
  const wasOpen = !w.hidden; sheet = s; w.hidden = false; document.body.classList.add('locked'); drawSheet();
  if (wasOpen) el.scrollTop = 0;
}
let closeT = 0;
function closeSheet() {
  if (aiCtl) aiCtl.abort(); aiCtl = null; aiTok++; sheet = null;
  const w = $('#sheetWrap'); if (w.hidden) return;
  w.classList.add('closing');
  clearTimeout(closeT);
  closeT = setTimeout(() => { if (!sheet) { w.hidden = true; w.classList.remove('closing'); w.querySelector('.sheet').style.transform = ''; if ($('#scanner').hidden) document.body.classList.remove('locked'); } }, 260);
}
function drawSheet() { if (!sheet) return; $('#sheetBody').innerHTML = SHEETS[sheet.type](sheet); const f = $('#sheetBody [data-autofocus]'); if (f) setTimeout(() => f.focus(), 50); }
function showMsg(title, text, actions) { openSheet({ type: 'message', title, text, actions: actions || [{ label: 'OK', act: 'close', primary: true }] }); }
function loading(title, text) { openSheet({ type: 'loading', title, text }); return ++aiTok; }

const mealPicker = m => `<div class="seg" role="group" aria-label="Meal">${MEALS.map(([id, l]) => `<button data-act="meal" data-m="${id}" aria-pressed="${m === id}">${l}</button>`).join('')}</div>`;
const macroLine = it => `<span class="mp num"><i class="p-c"></i>${fmt(it.p)} g <small>protein</small></span><span class="mp num"><i class="c-c"></i>${fmt(it.c)} g <small>carbs</small></span><span class="mp num"><i class="f-c"></i>${fmt(it.f)} g <small>fat</small></span>`;
const PX = [[0.5, '½×'], [1, '1×'], [1.5, '1½×'], [2, '2×']];
const portionRow = (it, i) => PX.map(([x, l]) => `<button class="pchip" data-act="portion" data-i="${i}" data-x="${x}" aria-pressed="${Math.abs(it.grams - it.orig * x) < 0.5}" aria-label="${l} portion">${l}</button>`).join('');
function reviewTotal(s) {
  const t = totals(s.items), eP = t.p * 4, eC = t.c * 4, eF = t.f * 9;
  const est = !s.editId && ['photo', 'text', 'other'].includes(s.src) && t.kcal > 0;
  const lo = Math.round(t.kcal * (s.src === 'photo' ? 0.8 : 0.85) / 10) * 10, hi = Math.round(t.kcal * (s.src === 'photo' ? 1.3 : 1.2) / 10) * 10;
  return `<div class="rv-k"><strong class="num">${fmt(t.kcal)}</strong><span>kcal${est ? ' estimated' : ''}</span></div>
    ${est ? `<div class="rv-range num">Likely between ${fmt(lo)} and ${fmt(hi)} kcal</div>` : ''}
    <div class="mbar" aria-hidden="true"><i class="p-c" style="flex-grow:${eP.toFixed(0)}"></i><i class="c-c" style="flex-grow:${eC.toFixed(0)}"></i><i class="f-c" style="flex-grow:${eF.toFixed(0)}"></i></div>
    <div class="mcols num"><div><b><i class="p-c"></i>${fmt(t.p)} g</b><small>Protein</small></div><div><b><i class="c-c"></i>${fmt(t.c)} g</b><small>Carbs</small></div><div><b><i class="f-c"></i>${fmt(t.f)} g</b><small>Fat</small></div></div>`;
}
function refreshReview(i) {
  const s = sheet;
  if (i != null && s.items[i]) {
    const it = s.items[i];
    const m = document.getElementById(`r-${i}-m`); if (m) m.innerHTML = macroLine(it);
    const q = document.getElementById(`r-${i}-q`); if (q) q.innerHTML = portionRow(it, i);
  }
  const t = $('#rvTotal'); if (t) t.innerHTML = reviewTotal(s);
  const sb = $('#saveReview'); if (sb) sb.textContent = reviewSaveLabel(s);
}
function reviewSaveLabel(s) {
  const k = totals(s.items).kcal;
  const where = mealLabel(s.meal) + (state.selected !== todayKey() ? ' · ' + dayLabel(state.selected) : '');
  return s.editId ? `Save · ${fmt(k)} kcal` : `Add ${fmt(k)} kcal to ${where}`;
}
function productCalc(s) {
  const f = s.grams / 100, p = s.product.per100;
  return { kcal: p.kcal * f, p: p.p * f, c: p.c * f, f: p.f * f };
}

const SHEETS = {
  add: () => {
    const opt = (inner, color, title, sub) => `<span class="ai-ic" style="background:${color}">${inner}</span><span class="gl">${title}<small class="gsub">${sub}</small></span><span class="chev" aria-hidden="true"></span>`;
    const photo = WEB
      ? `<button class="grow" data-act="mealCam">${opt(ICON.photo, 'linear-gradient(150deg,#FF8A3D,#E8590C)', 'Photo of meal', 'AI estimates every food on the plate')}</button>`
      : `<label class="grow">${opt(ICON.photo, 'linear-gradient(150deg,#FF8A3D,#E8590C)', 'Photo of meal', 'Claude estimates every food on the plate')}<input type="file" accept="image/*" capture="environment" data-file="meal" id="add-photo" class="grow-file"></label>
         <label class="grow">${opt(ICON.library, '#E8590C', 'Meal from your photos', 'Use a picture you already took')}<input type="file" accept="image/*" data-file="meal" id="add-lib" class="grow-file"></label>`;
    const bar = WEB
      ? `<button class="grow" data-act="scan">${opt(ICON.barcode, '#6741D9', 'Barcode', 'Live scanner, packaged food')}</button>`
      : `<label class="grow">${opt(ICON.barcode, '#6741D9', 'Barcode', 'Photo of the code')}<input type="file" accept="image/*" capture="environment" data-file="barcode" id="add-bar" class="grow-file"></label>`;
    return `<h2 id="sheetTitle">Add food</h2>
    <div class="group in-sheet">
      ${photo}${bar}
      <button class="grow" data-act="describe">${opt(ICON.type, '#0B9A6F', 'Type it', 'Describe what you ate')}</button>
      <button class="grow" data-act="quick">${opt(ICON.quick, '#C98F00', 'Quick calories', 'When you know the number')}</button>
      <button class="grow" data-act="copy">${opt(ICON.copy, '#3A86FF', 'Copy a meal', 'Repeat a meal from the last week')}</button>
    </div>
    <div class="sheet-foot"><button class="btn" data-act="close">Cancel</button></div>`;
  },

  insights: s => {
    if (!s.d) {
      const n = Object.keys(state.days).filter(k => num(state.days[k] && state.days[k].weight) && k >= shiftKey(todayKey(), -89)).length;
      const hasToday = num(state.days[todayKey()] && state.days[todayKey()].weight);
      return `<h2 id="sheetTitle">Your weight trend</h2>
      <span class="badge early">Not enough data yet</span>
      <p class="ins-head">Insights compare your weight across different days. You have ${n} weigh-in${n === 1 ? '' : 's'} in the last 90 days; one more on another day unlocks them.</p>
      <p class="faq-h">GOOD TO KNOW</p>
      <ul class="ins-list todo">
        <li>Each day keeps one weight. Logging again on the same day replaces it.</li>
        <li>To add an earlier weigh-in, pick that day in the date strip at the top, then tap Log weight.</li>
        <li>Weigh 3–4 mornings a week, after the bathroom and before eating, for the clearest trend.</li>
      </ul>
      <div class="sheet-foot"><button class="btn" data-act="close">Close</button>${hasToday ? '' : '<button class="btn primary" data-act="logWeight">Log today’s weight</button>'}</div>`;
    }
    const d = s.d, great = d.status === 'great', who = typeof aiLabel === 'function' ? aiLabel() : 'Claude';
    const per = (d.weekly > 0 ? '+' : d.weekly < 0 ? '−' : '') + Math.abs(d.weekly).toFixed(Math.abs(d.weekly) >= 1 ? 1 : 2) + ' kg';
    return `<h2 id="sheetTitle">Your weight trend</h2>
    <span class="badge ${d.status}">${INS_BADGE[d.status]}</span>
    <p class="ins-head">${esc(d.headline)}</p>
    <div class="ins-stats">
      <div><b>${d.change > 0 ? '+' : d.change < 0 ? '−' : ''}${Math.abs(d.change).toFixed(1)} kg</b><small>in ${d.days} days</small></div>
      <div><b>${per}</b><small>per week</small></div>
      <div><b>${d.logged ? fmt(d.avgK) : '—'}</b><small>avg kcal · goal ${fmt(d.goal)}</small></div>
      <div><b>${d.logged}/${d.span}</b><small>days with food logged</small></div>
    </div>
    ${d.why.length ? `<p class="faq-h">${great ? 'WHAT’S WORKING' : 'WHY IT MAY HAVE HAPPENED'}</p><ul class="ins-list">${d.why.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    <p class="faq-h">${great ? 'KEEP IT GOING' : 'WHAT TO DO NEXT'}</p>
    <ul class="ins-list todo">${d.todo.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
    ${s.ai ? `<div class="ins-ai"><h3>FROM ${esc(who.toUpperCase())}</h3><p>${esc(s.ai.headline || '')}</p><ul>${[...(s.ai.why || []), ...(s.ai.todo || [])].slice(0, 6).map(x => `<li>${esc(String(x))}</li>`).join('')}</ul></div>` : ''}
    ${s.busy ? '<div class="spin" aria-hidden="true"></div><p class="center">Asking for a personal take…</p>' : ''}
    ${!s.ai && !s.busy ? `<button class="alt-link" data-act="insightsAI">Ask ${esc(who)} for a personal take</button>` : ''}
    <p class="ins-note">These are estimates from your own logs, not medical advice.</p>
    <div class="sheet-foot"><button class="btn primary" data-act="close">Done</button></div>`;
  },

  profile: s => {
    const pf = s.pf, choice = (act, v, t, d, on) => `<button class="choice" data-act="${act}" data-v="${v}" aria-pressed="${on}"><span class="ct"><b>${t}</b>${d ? `<small>${d}</small>` : ''}</span><span class="ck"></span></button>`;
    return `<h2 id="sheetTitle">About you</h2>
    <p>Used to work out how many calories and how much protein you need a day. It stays private.</p>
    <div class="seg two" role="group" aria-label="Sex for the formula">
      <button data-act="pfSex" data-v="female" aria-pressed="${pf.sex !== 'male'}">Female</button><button data-act="pfSex" data-v="male" aria-pressed="${pf.sex === 'male'}">Male</button>
    </div>
    <div class="pair three" style="margin-bottom:18px">
      <label for="p-age">Age<span class="field"><input class="in num" id="p-age" data-f="pf-age" inputmode="numeric" value="${esc(pf.age || '')}" placeholder="30"><em>yrs</em></span></label>
      <label for="p-height">Height<span class="field"><input class="in num" id="p-height" data-f="pf-height" inputmode="numeric" value="${esc(pf.height || '')}" placeholder="170"><em>cm</em></span></label>
      <label for="p-weight">Weight now<span class="field"><input class="in num" id="p-weight" data-f="pf-weight" inputmode="decimal" value="${esc(pf.weight || '')}" placeholder="70"><em>kg</em></span></label>
    </div>
    <p class="faq-h">HOW MUCH DO YOU MOVE?</p>
    <div class="choice-list" role="group" aria-label="Activity">${ACTIVITY.map(([v]) => choice('pfAct', v, ACT_SHORT[v], ACT_DESC[v], Number(pf.activity || 1.375) === v)).join('')}</div>
    <p class="faq-h">YOUR GOAL</p>
    <div class="choice-list" role="group" aria-label="Goal">${RATES.map(([v, l]) => choice('pfRate', v, l, '', Number(pf.rate || 0) === v)).join('')}</div>
    <div class="pf-out" id="pfOut">${profileOut(pf)}</div>
    <p style="font-size:12.5px">A starting point from the Mifflin-St Jeor formula. Log your weight a few times a week and Plate Count fine-tunes it after two weeks.</p>
    <div class="sheet-foot"><button class="btn" data-act="profileLater">Not now</button><button class="btn primary" data-act="saveProfile">Save and set my goal</button></div>`;
  },

  help: () => {
    const step = (bg, n, t, d) => `<li><span class="hi" style="background:${bg}">${n}</span><div><b>${t}</b><span>${d}</span></div></li>`;
    const qa = (q, a) => `<details><summary>${q}</summary><p>${a}</p></details>`;
    return `<h2 id="sheetTitle">How to use Plate Count</h2>
    <ol class="how">
      ${step('linear-gradient(150deg,#FF8A3D,#E8590C)', '1', 'Connect an AI', 'Tap the AI button at the top and pick one. Google Gemini and some OpenRouter models are free. No AI? Use “Copy and paste” with any AI app.')}
      ${step('#6741D9', '2', 'Log what you eat', '<b style="display:inline;font-size:inherit">Photo of meal</b> for a plate, <b style="display:inline;font-size:inherit">Barcode</b> for packaged food, <b style="display:inline;font-size:inherit">Type it</b> to describe it, or <b style="display:inline;font-size:inherit">Quick calories</b> when you know the number.')}
      ${step('#0B9A6F', '3', 'Check, then add', 'Fix anything that looks off: tap ½× to 2× for portions, or edit grams and calories. Oil and sauces are listed separately.')}
      ${step('#C98F00', '4', 'Repeat meals in one tap', 'Foods you eat often appear under “Add again”. “Copy a meal” brings back yesterday’s breakfast, or any meal from the last week.')}
      ${step('#3A86FF', '5', 'Watch your progress', 'The rings fill up through the day. Log your weight a few times a week, and after two weeks the app suggests a calorie goal from your real trend.')}
    </ol>
    <p class="faq-h">FREQUENTLY ASKED QUESTIONS</p>
    <div class="faq">
      ${qa('Is Plate Count free?', 'Yes. No ads, no subscription, no account. The only possible cost is the AI you connect, and you pay that company directly. Google Gemini’s free tier, OpenRouter’s free models and copy and paste all cost nothing.')}
      ${qa('Which AI should I choose?', 'Free: Puter is the easiest, just sign in with a free account. Google Gemini (free key from aistudio.google.com) and OpenRouter’s free models also cost nothing, with daily limits. Paid: OpenAI and Anthropic keys, billed per use by those companies. If you already pay for ChatGPT, Gemini or Claude, “Copy and paste” uses that subscription.')}
      ${qa('Can I use my ChatGPT Plus, Google AI or Claude subscription?', 'Those subscriptions can’t be connected with a key; companies bill developer keys separately. Use “Copy and paste” to run the estimate in your own AI app. Claude doesn’t let other apps use a Claude subscription, so with Claude use “Copy and paste” or an Anthropic API key. “Sign in with ChatGPT” is coming once OpenAI approves the app.')}
      ${qa('How accurate are the photo estimates?', 'Usually within 20–30%, the same as paid apps. Portion size and hidden oil are the hard parts, so check the grams and use the portion buttons. Barcodes and nutrition labels are the most accurate.')}
      ${qa('A barcode wasn’t found', 'Barcodes are looked up in Open Food Facts, a free community database. If a product is missing, take one photo of its nutrition label: the AI reads it and the app remembers the barcode from then on.')}
      ${qa('The camera or barcode scanner won’t open', 'The in-app camera and the scanner need camera access. On iPhone: Settings › Apps › Safari › Camera › Allow, or tap “aA” in the address bar › Website Settings. On Android in Chrome: tap the icon left of the web address › Permissions › Camera › Allow. You can always tap “Take a photo instead”.')}
      ${qa('Where is my data stored?', 'Only on this phone, in this browser. Nothing is stored on a server. Photos and descriptions go only to the AI you chose, and barcodes only to Open Food Facts.')}
      ${qa('How do I move to a new phone?', 'Open “Backup & data” at the bottom, tap “Download backup”, and send the file to your new phone. There, open Plate Count, go to “Backup & data” and tap “Restore from backup”.')}
      ${qa('Does it work offline?', 'Yes for viewing and editing your log, quick calories, “Add again” and barcodes you’ve scanned before. AI estimates and new barcode lookups need a connection.')}
      ${qa('Where do I enter my height, weight and exercise?', 'Tap the line under your weight in the “You” card, or Goal › Set up my profile. Pick how much you move, from mostly sitting to athlete, and your goal pace, and Plate Count sets your daily calories and protein.')}
      ${qa('How is my calorie goal worked out?', 'From your profile, the app uses the Mifflin-St Jeor formula with your activity level and target pace, and never suggests below 1,200 kcal (women) or 1,500 kcal (men). With two weeks of weigh-ins and food logs, it fine-tunes the goal from your real trend.')}
      ${qa('How do I add it to my home screen?', 'iPhone: open the site in Safari, tap the Share button, then “Add to Home Screen”. Android: open it in Chrome, tap the ⋮ menu at the top right, then “Add to home screen” or “Install app”. It then opens full screen with its own icon.')}
      ${qa('Does it work on Android phones (Samsung, Xiaomi, Pixel…)?', 'Yes. Use Google Chrome for the best results; the live barcode scanner is especially fast on Android. Some phones come with their own browser, like Mi Browser on Xiaomi or Samsung Internet. If the camera or “Install app” doesn’t work there, open the same link in Chrome instead.')}
      ${qa('I have a Xiaomi, Redmi or POCO phone and the icon didn’t appear', 'Xiaomi phones block home screen shortcuts by default. Go to Settings › Apps › Manage apps › Chrome › Other permissions › “Home screen shortcuts”, set it to Allow, then add Plate Count to the home screen again from Chrome’s ⋮ menu.')}
      ${qa('How do I remove my AI key?', 'Tap the AI button at the top, then “Disconnect”. The key is deleted from this phone.')}
      ${qa('Is this medical advice?', 'No. Plate Count gives estimates to help you notice what you eat. For medical or dietary needs, talk to a doctor or dietitian.')}
    </div>
    <div class="sheet-foot"><button class="btn primary" data-act="close">Got it</button></div>`;
  },

  connect: s => {
    const P = PROVIDERS[s.sel], ok = s.status === 'ok' && s.models;
    const card = (id) => { const p = PROVIDERS[id]; return `<button class="prov" data-act="pickProv" data-p="${id}" aria-pressed="${s.sel === id}">
        <span class="pi">${p.short}</span><span class="pt"><b>${esc(p.name)}</b><small>${esc(p.blurb)}</small></span>${p.tag ? `<span class="tag">${esc(p.tag)}</span>` : ''}</button>`; };
    return `<h2 id="sheetTitle">Choose your AI</h2>
    <p>Plate Count uses an AI to estimate calories from photos and descriptions. You choose which one, and you pay it directly or use its free tier. Your key stays on this phone and is sent only to that AI.</p>
    <div class="providers">
      <p class="prov-h">Free</p>
      ${['puter', 'gemini', 'openrouter'].map(card).join('')}
      <p class="prov-h">Paid, billed per use</p>
      ${['openai', 'anthropic'].map(card).join('')}
      <p class="prov-h">Coming soon</p>
      <button class="prov" disabled><span class="pi">C</span><span class="pt"><b>Sign in with ChatGPT</b><small>Use your ChatGPT Plus or Pro plan. Coming once OpenAI approves this app.</small></span><span class="tag">Soon</span></button>
    </div>
    ${s.sel === 'puter' ? `<div class="keybox">
      <p style="margin:0 0 10px">Puter runs the AI for you on your own free Puter account. Your photos and descriptions go to Puter and the AI model it uses, and nowhere else.</p>
      ${ok ? '' : `<button class="btn primary" style="width:100%" data-act="puterLogin" ${s.busy ? 'disabled' : ''}>${s.busy ? 'Opening…' : 'Sign in with Puter'}</button>`}
      ${s.status && s.status !== 'ok' ? `<p class="status-bad" style="margin:10px 0 0">${esc(s.status)}</p>` : ''}
      ${ok ? `<p class="status-ok" style="margin:0 0 8px">Signed in to Puter.</p>
        <label class="lbl" for="c-model">Model</label>
        <select class="in" id="c-model" data-f="model">${s.models.map(m => `<option value="${esc(m.id)}" ${m.id === s.model ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select>` : ''}
    </div>` : s.sel ? `<div class="keybox">
      ${s.sel === 'openrouter' ? `<button class="btn primary" style="width:100%" data-act="orLogin">Log in with OpenRouter</button><p style="margin:12px 0 8px">Or paste an OpenRouter key:</p>` : `<p style="margin:0 0 8px">Paste your ${esc(P.name)} API key. <a href="${P.keyUrl}" target="_blank" rel="noopener">Get a key</a></p>`}
      <label class="sr" for="c-key">API key</label>
      <input class="in" id="c-key" data-f="key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(s.key || '')}" placeholder="Paste key">
      <div class="sheet-foot" style="margin-top:10px"><button class="btn" data-act="checkKey" ${s.busy ? 'disabled' : ''}>${s.busy ? 'Checking…' : 'Check key'}</button></div>
      ${s.status && s.status !== 'ok' ? `<p class="${s.busy ? '' : 'status-bad'}" style="margin:10px 0 0">${esc(s.status)}</p>` : ''}
      ${ok ? `<p class="status-ok" style="margin:12px 0 8px">Key works.</p>
        <label class="lbl" for="c-model">Model</label>
        <select class="in" id="c-model" data-f="model">${s.models.map(m => `<option value="${esc(m.id)}" ${m.id === s.model ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select>
        <p style="margin:8px 0 0;font-size:12.5px">${s.sel === 'openrouter' ? 'Models marked free cost nothing but can be slow or busy. Gemini Flash models are cheap and good with food photos.' : s.sel === 'anthropic' ? 'Opus is the most accurate; Haiku costs a fraction of a cent per photo.' : 'Smaller, cheaper models work well for food photos.'}</p>` : ''}
    </div>` : ''}
    <div class="sheet-foot">
      <button class="btn" data-act="skipConnect">${aiReady() ? 'Close' : 'Skip for now'}</button>
      ${ok ? '<button class="btn primary" data-act="useAI">Use this AI</button>' : ''}
    </div>
    ${aiReady() ? `<button class="alt-link" data-act="disconnect">Disconnect ${esc(PROVIDERS[ai.provider].name)}</button>` : ''}`;
  },

  data: s => `<h2 id="sheetTitle">Backup &amp; data</h2>
    <p>Your log, foods and goals are saved only in this browser on this phone. Download a backup now and then, and use it to move to a new phone or browser.</p>
    <div class="stack">
      <button class="btn primary" data-act="exportData">Download backup</button>
      <label class="btn">Restore from backup<input type="file" accept="application/json,.json" data-file="backup" id="d-restore"></label>
    </div>
    <p style="font-size:12.5px">Restoring merges the backup into what’s here; days in the backup replace the same days on this phone.</p>
    <div class="sheet-foot"><button class="btn danger ${s.armed ? 'armed' : ''}" data-act="eraseAll">${s.armed ? 'Tap again to erase everything' : 'Erase all data'}</button><button class="btn" data-act="close">Close</button></div>`,

  message: s => `<h2 id="sheetTitle">${esc(s.title)}</h2><p>${esc(s.text)}</p>
    <div class="sheet-foot">${s.actions.map(a => a.file
      ? `<label class="btn ${a.primary ? 'primary' : ''}">${esc(a.label)}<input type="file" accept="image/*" data-file="${a.file}" id="m-${a.file}"></label>`
      : `<button class="btn ${a.primary ? 'primary' : ''}" data-act="${a.act}">${esc(a.label)}</button>`).join('')}</div>`,

  loading: s => `<h2 id="sheetTitle" class="center">${esc(s.title)}</h2><div class="spin" aria-hidden="true"></div>
    <p class="center">${esc(s.text || '')}</p><div class="sheet-foot"><button class="btn" data-act="close">Stop</button></div>`,

  mealPreview: s => {
    const why = aiAvailable(true);
    return `<h2 id="sheetTitle">Estimate this meal</h2>
    <img class="thumb" src="${s.prep.url}" alt="Your meal photo">
    <div class="stack"><div><label class="lbl" for="mp-hint">Anything the photo can’t show? <span class="opt">(optional)</span></label>
    <input class="in" id="mp-hint" data-f="hint" value="${esc(s.hint || '')}" placeholder="e.g. fried in olive oil, half a portion, oat milk"></div></div>
    ${why ? `<p class="note">${esc(why)}</p>` : ''}
    <div class="sheet-foot"><button class="btn" data-act="close">Cancel</button>${why
      ? '<button class="btn" data-act="connect">Connect AI</button><button class="btn primary" data-act="otherAI" data-kind="photo">Copy and paste</button>'
      : '<button class="btn primary" data-act="analyzeMeal">Estimate with ${esc(aiLabel())}</button>'}</div>
    ${why ? '' : '<button class="alt-link" data-act="otherAI" data-kind="photo">Copy and paste into any AI app instead</button>'}`;
  },

  describe: s => {
    const why = aiAvailable(false);
    return `<h2 id="sheetTitle">What did you eat?</h2><p>Write it the way you’d say it, in any language. Amounts help, but aren’t required.</p>
    <div class="stack"><label class="sr" for="d-text">Food description</label>
    <textarea class="in" id="d-text" data-f="text" data-autofocus placeholder="4 plăcinte cu brânză from the bakery, a coffee with milk">${esc(s.text || '')}</textarea></div>
    ${why ? `<p class="note">${esc(why)}</p>` : ''}
    <div class="sheet-foot"><button class="btn" data-act="close">Cancel</button>${why
      ? '<button class="btn" data-act="connect">Connect AI</button><button class="btn primary" data-act="otherAI" data-kind="text">Copy and paste</button>'
      : `<button class="btn primary" data-act="estimate">Estimate with ${esc(aiLabel())}</button>`}</div>
    ${why ? '' : '<button class="alt-link" data-act="otherAI" data-kind="text">Copy and paste into any AI app instead</button>'}`;
  },

  other: s => `<h2 id="sheetTitle">Copy and paste with any AI</h2>
    <p>Works with ChatGPT, Gemini, Claude, Copilot, Grok or any AI chat app, on your own subscription. No connection needed.</p>
    <ol class="steps">
      <li><b>Copy the request.</b><button class="btn primary" data-act="copyPrompt">Copy request</button><span class="copied" id="copied"></span></li>
      <li><b>Open your AI app and paste it.</b>${s.kind === 'photo' ? ' Attach your meal photo as well. If you took it just now, it isn’t in your photo library, so take it again inside that app.' : ''}</li>
      <li><b>Copy the AI’s whole answer and paste it below.</b></li>
    </ol>
    <label class="sr" for="o-reply">The AI's answer</label>
    <textarea class="in" id="o-reply" data-f="reply" placeholder="Paste the answer here">${esc(s.reply || '')}</textarea>
    <details class="req" id="reqBox"><summary>Show the request</summary><pre class="prompt" id="reqText">${esc(otherPrompt(s))}</pre></details>
    <div class="sheet-foot"><button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="readReply">Read answer</button></div>`,

  quick: s => `<h2 id="sheetTitle">Quick calories</h2><p>For when you already know the number.</p>
    <div class="stack">
      <div><label class="lbl" for="q-kcal">Calories</label><span class="field"><input class="in num" id="q-kcal" data-f="kcal" inputmode="decimal" data-autofocus value="${esc(s.kcal || '')}" placeholder="0"><em>kcal</em></span></div>
      <div><label class="lbl" for="q-name">Name <span class="opt">(optional)</span></label><input class="in" id="q-name" data-f="name" value="${esc(s.name || '')}" placeholder="Quick add"></div>
      <div class="pair three">
        <label for="q-p">Protein<span class="field"><input class="in num" id="q-p" data-f="p" inputmode="decimal" value="${esc(s.p || '')}" placeholder="–"><em>g</em></span></label>
        <label for="q-c">Carbs<span class="field"><input class="in num" id="q-c" data-f="c" inputmode="decimal" value="${esc(s.c || '')}" placeholder="–"><em>g</em></span></label>
        <label for="q-f">Fat<span class="field"><input class="in num" id="q-f" data-f="f" inputmode="decimal" value="${esc(s.f || '')}" placeholder="–"><em>g</em></span></label>
      </div>
    </div>
    ${mealPicker(s.meal)}
    <div class="sheet-foot"><button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="saveQuick">Add</button></div>`,

  copy: s => {
    const rows = [];
    for (let i = 1; i <= 7; i++) {
      const k = shiftKey(state.selected, -i), es = dayEntries(k);
      MEALS.forEach(([id, l]) => { const list = es.filter(e => (e.meal || 'snack') === id); if (list.length) rows.push({ k, id, l, list }); });
    }
    const into = state.selected === todayKey() ? 'today' : dayLabel(state.selected);
    return `<h2 id="sheetTitle">Copy a meal</h2><p>Copies into ${esc(into)}, keeping the same meal.</p>
      ${rows.length ? `<div class="list-card">${rows.map(r => `<button class="row" data-act="copyMeal" data-d="${r.k}" data-m="${r.id}">
        <span class="nm"><div>${esc(dayLabel(r.k))} · ${r.l}</div><small>${esc(r.list.map(e => e.name).join(', '))}</small></span>
        <span class="kc num">${fmt(totals(r.list).kcal)}</span></button>`).join('')}</div>`
        : '<p class="note">Nothing logged in the 7 days before this one yet.</p>'}
      <div class="sheet-foot"><button class="btn" data-act="close">Close</button></div>`;
  },

  weight: s => `<h2 id="sheetTitle">Log weight</h2>
    <p>${esc(dayLabel(state.selected))}. Weigh yourself at the same time each day, ideally in the morning, for a cleaner trend.</p>
    <div class="stack"><div><label class="lbl" for="w-kg">Weight</label><span class="field"><input class="in num" id="w-kg" data-f="kg" inputmode="decimal" data-autofocus value="${esc(s.kg || '')}" placeholder="0.0"><em>kg</em></span></div></div>
    <div class="sheet-foot">${s.had ? '<button class="btn danger" data-act="deleteWeight">Remove</button>' : '<button class="btn" data-act="close">Cancel</button>'}<button class="btn primary" data-act="saveWeight">Save</button></div>`,

  review: s => `<h2 id="sheetTitle">${s.editId ? 'Edit food' : 'Check, then add'}</h2>
    <div class="rv-total" id="rvTotal">${reviewTotal(s)}</div>
    ${s.note ? `<p class="note">${esc(s.note)}</p>` : ''}
    ${!s.editId && s.items.length > 1 ? `<div class="scale-row"><span>Whole meal</span>${PX.map(([x, l]) => `<button class="pchip" data-act="scaleAll" data-x="${x}">${l}</button>`).join('')}</div>` : ''}
    ${mealPicker(s.meal)}
    <div class="items">${s.items.map((it, i) => `
      <div class="item">
        <div class="item-top"><label class="sr" for="r-${i}-name">Food name</label><input class="in" id="r-${i}-name" data-f="name" data-i="${i}" value="${esc(it.name)}" placeholder="Food name">
          ${s.items.length > 1 ? `<button class="icon-btn" data-act="rmItem" data-i="${i}" aria-label="Remove">×</button>` : ''}</div>
        ${it.note ? `<p class="assume">${esc(it.note)}</p>` : ''}
        ${it.orig > 0 ? `<div class="portion" id="r-${i}-q">${portionRow(it, i)}</div>` : ''}
        <div class="pair">
          <label for="r-${i}-grams">Amount<span class="field"><input class="in num" id="r-${i}-grams" inputmode="decimal" data-f="grams" data-i="${i}" value="${fmtIn(it.grams)}" placeholder="0"><em>g</em></span></label>
          <label for="r-${i}-kcal">Calories<span class="field"><input class="in num" id="r-${i}-kcal" inputmode="decimal" data-f="kcal" data-i="${i}" value="${fmtIn(Math.round(it.kcal))}" placeholder="0"><em>kcal</em></span></label>
        </div>
        <div class="mpills" id="r-${i}-m">${macroLine(it)}</div>
      </div>`).join('')}</div>
    ${s.editId ? '' : '<button class="link-btn" data-act="addBlank">+ Add another food</button>'}
    <div class="sheet-foot">
      ${s.editId ? `<button class="btn danger ${s.armed ? 'armed' : ''}" data-act="deleteEntry">${s.armed ? 'Tap again to delete' : 'Delete'}</button>` : '<button class="btn" data-act="close">Cancel</button>'}
      <button class="btn primary" data-act="saveReview" id="saveReview">${reviewSaveLabel(s)}</button>
    </div>`,

  barcodeNew: s => `<h2 id="sheetTitle">New product</h2><p class="code num">BARCODE ${esc(s.code)}</p>
    <p>This barcode isn’t in your foods yet. Take one photo of the nutrition table and your AI will read it. After that, scanning this barcode fills everything in instantly.</p>
    <div class="sheet-foot"><button class="btn" data-act="manualProduct">Type values</button>
    <button class="btn primary" data-act="labelCam">Photo of label</button></div>`,

  barcodeFail: s => `<h2 id="sheetTitle">${s.typed ? 'Type the barcode' : 'Couldn’t read the barcode'}</h2>
    <p>${s.typed ? 'Type the digits printed under the bars.' : 'Try again with the barcode flat, sharp and filling most of the photo. Or type the number under the bars.'}</p>
    <div class="stack"><div><label class="lbl" for="bf-code">Barcode number</label>
    <input class="in num" id="bf-code" data-f="code" inputmode="numeric" value="${esc(s.code || '')}" placeholder="e.g. 5000159484695"></div></div>
    <div class="sheet-foot">
      <button class="btn" data-act="lookupTyped">Look up number</button>
      ${aiReady() && s.prep ? '<button class="btn" data-act="claudeReadCode">Ask the AI to read it</button>' : ''}
    </div>
    <div class="sheet-foot"><label class="btn">Retake photo<input type="file" accept="image/*" data-file="barcode" id="bf-retake"></label>
    <button class="btn primary" data-act="labelCam">Photo of label instead</button></div>`,

  product: s => {
    const p = s.product, c = productCalc(s), u = p.unit;
    const row = (f, label, unit, big) => `<label class="nrow ${big ? 'big' : ''}" for="p-${f}">${label}<span class="field"><input class="in num" id="p-${f}" data-f="${f}" inputmode="decimal" value="${fmtIn(p.per100[f])}" placeholder="0"><em>${unit}</em></span></label>`;
    const qs = [...new Set([p.serving, 30, 50, 100, 150, 200, 250].filter(Boolean).map(Math.round))];
    return `<h2 id="sheetTitle">${p.name ? esc(p.name) : 'Product'}</h2>
      ${p.brand ? `<p style="margin-bottom:4px">${esc(p.brand)}</p>` : ''}
      ${s.code ? `<p class="code num">BARCODE ${esc(s.code)}${p.source ? ' · FROM ' + esc(p.source).toUpperCase() : ''}</p>` : ''}
      ${p.source && !p.saved ? '<p class="note">Values from the free Open Food Facts database. Check them against the package; you can edit them below.</p>' : ''}
      ${p.estimated ? '<p class="note warn">The AI couldn’t read a nutrition table, so these are typical values for this product. Check them against the package.</p>' : ''}
      <div class="stack" style="margin:8px 0 0"><div><label class="lbl" for="p-name">Name</label><input class="in" id="p-name" data-f="name" value="${esc(p.name)}" placeholder="Product name"></div></div>
      <div class="nlabel">
        <div class="nlabel-h">Nutrition <small>per 100 ${u}</small></div>
        ${row('kcal', 'Energy', 'kcal', true)}${row('p', 'Protein', 'g')}${row('c', 'Carbohydrate', 'g')}${row('f', 'Fat', 'g')}
      </div>
      <label class="lbl" for="p-grams">How much did you have?</label>
      <span class="field"><input class="in num" id="p-grams" data-f="grams" inputmode="decimal" value="${fmtIn(s.grams)}"><em>${u}</em></span>
      <div class="qty">${qs.map(q => `<button class="chip num" data-act="setGrams" data-g="${q}">${q === p.serving ? 'Serving · ' : ''}${q} ${u}</button>`).join('')}</div>
      <div class="calc num" id="pCalc"><strong>${fmt(c.kcal)}</strong>kcal · P ${fmt(c.p)} · C ${fmt(c.c)} · F ${fmt(c.f)} g</div>
      ${mealPicker(s.meal)}
      <div class="sheet-foot"><button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="saveProduct" id="saveProduct">Add ${fmt(c.kcal)} kcal</button></div>`;
  },

  settings: s => {
    const pf = s.pf;
    return `<h2 id="sheetTitle">Daily goals</h2>
    <div class="pf-card">${(() => { const p = state.settings.profile, r = p && calcTdee(p);
      return r ? `<p>Based on your profile (${fmt(p.height)} cm, ${fmt(p.weight)} kg, ${esc(actShort(p.activity).toLowerCase())}), about <b>${fmt(r.target)} kcal</b> a day fits your goal.</p>`
        : '<p>Tell Plate Count your height, weight, age and how much you move, and it suggests a goal for you.</p>'; })()}
      <button class="btn" data-act="profile">${state.settings.profile && state.settings.profile.age ? 'Edit my profile' : 'Set up my profile'}</button>
    </div>
    <div class="stack">
      <div><label class="lbl" for="s-goal">Calories per day</label><span class="field"><input class="in num" id="s-goal" data-f="goal" inputmode="numeric" value="${esc(s.goal)}"><em>kcal</em></span></div>
      <p style="margin:0">Leave the macros empty to use a balanced split of your calories: 25% protein, 45% carbs, 30% fat.</p>
      <div class="pair three">
        <label for="s-protein">Protein<span class="field"><input class="in num" id="s-protein" data-f="protein" inputmode="numeric" value="${esc(s.protein || '')}" placeholder="auto"><em>g</em></span></label>
        <label for="s-carbs">Carbs<span class="field"><input class="in num" id="s-carbs" data-f="carbs" inputmode="numeric" value="${esc(s.carbs || '')}" placeholder="auto"><em>g</em></span></label>
        <label for="s-fat">Fat<span class="field"><input class="in num" id="s-fat" data-f="fat" inputmode="numeric" value="${esc(s.fat || '')}" placeholder="auto"><em>g</em></span></label>
      </div>
    </div>
    <div class="sheet-foot"><button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="saveSettings">Save</button></div>`;
  }
};
function tdeeText(pf) {
  const r = calcTdee(pf);
  if (!r) return 'Fill in your age, height and weight to get a starting goal.';
  return `Maintenance is about <b>${fmt(r.tdee)} kcal</b> a day. For your goal: <b>${fmt(r.target)} kcal</b> and <b>${fmt(r.protein)} g protein</b> a day.`
    + (r.clamped ? ` We don’t suggest going below ${fmt(r.floor)} kcal; a slower pace is easier to keep.` : '')
    + ' This is a starting point. Log your weight and Plate Count fine-tunes it after two weeks.';
}

/* ---------- flows ---------- */
async function onFile(kind, file) {
  if (!file) return;
  if (kind === 'meal') {
    const prep = await prepImage(file, 1600);
    openSheet({ type: 'mealPreview', prep, hint: '' });
  } else if (kind === 'barcode') {
    loading('Reading barcode', 'Looking for the bars in your photo…');
    const tok = aiTok;
    const prep = await prepImage(file, 2000);
    await new Promise(r => setTimeout(r, 40));
    const code = decodeBarcode(prep.canvas);
    if (tok !== aiTok) return;
    if (code) lookupCode(code); else openSheet({ type: 'barcodeFail', prep, code: '' });
  } else if (kind === 'backup') {
    let j = null; try { j = JSON.parse(await file.text()); } catch (e) {}
    if (!j || j.app !== 'plate-count' || typeof j.days !== 'object') return showMsg('That isn’t a Plate Count backup', 'Pick the .json file you downloaded from “Download backup”.');
    state.days = { ...state.days, ...(j.days || {}) };
    state.products = { ...state.products, ...(j.products || {}) };
    if (j.settings) state.settings = { ...DEFAULTS, ...j.settings };
    lsSave(); closeSheet(); render(); toast('Backup restored');
  } else if (kind === 'label') {
    const why = aiAvailable(true); if (why) return showMsg('Label reading unavailable', why);
    const known = sheet && sheet.code ? sheet.code : '';
    const tok = loading('Reading the label', 'Usually 10–30 seconds.');
    const prep = await prepImage(file, 1800);
    try {
      const res = await askJSON(LABEL_PROMPT, prep.blob);
      if (tok !== aiTok) return;
      const product = normProduct(res);
      const code = known || String((res && res.barcode) || '').replace(/\D/g, '');
      if (!product.per100.kcal && !product.name) return showMsg('Couldn’t read that label', 'Try a sharper photo of the nutrition table, straight on and well lit.', [{ label: 'Close', act: 'close' }, { label: 'Try again', file: 'label', primary: true }]);
      openProduct(product, code.length >= 6 ? code : '');
      if (code.length >= 6 && known) sheet.code = known;
    } catch (e) { if (tok === aiTok) aiFail(e); }
  }
}
function aiFail(e) { const t = aiErrorText(e); if (t) showMsg('That didn’t work', t); else closeSheet(); }

async function lookupCode(code) {
  code = String(code).replace(/\D/g, '');
  const p = state.products[code];
  if (p) { const c = JSON.parse(JSON.stringify(p)); c.saved = true; return openProduct(c, code); }
  const tok = loading('Looking up product', 'Checking the Open Food Facts database…');
  let off = null; try { off = await fetchOFF(code); } catch (e) {}
  if (tok !== aiTok) return;
  if (off) openProduct(off, code);
  else openSheet({ type: 'barcodeNew', code });
}
function openProduct(product, code) {
  product.per100 = product.per100 || { kcal: 0, p: 0, c: 0, f: 0 };
  openSheet({ type: 'product', product, code: code || '', grams: product.serving || 100, meal: mealForNow() });
}
function addEntries(list) {
  const k = state.selected;
  setDayEntries(k, [...dayEntries(k), ...list]);
}
function addWithUndo(list, msg) {
  const k = state.selected, ids = new Set(list.map(e => e.id));
  addEntries(list);
  toast(msg, () => { setDayEntries(k, dayEntries(k).filter(e => !ids.has(e.id))); toast('Removed'); });
}
const cloneEntry = (e, meal) => ({ ...e, id: uid(), t: Date.now(), meal: meal || e.meal || 'snack' });

const ACT = {
  setLang(b) { if (b.dataset.v !== I18N.lang) I18N.setLang(b.dataset.v); },
  tab(b) { closeSheet(); showTab(b.dataset.t); },
  addMenu() { openSheet({ type: 'add' }); },
  openDay(b) { state.selected = b.dataset.d; showTab('today'); render(); },
  logWeightToday() { state.selected = todayKey(); render(); ACT.logWeight(); },
  theme(b) { const v = b.dataset.v; try { localStorage.setItem('platecount.theme', v); } catch (e) {} applyTheme(v); renderSettings(); },

  insights() { openSheet({ type: 'insights', d: weightInsights() }); },
  async insightsAI() {
    const s = sheet; if (!s || s.type !== 'insights') return;
    const why = aiAvailable(false); if (why) return toast(why);
    s.busy = true; drawSheet();
    const d = s.d, pf = state.settings.profile || {};
    const payload = { goal: d.aim, targetKgPerWeek: d.rate, dailyCalorieGoal: d.goal, proteinGoal: goals().p, sex: pf.sex === "male" ? "male" : "female", heightCm: parseNum(pf.height) || undefined, activity: actShort(pf.activity),
      weighIns: d.pts.map(p => ({ date: p.k, kg: p.w })), averageLoggedCalories: Math.round(d.avgK), averageLoggedProtein: Math.round(d.avgP), daysLogged: d.logged, daysInWindow: d.span };
    const prompt = `You are a supportive, evidence-based nutrition coach inside a calorie-tracking app. Here is one person's data from recent weeks: ${JSON.stringify(payload)}
Explain briefly why their weight changed the way it did and what to do next. If the trend matches their goal, praise them specifically and warmly. Be kind and concrete, never shaming, no medical diagnosis. When changes are fast, explain water-weight fluctuation. Plain language, short sentences.
Reply with only JSON: {"headline":"one encouraging sentence","why":["up to 3 short points"],"todo":["up to 3 short actionable points"]}`;
    try {
      const res = await askJSON(prompt, null, 'default');
      if (sheet !== s) return;
      s.ai = { headline: String((res && res.headline) || '').slice(0, 240), why: (Array.isArray(res && res.why) ? res.why : []).slice(0, 3).map(x => String(x).slice(0, 240)), todo: (Array.isArray(res && res.todo) ? res.todo : []).slice(0, 3).map(x => String(x).slice(0, 240)) };
    } catch (e) { if (sheet !== s) return; const t = aiErrorText(e); if (t) toast(t); }
    s.busy = false; drawSheet();
  },
  mealCam() { openCamera('meal'); },
  labelCam() { openCamera('label'); },
  snap() { snapPhoto(); },
  flipCam() { if (!cam) return; cam.facing = cam.facing === 'user' ? 'environment' : 'user'; openCamera(cam.kind); },
  closeCam() { closeCamera(); },
  profile() { openProfile(); },
  profileLater() { try { localStorage.setItem('platecount.profileAsked', '1'); } catch (e) {} closeSheet(); },
  pfSex(b) { pickChoice(b, 'sex', b.dataset.v); },
  pfAct(b) { pickChoice(b, 'activity', Number(b.dataset.v)); },
  pfRate(b) { pickChoice(b, 'rate', Number(b.dataset.v)); },
  saveProfile() {
    const pf = sheet.pf, r = calcTdee(pf);
    if (!r) return toast('Fill in your age, height and weight.');
    const profile = { sex: pf.sex === 'male' ? 'male' : 'female', age: parseNum(pf.age), height: parseNum(pf.height), weight: r1(parseNum(pf.weight)), activity: Number(pf.activity) || 1.375, rate: Number(pf.rate) || 0 };
    state.settings = { ...state.settings, goal: r.target, protein: r.protein, carbs: 0, fat: 0, profile };
    saveSettings();
    const tk = todayKey(), lw = latestWeight(); if (!lw || Math.abs(lw.w - profile.weight) >= 0.05) setDayWeight(tk, profile.weight);
    try { localStorage.setItem('platecount.profileAsked', '1'); } catch (e) {}
    closeSheet(); render(); toast(`Goal set: ${fmt(r.target)} kcal a day`);
  },
  goToday() { state.selected = todayKey(); render(); },

  help() { openSheet({ type: 'help' }); },
  connect() { openConnect(); },
  async puterLogin() {
    const s = sheet; if (!s || s.type !== 'connect') return;
    s.busy = true; s.status = ''; drawSheet();
    try {
      const p = window.puter || await loadPuter();
      if (!(await p.auth.isSignedIn())) await p.auth.signIn();
      if (sheet !== s) return;
      puterReady(s);
    } catch (e) {
      if (sheet !== s) return;
      s.busy = false; s.status = e instanceof AIError ? 'Couldn’t load Puter. Check your connection and try again.' : 'The Puter sign-in didn’t finish. Try again.'; drawSheet();
    }
  },
  pickProv(b) { const p = b.dataset.p; if (p === 'puter') return pickPuter(); sheet.sel = p; sheet.key = ai.provider === p ? ai.key : ''; sheet.model = ai.provider === p ? ai.model : ''; sheet.models = null; sheet.status = ''; drawSheet(); if (sheet.key) checkKey(); },
  orLogin() { startOpenRouterLogin().catch(() => toast('Couldn’t start the login here. Paste a key instead.')); },
  checkKey() { checkKey(); },
  useAI() {
    if (!sheet.model) return toast('Pick a model.');
    ai = { provider: sheet.sel, key: sheet.key.trim(), model: sheet.model };
    if (ai.provider === 'openrouter' && sheet.models && /:free$/.test(ai.model)) ai.fallbacks = sheet.models.filter(m => m.free && m.id !== ai.model).map(m => m.id).slice(0, 2);
    saveAIConfig();
    closeSheet(); toast('Connected to ' + PROVIDERS[ai.provider].name); maybeAskProfile();
  },
  skipConnect() { if (!aiReady()) { try { localStorage.setItem('platecount.skipConnect', '1'); } catch (e) {} } closeSheet(); maybeAskProfile(); },
  disconnect() { if (ai.provider === 'puter' && window.puter && window.puter.auth) { try { window.puter.auth.signOut(); } catch (e) {} } ai = {}; saveAIConfig(); try { localStorage.removeItem('platecount.skipConnect'); } catch (e) {} closeSheet(); toast('AI disconnected. Your key was removed from this phone.'); },
  scan() { openScanner(); },
  closeScan() { closeScanner(); },
  typeCode() { closeScanner(); openSheet({ type: 'barcodeFail', prep: null, code: '', typed: true }); },
  data() { openSheet({ type: 'data' }); },
  exportData() {
    const blob = new Blob([JSON.stringify({ app: 'plate-count', version: 1, exported: new Date().toISOString(), days: state.days, products: state.products, settings: state.settings }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'plate-count-backup-' + todayKey() + '.json';
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  },
  eraseAll() {
    if (!sheet.armed) { sheet.armed = true; drawSheet(); return; }
    state.days = {}; state.products = {}; state.settings = { ...DEFAULTS }; lsSave(); closeSheet(); render(); toast('All data erased');
  },

  close: closeSheet,
  prevDay() { state.selected = shiftKey(state.selected, -1); render(); },
  nextDay() { if (state.selected < todayKey()) { state.selected = shiftKey(state.selected, 1); render(); } },
  selDay(b) { state.selected = b.dataset.d; render(); },
  settings() {
    const s = state.settings, pf = { sex: 'female', activity: 1.375, rate: 0, ...(s.profile || {}) };
    if (!pf.weight) { const lw = latestWeight(); if (lw) pf.weight = lw.w; }
    openSheet({ type: 'settings', goal: s.goal, protein: s.protein, carbs: s.carbs, fat: s.fat, pf, tdeeOpen: !s.profile || !s.profile.age });
  },
  sex(b) {
    sheet.pf.sex = b.dataset.v;
    b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    const o = $('#tdeeOut'); if (o) o.innerHTML = tdeeText(sheet.pf);
  },
  useTdee() {
    const r = calcTdee(sheet.pf);
    if (!r) return toast('Fill in age, height and weight first.');
    Object.assign(sheet, { goal: r.target, protein: r.protein, carbs: 0, fat: 0 });
    $('#s-goal').value = r.target; $('#s-protein').value = r.protein; $('#s-carbs').value = ''; $('#s-fat').value = '';
    toast('Filled in. Tap Save to keep it.');
  },
  useSuggest(b) {
    state.settings = { ...state.settings, goal: +b.dataset.v }; saveSettings(); render(); toast('Goal updated to ' + fmt(+b.dataset.v) + ' kcal');
  },
  dismissSuggest() { try { localStorage.setItem('platecount.dismiss', weekId()); } catch (e) {} $('#wSuggest').innerHTML = ''; },
  wPoint(b) { const k = b.dataset.k, w = num(state.days[k] && state.days[k].weight); const r = $('#wRead'); if (r && w) r.textContent = `${dayLabel(k)}: ${w.toFixed(1)} kg`; },
  logWeight() { const d = state.days[state.selected]; const w = num(d && d.weight); openSheet({ type: 'weight', kg: w ? String(w) : '', had: !!w }); },
  saveWeight() {
    const kg = parseNum(sheet.kg);
    if (kg < 25 || kg > 400) return toast('Enter your weight in kg.');
    setDayWeight(state.selected, r1(kg));
    const lw = latestWeight();
    if (state.settings.profile && lw && lw.k === state.selected) { state.settings = { ...state.settings, profile: { ...state.settings.profile, weight: r1(kg) } }; saveSettings(); }
    closeSheet(); toast(`Saved ${r1(kg).toFixed(1)} kg for ${state.selected === todayKey() ? 'today' : dayLabel(state.selected)}`);
  },
  deleteWeight() { setDayWeight(state.selected, 0); closeSheet(); toast('Weight removed'); },
  quick() { openSheet({ type: 'quick', meal: state.selected === todayKey() ? mealForNow() : 'snack' }); },
  saveQuick() {
    const s = sheet, kcal = parseNum(s.kcal);
    if (!kcal) return toast('Enter the calories.');
    addWithUndo([{ id: uid(), name: (s.name || '').trim() || 'Quick add', grams: 0, kcal: Math.round(kcal), p: r1(parseNum(s.p)), c: r1(parseNum(s.c)), f: r1(parseNum(s.f)), meal: s.meal, src: 'quick', t: Date.now() }], `Added ${fmt(kcal)} kcal to ${mealLabel(s.meal)}`);
    closeSheet();
  },
  copy() { openSheet({ type: 'copy' }); },
  copyMeal(b) {
    const list = dayEntries(b.dataset.d).filter(e => (e.meal || 'snack') === b.dataset.m).map(e => cloneEntry(e));
    if (!list.length) return;
    closeSheet();
    addWithUndo(list, `Copied ${mealLabel(b.dataset.m).toLowerCase()} · ${fmt(totals(list).kcal)} kcal`);
  },
  portion(b) {
    const i = +b.dataset.i, it = sheet.items[i]; if (!it) return;
    setItemGrams(it, r1(it.orig * +b.dataset.x));
    const g = document.getElementById(`r-${i}-grams`), k = document.getElementById(`r-${i}-kcal`);
    if (g) g.value = fmtIn(it.grams); if (k) k.value = fmtIn(Math.round(it.kcal));
    refreshReview(i);
  },
  scaleAll(b) { sheet.items.forEach(it => { if (it.orig > 0) setItemGrams(it, r1(it.orig * +b.dataset.x)); }); drawSheet(); },
  otherAI(b) {
    const s = sheet, kind = b.dataset.kind;
    if (kind === 'text' && !(s.text || '').trim()) return toast('Describe what you ate first.');
    openSheet({ type: 'other', kind, text: s.text, hint: s.hint, prep: s.prep, reply: '' });
  },
  copyPrompt() {
    const p = otherPrompt(sheet), out = $('#copied');
    const fallback = () => {
      const box = $('#reqBox'); if (box) box.open = true;
      const pre = $('#reqText'); if (pre) { const r = document.createRange(); r.selectNodeContents(pre); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); }
      if (out) out.textContent = 'Copying is blocked here. The request is selected below: tap Copy.';
    };
    try {
      if (!navigator.clipboard) return fallback();
      navigator.clipboard.writeText(p).then(() => { if (out) out.textContent = 'Copied. Now paste it in your AI app.'; }, fallback);
    } catch (e) { fallback(); }
  },
  readReply() {
    const obj = parseLoose(sheet.reply), items = normItems(obj && obj.items);
    if (!items.length) return toast('Couldn’t find the food list in that answer. Paste the whole reply, including the code block.');
    openSheet({ type: 'review', items, note: (obj.note ? String(obj.note).slice(0, 200) + ' ' : '') + '(Estimated by your AI.)', meal: state.selected === todayKey() ? mealForNow() : 'snack', src: 'other' });
  },
  saveSettings() {
    const g = Math.round(parseNum(sheet.goal));
    if (g < 500 || g > 10000) return toast('Enter a calorie goal between 500 and 10,000.');
    const pf = sheet.pf || {};
    state.settings = { ...state.settings, goal: g, protein: Math.round(parseNum(sheet.protein)), carbs: Math.round(parseNum(sheet.carbs)), fat: Math.round(parseNum(sheet.fat)),
      profile: { sex: pf.sex === 'male' ? 'male' : 'female', age: parseNum(pf.age), height: parseNum(pf.height), weight: parseNum(pf.weight), activity: Number(pf.activity) || 1.375, rate: Number(pf.rate) || 0 } };
    saveSettings(); closeSheet(); render(); toast('Goal saved');
  },
  describe() { openSheet({ type: 'describe', text: '' }); },
  async estimate() {
    const text = (sheet.text || '').trim();
    if (!text) return toast('Describe what you ate first.');
    const tok = loading('Estimating', 'A few seconds…');
    try {
      const res = await askJSON(TEXT_PROMPT(text), null, 'default');
      if (tok !== aiTok) return;
      const items = normItems(res && res.items);
      if (!items.length) return showMsg('No food found', (res && res.note) || 'Try naming the foods, like “bowl of pasta with pesto”.');
      openSheet({ type: 'review', items, note: res.note ? String(res.note).slice(0, 240) : '', meal: mealForNow(), src: 'text' });
    } catch (e) { if (tok === aiTok) aiFail(e); }
  },
  async analyzeMeal() {
    const s = sheet; const hint = (s.hint || '').trim().slice(0, 300);
    const tok = loading('Looking at your plate', 'Usually 10–40 seconds.');
    try {
      const res = await askJSON(PLATE_PROMPT(hint), s.prep.blob, 'default');
      if (tok !== aiTok) return;
      const items = normItems(res && res.items);
      if (!items.length) return showMsg('No food found', (res && res.note) || 'The AI couldn’t spot food in that photo. Try again with the whole plate in view.');
      openSheet({ type: 'review', items, note: res.note ? String(res.note).slice(0, 240) : '', meal: mealForNow(), src: 'photo' });
    } catch (e) { if (tok === aiTok) aiFail(e); }
  },
  recent(b) {
    const e = state.recent[+b.dataset.i]; if (!e) return;
    addWithUndo([cloneEntry(e, state.selected === todayKey() ? mealForNow() : e.meal)], `Added ${e.name} · ${fmt(e.kcal)} kcal`);
  },
  edit(b) {
    const e = dayEntries(state.selected).find(x => x.id === b.dataset.id); if (!e) return;
    openSheet({ type: 'review', items: [mkItem(e)], note: '', meal: e.meal || 'snack', src: e.src, editId: e.id });
  },
  meal(b) { sheet.meal = b.dataset.m; drawSheet(); },
  rmItem(b) { sheet.items.splice(+b.dataset.i, 1); drawSheet(); },
  addBlank() { sheet.items.push(mkItem({ name: '', grams: 100 })); drawSheet(); const el = document.getElementById(`r-${sheet.items.length - 1}-name`); if (el) el.focus(); },
  saveReview() {
    const s = sheet;
    const items = s.items.filter(it => it.name.trim() || it.kcal > 0);
    if (!items.length) return toast('Add at least one food.');
    const mk = (it, extra) => ({ id: uid(), name: it.name.trim() || 'Food', grams: r1(it.grams), kcal: Math.round(it.kcal), p: r1(it.p), c: r1(it.c), f: r1(it.f), meal: s.meal, src: s.src || 'text', t: Date.now(), ...extra });
    const k = state.selected;
    if (s.editId) {
      const old = dayEntries(k).find(x => x.id === s.editId);
      setDayEntries(k, dayEntries(k).map(x => x.id === s.editId ? mk(items[0], { id: x.id, t: old ? old.t : Date.now() }) : x));
      closeSheet(); toast('Saved');
    } else {
      const n = totals(items).kcal;
      closeSheet();
      addWithUndo(items.map(it => mk(it)), `Added ${fmt(n)} kcal to ${mealLabel(s.meal)}`);
    }
  },
  deleteEntry() {
    if (!sheet.armed) { sheet.armed = true; drawSheet(); return; }
    const k = state.selected; const id = sheet.editId;
    setDayEntries(k, dayEntries(k).filter(x => x.id !== id));
    closeSheet(); toast('Deleted');
  },
  setGrams(b) { sheet.grams = +b.dataset.g; const el = $('#p-grams'); if (el) el.value = sheet.grams; updateProductCalc(); },
  saveProduct() {
    const s = sheet, p = s.product, c = productCalc(s);
    if (!p.name.trim()) return toast('Give the product a name.');
    if (!p.per100.kcal) return toast('Enter the energy per 100 ' + p.unit + '.');
    if (!s.grams) return toast('Enter how much you had.');
    if (s.code) { state.products = { ...state.products, [s.code]: { name: p.name.trim(), brand: p.brand || '', unit: p.unit, per100: p.per100, serving: p.serving || null, source: p.source || '', updated: Date.now() } }; saveProduct(s.code); }
    closeSheet();
    addWithUndo([{ id: uid(), name: p.name.trim(), grams: r1(s.grams), kcal: Math.round(c.kcal), p: r1(c.p), c: r1(c.c), f: r1(c.f), meal: s.meal, src: 'barcode', t: Date.now(), code: s.code || '' }], `Added ${fmt(c.kcal)} kcal to ${mealLabel(s.meal)}`);
  },
  manualProduct() { openProduct({ name: '', brand: '', unit: 'g', per100: { kcal: 0, p: 0, c: 0, f: 0 }, serving: null }, sheet.code); },
  lookupTyped() {
    const code = String(sheet.code || '').replace(/\D/g, '');
    if (code.length < 6) return toast('Type the full number under the barcode.');
    lookupCode(code);
  },
  async claudeReadCode() {
    const prep = sheet.prep;
    const tok = loading('Reading barcode', 'Asking the AI to read the digits…');
    try {
      const res = await askJSON(CODE_PROMPT, prep.blob, 'quick');
      if (tok !== aiTok) return;
      const code = String((res && res.barcode) || '').replace(/\D/g, '');
      if (code.length >= 6) lookupCode(code); else openSheet({ type: 'barcodeFail', prep, code: '' });
    } catch (e) { if (tok === aiTok) aiFail(e); }
  }
};

function updateProductCalc() {
  const c = productCalc(sheet);
  const el = $('#pCalc'); if (el) el.innerHTML = `<strong>${fmt(c.kcal)}</strong>kcal · P ${fmt(c.p)} · C ${fmt(c.c)} · F ${fmt(c.f)} g`;
  const b = $('#saveProduct'); if (b) b.textContent = `Add ${fmt(c.kcal)} kcal`;
}

/* ---------- events ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const fn = ACT[b.dataset.act]; if (fn) { e.preventDefault(); fn(b, e); }
});
document.addEventListener('change', e => {
  const el = e.target;
  if (el.matches && el.matches('input[type=file][data-file]')) {
    if (!$('#cam').hidden) closeCamera();
    const f = el.files && el.files[0]; const kind = el.dataset.file;
    onFile(kind, f).catch(err => { console.error(err); showMsg('That didn’t work', 'Couldn’t open that photo. Try another one.'); });
    el.value = '';
  }
});
$('#sheetBody').addEventListener('input', e => {
  const el = e.target, f = el.dataset.f; if (!sheet || !f) return;
  if (sheet.type === 'review') {
    const i = +el.dataset.i, it = sheet.items[i]; if (!it) return;
    if (f === 'name') { it.name = el.value; }
    else if (f === 'grams') {
      setItemGrams(it, parseNum(el.value));
      const k = document.getElementById(`r-${i}-kcal`); if (k) k.value = fmtIn(Math.round(it.kcal));
    } else if (f === 'kcal') {
      it.kcal = parseNum(el.value);
      if (it.grams > 0) { it.base = it.base || { p: it.p / it.grams, c: it.c / it.grams, f: it.f / it.grams }; it.base.kcal = it.kcal / it.grams; }
    }
    if (f !== 'name') refreshReview(i);
  } else if (sheet.type === 'product') {
    if (f === 'name') sheet.product.name = el.value;
    else if (f === 'grams') sheet.grams = parseNum(el.value);
    else sheet.product.per100[f] = parseNum(el.value);
    updateProductCalc();
  } else if ((sheet.type === 'settings' || sheet.type === 'profile') && f.startsWith('pf-')) {
    sheet.pf[f.slice(3)] = el.value;
    const o = $('#tdeeOut'); if (o) o.innerHTML = tdeeText(sheet.pf);
    const po = $('#pfOut'); if (po) po.innerHTML = profileOut(sheet.pf);
  } else {
    sheet[f] = el.value;
  }
});
$('#sheetBody').addEventListener('keydown', e => {
  if (e.key === 'Enter' && sheet && sheet.type === 'barcodeFail' && e.target.id === 'bf-code') { e.preventDefault(); ACT.lookupTyped(); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('#cam').hidden) closeCamera(); else if (!$('#scanner').hidden) closeScanner(); else if (sheet) closeSheet(); } });

// Sheet follows the finger 1:1 from the grabber or when scrolled to the top; on release,
// project the flick's momentum and either settle back or dismiss downward.
(() => {
  const el = $('#sheetWrap .sheet');
  let start = null, hist = [];
  const project = v => (v / 1000) * 0.998 / (1 - 0.998);
  el.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const fromGrab = e.target.closest('.grab');
    if (!fromGrab && (el.scrollTop > 0 || e.target.closest('input,textarea,select,button,label,a,summary'))) return;
    start = { y: e.clientY, id: e.pointerId, active: false, grab: !!fromGrab }; hist = [{ y: e.clientY, t: e.timeStamp }];
  });
  el.addEventListener('pointermove', e => {
    if (!start || e.pointerId !== start.id) return;
    const dy = e.clientY - start.y;
    if (!start.active) {
      if (dy > 8 || (start.grab && Math.abs(dy) > 4)) { start.active = true; el.classList.add('dragging'); try { el.setPointerCapture(e.pointerId); } catch (_) {} }
      else if (dy < -8) { start = null; return; }
      else return;
    }
    hist.push({ y: e.clientY, t: e.timeStamp }); if (hist.length > 6) hist.shift();
    const off = dy >= 0 ? dy : -(Math.abs(dy) * 0.55 * 60) / (60 + 0.55 * Math.abs(dy));
    el.style.transform = `translateY(${off}px)`;
    e.preventDefault();
  }, { passive: false });
  const end = e => {
    if (!start || e.pointerId !== start.id) return;
    const was = start.active; start = null; el.classList.remove('dragging');
    if (!was) return;
    const a = hist[0], b = hist[hist.length - 1], dt = Math.max(1, b.t - a.t);
    const v = (b.y - a.y) / dt * 1000;
    const cur = parseFloat((el.style.transform.match(/-?[\d.]+/) || [0])[0]) || 0;
    if (cur + project(v) > el.offsetHeight * 0.35) { el.style.transform = ''; closeSheet(); }
    else el.style.transform = '';
  };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
})();
const topBar = document.querySelector('.top');
const onScroll = () => topBar.classList.toggle('scrolled', window.scrollY > 4);
window.addEventListener('scroll', onScroll, { passive: true }); onScroll();

let toastT = 0, toastUndo = null;
function toast(msg, undo) {
  $('#toastMsg').textContent = msg; toastUndo = undo || null; $('#toastUndo').hidden = !undo;
  const t = $('#toast'); t.hidden = false; clearTimeout(toastT);
  toastT = setTimeout(() => { t.hidden = true; toastUndo = null; }, undo ? 5000 : 2600);
}
$('#toastUndo').addEventListener('click', () => { const f = toastUndo; toastUndo = null; $('#toast').hidden = true; if (f) f(); });

// keep "today" correct if the page stays open past midnight
let lastToday = todayKey();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  const t = todayKey(); if (t !== lastToday) { if (state.selected === lastToday) state.selected = t; lastToday = t; render(); }
});


function pickChoice(b, key, v) {
  sheet.pf[key] = v;
  b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  const po = $('#pfOut'); if (po) po.innerHTML = profileOut(sheet.pf);
}
(() => {
  const pick = $('#datePick');
  pick.addEventListener('click', () => { try { pick.showPicker && pick.showPicker(); } catch (e) {} });
  pick.addEventListener('change', () => {
    const v = pick.value; if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
    state.selected = v > todayKey() ? todayKey() : v; render();
  });
  // swipe the summary card left/right to move between days
  const card = document.querySelector('.summary'); let sx = null, sy = 0, live = false;
  card.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') return; sx = e.clientX; sy = e.clientY; live = false; });
  card.addEventListener('pointermove', e => {
    if (sx === null) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (!live) { if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.3) { live = true; card.classList.add('swiping'); } else if (Math.abs(dy) > 10) { sx = null; return; } else return; }
    const atEnd = dx < 0 && state.selected >= todayKey();
    const off = atEnd ? -(Math.abs(dx) * 0.55 * 80) / (80 + 0.55 * Math.abs(dx)) : dx;
    card.style.transform = `translateX(${off}px)`;
  });
  const end = e => {
    if (sx === null) return;
    const dx = e.clientX - sx; sx = null; card.classList.remove('swiping'); card.style.transform = '';
    if (!live) return;
    if (dx > 70) ACT.prevDay(); else if (dx < -70 && state.selected < todayKey()) ACT.nextDay();
  };
  card.addEventListener('pointerup', end); card.addEventListener('pointercancel', end);
})();

document.addEventListener('touchstart', () => {}, { passive: true });

applyTheme(themePref());
$('#histSearch').addEventListener('input', e => { state.histQ = e.target.value; renderHistory(); });

if (state.settings && 'name' in state.settings) { const { name, ...rest } = state.settings; state.settings = rest; saveSettings(); }

render();
renderAI();
initStore();
(async () => {
  const handled = await finishOpenRouterLogin();
  let skipped = false; try { skipped = localStorage.getItem('platecount.skipConnect') === '1'; } catch (e) {}
  if (!handled && !aiReady() && !skipped) openConnect();
  else if (!handled) maybeAskProfile(500);
})();
/* ---------- updates: pick up new versions without the user doing anything ---------- */
const APP_VERSION = '16';
$('#appVer').textContent = 'Version ' + APP_VERSION;
if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || sheet) return;
    try { if (sessionStorage.getItem('platecount.swReload')) return; sessionStorage.setItem('platecount.swReload', '1'); } catch (e) {}
    location.reload();
  });
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => {}));
}
async function checkForUpdate() {
  try {
    const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
    const v = (await r.json()).version;
    if (v && v !== APP_VERSION && !sheet) {
      let tried = null; try { tried = sessionStorage.getItem('platecount.updatedTo'); } catch (e) {}
      if (tried === v) return;
      try { sessionStorage.setItem('platecount.updatedTo', v); } catch (e) {}
      const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
      if (reg) await reg.update().catch(() => {});
      location.reload();
    }
  } catch (e) {}
}
checkForUpdate();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkForUpdate(); });
})();

'use strict';
// 表示言語(15 言語)。文言は lang/<言語>.js にあり、ここでは選び方と差し込みだけを行う。
// 端末の言語で自動選択し、タイトル画面の言語メニューで切り替えられる(選んだ言語は保存する)
window.I18N = (() => {
  const dict = window.I18N_LANGS || {};
  // メニューに出す順番と、その言語での名前
  const LANGS = [
    ['ja', '日本語'], ['en', 'English'], ['es', 'Español'], ['pt', 'Português (Brasil)'],
    ['de', 'Deutsch'], ['fr', 'Français'], ['it', 'Italiano'], ['ko', '한국어'],
    ['zh-TW', '繁體中文'], ['id', 'Bahasa Indonesia'], ['ru', 'Русский'], ['vi', 'Tiếng Việt'],
    ['tr', 'Türkçe'], ['th', 'ไทย'], ['ar', 'العربية'],
  ].filter(([code]) => dict[code]);
  const RTL = ['ar'];

  // 端末の言語(ja-JP, pt-BR, zh-Hant-TW, in など)を、用意している言語に当てはめる
  function match(tag) {
    if (!tag) return null;
    const t = String(tag).toLowerCase().replace('_', '-');
    if (dict[tag]) return tag;
    if (t.startsWith('zh')) return 'zh-TW';
    const base = t.split('-')[0];
    if (base === 'in') return 'id';
    return LANGS.some(([c]) => c === base) ? base : null;
  }

  const STORE_KEY = 'centerfly.lang';
  let saved = null;
  try { saved = localStorage.getItem(STORE_KEY); } catch (e) { /* 保存不可 */ }
  let lang = null;
  // web-only:start
  // Web 版だけ: URL の ?lang=fr で言語を選べる
  try { lang = match(new URLSearchParams(location.search).get('lang')); } catch (e) { /* なし */ }
  // web-only:end
  if (!lang && dict[saved]) lang = saved;
  if (!lang) for (const l of (navigator.languages || [navigator.language])) { lang = match(l); if (lang) break; }
  if (!lang) lang = 'en';
  const listeners = [];

  // t('hud.pitch', { n: 3, t: 100 }) → '第 3 球 / 100'
  function t(key, vars) {
    let s = dict[lang][key];
    if (s === undefined) s = dict.en[key];
    if (s === undefined) return key;
    return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : m)) : s;
  }

  // data-i18n(文字)/ data-i18n-href(リンク先)の付いた要素を書き換える
  function apply() {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = RTL.includes(lang) ? 'rtl' : 'ltr';
    document.title = t('doc.title');
    document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll('[data-i18n-href]').forEach((el) => { el.href = t(el.dataset.i18nHref); });
    const sel = document.getElementById('langSelect');
    if (sel) {
      if (!sel.options.length) {
        for (const [code, name] of LANGS) {
          const o = document.createElement('option');
          o.value = code; o.textContent = name;
          if (RTL.includes(code)) o.dir = 'rtl';
          sel.appendChild(o);
        }
      }
      sel.value = lang;
    }
  }

  function setLang(l) {
    if (!dict[l] || l === lang) return;
    lang = l;
    try { localStorage.setItem(STORE_KEY, l); } catch (e) { /* 保存不可 */ }
    apply();
    listeners.forEach((f) => f(l));
  }

  return {
    t, apply, setLang,
    get lang() { return lang; },
    get dir() { return RTL.includes(lang) ? 'rtl' : 'ltr'; },
    onChange(f) { listeners.push(f); },
  };
})();

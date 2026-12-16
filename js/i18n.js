/* Интерфейс конструктора на двух языках: RU/EN.
   Язык интерфейса — не язык игры. Сцены, карта, параметры и медиа остаются как есть:
   это содержимое проекта, его переводит автор в языковых полях. Здесь — только подписи
   самого конструктора: вкладки, кнопки, поля, подсказки, сообщения.

   Строки в коде остаются на русском (это исходник и он же русский вариант), а английский
   берётся из словаря js/i18n_dict.js по точному совпадению текста. Для склеенных подписей
   («· файлов: » + число) работает второй проход по кускам: ищем самое длинное совпадение
   с началом слова, поэтому «файлов: 3» тоже переводится.

   Что не трогаем: тексты проекта (карта, предпросмотр сцены помечены data-no-i18n),
   поля ввода, содержимое select с названиями сцен, параметров и файлов (там только
   точное совпадение). */
(function () {
  const SG = (window.SG = window.SG || {});
  const I = {};
  I.KEY = 'sgb:ui-lang';
  I.lang = 'ru';
  I.langs = ['ru', 'en'];

  function norm(s) {
    return String(s).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  }
  I.norm = norm;

  /* ключ-кусок: без ведущих знаков препинания и хвостовых пробелов */
  function fragKey(k) {
    const s = k.replace(/^[^А-Яа-яЁёA-Za-z0-9]+/, '').replace(/\s+$/, '');
    if (s.length < 3 || s.length > 180) return null;
    return s;
  }
  function firstWord(s) {
    const m = /[А-Яа-яЁё][А-Яа-яЁё-]*/.exec(s);
    return m ? m[0].toLowerCase() : '';
  }

  let exact = new Map();     /* нормализованный текст -> перевод */
  let byWord = new Map();    /* первое слово -> куски, длинные раньше */
  let built = false;

  function build() {
    if (built) return;
    built = true;
    const d = SG.i18nDict || {};
    Object.keys(d).forEach(function (k) {
      const nk = norm(k);
      if (!nk) return;
      exact.set(nk, d[k]);
      const frag = fragKey(nk);
      if (!frag) return;
      const w = firstWord(frag);
      if (!w) return;
      const arr = byWord.get(w) || [];
      arr.push({ k: frag.toLowerCase(), len: frag.length, en: d[k] });
      byWord.set(w, arr);
    });
    byWord.forEach(function (arr) { arr.sort(function (a, b) { return b.len - a.len; }); });
  }
  I.build = build;

  const isRu = (ch) => /[А-Яа-яЁё]/.test(ch);
  const cache = new Map();

  /* кусочный проход: переводим, пока в строке есть русский текст */
  function fragScan(text) {
    const lower = text.toLowerCase();
    let out = '';
    let i = 0;
    let changed = false;
    while (i < text.length) {
      const ch = text[i];
      if (!isRu(ch)) { out += ch; i++; continue; }
      const prev = i > 0 ? text[i - 1] : '';
      if (prev && isRu(prev)) { out += ch; i++; continue; }
      const wm = /^[А-Яа-яЁё][А-Яа-яЁё-]*/.exec(text.slice(i));
      const word = wm ? wm[0] : ch;
      const list = byWord.get(word.toLowerCase());
      let done = false;
      if (list) {
        for (let n = 0; n < list.length; n++) {
          const it = list[n];
          if (lower.slice(i, i + it.len) !== it.k) continue;
          const after = text[i + it.len] || '';
          if (after && isRu(after)) continue;
          out += it.en;
          i += it.len;
          done = true;
          changed = true;
          break;
        }
      }
      if (!done) { out += word; i += word.length; }
    }
    return changed ? out : text;
  }

  /* перевод одной строки; allowFrag — можно ли переводить кусками */
  I.text = function (text, allowFrag) {
    if (!text || I.lang !== 'en') return text;
    build();
    const key = (allowFrag === false ? 'e|' : 'f|') + text;
    const cached = cache.get(key);
    if (cached !== undefined) return cached;
    const n = norm(text);
    if (!n) { cache.set(key, text); return text; }
    let res = exact.get(n);
    if (res === undefined) {
      res = allowFrag === false ? text : fragScan(text);
    } else {
      /* сохраняем окружающие пробелы и переводы строк из разметки */
      const lead = /^\s*/.exec(text)[0];
      const tail = /\s*$/.exec(text)[0];
      if (lead || tail) res = lead + res + tail;
    }
    cache.set(key, res);
    return res;
  };
  I.t = function (s) { return I.text(s); };

  const ATTRS = ['title', 'placeholder', 'aria-label', 'alt'];
  const SKIP_TAGS = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, NOSCRIPT: 1, CODE: 1, PRE: 1 };

  function skipNode(el) {
    let n = el;
    while (n && n.nodeType === 1) {
      if (SKIP_TAGS[n.tagName]) return true;
      if (n.hasAttribute && n.hasAttribute('data-no-i18n')) return true;
      n = n.parentElement;
    }
    return false;
  }

  /* Исходные русские подписи запоминаем по узлам: без этого статические подписи в index.html
     остались бы английскими после возврата на русский. */
  const origText = new WeakMap();
  const origAttr = new WeakMap();

  I.restore = function (root) {
    const host = root || document.body;
    if (!host) return 0;
    let n = 0;
    const doc = host.ownerDocument || host;
    const walker = doc.createTreeWalker(host, 4 /* SHOW_TEXT */, null);
    let t;
    while ((t = walker.nextNode())) {
      const was = origText.get(t);
      if (was !== undefined && t.nodeValue !== was) { t.nodeValue = was; n++; }
    }
    const els = host.querySelectorAll ? host.querySelectorAll('[title],[placeholder],[aria-label],[alt]') : [];
    for (let i = 0; i < els.length; i++) {
      const saved = origAttr.get(els[i]);
      if (!saved) continue;
      Object.keys(saved).forEach(function (a) { els[i].setAttribute(a, saved[a]); n++; });
    }
    return n;
  };

  I.apply = function (root) {
    if (I.lang !== 'en') return 0;
    build();
    const host = root || document.body;
    if (!host) return 0;
    let n = 0;

    /* подписи в атрибутах: подсказки кнопок и полей */
    const els = host.querySelectorAll ? host.querySelectorAll('[title],[placeholder],[aria-label],[alt]') : [];
    for (let i = 0; i < els.length; i++) {
      const el = els[i];
      if (skipNode(el)) continue;
      for (let a = 0; a < ATTRS.length; a++) {
        const v = el.getAttribute(ATTRS[a]);
        if (!v || !isRu(v[0])) continue;
        const tr = I.text(v);
        if (tr !== v) {
          const saved = origAttr.get(el) || {};
          if (saved[ATTRS[a]] === undefined) saved[ATTRS[a]] = v;
          origAttr.set(el, saved);
          el.setAttribute(ATTRS[a], tr);
          n++;
        }
      }
    }

    /* текстовые узлы */
    const doc = host.ownerDocument || host;
    const walker = doc.createTreeWalker(host, 4 /* SHOW_TEXT */, null);
    const nodes = [];
    let t;
    while ((t = walker.nextNode())) nodes.push(t);
    nodes.forEach(function (node) {
      const par = node.parentElement;
      if (!par) return;
      const txt = node.nodeValue;
      if (!txt || !isRu(txt[0]) && !/[А-Яа-яЁё]/.test(txt)) return;
      if (skipNode(par)) return;
      const inOption = par.tagName === 'OPTION';
      const tr = I.text(txt, !inOption);
      if (tr !== txt) { if (!origText.has(node)) origText.set(node, txt); node.nodeValue = tr; n++; }
    });
    return n;
  };

  I.attr = function (el, name) {
    if (!el) return '';
    const v = el.getAttribute(name) || '';
    const tr = I.text(v);
    if (tr !== v) el.setAttribute(name, tr);
    return tr;
  };

  function syncButtons() {
    const box = document.getElementById('uiLang');
    if (!box) return;
    Array.prototype.forEach.call(box.querySelectorAll('button'), function (b) {
      b.classList.toggle('active', b.getAttribute('data-lang') === I.lang);
    });
  }

  I.load = function () {
    try {
      const v = localStorage.getItem(I.KEY);
      if (I.langs.indexOf(v) >= 0) I.lang = v;
    } catch (e) { }
    return I.lang;
  };
  I.setLang = function (code, opts) {
    if (I.langs.indexOf(code) < 0) return I.lang;
    I.lang = code;
    cache.clear();
    try { localStorage.setItem(I.KEY, code); } catch (e) { }
    document.documentElement.setAttribute('lang', code);
    syncButtons();
    if (!(opts && opts.silent)) {
      /* на русский возвращаем сохранённые подписи, на английский — переводим заново */
      if (code === 'ru') I.restore(document.body);
      if (SG.app && SG.app.rerenderAll) SG.app.rerenderAll();
      if (code === 'en') I.apply(document.body);
    }
    return I.lang;
  };

  let scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    const run = function () { scheduled = false; I.apply(document.body); };
    if (window.requestAnimationFrame) window.requestAnimationFrame(run); else setTimeout(run, 16);
  }

  /* новые узлы (после любой перерисовки) переводим сами */
  I.watch = function () {
    if (!window.MutationObserver || I._obs) return;
    I._obs = new MutationObserver(function () { if (I.lang === 'en') schedule(); });
    I._obs.observe(document.body, { childList: true, subtree: true, characterData: true });
  };

  I.init = function () {
    I.load();
    document.documentElement.setAttribute('lang', I.lang);
    const box = document.getElementById('uiLang');
    if (box) {
      box.addEventListener('click', function (e) {
        const b = e.target.closest ? e.target.closest('button[data-lang]') : null;
        if (!b) return;
        I.setLang(b.getAttribute('data-lang'));
      });
    }
    syncButtons();
    I.apply(document.body);
    I.watch();
  };

  SG.i18n = I;
})();

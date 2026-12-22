/* StoryGame Builder — перевод проекта через модель.
   Собирает тексты, у которых нет перевода на выбранные языки, и переводит их
   с основного языка проекта. Источник всегда основной язык — так повторный
   запуск не переводит перевод и не «плывёт» от прогона к прогону. */
(function () {
  const SG = window.SG, U = SG.util, M = SG.model;
  const T = {};

  T.KINDS = {
    scene: 'текст сцены',
    button: 'текст кнопки',
    menu: 'строка меню',
    label: 'подпись интерфейса',
    itemName: 'название элемента',
    itemDesc: 'описание элемента',
    paramName: 'название параметра',
    message: 'сообщение из действия',
    team: 'чем занимался (титры)'
  };

  function mk(kind, label, node, field) {
    return {
      kind: kind,
      label: label,
      node: node,
      field: field,
      src: function (p) { return M.localized(node, field, p, M.defaultLang(p)); },
      has: function (code) { return !!M.localizedExact(node, field, code).trim(); },
      set: function (code, text) { M.setLocalized(node, field, code, text); }
    };
  }

  /* Все места, где текст хранится по языкам */
  T.targets = function (p) {
    const out = [];
    const def = M.defaultLang(p);
    (p.scenes || []).forEach(function (s) {
      const sName = s.title || s.id;
      out.push(mk('scene', 'Сцена «' + sName + '»', s, 'texts'));
      (s.buttons || []).forEach(function (b) {
        const bName = M.buttonText(p, b, def) || b.id;
        out.push(mk('button', 'Кнопка «' + bName + '» в сцене «' + sName + '»', b, 'texts'));
        /* сообщения, которые выводят действия кнопки */
        (b.actions || []).forEach(function (a) {
          if (a && a.t === 'msg') {
            out.push(mk('message', 'Сообщение в кнопке «' + bName + '» сцены «' + sName + '»', a, 'texts'));
          }
          if (a && a.t === 'text') {
            out.push(mk('message', 'Большой текст в кнопке «' + bName + '» сцены «' + sName + '»', a, 'texts'));
          }
        });
      });
      /* сообщения при входе в сцену */
      ((s.entry && s.entry.actions) || []).forEach(function (a) {
        if (a && a.t === 'msg') {
          out.push(mk('message', 'Сообщение при входе в сцену «' + sName + '»', a, 'texts'));
        }
        if (a && a.t === 'text') {
          out.push(mk('message', 'Большой текст при входе в сцену «' + sName + '»', a, 'texts'));
        }
      });
    });
    out.push(mk('menu', 'Подзаголовок в меню', p.menu, 'subtitle'));
    out.push(mk('menu', 'Подпись автора в меню', p.menu, 'credits'));
    Object.keys(p.menu.labels || {}).forEach(function (key) {
      if (!Object.keys(p.menu.labels[key] || {}).length) return;
      out.push(mk('label', 'Надпись «' + (M.LABEL_DEFAULTS[key] || key) + '»', p.menu.labels, key));
    });
    /* титры: переводится только «чем занимался», никнейм остаётся как есть */
    (p.menu.team || []).forEach(function (e) {
      if (!e) return;
      out.push(mk('team', 'Чем занимался: ' + (String(e.nick || '').trim() || 'без никнейма'), e, 'role'));
    });
    (p.params || []).forEach(function (pm) {
      const pn = M.paramName(p, pm, def);
      out.push(mk('paramName', 'Название параметра «' + pn + '»', pm, 'names'));
    });
    (p.items || []).forEach(function (it) {
      const nm = M.itemName(p, it, def);
      const what = M.categoryLabel(it.category).toLowerCase();
      out.push(mk('itemName', 'Название ' + what + ' «' + nm + '»', it, 'names'));
      out.push(mk('itemDesc', 'Описание ' + what + ' «' + nm + '»', it, 'descriptions'));
    });
    return out;
  };

  /* Незакрытые переводы по языкам: { en: [target…], de: [...] } */
  T.missing = function (p, targets) {
    const def = M.defaultLang(p);
    const map = {};
    (targets || T.targets(p)).forEach(function (t) {
      if (!t.src(p).trim()) return;
      M.langCodes(p).forEach(function (code) {
        if (code === def || t.has(code)) return;
        (map[code] = map[code] || []).push(t);
      });
    });
    return map;
  };

  T.count = function (p) {
    const m = T.missing(p);
    return Object.keys(m).reduce(function (n, code) { return n + m[code].length; }, 0);
  };

  T.summary = function (p) {
    const m = T.missing(p);
    return Object.keys(m).map(function (code) {
      return { code: code, name: M.langName(p, code), count: m[code].length };
    });
  };

  /* Пачки: не больше 30 строк и ~3500 символов за один запрос к модели */
  function packTargets(p, list) {
    const out = [];
    let buf = [], len = 0;
    list.forEach(function (t) {
      const size = t.src(p).length + 8;
      if (buf.length && (buf.length >= 30 || len + size > 3500)) {
        out.push(buf); buf = []; len = 0;
      }
      buf.push(t); len += size;
    });
    if (buf.length) out.push(buf);
    return out;
  }

  /* Перевод набора целей. opts: { targets, onProgress(done, total, langName), model } */
  T.run = async function (p, opts) {
    opts = opts || {};
    if (!SG.ai.hasKey()) throw new Error('Сначала вставьте ключ API во вкладке «ИИ» → «Подключение».');
    const def = M.defaultLang(p);
    const fromName = M.langName(p, def);
    const plan = [];

    if (opts.targets) {
      const list = opts.targets.filter(function (t) { return t.src(p).trim(); });
      M.langCodes(p).forEach(function (code) {
        if (code === def) return;
        const sub = list.filter(function (t) { return !t.has(code); });
        if (sub.length) plan.push({ code: code, list: sub });
      });
    } else {
      const missing = T.missing(p);
      Object.keys(missing).forEach(function (code) { plan.push({ code: code, list: missing[code] }); });
    }

    const total = plan.reduce(function (n, step) { return n + step.list.length; }, 0);
    if (!total) return { translated: 0, total: 0, langs: [] };

    let done = 0;
    const touched = [];
    for (const step of plan) {
      const toName = M.langName(p, step.code);
      for (const batch of packTargets(p, step.list)) {
        if (opts.onProgress) opts.onProgress(done, total, toName);
        const texts = batch.map(function (t) { return t.src(p); });
        const res = await SG.ai.translateLines(texts, fromName, toName, { model: opts.model });
        SG.store.edit(function () {
          batch.forEach(function (t, i) { t.set(step.code, res[i]); });
        }, 'ai-translate-' + step.code);
        done += batch.length;
        if (touched.indexOf(step.code) < 0) touched.push(step.code);
      }
    }
    if (opts.onProgress) opts.onProgress(done, total, null);
    return { translated: done, total: total, langs: touched };
  };

  /* --- точки вызова из интерфейса --- */
  T.runAll = function (p, opts) { return T.run(p, opts); };

  T.runScene = function (p, scene) {
    const list = [mk('scene', 'Сцена', scene, 'texts')];
    (scene.buttons || []).forEach(function (b) { list.push(mk('button', 'Кнопка', b, 'texts')); });
    return T.run(p, { targets: list }).then(function (r) { return r.translated; });
  };

  T.runMenu = function (p) {
    const list = [mk('menu', 'Подзаголовок', p.menu, 'subtitle'), mk('menu', 'Подпись автора', p.menu, 'credits')];
    Object.keys(p.menu.labels || {}).forEach(function (key) {
      if (!Object.keys(p.menu.labels[key] || {}).length) return;
      list.push(mk('label', key, p.menu.labels, key));
    });
    (p.menu.team || []).forEach(function (e) { list.push(mk('team', 'Чем занимался', e, 'role')); });
    return T.run(p, { targets: list }).then(function (r) { return r.translated; });
  };

  T.runItems = function (p, items) {
    const list = [];
    (items || p.items || []).forEach(function (it) {
      list.push(mk('itemName', 'Название', it, 'names'));
      list.push(mk('itemDesc', 'Описание', it, 'descriptions'));
    });
    return T.run(p, { targets: list }).then(function (r) { return r.translated; });
  };

  SG.translate = T;
})();

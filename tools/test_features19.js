/* Возможности 1.5.7: титры «Над игрой работали» — неснимаемый раздел меню игры:
   никнейм, ссылка на мастерскую (не обязательно) и переводимое «чем занимался».
   node tools/test_features19.js */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  ✔ ' + l); } else { fail++; console.log('  ✘ ' + l); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms || 60));

/* ---------------- A. логика: модель, перевод, проверка ---------------- */
const ctx = {
  console, btoa: (s) => Buffer.from(s, 'binary').toString('base64'), atob: (s) => Buffer.from(s, 'base64').toString('binary'),
  crypto: globalThis.crypto, TextEncoder, TextDecoder, Blob, Response,
  CompressionStream: globalThis.CompressionStream, DecompressionStream: globalThis.DecompressionStream,
  setTimeout, clearTimeout
};
ctx.window = ctx;
vm.createContext(ctx);
['util', 'version', 'richtext', 'model', 'cond', 'actions', 'runtime', 'validate', 'container', 'translate'].forEach(function (f) {
  vm.runInContext(fs.readFileSync(path.join(root, 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
});
const SG = ctx.SG, M = SG.model;

console.log('\n[1] Модель: раздел титров');
ok(Array.isArray(M.defaultMenu().team) && M.defaultMenu().team.length === 0, 'в меню по умолчанию есть пустой список team');
ok(M.LABEL_DEFAULTS.creditsTitle === 'Над игрой работали:', 'подпись заголовка рамки: «Над игрой работали:»');
ok(M.LABEL_KEYS.indexOf('creditsTitle') >= 0, 'заголовок есть в списке переводимых подписей');

const p = M.normalize({
  meta: { title: 'Титры' }, defaultLang: 'ru',
  languages: [{ code: 'ru', name: 'Русский' }, { code: 'en', name: 'English' }],
  menu: { team: [
    { nick: '  Анна ', url: 'https://example.org/workshop', role: { ru: 'сценарий' } },
    { nick: 'Борис', role: 'иллюстрации' },
    null, 'мусор',
    { role: { ru: 'музыка' }, url: 'javascript:alert(1)' }
  ] },
  scenes: [{ id: 'a', texts: { ru: 'текст' }, buttons: [] }]
});
ok(p.menu.team.length === 3, 'нормализация: мусор отброшен, осталось 3 записи');
ok(p.menu.team[0].nick === 'Анна' && p.menu.team[0].url === 'https://example.org/workshop', 'никнейм обрезан, ссылка сохранена');
ok(!!p.menu.team[0].id && p.menu.team[0].role.ru === 'сценарий', 'у записи есть идентификатор, «чем занимался» по языкам');
ok(p.menu.team[1].role.ru === 'иллюстрации', 'старое строковое «чем занимался» переехало в основной язык');
ok(p.menu.team[2].nick === '' && p.menu.team[2].role.ru === 'музыка', 'запись без никнейма допустима');
const p2 = M.normalize(JSON.parse(JSON.stringify(p)));
ok(p2.menu.team[0].id === p.menu.team[0].id, 'повторная нормализация сохраняет идентификаторы');
ok(M.toRelease(p).menu.team.length === 3, 'в релизную сборку .storygame титры попадают');

console.log('\n[2] Перевод через модель: только «чем занимался»');
const sent = [];
SG.ai = {
  hasKey: function () { return true; },
  translateLines: async function (texts, from, to) {
    sent.push({ texts: texts.slice(), from: from, to: to });
    return texts.map(function (t) { return '[' + to + '] ' + t; });
  }
};
SG.store = { edit: function (fn) { fn(p); }, touch: function () { } };
const teamTargets = SG.translate.targets(p).filter(function (t) { return t.kind === 'team'; });
ok(teamTargets.length === 3, 'в целях перевода три роли из титров');
ok(teamTargets.every(function (t) { return t.src(p).indexOf('Анна') < 0 && t.src(p).indexOf('Борис') < 0; }),
  'никнеймы в перевод не попадают');
ok(teamTargets[0].src(p) === 'сценарий', 'источник перевода — «чем занимался»');

SG.translate.run(p, { targets: teamTargets }).then(function (r) {
  ok(r.translated === 3, 'переведено строк: ' + r.translated);
  ok(p.menu.team[0].role.en === '[English] сценарий' && p.menu.team[0].nick === 'Анна', 'перевод лёг в роль, никнейм не тронут');
  ok(p.menu.team[1].role.en === '[English] иллюстрации', 'вторая запись переведена');
  ok(sent.length > 0 && sent[0].texts.every(function (t) { return t.indexOf('Анна') < 0 && t.indexOf('Борис') < 0; }),
    'в запрос к модели никнеймы не ушли');
  ok(teamTargets.every(function (t) { return t.has('en'); }), 'после перевода роли отмечены переведёнными');
  return afterTranslate();
}).catch(function (e) { fail++; console.log('  ✘ ошибка перевода: ' + e.message); });

async function afterTranslate() {
  console.log('\n[3] Проверка переводов');
  const missP = M.normalize({
    meta: { title: 'v' }, defaultLang: 'ru',
    languages: [{ code: 'ru', name: 'Русский' }, { code: 'en', name: 'English' }],
    menu: { team: [
      { nick: 'Анна', role: { ru: 'сценарий' } },
      { nick: 'Борис', role: { ru: 'музыка', en: 'music' } },
      { nick: 'Только ник' }
    ] },
    scenes: [{ id: 'a', texts: { ru: 'т', en: 't' }, buttons: [] }]
  });
  const v = SG.validate.run(missP);
  const tw = v.warnings.filter(function (w) { return w.code === 'missing-team-translation'; });
  ok(tw.length === 1, 'одно сводное предупреждение о непереведённой роли: ' + tw.length);
  ok(tw[0] && tw[0].msg.indexOf('«Анна»') >= 0 && tw[0].msg.indexOf('Борис') < 0, 'в предупреждении только непереведённая роль');
  ok(tw[0] && !!tw[0].fix, 'у предупреждения есть подсказка, что делать');
  const v2 = SG.validate.run(p);
  ok(!v2.warnings.some(function (w) { return w.code === 'missing-team-translation'; }), 'переведённые титры не ругаются');
  await domPart();
}

async function domPart() {
  console.log('\n[4] Конструктор: раздел «Титры»');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', function (e) { errors.push('jsdomError: ' + e.message); });
  vc.on('error', function () { errors.push('console.error: ' + Array.prototype.join.call(arguments, ' ')); });
  const mem = () => {
    const map = new Map();
    return {
      getItem: (k) => (map.has(String(k)) ? map.get(String(k)) : null),
      setItem: (k, v) => { map.set(String(k), String(v)); },
      removeItem: (k) => { map.delete(String(k)); },
      clear: () => map.clear(),
      key: (i) => Array.from(map.keys())[i] ?? null,
      get length() { return map.size; }
    };
  };
  const ls = mem();
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', resources: 'usable',
    url: 'file://' + path.join(root, 'index.html'),
    pretendToBeVisual: true, virtualConsole: vc,
    beforeParse: function (w0) {
      Object.defineProperty(w0, 'localStorage', { value: ls, configurable: true });
      Object.defineProperty(w0, 'sessionStorage', { value: mem(), configurable: true });
      w0.alert = function () { };
      w0.confirm = function () { return true; };
    }
  });
  const w = dom.window;
  await new Promise(function (res) { w.addEventListener('load', res); setTimeout(res, 4000); });
  await wait(300);
  const q = function (s) { return w.document.querySelector(s); };
  const qa = function (s) { return Array.from(w.document.querySelectorAll(s)); };
  const click = function (el) { if (!el) throw new Error('элемент не найден'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); };
  const change = function (el) { el.dispatchEvent(new w.Event('change', { bubbles: true })); };

  w.SG.app.setTab('menu');
  await wait(150);
  const sec = qa('#content .section').find(function (s) {
    const h = s.querySelector('.sec-head');
    return h && h.textContent.indexOf('Титры') >= 0;
  });
  ok(!!sec, 'в «Меню игры» есть раздел «Титры»');
  ok(sec && sec.querySelector('.sec-head').textContent.indexOf('постоянный раздел') >= 0, 'раздел помечен как постоянный (неснимаемый)');
  ok(sec && !sec.querySelector('[data-act="teamDel"]'), 'пока записей нет — и удалять нечего');
  ok(!!q('#content [data-mlb="creditsTitle"]'), 'заголовок «Над игрой работали:» есть в таблице подписей');

  click(sec.querySelector('[data-act="teamAdd"]'));
  await wait(120);
  ok(w.SG.store.project.menu.team.length === 1, '«+ добавить» добавляет запись в список');
  const nick = q('#content [data-team-field="nick"][data-i="0"]');
  ok(!!nick, 'у записи есть поле «Никнейм»');
  nick.value = 'Анна';
  change(nick);
  await wait();
  ok(w.SG.store.project.menu.team[0].nick === 'Анна', 'никнейм записан в проект');
  const url = q('#content [data-team-field="url"][data-i="0"]');
  ok(!!url, 'есть поле «Ссылка на мастерскую»');
  url.value = 'https://example.org/workshop';
  change(url);
  await wait();
  ok(w.SG.store.project.menu.team[0].url === 'https://example.org/workshop', 'ссылка на мастерскую записана');
  const roleRu = q('#content [data-team-role="0"][data-lang="ru"]');
  ok(!!roleRu, 'есть поле «Чем занимался» на основном языке');
  roleRu.value = 'сценарий';
  change(roleRu);
  await wait();
  ok(w.SG.store.project.menu.team[0].role.ru === 'сценарий', '«чем занимался» записано по языку');

  click(q('#content [data-act="teamAdd"]'));
  await wait(120);
  ok(w.SG.store.project.menu.team.length === 2, 'список расширяется: вторая запись');
  click(q('#content [data-act="teamDel"][data-i="1"]'));
  await wait(120);
  ok(w.SG.store.project.menu.team.length === 1, 'запись удаляется кнопкой ×');

  console.log('\n[5] Плеер: рамка на стартовом экране');
  const proj = w.SG.model.normalize({
    meta: { title: 'Титры' }, defaultLang: 'ru', start: 'a',
    languages: [{ code: 'ru', name: 'Русский' }, { code: 'en', name: 'English' }],
    menu: {
      start: { enabled: true },
      labels: { creditsTitle: { ru: 'Над игрой работали:', en: 'Made by:' } },
      team: [
        { nick: 'Анна', url: 'https://example.org/workshop', role: { ru: 'сценарий', en: 'writing' } },
        { nick: 'Борис', role: { ru: 'иллюстрации', en: 'art' } },
        { nick: 'Опасный', url: 'javascript:alert(1)', role: { ru: 'тест' } }
      ]
    },
    scenes: [{ id: 'a', texts: { ru: 'Начало', en: 'Start' }, buttons: [] }]
  });
  const host = w.document.createElement('div');
  w.document.body.appendChild(host);
  const rt = w.SG.createRuntime(proj);
  w.SG.PlayerUI.create({ root: host, project: proj, rt: rt, mode: 'play' });
  const teamBox = host.querySelector('.pg-start-team');
  ok(!!teamBox, 'на стартовом экране есть рамка титров');
  ok(!!teamBox && teamBox.textContent.indexOf('Над игрой работали:') >= 0, 'заголовок рамки: «Над игрой работали:»');
  const btns = host.querySelector('.pg-start-btns');
  ok(!!teamBox && !!(btns.compareDocumentPosition(teamBox) & 4), 'рамка стоит под всеми кнопками стартового экрана');
  const rows = teamBox ? Array.from(teamBox.querySelectorAll('.pg-start-team-row')) : [];
  ok(rows.length === 3, 'в рамке три строки: ' + rows.length);
  const anna = rows[0] ? rows[0].querySelector('a.pg-start-team-nick') : null;
  ok(!!anna && anna.getAttribute('href') === 'https://example.org/workshop' && anna.textContent === 'Анна',
    'никнейм со ссылкой — ссылка на мастерскую');
  ok(rows[0] && rows[0].textContent.indexOf('сценарий') >= 0, '«чем занимался» показано на языке игрока');
  const boris = rows[1] ? rows[1].querySelector('.pg-start-team-nick') : null;
  ok(!!boris && boris.tagName === 'SPAN', 'без ссылки никнейм — просто текст');
  ok(rows[2] && !rows[2].querySelector('a'), 'опасная ссылка (javascript:) не превращается в ссылку');

  /* язык игрока: английские роли и заголовок */
  ls.setItem('sgb:player-settings', JSON.stringify({ lang: 'en' }));
  const host2 = w.document.createElement('div');
  w.document.body.appendChild(host2);
  const rt2 = w.SG.createRuntime(proj);
  w.SG.PlayerUI.create({ root: host2, project: proj, rt: rt2, mode: 'play' });
  const teamEn = host2.querySelector('.pg-start-team');
  ok(!!teamEn && teamEn.textContent.indexOf('Made by:') >= 0, 'заголовок переведён подписью creditsTitle');
  ok(!!teamEn && teamEn.textContent.indexOf('writing') >= 0 && teamEn.textContent.indexOf('сценарий') < 0,
    '«чем занимался» на английском, никнейм «Анна» не переводится');
  ok(!!teamEn && teamEn.textContent.indexOf('Анна') >= 0, 'никнейм остался как есть');

  /* пустой список — рамки нет */
  const empty = w.SG.model.normalize({ meta: { title: 'Пусто' }, defaultLang: 'ru', start: 'a', menu: { start: { enabled: true } }, scenes: [{ id: 'a', texts: { ru: 'x' }, buttons: [] }] });
  const host3 = w.document.createElement('div');
  w.document.body.appendChild(host3);
  w.SG.PlayerUI.create({ root: host3, project: empty, rt: w.SG.createRuntime(empty), mode: 'play' });
  ok(!host3.querySelector('.pg-start-team'), 'если титров нет — рамка не показывается');

  ok(errors.length === 0, 'ошибок в консоли нет: ' + (errors[0] || 'чисто'));

  console.log('\nИтог: ' + pass + ' успешно, ' + fail + ' провалено');
  process.exit(fail ? 1 : 0);
}

/* Регрессия: условие триггера, заданное в конструкторе, должно сохраняться в проекте.
   Раньше у нового триггера cond === null, редактор условий создавал отдельный объект и не
   записывал его обратно — триггер оставался без условия и срабатывал сразу на старте.
   Проверяется и сам подбор: три условия (И), на старте ни одно не выполнено — перехода нет.
   node tools/test_triggers_ui.js */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  ✔ ' + l); } else { fail++; console.log('  ✘ ' + l); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms || 60));

(async function () {
  console.log('\n[1] Конструктор: условие триггера с тремя строками');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push('jsdomError: ' + e.message));
  vc.on('error', () => errors.push('console.error: ' + Array.prototype.join.call(arguments, ' ')));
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
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', resources: 'usable',
    url: 'file://' + path.join(root, 'index.html'),
    pretendToBeVisual: true, virtualConsole: vc,
    beforeParse: (w0) => {
      Object.defineProperty(w0, 'localStorage', { value: mem(), configurable: true });
      Object.defineProperty(w0, 'sessionStorage', { value: mem(), configurable: true });
      w0.alert = () => { };
      w0.confirm = () => true;
    }
  });
  const w = dom.window;
  await new Promise((res) => { w.addEventListener('load', res); setTimeout(res, 4000); });
  await wait(300);
  const q = (s) => w.document.querySelector(s);
  const qa = (s) => Array.from(w.document.querySelectorAll(s));
  const click = (el) => { if (!el) throw new Error('элемент не найден'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); };
  const change = (el, value) => { if (value !== undefined) el.value = value; el.dispatchEvent(new w.Event('change', { bubbles: true })); };

  const proj = w.SG.model.normalize({
    meta: { title: 'Триггеры' }, defaultLang: 'ru',
    languages: [{ code: 'ru', name: 'Русский' }],
    start: 's1',
    params: [
      { id: 'p_a', name: 'Условие A', type: 'number', initial: 0 },
      { id: 'p_b', name: 'Условие B', type: 'number', initial: 0 },
      { id: 'p_c', name: 'Условие C', type: 'number', initial: 0 }
    ],
    scenes: [
      { id: 's1', title: 'Начало', texts: { ru: 'Начало' }, buttons: [] },
      { id: 's_end', title: 'Финал', texts: { ru: 'Конец' }, isEnd: true, buttons: [] }
    ]
  });
  w.SG.app.applyProject(proj);
  await wait(150);
  w.SG.app.setTab('menu');
  await wait(150);

  const sec = qa('#content .section').find(function (s) {
    const h = s.querySelector('.sec-head');
    return h && h.textContent.indexOf('Триггеры') >= 0;
  });
  ok(!!sec, 'в меню есть раздел «Триггеры»');
  click(sec.querySelector('[data-act="addTrigger"]'));
  await wait(150);
  const p = w.SG.store.project;
  ok(p.triggers.length === 1, 'триггер добавлен');
  const t = p.triggers[0];
  ok(!!t.cond && t.cond.op === 'and' && Array.isArray(t.cond.items), 'у нового триггера сразу есть объект условия (а не null)');

  const host = q('#content [data-trg-cond="0"]');
  click(host.querySelector('[data-act="addCond"]'));
  await wait(60);
  ok(p.triggers[0].cond.items.length === 1, 'первое условие записано в проект');

  const setRow = async function (idx, id) {
    const rows = qa('#content [data-trg-cond="0"] .cond-row');
    const row = rows[idx];
    change(row.querySelector('[data-role="id"]'), id);
    await wait(40);
  };
  click(q('#content [data-trg-cond="0"] [data-act="addCond"]'));
  await wait(40);
  await setRow(1, 'p_b');
  click(q('#content [data-trg-cond="0"] [data-act="addCond"]'));
  await wait(40);
  await setRow(2, 'p_c');
  await wait(60);

  const cond = p.triggers[0].cond;
  ok(cond && cond.items.length === 3, 'в триггере три условия');
  ok(cond.items.map(function (x) { return x.id; }).join(',') === 'p_a,p_b,p_c', 'условия указывают на p_a, p_b, p_c: ' + cond.items.map(function (x) { return x.id; }).join(','));
  ok(cond.op === 'and', 'условия объединены через И');
  ok(cond.items.every(function (x) { return x.cmp === '>=' && Number(x.value) === 1; }), 'у всех условий «>= 1»');

  change(q('#content [data-trg-scene="0"]'), 's_end');
  await wait(60);
  ok(p.triggers[0].sceneId === 's_end', 'сцена срабатывания выбрана: Финал');
  ok(p.triggers[0].once === true, 'флаг «только один раз» включён');

  console.log('\n[2] Рантайм: на старте ни одно условие не выполнено');
  const norm = w.SG.model.normalize(JSON.parse(JSON.stringify(p)));
  ok(norm.triggers.length === 1 && norm.triggers[0].cond.items.length === 3, 'условия выживают после сохранения/нормализации');
  const rt = w.SG.createRuntime(norm);
  rt.start('s1');
  ok(rt.state.scene === 's1', 'триггер НЕ выбросил со старта — сцена осталась «Начало»');
  ok(!rt.state.triggered[norm.triggers[0].id], 'триггер не отмечен сработавшим');

  rt.setParam('p_a', 1); rt.setParam('p_b', 1);
  rt.tick();
  ok(rt.state.scene === 's1', 'два условия из трёх — перехода ещё нет');
  rt.setParam('p_c', 1);
  rt.tick();
  ok(rt.state.scene === 's_end', 'все три условия выполнены — триггер увёл в «Финал»');
  ok(!!rt.state.triggered[norm.triggers[0].id], 'триггер отмечен сработавшим');

  console.log('\n[3] Титры: раздел на месте и на него есть кнопка-переход');
  const ta = q('#content [data-anchor="team"]');
  ok(!!ta, 'раздел «Титры» помечен якорем data-anchor="team"');
  ok(ta && ta.textContent.indexOf('Титры') >= 0, 'заголовок раздела — «Титры»');
  const jump = q('#content [data-act="gotoTeam"]');
  ok(!!jump, 'в «Основном» рядом с подписью есть кнопка «Титры →»');
  if (jump) { click(jump); await wait(120); }
  ok(!!q('#content [data-anchor="team"]'), 'после нажатия кнопки раздел «Титры» найден на странице');
  ok(errors.length === 0, 'ошибок в консоли нет: ' + (errors.length ? errors.slice(0, 2).join(' | ') : 'чисто'));

  console.log('\nИтог: ' + pass + ' успешно, ' + fail + ' провалено');
  process.exit(fail ? 1 : 0);
})();

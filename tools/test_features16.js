/* Возможности 1.5.4: параметры по языкам, постоянные события, триггеры,
   картинки, описание, инвентарь (объём/вес, выброс), тема, предупреждение.
   node tools/test_features16.js */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  ✔ ' + l); } else { fail++; console.log('  ✘ ' + l); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms || 60));

function memStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(String(k)) ? map.get(String(k)) : null),
    setItem: (k, v) => { map.set(String(k), String(v)); },
    removeItem: (k) => { map.delete(String(k)); },
    clear: () => map.clear(),
    key: (i) => Array.from(map.keys())[i] ?? null,
    get length() { return map.size; }
  };
}

async function openBuilder() {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push('jsdomError: ' + e.message));
  vc.on('error', (...a) => errors.push('console.error: ' + a.join(' ')));
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', resources: 'usable',
    url: 'file://' + path.join(root, 'index.html'),
    pretendToBeVisual: true, virtualConsole: vc,
    beforeParse: (w) => {
      w.CompressionStream = globalThis.CompressionStream;
      w.DecompressionStream = globalThis.DecompressionStream;
      w.Response = globalThis.Response;
      w.Blob = globalThis.Blob;
      Object.defineProperty(w, 'localStorage', { value: memStorage(), configurable: true });
      Object.defineProperty(w, 'sessionStorage', { value: memStorage(), configurable: true });
      w.alert = () => { };
      w.confirm = () => true;
    }
  });
  const w = dom.window;
  await new Promise((res) => { w.addEventListener('load', res); setTimeout(res, 5000); });
  await wait(250);
  return { dom, w, doc: w.document, errors };
}

function makeProject(w, extra) {
  const base = {
    format: 'storygame', formatVersion: 2, projectVersion: 2,
    meta: { id: 'feat', title: 'Проверка' },
    defaultLang: 'ru',
    languages: [{ code: 'ru', name: 'Русский' }, { code: 'en', name: 'English' }],
    chapters: [], params: [], items: [], assets: [], mediaGroups: [],
    persistent: [], triggers: [], scenes: [], menu: {}, ui: {},
    character: { name: 'Герой', description: 'Базовое описание.' }
  };
  Object.assign(base, extra || {});
  return w.SG.model.normalize(base);
}

function scene(id, buttons, extra) {
  return Object.assign({
    id: id, title: id, texts: { ru: 'сцена ' + id }, chapter: null, tags: [], notes: '',
    pos: { x: 0, y: 0 }, isEnd: false,
    media: { bg: { asset: null }, audio: { asset: null }, images: [], videos: [] },
    entry: { conditions: null, actions: [] }, buttons: buttons || []
  }, extra || {});
}

function button(id, actions, target) {
  return {
    id: id, texts: { ru: id }, action: 'goto', target: target || null,
    visibility: 'always', conditions: { op: 'and', items: [] }, actions: actions || []
  };
}

(async function main() {
  let B;
  try {
    B = await openBuilder();
  } catch (e) {
    console.log('не удалось открыть конструктор:', e.message);
    process.exit(1);
  }
  const w = B.w, M = w.SG.model;

  /* ---------- 1. названия параметров по языкам ---------- */
  console.log('\n· параметры по языкам');
  let p = makeProject(w, {
    params: [{ id: 'p_hp', name: 'Здоровье', type: 'number', initial: 10, names: { ru: 'Здоровье', en: 'Health' } }]
  });
  ok(M.paramName(p, p.params[0], 'en') === 'Health', 'название на английском');
  ok(M.paramName(p, p.params[0], 'de') === 'Здоровье', 'нет перевода — откат на основной язык');

  let p2 = makeProject(w, { params: [{ id: 'p_x', name: 'Сила', type: 'number', initial: 1 }] });
  ok(p2.params[0].names && p2.params[0].names.ru === 'Сила', 'старое одиночное имя стало переводом основного языка');
  M.setParamName(p2, p2.params[0], 'en', 'Strength');
  ok(p2.params[0].names.en === 'Strength' && p2.params[0].name === 'Сила', 'правка английского не ломает основное имя');

  /* ---------- 6. цвета параметров ---------- */
  console.log('\n· цветные маркеры');
  ok(M.PARAM_COLORS.length === 9, 'девять цветов: семь + белый + чёрный');
  const ids = M.PARAM_COLORS.map((c) => c.id).join(',');
  ok(ids.indexOf('white') >= 0 && ids.indexOf('black') >= 0, 'белый и чёрный на месте');
  let pc = makeProject(w, { params: [{ id: 'p_c', name: 'X', color: 'green' }, { id: 'p_d', name: 'Y', color: 'нечто' }] });
  ok(pc.params[0].color === 'green', 'цвет сохраняется');
  ok(pc.params[1].color === null, 'неизвестный цвет сбрасывается');

  /* ---------- 2. постоянные события ---------- */
  console.log('\n· постоянные события');
  let pp = makeProject(w, {
    params: [{ id: 'p_hp', name: 'Здоровье', type: 'number', initial: 5, min: 0 }],
    persistent: [{ note: 'голод', actions: [{ t: 'param', id: 'p_hp', op: 'sub', value: 1 }] }],
    scenes: [scene('s1', [button('b_stay', [])]), scene('s2')]
  });
  let rt = w.SG.createRuntime(pp);
  rt.start('s1');
  rt.choose('b_stay');
  ok(rt.state.params.p_hp === 4, 'после шага игрока постоянное событие сняло 1 (5 → 4)');
  rt.choose('b_stay');
  ok(rt.state.params.p_hp === 3, 'и на следующем шаге тоже (4 → 3)');

  /* ---------- 3. триггер с переходом в сцену ---------- */
  console.log('\n· триггер');
  let pt = makeProject(w, {
    params: [{ id: 'p_hp', name: 'Здоровье', type: 'number', initial: 2, min: 0 }],
    persistent: [{ actions: [{ t: 'param', id: 'p_hp', op: 'sub', value: 1 }] }],
    triggers: [{ name: 'смерть', cond: { op: 'and', items: [{ t: 'param', id: 'p_hp', cmp: '<', value: 1 }] }, sceneId: 's_dead', once: true }],
    scenes: [scene('s1', [button('b_stay', [])]), scene('s_dead', [], { isEnd: true })]
  });
  let rt2 = w.SG.createRuntime(pt);
  rt2.start('s1');
  ok(rt2.state.scene === 's1' && rt2.state.params.p_hp === 2, 'пока здоровье в норме — сцена не меняется');
  rt2.choose('b_stay');                 /* 2 → 1, триггер молчит */
  ok(rt2.state.scene === 's1', 'при здоровье 1 триггер ещё не сработал');
  rt2.choose('b_stay');                 /* 1 → 0, триггер < 1 */
  ok(rt2.state.params.p_hp === 0, 'здоровье упало до 0');
  ok(rt2.state.scene === 's_dead', 'триггер сам выбросил в сцену «s_dead»');
  const trigLog = rt2.log.filter((x) => x.msg && x.msg.indexOf('Триггер') === 0);
  ok(trigLog.length === 1, 'сработал один раз (once)');

  let pt2 = makeProject(w, {
    params: [{ id: 'p_hp', name: 'Здоровье', type: 'number', initial: 0 }],
    triggers: [{ name: 't', cond: { op: 'and', items: [{ t: 'param', id: 'p_hp', cmp: '<', value: 1 }] }, sceneId: 's_dead', once: false }],
    scenes: [scene('s1', [button('b1', [])]), scene('s_dead')]
  });
  let rt3 = w.SG.createRuntime(pt2);
  rt3.start('s1');
  ok(rt3.state.scene === 's_dead', 'при старте с уже выполненным условием триггер тоже срабатывает');

  /* ---------- 4. картинка ---------- */
  console.log('\n· показ картинки');
  let pi = makeProject(w, {
    assets: [{ id: 'a_pic', name: 'p.png', kind: 'image', mime: 'image/png', data: 'data:image/png;base64,AAA' }],
    params: [{ id: 'p_n', name: 'N', type: 'number', initial: 0 }],
    scenes: [
      scene('s1', [button('b_shot', [{ t: 'image', asset: 'a_pic', mode: 'alone' }, { t: 'param', id: 'p_n', op: 'add', value: 1 }], 's2')]),
      scene('s2')
    ]
  });
  let rt4 = w.SG.createRuntime(pi);
  rt4.start('s1');
  rt4.choose('b_shot');
  const shots = rt4.drainImages();
  ok(shots.length === 1 && shots[0].mode === 'alone', 'картинка ушла в очередь с режимом «отдельно»');
  ok(rt4.state.scene === 's1', 'пока картинка не закрыта — остаёмся в сцене');
  ok(rt4.state.params.p_n === 0, 'действия после картинки ждут');
  ok(rt4.hasPending(), 'рантайм помнит остаток действий');
  rt4.resumePending();
  ok(rt4.state.params.p_n === 1, 'после закрытия действие выполнилось');
  ok(rt4.state.scene === 's2', 'и сработал переход из кнопки');

  let piw = makeProject(w, {
    assets: [{ id: 'a_pic', name: 'p.png', kind: 'image', mime: 'image/png', data: 'data:image/png;base64,AAA' }],
    params: [{ id: 'p_n', name: 'N', type: 'number', initial: 0 }],
    scenes: [scene('s1', [button('b1', [{ t: 'image', asset: 'a_pic', mode: 'with' }, { t: 'param', id: 'p_n', op: 'add', value: 1 }])])]
  });
  let rt5 = w.SG.createRuntime(piw);
  rt5.start('s1');
  rt5.choose('b1');
  ok(rt5.state.params.p_n === 1, 'режим «вместе» не останавливает остальные действия');
  ok(!rt5.hasPending(), 'и ничего не откладывает');

  /* ---------- 5. правила иконок ---------- */
  console.log('\n· иконки инвентаря');
  let pico = makeProject(w, {
    assets: [
      { id: 'a_png', kind: 'image', mime: 'image/png', data: 'data:image/png;base64,AAA', hasAlpha: true },
      { id: 'a_jpg', kind: 'image', mime: 'image/jpeg', data: 'data:image/jpeg;base64,BBB' }
    ],
    items: [{ id: 'i1', names: { ru: 'Меч' }, category: 'item', icon: 'a_png' },
            { id: 'i2', names: { ru: 'Щит' }, category: 'item', icon: 'a_jpg' }]
  });
  ok(M.iconIssue(pico, pico.items[0]) === null, 'PNG с прозрачностью принимается');
  ok(/PNG/.test(M.iconIssue(pico, pico.items[1]) || ''), 'JPEG отклоняется с понятной причиной');

  /* ---------- 7. внешность: одежда, образ, аватар ---------- */
  console.log('\n· внешность и описание');
  let plook = makeProject(w, {
    assets: [
      { id: 'a_cl', name: 'cl', kind: 'image', mime: 'image/png', data: 'data:image/png;base64,A' },
      { id: 'a_fu', name: 'fu', kind: 'image', mime: 'image/png', data: 'data:image/png;base64,B' },
      { id: 'a_av', name: 'av', kind: 'image', mime: 'image/png', data: 'data:image/png;base64,C' }
    ],
    scenes: [scene('s1', [button('b1', [
      { t: 'look', slot: 'clothing', asset: 'a_cl' },
      { t: 'look', slot: 'full', asset: 'a_fu' },
      { t: 'look', slot: 'avatar', asset: 'a_av' }
    ])])]
  });
  let rt6 = w.SG.createRuntime(plook);
  rt6.start('s1');
  rt6.choose('b1');
  const look = rt6.lookOf();
  ok(look.clothing === 'a_cl', 'одежда меняется из действия');
  ok(look.full === 'a_fu', 'полный образ меняется из действия');
  ok(look.avatar === 'a_av', 'аватар меняется из действия');

  /* ---------- 8. описание персонажа ---------- */
  console.log('\n· описание персонажа');
  let pdesc = makeProject(w, {
    character: { name: 'Герой', description: 'Базовое описание.' },
    scenes: [
      scene('s1', [button('b_add', [{ t: 'desc', op: 'append', texts: { ru: 'Нашёл шрам на руке.' } }]),
                   button('b_set', [{ t: 'desc', op: 'set', texts: { ru: 'Совсем другой человек.' } }]),
                   button('b_clear', [{ t: 'desc', op: 'clear' }])])
    ]
  });
  let rt7 = w.SG.createRuntime(pdesc);
  rt7.start('s1');
  ok(rt7.description('ru').indexOf('Базовое описание') === 0, 'сначала описание из конструктора');
  rt7.choose('b_add');
  ok(rt7.description('ru').indexOf('Базовое описание') === 0 && rt7.description('ru').indexOf('шрам') > 0, 'дописывание сохраняет исходный текст');
  rt7.choose('b_set');
  ok(rt7.description('ru') === 'Совсем другой человек.', 'замена переписывает описание целиком');
  rt7.choose('b_clear');
  ok(rt7.description('ru') === 'Базовое описание.', 'сброс возвращает текст автора');

  /* ---------- 9-10. инвентарь: объём, вес, выброс ---------- */
  console.log('\n· инвентарь: объём, вес, выброс');
  let pinv = makeProject(w, {
    ui: { inventory: { maxVolume: 8, maxWeightG: 1000 } },
    items: [
      { id: 'i_sword', names: { ru: 'Меч' }, category: 'item', volume: 3, weight: 400, initial: 0 },
      { id: 'i_rock', names: { ru: 'Камень' }, category: 'item', volume: 2, weight: 300, initial: 2, stackable: true },
      { id: 'i_feather', names: { ru: 'Перо' }, category: 'item', volume: 1, weight: 10, initial: 0 }
    ]
  });
  let rt8 = w.SG.createRuntime(pinv);
  ok(M.itemVolume(pinv.items[0]) === 3 && M.itemWeight(pinv.items[0]) === 400, 'объём и вес читаются из предмета');
  ok(M.itemVolume({ volume: 99 }) === 10 && M.itemVolume({ volume: 0 }) === 1, 'объём зажат в 1…10');
  ok(rt8.invTotals().volume === 4 && rt8.invTotals().weight === 600, 'суммы по инвентарю: 4 объёма, 600 г');
  const took = rt8.giveItem('i_sword', 1);
  ok(took === true && rt8.itemCount('i_sword') === 1, 'меч (3 объёма) влез: 4 + 3 = 7 при пределе 8');
  rt8.setItem('i_rock', 0);
  ok(rt8.invTotals().volume === 3, 'после выброса камней объём уменьшился');
  const blocked = rt8.giveItem('i_sword', 3);
  ok(blocked === false, 'превышение объёма блокирует выдачу');
  const msg = rt8.drainMessages().pop();
  ok(msg && /избавьтесь от ненужного/i.test(msg.texts.ru), 'игрок видит сообщение про переполнение');
  ok(rt8.itemCount('i_sword') === 1, 'предмет не выдался');
  rt8.setItem('i_sword', 0);
  rt8.setItem('i_rock', 5);            /* 10 объёма — уже больше предела, но автору можно */
  const heavy = rt8.invProblem('i_feather', 1);
  ok(heavy && heavy.kind === 'volume', 'проверка объёма срабатывает раньше веса');
  rt8.setItem('i_rock', 0);
  rt8.ui = { inventory: { maxVolume: 0, maxWeightG: 500 } };
  rt8.project.ui.inventory = { maxVolume: 0, maxWeightG: 500 };
  rt8.setItem('i_sword', 1);           /* 400 г */
  const wToo = rt8.giveItem('i_rock', 1);   /* +300 = 700 > 500 */
  ok(wToo === false, 'предельный вес тоже блокирует');
  ok(rt8.drainMessages().pop().problem.kind === 'weight', 'сообщение говорит именно про вес');

  let rt9 = w.SG.createRuntime(makeProject(w, {
    items: [{ id: 'i1', names: { ru: 'Монеты' }, category: 'item', initial: 5, stackable: true, volume: 1, weight: 5 }]
  }));
  ok(rt9.dropItem('i1', false) === true && rt9.itemCount('i1') === 4, 'выброс поштучно: 5 → 4');
  ok(rt9.dropItem('i1', true) === true && rt9.itemCount('i1') === 0, 'выброс всей стопки: → 0');

  /* ---------- 11. тема ---------- */
  console.log('\n· тема');
  const mkPlayer = async (proj, settings) => {
    const host = B.doc.createElement('div');
    B.doc.body.appendChild(host);
    w.localStorage.setItem('sgb:player-settings', JSON.stringify(settings || {}));
    const r = w.SG.createRuntime(proj);
    const ui = w.SG.PlayerUI.create({ root: host, project: proj, rt: r, mode: 'play' });
    await wait(80);
    return { host, ui, r };
  };
  let pt_ui = makeProject(w, { ui: { theme: 'dark', themeEditable: false }, scenes: [scene('s1', [])] });
  let pl = await mkPlayer(pt_ui, { theme: 'light' });
  ok(pl.host.querySelector('.pg').getAttribute('data-theme') === 'dark', 'без разрешения автора игрок остаётся на тёмной теме');
  pl.ui.destroy();

  let pt_ui2 = makeProject(w, { ui: { theme: 'dark', themeEditable: true }, scenes: [scene('s1', [])] });
  let pl2 = await mkPlayer(pt_ui2, { theme: 'light' });
  ok(pl2.host.querySelector('.pg').getAttribute('data-theme') === 'light', 'с разрешением авторская настройка игрока работает');
  pl2.ui.destroy();

  /* ---------- 12. предупреждение Да/Нет ---------- */
  console.log('\n· предупреждение при запуске');
  let pw = makeProject(w, {
    menu: { warning: { enabled: true, texts: { ru: 'Только для лиц со стабильной психикой. Продолжить?' }, yes: { ru: 'Да' }, no: { ru: 'Нет' } } },
    scenes: [scene('s1', [])]
  });
  let pl3 = await mkPlayer(pw, {});
  const warn = pl3.host.querySelector('.pg-overlay.pg-warn') || pl3.host.querySelector('.pg-warn');
  ok(!!warn, 'предупреждение показано при запуске');
  ok(warn && warn.textContent.indexOf('стабильной психикой') >= 0, 'текст предупреждения из конструктора');
  const yesBtn = warn && warn.querySelector('[data-warn-yes]');
  ok(!!yesBtn && yesBtn.textContent === 'Да', 'кнопка «Да» на месте');
  yesBtn.click();
  await wait(50);
  ok(!pl3.host.querySelector('.pg-overlay'), 'после «Да» остаётся экран с кнопкой «Начать»');
  ok(!!pl3.host.querySelector('.pg-start-btns [data-s="start"]'), 'кнопка «Начать» доступна');
  pl3.ui.destroy();

  /* «Нет» — гасим игру: проверяем запрос на выход */
  const host4 = B.doc.createElement('div');
  B.doc.body.appendChild(host4);
  const calls = [];
  const origFetch = w.fetch;
  w.fetch = (url, opts) => { calls.push(String(url)); return Promise.resolve({ ok: true, json: () => Promise.resolve({}) }); };
  w.close = () => { };
  let r4 = w.SG.createRuntime(pw);
  let ui4 = w.SG.PlayerUI.create({ root: host4, project: pw, rt: r4, mode: 'play' });
  await wait(80);
  const noBtn = host4.querySelector('[data-warn-no]');
  if (noBtn) noBtn.click();
  await wait(60);
  ok(calls.some((u) => u.indexOf('/api/quit') >= 0), '«Нет» просит сервер завершить процесс');
  ok(!!host4.querySelector('.pg-quit'), 'и показывает, что игра завершена');
  w.fetch = origFetch;

  /* ---------- 6. фильтры в конструкторе ---------- */
  console.log('\n· фильтры параметров в конструкторе');
  const fproj = makeProject(w, {
    params: [
      { id: 'p1', name: 'Здоровье', color: 'red', visible: true },
      { id: 'p2', name: 'Голод', color: 'blue', visible: true },
      { id: 'p3', name: 'Скрытый счётчик', color: null, visible: false }
    ]
  });
  const host5 = B.doc.createElement('div');
  B.doc.body.appendChild(host5);
  const actStub = { rerender: function () { w.SG.views.params(host5, fproj, {}, actStub); } };
  actStub.rerender();
  await wait(40);
  const chips = Array.from(host5.querySelectorAll('[data-act="pfilter"][data-vis]'));
  ok(chips.length === 3, 'три кнопки видимости: все, доступные, скрытые');
  ok(host5.querySelectorAll('[data-param]').length === 3, 'по умолчанию видны все параметры');
  chips.find((c) => c.getAttribute('data-vis') === 'hidden').click();
  await wait(40);
  ok(host5.querySelectorAll('[data-param]').length === 1, 'фильтр «скрытые» оставил один параметр');
  host5.querySelector('[data-act="pfilter"][data-vis="all"]').click();
  await wait(40);
  ok(host5.querySelectorAll('[data-param]').length === 3, 'возврат ко всем');
  const blueDot = host5.querySelector('[data-act="pfilter"][data-color="blue"]');
  ok(!!blueDot, 'фильтр по цвету есть');
  blueDot.click();
  await wait(40);
  ok(host5.querySelectorAll('[data-param]').length === 1, 'фильтр по синему оставил один параметр');
  const dotsInCard = host5.querySelectorAll('[data-param] [data-act="pcolor"]');
  ok(dotsInCard.length === 10, 'в карточке десять кнопок маркера (без цвета + 9 цветов)');

  /* ---------- меню: новые разделы ---------- */
  console.log('\n· новые разделы меню конструктора');
  const host6 = B.doc.createElement('div');
  B.doc.body.appendChild(host6);
  const mAct = { rerender: function () { w.SG.views.menu.render(host6, fproj, {}, mAct); } };
  mAct.rerender();
  await wait(60);
  const text6 = host6.textContent;
  ok(text6.indexOf('Постоянные события') >= 0, 'раздел «Постоянные события»');
  ok(text6.indexOf('Триггеры') >= 0, 'раздел «Триггеры»');
  ok(text6.indexOf('Предупреждение при запуске') >= 0, 'раздел «Предупреждение при запуске»');
  ok(text6.indexOf('Тема оформления') >= 0, 'раздел «Тема оформления»');
  ok(text6.indexOf('предельный объём') >= 0 || text6.toLowerCase().indexOf('предельный объём') >= 0, 'настройки инвентаря');

  ok(B.errors.length === 0, 'ошибок в консоли нет' + (B.errors.length ? ': ' + B.errors.slice(0, 3).join(' | ') : ''));

  console.log('\nИтог: ' + pass + ' успешно, ' + fail + ' провалено');
  process.exit(fail ? 1 : 0);
})();

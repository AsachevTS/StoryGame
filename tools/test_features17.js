/* Возможности 1.5.5: шесть недочётов из обратной связи.
   1) ошибка про отсутствующий ресурс — понятный текст, адрес правки и кнопка «Где это?»,
      портрет игрока переведён в предупреждение;
   2) в действиях и инвентаре видны названия предметов, а не «[object Object]»;
   3) группы действий — один раз собрал, потом вставляешь в любую кнопку;
   4) полоса параметра: акцент / зелёный→красный / красный→зелёный, выбор на каждый параметр;
   5) переходы между сценами замедлены;
   6) фоновая музыка не перезапускается, если в новой сцене тот же файл.

   node tools/test_features17.js */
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

function patch(w) {
  w.CompressionStream = globalThis.CompressionStream;
  w.DecompressionStream = globalThis.DecompressionStream;
  w.Response = globalThis.Response;
  w.Blob = globalThis.Blob;
  Object.defineProperty(w, 'localStorage', { value: memStorage(), configurable: true });
  Object.defineProperty(w, 'sessionStorage', { value: memStorage(), configurable: true });
  w.alert = () => { };
  w.confirm = () => true;
}

async function openPage(file) {
  const html = fs.readFileSync(path.join(root, file), 'utf8');
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push('jsdomError: ' + e.message));
  vc.on('error', (...a) => errors.push('console.error: ' + a.join(' ')));
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', resources: 'usable',
    url: 'file://' + path.join(root, file),
    pretendToBeVisual: true, virtualConsole: vc,
    beforeParse: patch
  });
  const w = dom.window;
  await new Promise((res) => { w.addEventListener('load', res); setTimeout(res, 5000); });
  await wait(250);
  return { dom, w, doc: w.document, errors };
}

/* проект собираем из минимума: normalize всё остальное дозаполнит */
function proj(w, extra) {
  const base = {
    format: 'storygame', formatVersion: 2, projectVersion: 2,
    meta: { id: 'f17', title: 'Проверка шести правок' },
    defaultLang: 'ru',
    languages: [{ code: 'ru', name: 'Русский' }, { code: 'en', name: 'English' }],
    chapters: [], params: [], items: [], assets: [], mediaGroups: [],
    persistent: [], triggers: [], actionGroups: [], scenes: [], start: null,
    menu: { transition: 'none', start: { enabled: false } },
    ui: {},
    character: { name: 'Герой', description: 'Базовое описание.' }
  };
  Object.assign(base, extra || {});
  return w.SG.model.normalize(JSON.parse(JSON.stringify(base)));
}

function scene(id, text, buttons) {
  return { id: id, title: text, texts: { ru: text }, buttons: buttons || [] };
}
function btn(id, text, actions, next) {
  const b = { id: id, texts: { ru: text }, actions: actions || [] };
  if (next) b.target = next;   /* у кнопки переход лежит в target */
  return b;
}

function makePlayer(w, project) {
  const rt = w.SG.createRuntime(project);
  rt.start(project.start);
  const host = w.document.createElement('div');
  w.document.body.appendChild(host);
  const api = w.SG.PlayerUI.create({ root: host, project: project, rt: rt, mode: 'play' });
  if (!api.state.started) api.begin();
  return { host: host, api: api, rt: rt };
}

/* поддельный Audio: считаем создания, запуски и паузы */
function fakeAudio(w) {
  const made = [];
  function FA(src) {
    this.src = src;
    this.paused = true;
    this.ended = false;
    this.currentTime = 0;
    this.volume = 1;
    this.loop = false;
    this.plays = 0;
    this.pauses = 0;
    made.push(this);
  }
  FA.prototype.play = function () { this.plays++; this.paused = false; return { catch: function () { } }; };
  FA.prototype.pause = function () { this.pauses++; this.paused = true; };
  w.Audio = FA;
  return made;
}

const hueOf = (css) => {
  const m = /hsl\(\s*(\d+)/.exec(String(css || ''));
  return m ? Number(m[1]) : null;
};

(async () => {
  console.log('\n· страница конструктора');
  const B = await openPage('index.html');
  const w = B.w;

  /* ---------------- 1. проверка ссылок ---------------- */
  console.log('\n[1] проверка: что сломано, где искать и как починить');
  const p1 = proj(w, {
    assets: [],
    ui: { portraitAsset: 'gone_ui' },
    character: { name: 'Герой', description: 'Описание.', portraitAsset: 'gone_char' },
    scenes: [scene('s1', 'Сцена', [])], start: 's1'
  });
  const res1 = w.SG.validate.run(p1);
  const portraitWarn = res1.warnings.filter((x) => x.code === 'missing-portrait')[0];
  ok(!!portraitWarn, 'портрет игрока — предупреждение, а не блокирующая ошибка');
  ok(!res1.errors.some((x) => /портрет игрока/.test(x.msg)), 'ошибка «портрет игрока» больше не появляется');
  ok(!!portraitWarn && /Портрет игрока/.test(portraitWarn.msg), 'в тексте назван именно портрет игрока');
  ok(!!portraitWarn && /gone_ui/.test(portraitWarn.msg), 'в тексте указан пропавший файл');
  ok(!!portraitWarn && /Интерфейс/.test(portraitWarn.msg) && /Портрет игрока/.test(portraitWarn.msg),
    'в тексте сказано, куда идти: «Интерфейс» → «Портрет игрока»');
  ok(!!portraitWarn && /пустой/.test(portraitWarn.msg), 'сказано, что игра запустится, но рамка будет пустой');
  ok(!!portraitWarn && portraitWarn.fix && /Интерфейс/.test(portraitWarn.fix), 'подсказка «что делать» тоже про Интерфейс');
  ok(!!portraitWarn && portraitWarn.go && portraitWarn.go.tab === 'ui' &&
    String(portraitWarn.go.anchor || '').indexOf('portraitAsset') >= 0, 'у предупреждения есть адрес правки (вкладка «Интерфейс»)');

  const faceErr = res1.errors.filter((x) => /лицо персонажа/.test(x.msg))[0];
  ok(!!faceErr, 'лицо персонажа — по-прежнему ошибка');
  ok(!!faceErr && faceErr.go && faceErr.go.tab === 'menu' &&
    String(faceErr.go.anchor || '').indexOf('portraitAsset') >= 0, 'у ошибки лица есть адрес правки (вкладка «Меню»)');
  ok(!!faceErr && /удалённый файл/.test(faceErr.msg) && /Выберите другой файл/.test(faceErr.msg),
    'текст ошибки объясняет причину и что сделать');

  /* отрисовка «Проверки»: кнопка «Где это?» и переход по ней */
  const hostCheck = B.doc.createElement('div');
  B.doc.body.appendChild(hostCheck);
  const goCalls = [];
  w.SG.views.check.render(hostCheck, p1, {}, { goTo: (t) => goCalls.push(t), rerender: function () { } });
  await wait(60);
  /* первая кнопка в списке относится к ошибке лица — берём строку про портрет игрока */
  const portraitRow = Array.from(hostCheck.querySelectorAll('.issue'))
    .filter((r) => /Портрет игрока ссылается/.test(r.textContent))[0];
  const goBtn = portraitRow ? portraitRow.querySelector('[data-go]') : null;
  ok(!!goBtn, 'у строки проверки есть кнопка перехода');
  ok(!!goBtn && /Где это/.test(goBtn.textContent), 'кнопка подписана «Где это?»');
  if (goBtn) {
    goBtn.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await wait(40);
  }
  ok(goCalls.length === 1 && goCalls[0].tab === 'ui', 'нажатие ведёт на вкладку «Интерфейс»');
  ok(goCalls.length === 1 && String(goCalls[0].anchor || '').indexOf('portraitAsset') >= 0,
    'нажатие ведёт к самому полю «Портрет игрока»');

  /* ---------------- 2. предметы в действиях ---------------- */
  console.log('\n[2] предметы в действиях: названия, а не «[object Object]»');
  const p2 = proj(w, {
    items: [{
      id: 'it_sword', category: 'item', visible: true, initial: 0,
      names: { ru: 'Стальной меч', en: 'Steel sword' },
      descriptions: { ru: 'Тяжёлый, но надёжный.', en: 'Heavy but reliable.' }
    }],
    scenes: [scene('s1', 'Двор', [btn('b1', 'Взять меч', [{ t: 'item', id: 'it_sword', op: 'give', value: 1 }])])],
    start: 's1'
  });
  const itemOpts = w.SG.ui.itemOpts(p2, 'it_sword');
  ok(itemOpts.indexOf('Стальной меч') >= 0, 'в выпадающем списке — название предмета');
  ok(itemOpts.indexOf('[object Object]') < 0, 'в списке нет «[object Object]»');

  const hostScene = B.doc.createElement('div');
  B.doc.body.appendChild(hostScene);
  const sceneActions = { rerender: function () { w.SG.views.scene.render(hostScene, p2, { sceneId: 's1' }, sceneActions); }, goTo: function () { } };
  sceneActions.rerender();
  await wait(80);
  const itemSel = Array.from(hostScene.querySelectorAll('select[data-role="id"]'))
    .find((s) => Array.from(s.options).some((o) => o.value === 'it_sword'));
  ok(!!itemSel, 'в редакторе действия есть список предметов');
  ok(!!itemSel && /Стальной меч/.test(itemSel.options[itemSel.selectedIndex] ?
    Array.from(itemSel.options).map((o) => o.textContent).join('|') : ''), 'выбранный предмет подписан названием');
  ok(hostScene.innerHTML.indexOf('[object Object]') < 0, 'во вкладке «Сцена» нет «[object Object]»');

  const described = w.SG.act.describeList([{ t: 'item', id: 'it_sword', op: 'give', value: 1 }], p2);
  ok(String(described).indexOf('Стальной меч') >= 0, 'описание действия называет предмет по имени');
  ok(String(described).indexOf('[object Object]') < 0, 'описание действия без «[object Object]»');

  const P2 = await openPage('player.html');
  const p2play = proj(P2.w, {
    items: [{ id: 'it_sword', category: 'item', visible: true, initial: 3, names: { ru: 'Стальной меч' } }],
    scenes: [scene('s1', 'Двор', [])], start: 's1',
    ui: { showInventory: true, showStats: false }
  });
  const play2 = makePlayer(P2.w, p2play);
  await wait(80);
  ok(play2.host.textContent.indexOf('Стальной меч') >= 0, 'в инвентаре игрока — название предмета');
  ok(play2.host.innerHTML.indexOf('[object Object]') < 0, 'в плеере нет «[object Object]»');

  /* ---------------- 3. группы действий ---------------- */
  console.log('\n[3] группы действий: собрал один раз — вставляешь в любую кнопку');
  const groupProj = (w2, extra) => proj(w2 || w, Object.assign({
    params: [{ id: 'hp', type: 'number', names: { ru: 'Здоровье' }, initial: 10, min: 0, max: 10, visible: true, widget: 'value' }],
    actionGroups: [
      { id: 'ag_hit', name: 'Удар', note: 'минус одно здоровье', actions: [{ t: 'param', id: 'hp', op: 'sub', value: 1 }] },
      { id: 'ag_double', name: 'Двойной удар', actions: [{ t: 'group', groupId: 'ag_hit' }, { t: 'group', groupId: 'ag_hit' }] }
    ],
    scenes: [scene('s1', 'Двор', [btn('b1', 'Двойной', [{ t: 'group', groupId: 'ag_double' }])])],
    start: 's1'
  }, extra || {}));

  const fresh = w.SG.model.newActionGroup('Проверка');
  ok(/^ag_/.test(fresh.id) && fresh.name === 'Проверка' && Array.isArray(fresh.actions) && !fresh.actions.length,
    'новая группа — идентификатор, название и пустой список действий');

  const pg = groupProj(w);
  const pgSaved = JSON.parse(JSON.stringify(pg));   /* снимок до правок через вкладку «Группы» */
  const rt3 = w.SG.createRuntime(pg);
  rt3.start('s1');
  rt3.choose('b1');
  ok(rt3.state.params.hp === 8, 'кнопка выполняет группу, группа — вложенную группу (10 → 8)');

  const flat = w.SG.act.expand([{ t: 'group', groupId: 'ag_double' }], pg);
  ok(flat.length === 2 && flat.every((a) => a.t === 'param'), 'ссылки на группы раскрываются в плоский список действий');

  const selfProj = groupProj(w, {
    actionGroups: [{ id: 'ag_self', name: 'Сама на себя', actions: [{ t: 'group', groupId: 'ag_self' }] }],
    scenes: [scene('s1', 'Двор', [btn('b1', 'Петля', [{ t: 'group', groupId: 'ag_self' }])])]
  });
  ok(w.SG.act.expand([{ t: 'group', groupId: 'ag_self' }], selfProj).length === 0,
    'группа, ссылающаяся на себя, раскрывается в пустой список и не подвешивает проверку');
  const rtLoop = w.SG.createRuntime(selfProj);
  rtLoop.start('s1');
  const loopRes = rtLoop.choose('b1');
  ok(!!loopRes && loopRes.ok !== false, 'выполнение петли завершается, игра не виснет');

  const p3bad = groupProj(w, {
    actionGroups: [
      { id: 'ag_empty', name: 'Пустая', actions: [] },
      { id: 'ag_hit', name: 'Удар', actions: [{ t: 'param', id: 'hp', op: 'sub', value: 1 }] }
    ],
    scenes: [scene('s1', 'Двор', [btn('b1', 'Пропавшая', [{ t: 'group', groupId: 'ag_gone' }])])]
  });
  const res3 = w.SG.validate.run(p3bad);
  ok(res3.warnings.some((x) => x.code === 'empty-group'), 'пустая группа — предупреждение «В группе нет действий»');
  const goneErr = res3.errors.filter((x) => x.code === 'missing-group')[0];
  ok(!!goneErr, 'ссылка на удалённую группу — ошибка');
  ok(!!goneErr && /удалённую группу/.test(goneErr.msg), 'у ошибки понятный текст');
  ok(!!goneErr && goneErr.go && goneErr.go.tab === 'scene', 'у ошибки есть адрес правки');
  ok(res3.stats.actionGroups === 2, ' «Проверка» считает группы действий');

  /* вкладка «Группы» */
  const hostGroups = B.doc.createElement('div');
  B.doc.body.appendChild(hostGroups);
  w.SG.store.init(pg);
  const groupsActions = { rerender: function () { w.SG.views.groups.render(hostGroups, pg, {}, groupsActions); }, goTo: function () { } };
  groupsActions.rerender();
  await wait(80);
  ok(/Группы действий/.test(hostGroups.textContent), 'вкладка «Группы действий» открывается');
  ok(/Двойной удар/.test(hostGroups.textContent), 'в списке видно название группы');
  ok(/Итого при выполнении/.test(hostGroups.textContent), 'видно, что именно выполнится');
  ok(!!hostGroups.querySelector('[data-act="addGroup"]'), 'есть кнопка «+ группа действий»');
  const before = (w.SG.store.project.actionGroups || []).length;
  const addBtn = hostGroups.querySelector('[data-act="addGroup"]');
  if (addBtn) { addBtn.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); await wait(80); }
  ok((w.SG.store.project.actionGroups || []).length === before + 1, 'кнопка добавляет группу в проект');

  /* выбор группы в редакторе действий */
  const hostActs = B.doc.createElement('div');
  B.doc.body.appendChild(hostActs);
  w.SG.ui.actionList(hostActs, [{ t: 'group', groupId: 'ag_double' }], { project: pg, onChange: function () { } });
  await wait(60);
  const gSel = hostActs.querySelector('select[data-role="groupId"]');
  ok(!!gSel, 'в действии есть список «Выполнить группу действий»');
  ok(!!gSel && /Двойной удар/.test(gSel.textContent), 'в списке — названия групп');
  ok(!!gSel && /действ/.test(gSel.textContent), 'рядом с названием — сколько действий в группе');

  const typeSel = Array.from(w.document.querySelectorAll('select[data-role="t"]')).length > 0;
  ok(typeSel, 'тип действия «Выполнить группу действий» доступен в редакторе');

  const rel = w.SG.model.toRelease(pgSaved);
  ok((rel.actionGroups || []).length === 2, 'группы попадают в версию для игрока');
  const rtRel = w.SG.createRuntime(rel);
  rtRel.start('s1');
  rtRel.choose('b1');
  ok(rtRel.state.params.hp === 8, 'в версии для игрока группа тоже выполняется');

  /* сохранение проекта: группы переживают normalize */
  const roundTrip = w.SG.model.normalize(pgSaved);
  ok((roundTrip.actionGroups || []).length === 2, 'группы сохраняются в проекте');
  ok(roundTrip.actionGroups[1].actions[0].t === 'group' && roundTrip.actionGroups[1].actions[0].groupId === 'ag_hit',
    'вложенность групп сохраняется');

  /* ---------------- 4. полосы параметров ---------------- */
  console.log('\n[4] полоса параметра: акцент или переход цвета, выбор на каждый параметр');
  const M = w.SG.model;
  ok(M.paramBar({}) === 'accent', 'по умолчанию полоса акцентная (как было)');
  ok(M.paramBar({ bar: 'greenRed' }) === 'greenRed', 'значение «зелёный → красный» принимается');
  ok(M.paramBar({ bar: 'redGreen' }) === 'redGreen', 'значение «красный → зелёный» принимается');
  ok(M.paramBar({ bar: 'нет такого' }) === 'accent', 'неизвестное значение откатывается на акцент');
  ok(M.PARAM_BARS.length === 3, 'в выборе три варианта: акцент и два направления');

  const greenRedLow = hueOf(M.barColor({ bar: 'greenRed' }, 0, 0, 10));
  const greenRedHigh = hueOf(M.barColor({ bar: 'greenRed' }, 10, 0, 10));
  ok(greenRedLow !== null && greenRedLow > 100, '«зелёный → красный»: на минимуме полоса зелёная');
  ok(greenRedHigh === 0, '«зелёный → красный»: на максимуме полоса красная');
  const redGreenLow = hueOf(M.barColor({ bar: 'redGreen' }, 0, 0, 10));
  const redGreenHigh = hueOf(M.barColor({ bar: 'redGreen' }, 10, 0, 10));
  ok(redGreenLow === 0, '«красный → зелёный»: на минимуме полоса красная');
  ok(redGreenHigh !== null && redGreenHigh > 100, '«красный → зелёный»: на максимуме полоса зелёная');
  ok(M.barColor({ bar: 'accent' }, 5, 0, 10) === '', 'акцентная полоса берёт цвет оформления, а не считает свой');
  const mid = hueOf(M.barColor({ bar: 'greenRed' }, 5, 0, 10));
  ok(mid > 0 && mid < 118, 'в середине шкалы цвет промежуточный, а не крайний');

  const p4 = proj(w, {
    params: [
      { id: 'hp', type: 'number', names: { ru: 'Здоровье' }, initial: 8, min: 0, max: 10, visible: true, widget: 'bar', bar: 'redGreen', color: 'blue' },
      { id: 'hunger', type: 'number', names: { ru: 'Голод' }, initial: 2, min: 0, max: 10, visible: true, widget: 'bar', bar: 'greenRed' }
    ],
    scenes: [scene('s1', 'Двор', [])], start: 's1',
    ui: { showStats: true, showInventory: false }
  });
  const P4 = await openPage('player.html');
  const p4b = proj(P4.w, JSON.parse(JSON.stringify({
    params: p4.params, scenes: p4.scenes, start: 's1', ui: p4.ui
  })));
  const play4 = makePlayer(P4.w, p4b);
  await wait(90);
  const barHealth = play4.host.querySelector('.pg-bar[data-bar="redGreen"]');
  const barHunger = play4.host.querySelector('.pg-bar[data-bar="greenRed"]');
  ok(!!barHealth && !!barHunger, 'у каждой полосы в игре своё направление');
  ok(!!barHealth && /hsl\(/.test(barHealth.innerHTML), 'направление полосы перебивает цветной маркер (полоса цветная)');
  ok(!!play4.host.querySelector('.pg-pdot'), 'цветной маркер остаётся отдельной точкой у названия');

  const hostParams = B.doc.createElement('div');
  B.doc.body.appendChild(hostParams);
  const paramsActions = { rerender: function () { w.SG.views.params(hostParams, p4, {}, paramsActions); }, goTo: function () { } };
  paramsActions.rerender();
  await wait(90);
  const barSelect = hostParams.querySelector('select[data-pf="bar"]');
  ok(!!barSelect, 'в карточке параметра есть выбор направления полосы');
  ok(!!barSelect && /зелёный → красный/.test(barSelect.textContent) && /красный → зелёный/.test(barSelect.textContent),
    'в выборе оба направления подписаны словами');
  ok(!!hostParams.querySelector('[data-bar-preview]'), 'рядом показано, как полоса выглядит');

  const cssPlayer = fs.readFileSync(path.join(root, 'css/player.css'), 'utf8');
  ok(/\.pg-bar\[data-bar="greenRed"\]/.test(cssPlayer) && /linear-gradient/.test(cssPlayer),
    'в оформлении есть градиент для «зелёный → красный»');
  ok(/\.pg-bar\[data-bar="redGreen"\]/.test(cssPlayer), 'в оформлении есть градиент для «красный → зелёный»');

  /* ---------------- 5. переходы ---------------- */
  console.log('\n[5] переходы между сценами замедлены');
  const p5 = proj(w, {
    menu: { transition: 'torch', start: { enabled: false } },
    scenes: [
      scene('s1', 'Первая комната', [btn('b1', 'Дальше', [], 's2')]),
      scene('s2', 'Вторая комната', [])
    ],
    start: 's1'
  });
  const P5 = await openPage('player.html');
  const p5b = proj(P5.w, JSON.parse(JSON.stringify({ menu: p5.menu, scenes: p5.scenes, start: 's1' })));
  const play5 = makePlayer(P5.w, p5b);
  await wait(120);
  ok(play5.host.textContent.indexOf('Первая комната') >= 0, 'стартовая сцена показана');
  play5.rt.choose('b1');
  await wait(280);
  ok(play5.host.textContent.indexOf('Вторая комната') < 0, 'через 0.28 с новая сцена ещё не показана — переход успевает прочитаться');
  ok(!!play5.host.querySelector('.pg-tr'), 'поверх сцены идёт затемнение перехода');
  await wait(700);
  ok(play5.host.textContent.indexOf('Вторая комната') >= 0, 'к 1 с переход закончен и сцена сменилась');
  await wait(420);   /* возврат занавеса идёт до 1.15 с */
  ok(!play5.host.querySelector('.pg-tr'), 'занавес убран');
  ok(play5.api.state.animating === false, 'после перехода управление снова свободно');

  const cssTr = fs.readFileSync(path.join(root, 'css/player.css'), 'utf8');
  ok(/transition: opacity \.56s/.test(cssTr), 'затемнение: 0.56 с вместо прежних 0.33');
  ok(/\.pg-tr\.out \.dark \{ opacity: 0; transition-duration: \.59s/.test(cssTr), 'возврат затемнения: 0.59 с');
  ok(/transition: transform \.60s/.test(cssTr), 'лист: 0.60 с вместо прежних 0.26');
  ok(/transition-duration: \.65s/.test(cssTr), 'возврат листа: 0.65 с');
  ok(/transition: transform \.58s/.test(cssTr), 'створки: 0.58 с вместо прежних 0.3');
  const jsTr = fs.readFileSync(path.join(root, 'js/player_ui.js'), 'utf8');
  ok(/torch: \[560, 1150\]/.test(jsTr), 'тайминги в коде совпадают с оформлением (затемнение 560/1150 мс)');
  ok(/page: \[600, 1250\]/.test(jsTr) && /doors: \[470, 1050\]/.test(jsTr), 'лист и створки тоже замедлены');

  /* ---------------- 6. фоновая музыка ---------------- */
  console.log('\n[6] та же фоновая музыка в новой сцене — играет дальше без паузы и старта заново');
  const P6 = await openPage('player.html');
  const made = fakeAudio(P6.w);
  const p6 = proj(P6.w, {
    assets: [
      { id: 'mus_hall', name: 'hall.mp3', kind: 'audio', mime: 'audio/mpeg', data: 'data:audio/mpeg;base64,AAAA' },
      { id: 'mus_forest', name: 'forest.mp3', kind: 'audio', mime: 'audio/mpeg', data: 'data:audio/mpeg;base64,BBBB' }
    ],
    menu: { transition: 'none', start: { enabled: false } },
    scenes: [
      { id: 's1', title: 'Зал', texts: { ru: 'Зал' }, media: { audio: { asset: 'mus_hall', volume: 0.5, loop: true } }, buttons: [btn('b1', 'В коридор', [], 's2')] },
      { id: 's2', title: 'Коридор', texts: { ru: 'Коридор' }, media: { audio: { asset: 'mus_hall', volume: 0.8, loop: true } }, buttons: [btn('b1', 'В лес', [], 's3')] },
      { id: 's3', title: 'Лес', texts: { ru: 'Лес' }, media: { audio: { asset: 'mus_forest', volume: 1, loop: true } }, buttons: [] }
    ],
    start: 's1'
  });
  const play6 = makePlayer(P6.w, p6);
  await wait(120);
  ok(made.length === 1, 'в первой сцене музыка запущена один раз');
  const first = made[0];
  ok(!!first && first.plays === 1, 'первый файл действительно играет');
  ok(!!first && first.paused === false, 'звук не на паузе');
  first.currentTime = 7.5;   /* как будто трек уже играет 7 секунд */

  play6.rt.choose('b1');
  await wait(160);
  ok(play6.host.textContent.indexOf('Коридор') >= 0, 'перешли в коридор — там тот же файл');
  ok(made.length === 1, 'новый проигрыватель для того же файла не создаётся');
  ok(first.plays === 1, 'файл не начинается заново');
  ok(first.pauses === 0, 'файл не ставится на паузу');
  ok(first.currentTime === 7.5, 'позиция воспроизведения сохранилась (не сброшена в ноль)');
  ok(first.volume === 0.8, 'громкость новой сцены применилась без перезапуска');
  ok(first.loop === true, 'зацикливание продолжает работать');

  play6.rt.choose('b1');
  await wait(160);
  ok(made.length === 2, 'для другого файла создаётся новый проигрыватель');
  ok(first.paused === true, 'прежний файл остановлен');
  ok(made[1].plays === 1, 'новый файл начал играть');
  ok(play6.host.textContent.indexOf('Лес') >= 0, 'третья сцена показана');

  /* ---------------- итоги ---------------- */
  console.log('\nИтог: ' + pass + ' успешно, ' + fail + ' провалено');
  const errs = B.errors.concat(P2.errors, P4.errors, P5.errors, P6.errors);
  if (errs.length) console.log('ошибки jsdom: ' + errs.slice(0, 5).join(' | '));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('СБОЙ ТЕСТА: ' + (e && e.stack || e)); process.exit(1); });

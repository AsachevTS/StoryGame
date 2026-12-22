/* Возможности 1.5.8:
   1) «Изменить предмет» разделён на предметы / навыки / достижения / изменения;
   2) формулы и условия в действиях с параметрами (примеры с выносливостью, здоровьем, фонариком);
   3) условия триггеров сохраняются (включая смену имени и сохранение/загрузку);
   4) новые элементы — в группе «-- без раздела --» сверху, затем переезжают в выбранный раздел;
   5) предпросмотр сцены — большое растягиваемое окно;
   6) сторона выхода связи на карте задаётся у кнопки;
   7) высота картинки локации в настройках игрока.
   node tools/test_features20.js */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  ✔ ' + l); } else { fail++; console.log('  ✘ ' + l); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms || 60));
const near = (a, b) => Math.abs(Number(a) - Number(b)) < 1e-9;

(async function () {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push('jsdomError: ' + e.message));
  vc.on('error', (...a) => errors.push('console.error: ' + a.join(' ')));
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
    beforeParse: (w0) => {
      Object.defineProperty(w0, 'localStorage', { value: ls, configurable: true });
      Object.defineProperty(w0, 'sessionStorage', { value: mem(), configurable: true });
      w0.alert = () => { };
      w0.confirm = () => true;
    }
  });
  const w = dom.window;
  await new Promise((res) => { w.addEventListener('load', res); setTimeout(res, 4000); });
  await wait(300);
  const SG = w.SG, M = SG.model;
  const q = (s) => w.document.querySelector(s);
  const qa = (s) => Array.from(w.document.querySelectorAll(s));
  const click = (el) => { if (!el) throw new Error('элемент не найден: ' + el); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); };
  const change = (el, value) => { if (!el) throw new Error('поле не найдено'); if (value !== undefined) el.value = value; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
  const input = (el, value) => { if (!el) throw new Error('поле не найдено'); el.value = value; el.dispatchEvent(new w.Event('input', { bubbles: true })); };

  const baseProject = () => M.normalize({
    meta: { title: 'Проверка 1.5.8' }, defaultLang: 'ru', start: 's1',
    params: [
      { id: 'p_hp', names: { ru: 'Здоровье' }, type: 'number', initial: 100, min: 0, max: 100 },
      { id: 'p_sta', names: { ru: 'Выносливость' }, type: 'number', initial: 20, min: 0, max: 50 }
    ],
    items: [
      { id: 'i_flash', names: { ru: 'Фонарик' }, category: 'item', initial: 0 },
      { id: 'sk_stealth', names: { ru: 'Скрытность' }, category: 'skill', initial: 0 },
      { id: 'ach_first', names: { ru: 'Первый шаг' }, category: 'achievement', initial: 0 },
      { id: 'st_confidence', names: { ru: 'Уверенность' }, category: 'status', initial: 0 }
    ],
    scenes: [
      { id: 's1', title: 'Начало', texts: { ru: 'Начало' }, pos: { x: 80, y: 80 },
        buttons: [
          { id: 'b_right', texts: { ru: 'Вправо' }, action: 'goto', target: 's2', mapSide: 'right' },
          { id: 'b_down', texts: { ru: 'Вниз' }, action: 'goto', target: 's3', mapSide: 'bottom' }
        ] },
      { id: 's2', title: 'Справа', texts: { ru: 'Справа' }, pos: { x: 420, y: 80 }, buttons: [] },
      { id: 's3', title: 'Снизу', texts: { ru: 'Снизу' }, pos: { x: 80, y: 340 }, buttons: [] }
    ]
  });

  /* ---------- 1. Разделение действий над элементами ---------- */
  console.log('\n[1] Действия: предметы, навыки, достижения, изменения — раздельно');
  ok(SG.act.types.some((x) => x.id === 'skill' && /навык/i.test(x.label)), 'в списке действий есть «Изменить навык»');
  ok(SG.act.types.some((x) => x.id === 'achievement' && /достижение/i.test(x.label)), 'в списке действий есть «Изменить достижение»');
  ok(SG.act.template('skill').t === 'skill' && SG.act.template('achievement').t === 'achievement', 'шаблоны действий создают отдельные типы');
  const p1 = baseProject();
  const rt1 = SG.createRuntime(p1);
  rt1.start('s1');
  rt1.runActions([
    { t: 'skill', id: 'sk_stealth', op: 'give', value: 1 },
    { t: 'achievement', id: 'ach_first', op: 'give', value: 1 },
    { t: 'item', id: 'i_flash', op: 'give', value: 1 },
    { t: 'status', id: 'st_confidence', op: 'give', value: 1 }
  ], 'test');
  ok(rt1.state.items.sk_stealth === 1 && rt1.state.items.ach_first === 1 && rt1.state.items.i_flash === 1 && rt1.state.items.st_confidence === 1,
    'рантайм выполняет действия всех четырёх видов');
  rt1.runActions([{ t: 'skill', id: 'sk_stealth', op: 'take', value: 1 }], 'test');
  ok(rt1.state.items.sk_stealth === 0, 'навык забирается отдельным действием');
  ok(SG.ui.itemOpts(p1, null, 'skill').indexOf('Скрытность') >= 0 && SG.ui.itemOpts(p1, null, 'skill').indexOf('Фонарик') < 0,
    'в действии «навык» список содержит только навыки');
  ok(SG.ui.itemOpts(p1, null, 'achievement').indexOf('Первый шаг') >= 0 && SG.ui.itemOpts(p1, null, 'achievement').indexOf('Скрытность') < 0,
    'в действии «достижение» список содержит только достижения');
  const oldRaw = { meta: { title: 'Старый проект' }, start: 's1',
    items: [{ id: 'sk_old', names: { ru: 'Старый навык' }, category: 'skill', initial: 0 }],
    scenes: [{ id: 's1', texts: { ru: 'x' }, buttons: [{ id: 'b1', texts: { ru: 'x' }, action: 'none', actions: [{ t: 'item', id: 'sk_old', op: 'give', value: 1 }] }] }] };
  const oldNorm = M.normalize(oldRaw);
  ok(oldNorm.scenes[0].buttons[0].actions[0].t === 'skill', 'старое действие «предмет» для навыка мигрирует в «навык»');
  ok(SG.act.describe({ t: 'achievement', id: 'ach_first', op: 'give', value: 1 }, p1).indexOf('Первый шаг') >= 0, 'описание действия достижения читаемое');

  /* ---------- 2. Формулы и условия в параметрах ---------- */
  console.log('\n[2] Параметры: формула + условие + ветка «иначе»');
  const rt2 = SG.createRuntime(p1);
  rt2.start('s1');
  rt2.state.params.p_hp = 100; rt2.state.params.p_sta = 20;
  const condSta = { op: 'and', items: [{ t: 'param', id: 'p_sta', cmp: '>', value: 0 }] };
  SG.act.apply({ t: 'param', id: 'p_hp', op: 'sub', value: '50 - [Выносливость]', cond: condSta }, rt2);
  ok(rt2.state.params.p_hp === 70, 'Выносливость 20 > 0: Здоровье 100 − (50 − 20) = 70');
  rt2.state.params.p_sta = 0;
  SG.act.apply({ t: 'param', id: 'p_hp', op: 'sub', value: '50 - [Выносливость]', cond: condSta }, rt2);
  ok(rt2.state.params.p_hp === 70, 'Выносливость 0: условие не выполнено — здоровье не изменилось');
  rt2.state.params.p_sta = 20;
  const condFlash = { op: 'and', items: [{ t: 'item', id: 'i_flash', cmp: '>=', value: 1 }] };
  SG.act.apply({ t: 'param', id: 'p_sta', op: 'sub', value: 1, cond: condFlash, elseValue: 3 }, rt2);
  ok(rt2.state.params.p_sta === 17, 'без фонарика: Выносливость 20 − 3 = 17');
  rt2.state.items.i_flash = 1;
  SG.act.apply({ t: 'param', id: 'p_sta', op: 'sub', value: 1, cond: condFlash, elseValue: 3 }, rt2);
  ok(rt2.state.params.p_sta === 16, 'с фонариком: Выносливость 17 − 1 = 16');
  SG.act.apply({ t: 'param', id: 'p_hp', op: 'set', value: '[p:Выносливость] / 2 + 5' }, rt2);
  ok(near(rt2.state.params.p_hp, 13), 'формула [p:Выносливость] / 2 + 5 = 13');
  SG.act.apply({ t: 'param', id: 'p_hp', op: 'add', value: '[i:Фонарик] * 2' }, rt2);
  ok(rt2.state.params.p_hp === 15, 'формула с количеством предмета: [i:Фонарик] * 2 = 2');
  ok(SG.act.checkFormula('50 - [Нет такого]', p1) !== null, 'проверка формулы ловит несуществующее имя');
  ok(/деление на ноль/.test(String(SG.act.checkFormula('10 / 0', p1))) && (function () { try { SG.act.evalFormula('10 / 0', rt2); return false; } catch (e) { return /деление на ноль/.test(e.message); } })(), 'деление на ноль — понятная ошибка и в проверке, и в игре');
  ok(SG.act.checkFormula('50 - [Выносливость]', p1) === null, 'корректная формула проходит проверку');
  ok(SG.act.describe({ t: 'param', id: 'p_hp', op: 'sub', value: '50 - [Выносливость]', cond: condSta, elseValue: 0 }, p1).indexOf('если') >= 0, 'описание действия показывает условие');

  /* ---------- 2b. Конструктор: формула и условие в действии с параметром ---------- */
  console.log('\n[2b] Конструктор: формула и условие в действии «Изменить параметр»');
  const p2ui = baseProject();
  SG.app.applyProject(p2ui); await wait(120);
  SG.app.setTab('menu'); await wait(150);
  click(q('#content [data-act="addPersistent"]')); await wait(120);
  const perHost = q('#content [data-per-actions="0"]');
  click(perHost.querySelector('[data-act="add"]')); await wait(120);
  let rowUi = perHost.querySelector('.cond-row[data-i="0"]');
  ok(!!rowUi, 'действие добавлено в постоянное событие');
  const actIdBefore = SG.store.project.persistent[0].actions[0].id;
  const valInp = rowUi.querySelector('[data-role="value"]');
  ok(valInp && /формул/i.test(valInp.placeholder), 'поле значения подсказывает, что можно писать формулу');
  change(valInp, '50 - [Выносливость]'); await wait(60);
  ok(SG.store.project.persistent[0].actions[0].value === '50 - [Выносливость]', 'формула записана в действие');
  const condOn = perHost.querySelector('.cond-row[data-i="0"] [data-role="condOn"]');
  condOn.checked = true; condOn.dispatchEvent(new w.Event('change', { bubbles: true })); await wait(120);
  ok(!!SG.store.project.persistent[0].actions[0].cond, 'галочка «по условию» создаёт условие у действия');
  const actCondHost = perHost.querySelector('[data-act-cond="0"]');
  ok(!!actCondHost && !!perHost.querySelector('[data-role="elseValue"]'), 'появились редактор условия и поле «иначе»');
  click(actCondHost.querySelector('[data-act="addCond"]')); await wait(80);
  ok(SG.store.project.persistent[0].actions[0].cond.items.length === 1, 'условие действия добавляется');
  const condRowUi = perHost.querySelector('[data-act-cond="0"] .cond-row');
  change(condRowUi.querySelector('[data-role="cmp"]'), '>'); await wait(60);
  const actNow = SG.store.project.persistent[0].actions[0];
  ok(actNow.cond.items[0].cmp === '>' && actNow.id === actIdBefore && actNow.value === '50 - [Выносливость]', 'правка условия не портит само действие (id и формула на месте)');
  const elseInp = perHost.querySelector('.cond-row[data-i="0"] [data-role="elseValue"]');
  change(elseInp, '3'); await wait(60);
  ok(SG.store.project.persistent[0].actions[0].elseValue === '3', 'ветка «иначе» сохраняется');
  ok(SG.act.describe(SG.store.project.persistent[0].actions[0], SG.store.project).indexOf('иначе') >= 0, 'действие описывается с условием и веткой «иначе»');

  /* ---------- 3. Условия триггеров сохраняются ---------- */
  console.log('\n[3] Триггеры: условие сохраняется и переживает переименование/сохранение');
  const p3 = M.normalize({
    meta: { title: 'Триггеры' }, start: 's1',
    params: [
      { id: 'p_a', name: 'A', type: 'number', initial: 0 },
      { id: 'p_b', name: 'B', type: 'number', initial: 0 },
      { id: 'p_c', name: 'C', type: 'number', initial: 0 }
    ],
    scenes: [{ id: 's1', title: 'Начало', texts: { ru: 'Начало' }, buttons: [] },
             { id: 's_end', title: 'Финал', texts: { ru: 'Финал' }, isEnd: true, buttons: [] }]
  });
  SG.app.applyProject(p3); await wait(120);
  SG.app.setTab('menu'); await wait(150);
  const trgSec = qa('#content .section').find((s) => s.querySelector('.sec-head') && s.querySelector('.sec-head').textContent.indexOf('Триггеры') >= 0);
  click(trgSec.querySelector('[data-act="addTrigger"]')); await wait(120);
  const pr = SG.store.project;
  ok(pr.triggers[0].cond && pr.triggers[0].cond.op === 'and', 'у нового триггера условие сразу объект');
  for (const id of ['p_a', 'p_b', 'p_c']) {
    click(q('#content [data-trg-cond="0"] [data-act="addCond"]')); await wait(40);
    const rows = qa('#content [data-trg-cond="0"] .cond-row');
    change(rows[rows.length - 1].querySelector('[data-role="id"]'), id); await wait(40);
  }
  change(q('#content [data-trg-scene="0"]'), 's_end'); await wait(50);
  ok(pr.triggers[0].cond.items.length === 3 && pr.triggers[0].cond.items.map((x) => x.id).join(',') === 'p_a,p_b,p_c', 'три условия записаны в триггер');
  const nameInput = q('#content [data-trg-name="0"]');
  nameInput.value = 'Финал игры'; change(nameInput); await wait(120);
  ok(SG.store.project.triggers[0].cond.items.length === 3, 'после смены имени условия на месте');
  const round = M.normalize(JSON.parse(JSON.stringify(SG.store.project)));
  ok(round.triggers[0].cond && round.triggers[0].cond.items.length === 3, 'после сохранения/загрузки (JSON) условия на месте');
  const rt3 = SG.createRuntime(round);
  rt3.start('s1');
  ok(rt3.state.scene === 's1', 'на старте триггер не срабатывает — ни одно условие не выполнено');
  rt3.setParam('p_a', 1); rt3.setParam('p_b', 1); rt3.tick();
  ok(rt3.state.scene === 's1', 'два из трёх — перехода нет');
  rt3.setParam('p_c', 1); rt3.tick();
  ok(rt3.state.scene === 's_end', 'все три — переход в финал');

  /* ---------- 4. Новый элемент — сверху в «-- без раздела --» ---------- */
  console.log('\n[4] Предметы: новый элемент сверху, в группе «--», затем переезжает в раздел');
  const p4 = baseProject();
  SG.app.applyProject(p4); await wait(120);
  SG.app.setTab('items'); await wait(150);
  const beforeCount = SG.store.project.items.length;
  click(q('#content [data-act="add"]')); await wait(150);
  const added = SG.store.project.items[0];
  ok(SG.store.project.items.length === beforeCount + 1 && added.category === '', 'новый элемент создан первым в списке и без раздела');
  const sections = qa('#content .section');
  const firstSec = sections[0];
  ok(firstSec.querySelector('.sec-head').textContent.indexOf('-- без раздела --') >= 0, 'группа «-- без раздела --» — первая на странице');
  ok(!!firstSec.querySelector('[data-item="' + added.id + '"]'), 'новый элемент показан в этой группе');
  const catSel = firstSec.querySelector('[data-item="' + added.id + '"] [data-if="category"]');
  ok(catSel && catSel.value === '' && catSel.querySelector('option[value=""]'), 'в карточке категория «--» и её можно выбрать');
  change(catSel, 'skill'); await wait(150);
  const moved = SG.store.project.items.find((x) => x.id === added.id);
  ok(moved.category === 'skill', 'после выбора раздела элемент получил категорию «навык»');
  const skillSec = qa('#content .section').find((s) => s.querySelector('.sec-head').textContent.indexOf('Навыки') >= 0);
  ok(skillSec && !!skillSec.querySelector('[data-item="' + added.id + '"]'), 'элемент переехал в раздел «Навыки»');
  ok(!qa('#content .section').some((s) => s.querySelector('.sec-head').textContent.indexOf('-- без раздела --') >= 0), 'группа «--» исчезла, когда пуста');

  /* ---------- 5. Предпросмотр сцены ---------- */
  console.log('\n[5] Предпросмотр сцены: большое растягиваемое окно');
  const p5 = baseProject();
  SG.app.applyProject(p5); await wait(120);
  SG.app.setTab('scene'); await wait(180);
  const prevBtn = q('#content [data-act="preview"]');
  ok(!!prevBtn, 'кнопка «Предпросмотр» на месте');
  click(prevBtn); await wait(120);
  const modal = q('.modal.modal-preview');
  ok(!!modal, 'окно предпросмотра получило класс modal-preview');
  ok(modal.classList.contains('resizable') && !!modal.querySelector('.modal-resize'), 'окно можно растягивать (есть уголок-ручка)');
  ok(!!modal.querySelector('.preview-stage .pg'), 'внутри предпросмотра — плеер сцены');
  const grip = modal.querySelector('.modal-resize');
  const mdown = new w.MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: 100, clientY: 100 });
  grip.dispatchEvent(mdown);
  w.document.dispatchEvent(new w.MouseEvent('mousemove', { bubbles: true, clientX: 400, clientY: 300 }));
  w.document.dispatchEvent(new w.MouseEvent('mouseup', { bubbles: true }));
  ok(modal.style.width && modal.style.height, 'перетаскивание уголка меняет размер окна: ' + modal.style.width + ' × ' + modal.style.height);
  click(modal.querySelector('[data-close]')); await wait(50);
  ok(!q('.modal.modal-preview'), 'окно закрывается');

  /* ---------- 6. Сторона выхода связи на карте ---------- */
  console.log('\n[6] Карта: сторона выхода связи задаётся у кнопки');
  const p6 = baseProject();
  SG.app.applyProject(p6); await wait(120);
  SG.app.setTab('scene'); await wait(150);
  const sideSel = q('#content [data-btn-id="b_right"] [data-btn-field="mapSide"]');
  ok(!!sideSel && sideSel.value === 'right', 'в редакторе кнопки есть выбор «Выход на карте»');
  change(sideSel, 'bottom'); await wait(80);
  ok(SG.store.project.scenes[0].buttons.find((b) => b.id === 'b_right').mapSide === 'bottom', 'выбранная сторона сохраняется у кнопки');
  change(sideSel, 'right'); await wait(80);
  SG.app.setTab('map'); await wait(200);
  const edges = SG.views.map.collectEdges(SG.store.project).filter((e) => e.from === 's1');
  ok(edges.length === 2 && edges[0].side === 'right' && edges[1].side === 'bottom', 'у связей есть стороны right и bottom');
  const paths = qa('#content .map-svg path[data-edge]');
  ok(paths.length === 2, 'на карте две связи');
  const dRight = paths[0].getAttribute('d'), dBottom = paths[1].getAttribute('d');
  ok(/^M 290 128 /.test(dRight), 'связь «вправо» выходит из правого края карточки: ' + dRight.slice(0, 22));
  ok(/^M 185 176 /.test(dBottom), 'связь «вниз» выходит из нижнего края карточки: ' + dBottom.slice(0, 22));
  ok(dRight !== dBottom, 'линии идут по-разному');

  /* ---------- 7. Высота картинки локации в настройках игрока ---------- */
  console.log('\n[7] Настройки игрока: высота картинки локации');
  const p7 = baseProject();
  p7.ui.mediaHeight = 360;
  const root7 = w.document.createElement('div');
  root7.style.height = '700px'; root7.style.width = '1000px';
  w.document.body.appendChild(root7);
  const rt7 = SG.createRuntime(p7);
  SG.PlayerUI.create({ root: root7, project: p7, rt: rt7, mode: 'play' });
  rt7.start('s1');
  await wait(150);
  const pg = root7.querySelector('.pg');
  ok(pg.dataset.mediaH === '1' && pg.style.getPropertyValue('--p-media-h') === '360px', 'значение автора (360 px) применяется как высота картинки локации');
  const settingsBtn = root7.querySelector('.pg-menu [data-m="settings"]');
  ok(!!settingsBtn, 'в меню игры есть кнопка «Настройки»');
  click(settingsBtn); await wait(80);
  const range = w.document.querySelector('#pg-media-h');
  const auto = w.document.querySelector('#pg-media-auto');
  ok(!!range && !!auto, 'в настройках есть ползунок высоты и галочка «авто»');
  ok(range.min === '120' && range.max === '800', 'ползунок высоты: 120…800 px');
  input(range, '520'); await wait(60);
  ok(pg.style.getPropertyValue('--p-media-h') === '520px' && pg.dataset.mediaH === '1', 'игрок выбрал 520 px — картинка локации стала 520 px');
  const saved = JSON.parse(w.localStorage.getItem('sgb:player-settings') || '{}');
  ok(saved.mediaHeight === 520, 'высота сохранена в настройках игрока');
  auto.checked = true; auto.dispatchEvent(new w.Event('change', { bubbles: true })); await wait(60);
  ok(!pg.dataset.mediaH && pg.style.getPropertyValue('--p-media-h') === '', 'галочка «авто» возвращает подгонку по размеру окна');
  const saved2 = JSON.parse(w.localStorage.getItem('sgb:player-settings') || '{}');
  ok(saved2.mediaHeight === 0, 'режим «авто» сохранён (0)');
  root7.remove();

  console.log('\nИтог: ' + pass + ' успешно, ' + fail + ' провалено');
  if (errors.length) console.log('Ошибки консоли: ' + errors.slice(0, 3).join(' | '));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

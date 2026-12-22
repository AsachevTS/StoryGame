/* Доработки 1.5.13 (2 пункта):
   1) действие и событие «Вывести текст»: окно с большим текстовым полем и кнопкой «ОК», пока кнопка не нажата —
      остальные действия ждут (не всплывающее сообщение);
   2) карта: контроллер «По сетке» — блоки выравниваются по мелкой сетке (шаг по умолчанию 0,2 · 20 px при 100%).
   node tools/test_features25.js */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  \u2714 ' + l); } else { fail++; console.log('  \u2718 ' + l); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms || 80));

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
  await wait(300);
  return { dom, w, doc: w.document, errors };
}

/* ---------- общие помощники ---------- */
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function baseProject(w, extra) {
  const p = w.SG.model.newProject('Проверка 1.5.13');
  Object.assign(p, extra || {});
  return w.SG.model.normalize(p);
}

function playHost(w, project) {
  const rt = w.SG.createRuntime(project);
  rt.start(project.start);
  const host = w.document.createElement('div');
  w.document.body.appendChild(host);
  const api = w.SG.PlayerUI.create({ root: host, project: project, rt: rt, mode: 'play' });
  if (!api.state.started) api.begin();
  return { host, api, rt };
}

(async function () {
  /* ================== РЕДАКТОР ================== */
  console.log('\n[Редактор] действие «Вывести текст» и поле в карточке сцены');
  const E = await openPage('index.html');
  const w = E.w, SG = w.SG, M = SG.model, UI = SG.ui, doc = E.doc;
  const q = (s) => doc.querySelector(s);
  const qa = (s) => Array.from(doc.querySelectorAll(s));
  const click = (el) => { if (!el) throw new Error('нет элемента для клика'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); };
  const change = (el, value) => {
    if (value !== undefined) el.value = value;
    el.dispatchEvent(new w.Event('change', { bubbles: true }));
  };
  const inputEv = (el, value) => { el.value = value; el.dispatchEvent(new w.Event('input', { bubbles: true })); };
  const tab = async (name) => { click(q('#tabs button[data-tab="' + name + '"]')); await wait(140); };
  const fresh = (mut) => {
    const p = M.newProject('Проверка 1.5.13');
    if (mut) mut(p);
    SG.app.applyProject(M.normalize(p));
    return SG.store.project;
  };

  ok(SG.act.types.some((t) => t.id === 'text' && /текст/i.test(t.label)), 'в списке действий есть «Вывести текст»');
  ok(SG.act.types.some((t) => t.id === 'msg' && /сообщение/i.test(t.label)), 'всплывающее «Вывести сообщение» осталось отдельным пунктом');
  const tpl = SG.act.template('text');
  ok(tpl.t === 'text' && tpl.texts && typeof tpl.texts === 'object', 'шаблон действия: { t: "text", texts: {} }');

  /* карточка сцены: кнопка с действием «вывести текст» */
  let proj = fresh((p) => {
    p.params = [{ id: 'p_hp', name: 'Здоровье', names: { ru: 'Здоровье' }, type: 'number', initial: 10, min: 0, max: 20, visible: true }];
    p.scenes[0].buttons = [{
      id: 'b_go', texts: { ru: 'Осмотреть' }, action: 'goto', target: 's2', visibility: 'always', conditions: null,
      actions: [{ t: 'text', texts: { ru: 'Длинный текст первого события' } }, { t: 'param', id: 'p_hp', op: 'add', value: 1 }]
    }];
    p.scenes.push({ id: 's2', title: 'Далее', texts: { ru: 'Сцена два' }, pos: { x: 420, y: 120 }, buttons: [] });
  });
  await tab('scene');
  SG.store.view.sceneId = proj.scenes[0].id;
  SG.app.render ? SG.app.render() : null;
  await wait(60);
  /* открываем карточку кнопки, если она свёрнута */
  const openBtn = qa('#content [data-btn-open], #content .btn-card-toggle, #content button').find((b) => /действ/i.test(b.textContent) && b.closest('[data-btn]'));
  const btnRow = q('#content [data-btn-id="b_go"]');
  ok(!!btnRow, 'кнопка сцены в редакторе есть');
  /* раскрываем действия кнопки: в view_scene действия кнопки показываются на панели «Действия» */
  await tab('scene');
  await wait(80);

  /* напрямую проверяем UI.actionList для текста */
  const hostA = doc.createElement('div');
  doc.body.appendChild(hostA);
  const list = [{ t: 'text', texts: { ru: 'Абзац длинного текста' } }];
  UI.actionList(hostA, list, { project: proj, onChange: () => { } });
  const row0 = hostA.querySelector('.cond-row[data-i="0"]');
  ok(!!row0, 'строка действия «текст» отрисована');
  const selT = row0 && row0.querySelector('select[data-role="t"]');
  ok(!!selT && selT.value === 'text', 'в строке выбран тип «вывести текст»');
  const ta = row0 && row0.querySelector('textarea[data-role="msgtext"][data-lang="ru"]');
  ok(!!ta, 'у действия есть текстовое поле по языкам');
  ok(!!ta && Number(ta.getAttribute('rows')) >= 4, 'поле большого объёма (rows=' + (ta && ta.getAttribute('rows')) + ', не 2 строки сообщения)');
  ok(!!ta && ta.value === 'Абзац длинного текста', 'текст действия показан в поле');
  ok(!!row0 && row0.classList.contains('wide'), 'строка действия растянута на всю ширину (wide)');
  inputEv(ta, 'Изменённый большой текст');
  change(ta, 'Изменённый большой текст');
  ok(list[0].texts.ru === 'Изменённый большой текст', 'правка поля сохраняется в тексты действия');

  /* переключение типа действия: сообщение → текст → сообщение */
  const hostB = doc.createElement('div');
  doc.body.appendChild(hostB);
  const listB = [{ t: 'msg', texts: { ru: 'Коротко' } }];
  UI.actionList(hostB, listB, { project: proj, onChange: () => { } });
  let r = hostB.querySelector('.cond-row[data-i="0"]');
  let taB = r.querySelector('textarea[data-role="msgtext"]');
  ok(Number(taB.getAttribute('rows')) === 2, 'у всплывающего сообщения поле осталось маленьким (rows=2)');
  change(r.querySelector('select[data-role="t"]'), 'text');
  r = hostB.querySelector('.cond-row[data-i="0"]');
  ok(listB[0].t === 'text' && listB[0].texts && listB[0].texts.ru === undefined, 'переключение типа на «вывести текст» даёт пустой шаблон');
  taB = r.querySelector('textarea[data-role="msgtext"]');
  ok(!!taB && Number(taB.getAttribute('rows')) >= 4, 'после переключения поле снова большое');
  change(r.querySelector('select[data-role="t"]'), 'msg');
  r = hostB.querySelector('.cond-row[data-i="0"]');
  ok(listB[0].t === 'msg' && Number(r.querySelector('textarea[data-role="msgtext"]').getAttribute('rows')) === 2, 'обратное переключение на сообщение возвращает компактное поле');

  /* описание действия для проверки и ИИ */
  ok(/текст «Абзац/i.test(SG.act.describe({ t: 'text', texts: { ru: 'Абзац длинного текста' } }, proj)), 'описание действия говорит «текст «…»»');

  /* валидатор: пустой большой текст и отсутствие перевода */
  const vp = M.newProject('Проверка 1.5.13');
  vp.scenes[0].buttons = [{ id: 'b1', texts: { ru: 'Кнопка' }, action: 'goto', target: null, visibility: 'always', actions: [{ t: 'text', texts: { ru: '   ' } }] }];
  const vRes = SG.validate.run(M.normalize(vp));
  const wEmpty = (vRes.warnings || []).find((x) => x.code === 'empty-text');
  ok(!!wEmpty && /Пустой большой текст/i.test(wEmpty.msg || wEmpty.text || ''), 'проверка предупреждает о пустом большом тексте');
  vp.languages = [{ code: 'ru', name: 'Русский' }, { code: 'en', name: 'English' }];
  vp.scenes[0].buttons[0].actions = [{ t: 'text', texts: { ru: 'Есть текст' } }];
  const vRes2 = SG.validate.run(M.normalize(vp));
  ok((vRes2.warnings || []).some((x) => x.code === 'missing-text-translation'), 'проверка предупреждает о большом тексте без перевода');

  /* ================== РАНТАЙМ: ПОРЯДОК ВЫПОЛНЕНИЯ ================== */
  console.log('\n[Рантайм] «вывести текст» останавливает очередь до нажатия «ОК»');
  let P = await openPage('player.html');
  let pw = P.w;
  const mk = (mut) => {
    const p = pw.SG.model.newProject('Проверка текста');
    if (mut) mut(p);
    return pw.SG.model.normalize(p);
  };
  /* сцена 1, кнопка: текст → параметр +1 → переход на s2 */
  const pRun = mk((p) => {
    p.params = [{ id: 'p_x', name: 'X', type: 'number', initial: 0, visible: true }];
    p.scenes[0].buttons = [{ id: 'b1', texts: { ru: 'Читать' }, action: 'goto', target: 's2', visibility: 'always',
      actions: [
        { t: 'text', texts: { ru: 'Глава первая.\n\nДлинный текст.' } },
        { t: 'param', id: 'p_x', op: 'add', value: 5 },
        { t: 'msg', texts: { ru: 'После текста' } }
      ] }];
    p.scenes.push({ id: 's2', title: 'Вторая', texts: { ru: 'Вторая сцена' }, pos: { x: 400, y: 100 }, buttons: [] });
  });
  let rt = pw.SG.createRuntime(pRun);
  rt.start(pRun.start);
  let res = rt.choose('b1');
  ok(res.ok === true, 'выбор кнопки с текстом проходит');
  const dlgs = rt.drainDialogs();
  ok(dlgs.length === 1 && dlgs[0].texts.ru === 'Глава первая.\n\nДлинный текст.', 'в очереди игрока ровно одно окно с большим текстом');
  ok(rt.state.params.p_x === 0, 'действие после текста ещё не выполнено (параметр не изменился)');
  ok(rt.state.scene === pRun.start, 'переход в следующую сцену ещё не произошёл');
  ok(rt.hasPending() === true, 'рантайм помнит остаток очереди');
  ok(rt.drainMessages().length === 0, 'сообщение после текста тоже ждёт');
  /* «ОК» */
  ok(rt.resumePending() === true, 'после «ОК» очередь продолжилась');
  ok(rt.state.params.p_x === 5, 'действие после текста выполнено после «ОК»');
  ok(rt.state.scene === 's2', 'переход произошёл после «ОК»');
  const after = rt.drainMessages();
  ok(after.length === 1 && after[0].texts.ru === 'После текста', 'сообщение после текста показано после «ОК»');

  /* несколько текстов подряд: каждый ждёт своего «ОК» */
  const pTwo = mk((p) => {
    p.scenes[0].buttons = [{ id: 'b1', texts: { ru: 'Читать' }, action: 'goto', target: null, visibility: 'always',
      actions: [{ t: 'text', texts: { ru: 'Первый' } }, { t: 'text', texts: { ru: 'Второй' } }, { t: 'param', id: null, op: 'add', value: 1 }] }];
  });
  const rt2 = pw.SG.createRuntime(pTwo);
  rt2.start(pTwo.start);
  rt2.choose('b1');
  ok(rt2.drainDialogs().map((d) => d.texts.ru).join('|') === 'Первый', 'первый текст показан, второй ждёт');
  rt2.resumePending();
  ok(rt2.drainDialogs().map((d) => d.texts.ru).join('|') === 'Второй', 'после первого «ОК» показан второй текст');
  ok(rt2.hasPending() === true, 'очередь всё ещё ждёт второго «ОК»');
  rt2.resumePending();
  ok(rt2.hasPending() === false, 'после второго «ОК» очередь закончилась');

  /* текст в событии при входе в сцену */
  const pEntry = mk((p) => {
    p.scenes[0].buttons = [{ id: 'b1', texts: { ru: 'Идти' }, action: 'goto', target: 's2', visibility: 'always', actions: [] }];
    p.scenes.push({ id: 's2', title: 'Вторая', texts: { ru: 'Текст второй' }, pos: { x: 420, y: 80 },
      entry: { actions: [{ t: 'text', texts: { ru: 'При входе' } }, { t: 'param', id: 'p_y', op: 'add', value: 3 }] },
      buttons: [{ id: 'b_next', texts: { ru: 'Дальше' }, action: 'goto', target: 's3', visibility: 'always', actions: [] }] });
    p.scenes.push({ id: 's3', title: 'Третья', texts: { ru: 'Третья' }, pos: { x: 700, y: 80 }, buttons: [] });
    p.params = [{ id: 'p_y', name: 'Y', type: 'number', initial: 0, visible: true }];
  });
  const rt3 = pw.SG.createRuntime(pEntry);
  rt3.start(pEntry.start);
  rt3.choose('b1');
  ok(rt3.state.scene === 's2', 'вход в сцену с текстом состоялся');
  ok(rt3.drainDialogs().length === 1, 'текст при входе в сцену показан');
  ok(rt3.state.params.p_y === 0, 'действия входа после текста ждут «ОК»');
  ok(rt3.choose('b_next').ok === true, 'кнопки сцены при этом не блокируются');
  rt3.resumePending();
  ok(rt3.state.params.p_y === 3, 'после «ОК» выполнены остальные действия входа');
  ok(rt3.state.scene === 's3', 'после «ОК» сработал переход из кнопки');

  /* текст в постоянном событии */
  const pPers = mk((p) => {
    p.params = [{ id: 'p_a', name: 'A', type: 'number', initial: 0, visible: true }];
    p.persistent = [{ id: 'pe1', name: 'Правило', actions: [{ t: 'text', texts: { ru: 'Постоянное событие' } }, { t: 'param', id: 'p_a', op: 'add', value: 1 }] }];
    p.scenes[0].buttons = [{ id: 'b1', texts: { ru: 'Шаг' }, action: 'goto', target: null, visibility: 'always', actions: [] }];
  });
  const rt4 = pw.SG.createRuntime(pPers);
  rt4.start(pPers.start);
  rt4.drainDialogs();
  rt4.choose('b1');
  ok(rt4.drainDialogs().length === 1, 'текст из постоянного события показан');
  ok(rt4.state.params.p_a === 0, 'действие после текста в постоянном событии ждёт');
  rt4.resumePending();
  ok(rt4.state.params.p_a === 1, 'после «ОК» постоянное событие доиграло');

  /* текст и всплывающее сообщение: сообщение НЕ блокирует */
  const pMsg = mk((p) => {
    p.params = [{ id: 'p_z', name: 'Z', type: 'number', initial: 0, visible: true }];
    p.scenes[0].buttons = [{ id: 'b1', texts: { ru: 'Го' }, action: 'goto', target: null, visibility: 'always',
      actions: [{ t: 'msg', texts: { ru: 'Быстро' } }, { t: 'param', id: 'p_z', op: 'add', value: 2 }] }];
  });
  const rt5 = pw.SG.createRuntime(pMsg);
  rt5.start(pMsg.start);
  rt5.choose('b1');
  ok(rt5.state.params.p_z === 2 && !rt5.hasPending(), 'всплывающее сообщение по-прежнему не блокирует остальные действия');

  /* ================== ПЛЕЕР: ОКНО С ТЕКСТОМ И «ОК» ================== */
  console.log('\n[Плеер] окно большого текста: поле, кнопка «ОК», без автозакрытия');
  const pUi = mk((p) => {
    p.params = [{ id: 'p_gold', name: 'Золото', type: 'number', initial: 0, visible: true }];
    p.scenes[0].texts = { ru: 'Начальная сцена' };
    p.scenes[0].buttons = [{ id: 'b1', texts: { ru: 'Читать свиток' }, action: 'goto', target: 's2', visibility: 'always',
      actions: [{ t: 'text', texts: { ru: 'Давным-давно в далёком порту.\n\nВторая строка летописи.' } }, { t: 'param', id: 'p_gold', op: 'add', value: 7 }] }];
    p.scenes.push({ id: 's2', title: 'После свитка', texts: { ru: 'Сцена после текста' }, pos: { x: 400, y: 100 }, buttons: [] });
  });
  const U = playHost(pw, pUi);
  const btns = U.host.querySelectorAll('.pg-buttons button');
  ok(btns.length === 1 && /Читать свиток/.test(btns[0].textContent), 'кнопка сцены с действием «вывести текст» на экране');
  click(btns[0]);
  await wait(30);
  let ov = U.host.querySelector('.pg-overlay');
  ok(!!ov, 'появилось окно (а не всплывающая полоска)');
  const dlg = ov && ov.querySelector('.pg-dialog.pg-text-dialog');
  ok(!!dlg, 'у окна класс pg-text-dialog');
  const txtEl = ov && ov.querySelector('.pg-bigtext');
  ok(!!txtEl, 'в окне есть большое текстовое поле (.pg-bigtext)');
  ok(!!txtEl && /Давным-давно в далёком порту/.test(txtEl.textContent) && /Вторая строка летописи/.test(txtEl.textContent), 'текст показан полностью, с переносами');
  const okBtn = ov && ov.querySelector('.pg-bigtext-foot .pg-ok[data-ok]');
  ok(!!okBtn && /ОК/i.test(okBtn.textContent), 'есть кнопка «ОК»');
  ok(!!ov && ov.getAttribute('data-blocking') === '1', 'окно помечено как блокирующее');
  ok(!U.host.querySelector('.pg-msgs .pg-msg'), 'это не всплывающее сообщение');
  /* раньше остальные действия не идут */
  ok(U.rt.state.params.p_gold === 0, 'параметр ещё не изменился — остальные действия ждут');
  ok(U.rt.state.scene === pUi.start, 'переход ещё не выполнен');
  ok(U.rt.hasPending() === true, 'очередь ждёт нажатия «ОК»');
  /* клик мимо окна (по подложке) НЕ закрывает окно */
  click(ov);
  await wait(20);
  ok(!!U.host.querySelector('.pg-overlay .pg-text-dialog'), 'клик по подложке не закрывает окно (только кнопка «ОК»)');
  /* окно само не пропадает: ждём дольше «всплывающего» таймера сообщения */
  await wait(420);
  ok(!!U.host.querySelector('.pg-overlay .pg-text-dialog'), 'окно не пропало само через время (не всплывающее сообщение)');
  ok(U.rt.state.params.p_gold === 0 && U.rt.state.scene === pUi.start, 'всё ещё ждёт «ОК»');
  /* нажатие «ОК» */
  click(okBtn);
  await wait(60);
  ok(!U.host.querySelector('.pg-overlay'), 'после «ОК» окно закрылось');
  ok(U.rt.state.params.p_gold === 7, 'после «ОК» выполнено следующее действие (золото +7)');
  ok(U.rt.state.scene === 's2', 'после «ОК» произошёл переход во вторую сцену');
  ok(/Сцена после текста/.test((U.host.querySelector('.pg-text') || {}).textContent || ''), 'показана следующая сцена');

  /* текст с разметкой и другой язык */
  const pUi2 = mk((p) => {
    p.languages = [{ code: 'ru', name: 'Русский' }, { code: 'en', name: 'English' }];
    p.defaultLang = 'en';
    p.scenes[0].buttons = [{ id: 'b1', texts: { ru: 'Читать', en: 'Read' }, action: 'goto', target: null, visibility: 'always',
      actions: [{ t: 'text', texts: { ru: 'По-русски **жирно**', en: 'In **English**' } }] }];
  });
  const U2 = playHost(pw, pUi2);
  click(U2.host.querySelector('.pg-buttons button'));
  await wait(30);
  const ov2 = U2.host.querySelector('.pg-overlay .pg-text-dialog');
  ok(!!ov2 && /In English/.test(ov2.textContent), 'текст берётся на языке игры (en)');
  ok(!!ov2.querySelector('.pg-bigtext strong'), 'разметка текста (жирный) работает в поле');
  click(ov2.querySelector('.pg-ok'));
  await wait(20);

  /* пустой текст — окна нет */
  const pUi3 = mk((p) => {
    p.scenes[0].buttons = [{ id: 'b1', texts: { ru: 'Пусто' }, action: 'goto', target: null, visibility: 'always',
      actions: [{ t: 'text', texts: { ru: '   ' } }] }];
  });
  const U3 = playHost(pw, pUi3);
  click(U3.host.querySelector('.pg-buttons button'));
  await wait(30);
  ok(!U3.host.querySelector('.pg-overlay .pg-text-dialog'), 'пустой текст не открывает окно');
  ok(!U3.rt.hasPending(), 'и очередь не встала');

  /* ================== КАРТА: «ПО СЕТКЕ» ================== */
  console.log('\n[Карта] контроллер «По сетке», шаг 0,2 · 20 px при 100%');
  const V = SG.views.map;
  ok(Array.isArray(V.GRID_STEPS) && V.GRID_STEPS.includes(0.2), 'в списке шагов сетки есть 0,2');
  ok(V.GRID_DEFAULT === 0.2, 'шаг по умолчанию — 0,2');
  ok(V.gridCell({ gridStep: 0.2 }) === 20, 'шаг 0,2 при 100% — это 20 px');
  ok(V.gridCell({}) === 20, 'без настроек шаг тоже 20 px');
  ok(Math.abs(V.GRID_STEPS[0] - 0.1) < 1e-9, 'самый мелкий шаг — 0,1 (10 px)');

  fresh((p) => {
    p.scenes = [
      { id: 's_a', title: 'A', texts: { ru: 'a' }, pos: { x: 133, y: 147 }, buttons: [] },
      { id: 's_b', title: 'B', texts: { ru: 'b' }, pos: { x: 421, y: 309 }, buttons: [] }
    ];
    p.start = 's_a';
  });
  await tab('map');
  const snapChk = q('#content .map-hud input[data-map="snap"]');
  const stepSel = q('#content .map-hud select[data-map="gridStep"]');
  ok(!!snapChk, 'на карте есть флажок «По сетке»');
  ok(!!snapChk && /По сетке/.test(snapChk.closest('label').textContent), 'подпись флажка — «По сетке»');
  ok(!!stepSel, 'рядом есть выбор шага сетки');
  ok(!!stepSel && stepSel.value === '0.2', 'по умолчанию выбран шаг 0,2');
  ok(!!stepSel && /0,2 · 20 px/.test(stepSel.options[stepSel.selectedIndex].textContent), 'в списке шаг подписан «0,2 · 20 px»');
  ok(!SG.store.view.snapGrid, 'по умолчанию привязка выключена');
  let gridEl = q('#content .map-grid');
  ok(!!gridEl && gridEl.style.display === 'none', 'сетка не видна, пока флажок снят');
  /* включаем */
  snapChk.checked = true;
  change(snapChk);
  await wait(60);
  ok(SG.store.view.snapGrid === true, 'флажок включает привязку');
  gridEl = q('#content .map-grid');
  ok(!!gridEl && gridEl.style.display !== 'none', 'сетка показана на карте');
  ok(!!gridEl && /20px 20px/.test(gridEl.style.backgroundSize), 'младшие линии сетки идут через 20 px (шаг 0,2 при 100%): ' + (gridEl && gridEl.style.backgroundSize));
  ok(!!gridEl && /100px 100px/.test(gridEl.style.backgroundSize), 'старшие линии — через каждые 5 шагов (100 px)');

  /* перетаскивание блока: координаты выравниваются по сетке */
  const wrap = q('#content .map-wrap');
  function dragScene(id, dx, dy) {
    const node = q('#content .node[data-id="' + id + '"]');
    const head = node.querySelector('[data-drag]');
    const sx = 300, sy = 200;
    head.dispatchEvent(new w.MouseEvent('mousedown', { bubbles: true, clientX: sx, clientY: sy }));
    doc.dispatchEvent(new w.MouseEvent('mousemove', { bubbles: true, clientX: sx + dx, clientY: sy + dy }));
    doc.dispatchEvent(new w.MouseEvent('mouseup', { bubbles: true, clientX: sx + dx, clientY: sy + dy }));
    return SG.store.project.scenes.find((s) => s.id === id);
  }
  let sa = dragScene('s_a', 37, 51);
  ok(sa.pos.x % 20 === 0 && sa.pos.y % 20 === 0, 'после перетаскивания блок стоит на узлах сетки: (' + sa.pos.x + ',' + sa.pos.y + ')');
  ok(sa.pos.x === 140 || sa.pos.x === 180 || sa.pos.x === 160, 'X выровнен к ближайшему узлу 20 px: ' + sa.pos.x);
  /* шаг 0,5 → 50 px */
  change(q('#content .map-hud select[data-map="gridStep"]'), '0.5');
  await wait(60);
  ok(SG.store.view.gridStep === 0.5, 'выбор шага 0,5 сохраняется');
  gridEl = q('#content .map-grid');
  ok(!!gridEl && /50px 50px/.test(gridEl.style.backgroundSize) && /250px 250px/.test(gridEl.style.backgroundSize), 'сетка перестроилась на шаг 50 px (старшие — 250 px)');
  const sb = dragScene('s_b', 12, 33);
  ok(sb.pos.x % 50 === 0 && sb.pos.y % 50 === 0, 'при шаге 0,5 блок прилипает к узлам 50 px: (' + sb.pos.x + ',' + sb.pos.y + ')');
  /* выключаем — свободное перемещение */
  const snapOff = q('#content .map-hud input[data-map="snap"]');
  snapOff.checked = false;
  change(snapOff);
  await wait(60);
  ok(SG.store.view.snapGrid === false, 'флажок можно снять');
  gridEl = q('#content .map-grid');
  ok(!!gridEl && gridEl.style.display === 'none', 'без флажка сетка снова скрыта');
  const before = Object.assign({}, SG.store.project.scenes.find((s) => s.id === 's_a').pos);
  sa = dragScene('s_a', 13, 27);
  ok(sa.pos.x === before.x + 13 && sa.pos.y === before.y + 27, 'без «По сетке» блок двигается свободно, как раньше: (' + before.x + ',' + before.y + ') → (' + sa.pos.x + ',' + sa.pos.y + ')');

  /* новая сцена при включённой привязке тоже встаёт на сетку */
  const snapChk2 = q('#content .map-hud input[data-map="snap"]');
  snapChk2.checked = true;
  change(snapChk2);
  await wait(60);
  change(q('#content .map-hud select[data-map="gridStep"]'), '0.2');
  await wait(60);
  click(q('#content .map-hud [data-map="add"]'));
  await wait(140);
  const added = SG.store.project.scenes[SG.store.project.scenes.length - 1];
  ok(added.pos.x % 20 === 0 && added.pos.y % 20 === 0, 'новая сцена при «По сетке» встаёт на узлы 20 px: (' + added.pos.x + ',' + added.pos.y + ')');

  /* ================== ИТОГ ================== */
  console.log('\nИтог: ' + pass + ' успешно, ' + fail + ' провалено');
  const errs = [].concat(E.errors, P.errors).filter((e) => !/Not implemented|Could not parse CSS/.test(e));
  if (errs.length) console.log('Замечания консоли:\n  ' + errs.slice(0, 8).join('\n  '));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

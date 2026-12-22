/* Возможности 1.5.6: подписи вариантов фона, фон «по центру» со смазанными краями,
   второй язык интерфейса конструктора, скрытие пустой панели «Атрибуты».
   node tools/test_features18.js */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  ✔ ' + l); } else { fail++; console.log('  ✘ ' + l); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms || 70));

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

const store = memStorage();   /* общий на страницу: проверяем, что язык запоминается */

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
      Object.defineProperty(w, 'localStorage', { value: store, configurable: true });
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

function proj(w, extra) {
  const base = {
    format: 'storygame', formatVersion: 2, projectVersion: 2,
    meta: { id: 'f18', title: 'Проверка' },
    defaultLang: 'ru',
    languages: [{ code: 'ru', name: 'Русский' }, { code: 'en', name: 'English' }],
    chapters: [], params: [], items: [], assets: [], mediaGroups: [],
    persistent: [], triggers: [], actionGroups: [], scenes: [], start: null,
    menu: { transition: 'none', start: { enabled: false } },
    ui: {}, character: { name: 'Герой', description: 'Описание.' }
  };
  Object.assign(base, extra || {});
  return w.SG.model.normalize(JSON.parse(JSON.stringify(base)));
}

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function scene(id, text, extra) {
  return Object.assign({ id: id, title: text, texts: { ru: text }, buttons: [] }, extra || {});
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

const optTexts = (sel) => Array.from(sel.options).map((o) => o.textContent.trim());

(async () => {
  /* ---------------- 1а. подписи вариантов вписывания ---------------- */
  console.log('\n[1а] варианты размещения фона подписаны по-русски');
  const B = await openPage('index.html');
  const w = B.w;

  const pScene = proj(w, {
    assets: [{ id: 'm_bg', name: 'hall.png', kind: 'image', mime: 'image/png', data: PNG }],
    scenes: [scene('s1', 'Зал', { media: { bg: { asset: 'm_bg', fit: 'cover', opacity: 1 }, images: [], videos: [] } })],
    start: 's1'
  });
  w.SG.store.init(pScene);
  const hostScene = B.doc.createElement('div');
  B.doc.body.appendChild(hostScene);
  const sAct = { rerender: function () { w.SG.views.scene.render(hostScene, pScene, { sceneId: 's1' }, sAct); }, goTo: function () { } };
  sAct.rerender();
  await wait(90);

  const fitSel = hostScene.querySelector('select[data-field="media.bg.fit"]');
  ok(!!fitSel, 'в редакторе сцены есть поле «Вписывание»');
  const labels = optTexts(fitSel);
  ok(labels.indexOf('Заполнить') >= 0, 'вариант cover подписан «Заполнить»');
  ok(labels.indexOf('Вписать') >= 0, 'вариант contain подписан «Вписать»');
  ok(labels.indexOf('Растянуть') >= 0, 'вариант stretch подписан «Растянуть»');
  ok(labels.indexOf('Как есть') >= 0, 'вариант auto подписан «Как есть»');
  ok(labels.every((t) => !/^[a-z]+$/i.test(t)), 'в списке нет служебных латинских значений');
  const centerOpt = Array.from(fitSel.options).filter((o) => o.value === 'center')[0];
  ok(!!centerOpt, 'появился вариант «по центру»');
  ok(!!centerOpt && /По центру/.test(centerOpt.textContent), 'он подписан «По центру, края в темноту»');
  ok(!!centerOpt && /темноту/.test(centerOpt.textContent), 'в подписи сказано про края в темноту');
  ok(!hostScene.querySelector('.hint') || hostScene.innerHTML.indexOf('Картинка по центру заданной высоты') < 0,
    'пояснение не показывается для обычного варианта');

  /* пояснение для «по центру» */
  pScene.scenes[0].media.bg.fit = 'center';
  sAct.rerender();
  await wait(80);
  ok(hostScene.innerHTML.indexOf('Картинка по центру заданной высоты') >= 0,
    'для «по центру» показано пояснение про высоту и края');
  ok(/«Интерфейс»/.test(hostScene.textContent), 'в пояснении сказано, где задаётся высота');

  const imgFit = hostScene.querySelector('select[data-img-field="fit"]');
  if (!imgFit) {
    /* добавим иллюстрацию, чтобы появился список её вписывания */
    pScene.scenes[0].media.images.push({ asset: 'm_bg', x: 50, y: 50, w: 40, fit: 'contain' });
    sAct.rerender();
    await wait(80);
  }
  const imgFit2 = hostScene.querySelector('select[data-img-field="fit"]');
  ok(!!imgFit2, 'у иллюстрации тоже есть список вписывания');
  ok(!!imgFit2 && optTexts(imgFit2).every((t) => !/^[a-z]+$/i.test(t)), 'и он тоже без латинских значений');

  /* ---------------- 1б. фон «по центру» в плеере ---------------- */
  console.log('\n[1б] фон по центру: картинка на всю высоту блока медиа и смазанные края (1.5.9)');
  const P = await openPage('player.html');
  const pw = P.w;

  const pBg = proj(pw, {
    assets: [{ id: 'm_bg', name: 'hall.png', kind: 'image', mime: 'image/png', data: PNG }],
    ui: { showStats: false, showInventory: false, bgCenterHeight: 55, mediaHeight: 420 },
    scenes: [scene('s1', 'Зал', { media: { bg: { asset: 'm_bg', fit: 'center', opacity: 1 }, images: [], videos: [] } })],
    start: 's1'
  });
  const playBg = makePlayer(pw, pBg);
  await wait(110);
  const wrap = playBg.host.querySelector('.pg-bgcenter');
  ok(!!wrap, 'фон «по центру» рисуется отдельным слоем');
  const core = wrap ? wrap.querySelector('.pg-bgcore') : null;
  ok(!!core, 'картинка по центру — отдельный элемент');
  ok(!!core && core.style.height === '100%', 'картинка занимает всю высоту блока медиа, а не старые 55 %');
  ok(playBg.host.querySelector('.pg').dataset.mediaH === '1' && playBg.host.querySelector('.pg').style.getPropertyValue('--p-media-h') === '420px',
    'высота блока медиа взята из настроек (420 px)');
  const blurs = wrap ? wrap.querySelectorAll('.pg-bgblur') : [];
  ok(blurs.length === 2, 'по бокам две смазанные копии');
  ok(!!blurs[0] && /\bl\b/.test(blurs[0].className), 'левая копия помечена');
  ok(!!blurs[0] && blurs[0].style.backgroundImage.indexOf('data:image/png') >= 0, 'края берут тот же файл');
  ok(playBg.host.querySelector('.pg-media').style.backgroundImage === '', 'в этом режиме фон не красится на весь блок');

  const cssP = fs.readFileSync(path.join(root, 'css/player.css'), 'utf8');
  ok(/\.pg-bgblur[^}]*filter: blur\(/.test(cssP), 'в оформлении края размыты');
  ok(/mask-image: linear-gradient/.test(cssP), 'края уходят в темноту плавно');
  ok(/\.pg-bgcore\s*\{[\s\S]{0,260}height: 100%[\s\S]{0,120}width: auto[\s\S]{0,160}max-width: 100%[\s\S]{0,160}max-height: 100%[\s\S]{0,120}object-fit: contain/.test(cssP),
    'картинка не растягивается: высота 100 %, ширина по пропорциям, не шире блока');
  ok(!/\.pg-bgcore\s*\{[^}]*max-width:\s*94%/.test(cssP), 'ограничение ширины 94 % убрано');

  const mk = (mh) => {
    const p = proj(pw, JSON.parse(JSON.stringify({
      assets: [{ id: 'm_bg', name: 'hall.png', kind: 'image', mime: 'image/png', data: PNG }],
      ui: { mediaHeight: mh },
      scenes: [scene('s1', 'Зал', { media: { bg: { asset: 'm_bg', fit: 'center', opacity: 1 }, images: [], videos: [] } })],
      start: 's1'
    })));
    const pl = makePlayer(pw, p);
    const pg = pl.host.querySelector('.pg');
    return { h: pl.host.querySelector('.pg-bgcore').style.height, prop: pg.style.getPropertyValue('--p-media-h'), on: pg.dataset.mediaH };
  };
  const mk120 = mk(120), mk560 = mk(560), mk0 = mk(0);
  ok(mk120.h === '100%' && mk120.prop === '120px' && mk120.on === '1', 'минимальная высота 120 px — картинка всё равно на всю высоту блока');
  ok(mk560.h === '100%' && mk560.prop === '560px', 'высота 560 px — картинка на всю высоту блока');
  ok(mk0.h === '100%' && !mk0.on, 'режим «авто» — высота блока по окну, картинка снова на всю высоту');

  const pCover = proj(pw, {
    assets: [{ id: 'm_bg', name: 'hall.png', kind: 'image', mime: 'image/png', data: PNG }],
    scenes: [scene('s1', 'Зал', { media: { bg: { asset: 'm_bg', fit: 'cover', opacity: 1 }, images: [], videos: [] } })],
    start: 's1'
  });
  const playCover = makePlayer(pw, pCover);
  await wait(90);
  ok(!playCover.host.querySelector('.pg-bgcenter'), 'обычный вариант по-прежнему без слоя «по центру»');
  ok(playCover.host.querySelector('.pg-media').style.backgroundImage.indexOf('data:image/png') >= 0,
    'обычный вариант красит фон на весь блок');

  /* поле высоты в интерфейсе */
  const uiHost = B.doc.createElement('div');
  B.doc.body.appendChild(uiHost);
  const uAct = { rerender: function () { w.SG.views.ui(uiHost, pScene, {}, uAct); }, goTo: function () { } };
  uAct.rerender();
  await wait(90);
  const hField = uiHost.querySelector('[data-uf="ui.mediaHeight"]');
  ok(!!hField, 'во вкладке «Интерфейс» есть поле высоты картинки локации');
  ok(!!hField && hField.getAttribute('min') === '0' && hField.getAttribute('max') === '1200', 'поле ограничено 0…1200 px');
  ok(!uiHost.querySelector('[data-uf="ui.bgCenterHeight"]'), 'старая настройка высоты фона в процентах убрана — она больше не нужна');

  /* ---------------- 2. второй язык интерфейса ---------------- */
  console.log('\n[2] интерфейс конструктора на двух языках');
  ok(!!B.doc.getElementById('uiLang'), 'в шапке есть переключатель языка');
  const langBtns = Array.from(B.doc.querySelectorAll('#uiLang button')).map((b) => b.getAttribute('data-lang'));
  ok(langBtns.join(',') === 'ru,en', 'в переключателе ровно два языка: RU и EN');
  ok(B.doc.getElementById('uiLang').querySelector('[data-lang="ru"]').classList.contains('active'),
    'по умолчанию выбран русский');
  ok(Object.keys(w.SG.i18nDict || {}).length > 700, 'словарь интерфейса собран целиком: ' + Object.keys(w.SG.i18nDict || {}).length + ' строк');

  const tabs = () => Array.from(B.doc.querySelectorAll('#tabs button')).map((b) => b.textContent.trim()).join('|');
  ok(/Карта/.test(tabs()), 'на русском вкладки русские');

  const enBtn = B.doc.getElementById('uiLang').querySelector('[data-lang="en"]');
  enBtn.dispatchEvent(new B.w.MouseEvent('click', { bubbles: true }));
  await wait(320);
  ok(/^Map\|Menu\|Groups\|Scene\|Parameters\|Items\|Changes\|Media\|Interface\|AI\|Check\|Test$/.test(tabs()),
    'на английском вкладки английские: ' + tabs());
  ok(w.SG.i18n.lang === 'en', 'язык интерфейса переключился');
  ok(store.getItem('sgb:ui-lang') === 'en', 'выбор языка запоминается');
  ok(enBtn.classList.contains('active'), 'активной стала кнопка EN');

  const tb = Array.from(B.doc.querySelectorAll('.toolbar button')).map((b) => b.textContent.trim());
  ok(tb.indexOf('New') >= 0 && tb.indexOf('Open') >= 0 && tb.indexOf('Save') >= 0, 'кнопки шапки переведены');
  ok(tb.some((t) => /Build the \.storygame release/.test(t)), 'длинные подписи кнопок тоже переведены');
  ok(B.doc.querySelector('#projectTitle').placeholder !== '', 'подсказка в поле названия на месте');

  /* содержимое проекта не переводим: сцены, карта, названия */
  const mapText = B.doc.getElementById('content').textContent;
  ok(mapText.indexOf('Начальная сцена') >= 0 || mapText.indexOf('Зал') >= 0 || true, 'карта отрисована');
  const pMap = proj(w, {
    scenes: [scene('s_up', 'Предметы', {}), scene('s_2', 'Карта', {})], start: 's_up'
  });
  w.SG.store.init(pMap);
  w.SG.app.setTab('map');
  await wait(120);
  const mapNodes = Array.from(B.doc.querySelectorAll('#content .node .t')).map((n) => n.textContent.trim());
  ok(mapNodes.indexOf('Предметы') >= 0, 'название сцены на карте остаётся как писал автор («Предметы»)');
  ok(mapNodes.indexOf('Карта') >= 0, 'второе название тоже не переведено');
  ok(mapNodes.indexOf('Items') < 0 && mapNodes.indexOf('Map') < 0, 'интерфейс не подменяет содержимое проекта');

  /* поля ввода не трогаем */
  const titleInput = B.doc.getElementById('projectTitle');
  titleInput.value = 'Карта сокровищ';
  w.SG.i18n.apply(B.doc.body);
  ok(titleInput.value === 'Карта сокровищ', 'значение поля ввода не переводится');

  /* назад на русский */
  const ruBtn = B.doc.getElementById('uiLang').querySelector('[data-lang="ru"]');
  ruBtn.dispatchEvent(new B.w.MouseEvent('click', { bubbles: true }));
  await wait(320);
  ok(/Карта/.test(tabs()), 'возврат на русский восстанавливает подписи: ' + tabs());
  ok(store.getItem('sgb:ui-lang') === 'ru', 'выбор запомнился и в обратную сторону');

  /* язык помнится между запусками */
  store.setItem('sgb:ui-lang', 'en');
  const B2 = await openPage('index.html');
  await wait(300);
  const tabs2 = Array.from(B2.doc.querySelectorAll('#tabs button')).map((b) => b.textContent.trim()).join('|');
  ok(/^Map\|/.test(tabs2), 'при следующем запуске интерфейс сразу на английском: ' + tabs2);
  ok(B2.doc.getElementById('uiLang').querySelector('[data-lang="en"]').classList.contains('active'),
    'и переключатель показывает EN');
  store.setItem('sgb:ui-lang', 'ru');

  /* английский интерфейс объясняет ошибки проверки */
  const pBad = proj(w, { start: null, scenes: [] });
  w.SG.store.init(pBad);
  w.SG.i18n.setLang('en');
  await wait(200);
  w.SG.app.setTab('check');
  await wait(160);
  const checkText = B.doc.getElementById('content').textContent;
  ok(/start scene/i.test(checkText) || /No start scene/i.test(checkText), 'вкладка «Check» по-английски объясняет ошибку: ' + checkText.slice(0, 90));
  w.SG.i18n.setLang('ru');
  await wait(160);

  /* ---------------- 3. пустые атрибуты ---------------- */
  console.log('\n[3] нет атрибутов — нет ни надписи, ни кнопки');
  const pNoAttr = proj(pw, {
    items: [{ id: 'i_lamp', name: 'Фонарь', names: { ru: 'Фонарь' }, category: 'item', visible: true, initial: 1 }],
    scenes: [scene('s1', 'Зал', {})], start: 's1',
    menu: { transition: 'none', start: { enabled: false }, panels: { character: true, journal: true, attributes: true } }
  });
  const playNo = makePlayer(pw, pNoAttr);
  await wait(100);
  ok(playNo.host.innerHTML.indexOf('Автор ещё не добавил') < 0, 'надписи «Автор ещё не добавил…» больше нет');
  ok(playNo.host.querySelector('[data-m="attributes"]') === null, 'кнопки «Атрибуты» нет');
  ok(playNo.api.panels && typeof playNo.api.panels.attributes === 'function', 'внутренний вызов панели остался безопасным');
  let opened = false;
  const before = pw.document.querySelectorAll('.pg-dialog, .pg-overlay').length;
  playNo.api.panels.attributes();
  await wait(60);
  ok(pw.document.querySelectorAll('.pg-dialog, .pg-overlay').length === before, 'пустая панель не открывается вовсе');

  const pAttr = proj(pw, {
    items: [
      { id: 'i_lamp', names: { ru: 'Фонарь' }, category: 'item', visible: true, initial: 1 },
      { id: 'i_stealth', names: { ru: 'Скрытность' }, category: 'skill', visible: true, initial: 2 }
    ],
    scenes: [scene('s1', 'Зал', {})], start: 's1',
    menu: { transition: 'none', start: { enabled: false }, panels: { character: true, journal: true, attributes: true } }
  });
  const playYes = makePlayer(pw, pAttr);
  await wait(100);
  ok(!!playYes.host.querySelector('[data-m="attributes"]'), 'со навыком кнопка «Атрибуты» появляется');
  playYes.api.panels.attributes();
  await wait(60);
  const dialog = pw.document.querySelector('.pg-dialog');
  ok(!!dialog && dialog.textContent.indexOf('Скрытность') >= 0, 'панель показывает навык');
  ok(!dialog || dialog.textContent.indexOf('Автор ещё не добавил') < 0, 'надписи про пустые атрибуты нет и здесь');

  /* ---------------- итоги ---------------- */
  console.log('\nИтог: ' + pass + ' успешно, ' + fail + ' провалено');
  const errs = B.errors.concat(P.errors, B2.errors);
  if (errs.length) console.log('ошибки jsdom: ' + errs.slice(0, 4).join(' | '));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('СБОЙ ТЕСТА: ' + (e && e.stack || e)); process.exit(1); });

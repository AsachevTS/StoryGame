/* Правки 1.5.9:
   1) фон «по центру» — картинка на всю высоту блока медиа, ширина по пропорциям;
   2) инвентарь — маленькая квадратная иконка; признак «можно выбросить» (по умолчанию да);
   3) навыки, достижения и изменения не выбрасываются никогда;
   4) подсказка по формулам — маленький значок «?» с всплывающим title;
   5) параметры можно перемещать выше/ниже;
   6) выдача/отнятие предмета выводит локализуемое сообщение из действия (пусто — без сообщения).
   node tools/test_features21.js */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  ✔ ' + l); } else { fail++; console.log('  ✘ ' + l); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms || 70));

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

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
  await wait(250);
  return { dom, w, doc: w.document, errors };
}

function baseProject(w, extra) {
  const base = {
    format: 'storygame', formatVersion: 2, projectVersion: 2,
    meta: { id: 'f21', title: 'Проверка 1.5.9' }, defaultLang: 'ru',
    languages: [{ code: 'ru', name: 'Русский' }, { code: 'en', name: 'English' }],
    chapters: [], params: [], items: [], assets: [], mediaGroups: [],
    persistent: [], triggers: [], actionGroups: [], scenes: [], start: null,
    menu: { transition: 'none', start: { enabled: false } },
    ui: {}, character: { name: 'Герой', description: 'Описание.' }
  };
  Object.assign(base, extra || {});
  return w.SG.model.normalize(JSON.parse(JSON.stringify(base)));
}

function pgProject(w, extra) {
  return baseProject(w, Object.assign({
    assets: [
      { id: 'm_bg', name: 'hall.png', kind: 'image', mime: 'image/png', data: PNG },
      { id: 'm_icon', name: 'key.png', kind: 'image', mime: 'image/png', data: PNG }
    ],
    params: [
      { id: 'p_a', names: { ru: 'Сила' }, type: 'number', initial: 3, widget: 'value' },
      { id: 'p_b', names: { ru: 'Здоровье' }, type: 'number', initial: 100, widget: 'value' },
      { id: 'p_c', names: { ru: 'Выносливость' }, type: 'number', initial: 20, widget: 'value' }
    ],
    items: [
      { id: 'i_key', names: { ru: 'Ключ', en: 'Key' }, descriptions: { ru: 'Железный ключ', en: 'Iron key' }, category: 'item', icon: 'm_icon', initial: 1, stackable: true },
      { id: 'i_lock', names: { ru: 'Сундук без дна', en: 'Bottomless chest' }, descriptions: { ru: 'Не выбросить', en: 'Cannot drop' }, category: 'item', icon: 'm_icon', initial: 1, stackable: true, droppable: false },
      { id: 'sk_stealth', names: { ru: 'Скрытность', en: 'Stealth' }, descriptions: { ru: 'Навык', en: 'Skill' }, category: 'skill', initial: 1, droppable: true },
      { id: 'ach_first', names: { ru: 'Первый шаг', en: 'First step' }, descriptions: { ru: 'Достижение', en: 'Achievement' }, category: 'achievement', initial: 1, droppable: true }
    ],
    scenes: [
      { id: 's1', title: 'Начало', texts: { ru: 'Вы в зале.' }, media: { bg: { asset: 'm_bg', fit: 'center', opacity: 1 }, images: [], videos: [] }, buttons: [
        { id: 'b_give', texts: { ru: 'Взять ключи' }, action: 'stay', actions: [{ t: 'item', id: 'i_key', op: 'give', value: 2 }] },
        { id: 'b_take', texts: { ru: 'Отдать ключ' }, action: 'stay', actions: [{ t: 'item', id: 'i_key', op: 'take', value: 1 }] },
        { id: 'b_custom', texts: { ru: 'Особое сообщение' }, action: 'stay', actions: [{ t: 'item', id: 'i_key', op: 'give', value: 1, texts: { ru: 'Вы нашли: {name} × {n}', en: 'You found: {name} × {n}' } }] },
        { id: 'b_silent', texts: { ru: 'Молча' }, action: 'stay', actions: [{ t: 'item', id: 'i_key', op: 'give', value: 1, texts: { ru: '' } }] }
      ] }
    ],
    start: 's1'
  }, extra || {}));
}

function makePlayer(w, project, opts) {
  const rt = w.SG.createRuntime(project);
  rt.start(project.start);
  const host = w.document.createElement('div');
  w.document.body.appendChild(host);
  const api = w.SG.PlayerUI.create({ root: host, project: project, rt: rt, mode: 'play' });
  if (opts && opts.start && !api.state.started) api.begin();
  return { host: host, api: api, rt: rt };
}

(async function () {
  const B = await openPage('index.html');
  const w = B.w, SG = w.SG, M = SG.model;
  const q = (s, r) => (r || w.document).querySelector(s);
  const qa = (s, r) => Array.from((r || w.document).querySelectorAll(s));
  const click = (el) => { if (!el) throw new Error('элемент не найден для клика'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); };
  const change = (el, value) => { if (!el) throw new Error('поле не найдено'); if (value !== undefined) el.value = value; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
  const P = await openPage('player.html');
  const pw = P.w;

  /* ---------- 1. Фон по центру ---------- */
  console.log('\n[1] Фон по центру: на всю высоту блока медиа, ширина по пропорциям');
  const pBg = pgProject(pw, { ui: { mediaHeight: 420, bgCenterHeight: 30 }, scenes: [
    { id: 's1', title: 'Зал', texts: { ru: 'Зал' }, media: { bg: { asset: 'm_bg', fit: 'center', opacity: 1 }, images: [], videos: [] }, buttons: [] }
  ] });
  const plBg = makePlayer(pw, pBg, { start: true });
  await wait(100);
  const core = plBg.host.querySelector('.pg-bgcore');
  const pgEl = plBg.host.querySelector('.pg');
  ok(!!core && core.style.height === '100%', 'картинка по центру занимает 100 % высоты блока медиа (старые 30 % игнорируются)');
  ok(pgEl.dataset.mediaH === '1' && pgEl.style.getPropertyValue('--p-media-h') === '420px', 'высота блока медиа = 420 px из настроек');
  ok(plBg.host.querySelectorAll('.pg-bgblur').length === 2, 'по бокам остаются смазанные края, уходящие в темноту');
  const cssP = fs.readFileSync(path.join(root, 'css/player.css'), 'utf8');
  ok(/\.pg-bgcore\s*\{[\s\S]{0,260}height: 100%[\s\S]{0,120}width: auto[\s\S]{0,160}max-width: 100%[\s\S]{0,160}max-height: 100%[\s\S]{0,120}object-fit: contain/.test(cssP),
    'CSS: высота 100 %, ширина auto, не шире и не выше блока, без искажений');
  ok(!/\.pg-bgcore\s*\{[^}]*max-width:\s*94%/.test(cssP), 'CSS: ограничение ширины 94 % убрано');

  /* ---------- 2. Инвентарь: иконка и запрет выброса ---------- */
  console.log('\n[2] Инвентарь: квадратная иконка 24×24 и признак «можно выбросить»');
  const pInv = pgProject(pw);
  const plInv = makePlayer(pw, pInv, { start: true });
  await wait(100);
  const rowKey = plInv.host.querySelector('.pg-inv-item[data-inv-item="i_key"]');
  const icon = rowKey ? rowKey.querySelector('img.pg-inv-icon') : null;
  ok(!!icon, 'у предмета в инвентаре есть иконка img.pg-inv-icon');
  const cs = icon ? pw.getComputedStyle(icon) : null;
  ok(!!cs && cs.width === '24px' && cs.height === '24px', 'иконка квадратная 24×24 px (реальный вычисленный размер: ' + (cs ? cs.width + '×' + cs.height : '—') + ')');
  ok(/\.pg-inv-item img\.pg-inv-icon,\s*\.pg-inv-icon\s*\{[\s\S]{0,220}width: 24px; height: 24px;[\s\S]{0,140}max-width: 24px;[\s\S]{0,60}max-height: 24px;[\s\S]{0,60}flex: 0 0 24px/.test(cssP),
    'CSS жёстко фиксирует иконку 24×24 и запрещает ей растягиваться');
  ok(!!rowKey && !!rowKey.querySelector('[data-drop="i_key"]'), 'обычный предмет можно выбросить — кнопка есть');
  const rowLock = plInv.host.querySelector('.pg-inv-item[data-inv-item="i_lock"]');
  ok(!!rowLock && !rowLock.querySelector('[data-drop], [data-drop-all]'), 'предмет с запретом не имеет кнопок выброса');
  ok(!!rowLock && !!rowLock.querySelector('.pg-nodrop') && /Невозможно выбросить/.test(rowLock.querySelector('.pg-nodrop').getAttribute('title')),
    'вместо кнопок — замок с подсказкой «Невозможно выбросить»');
  ok(M.newItem('item').droppable === true, 'новый предмет по умолчанию можно выбросить');
  ok(M.normalize({ items: [{ id: 'old', names: { ru: 'Старый' }, category: 'item' }] }).items[0].droppable !== false, 'старый проект без поля: предмет можно выбросить');
  ok(M.itemDroppable(pInv.items.find((x) => x.id === 'i_lock')) === false, 'модель: запрет выброса учитывается');
  const rtInv = SG.createRuntime(pInv);
  rtInv.start('s1');
  ok(rtInv.dropItem('i_lock', false) === false && rtInv.itemCount('i_lock') === 1, 'рантайм: запрещённый предмет не выбрасывается');
  ok(rtInv.dropItem('i_key', true) === true && rtInv.itemCount('i_key') === 0, 'рантайм: обычный предмет выбрасывается');

  const pInvB = pgProject(w);
  SG.app.applyProject(pInvB); await wait(120);
  SG.app.setTab('items'); await wait(150);
  const cardKey = q('#content [data-item="i_key"]');
  const cardLock = q('#content [data-item="i_lock"]');
  const chkKey = cardKey ? cardKey.querySelector('[data-if="droppable"]') : null;
  const chkLock = cardLock ? cardLock.querySelector('[data-if="droppable"]') : null;
  ok(!!chkKey && chkKey.checked, 'в карточке предмета галочка «можно выбросить» стоит по умолчанию');
  ok(!!chkLock && !chkLock.checked, 'у предмета «невозможно выбросить» галочка снята');
  chkKey.checked = false; chkKey.dispatchEvent(new w.Event('change', { bubbles: true })); await wait(100);
  ok(SG.store.project.items.find((x) => x.id === 'i_key').droppable === false, 'снятая галочка сохраняется в проекте');

  /* ---------- 3. Навыки и достижения не выбрасываются ---------- */
  console.log('\n[3] Навыки, достижения и изменения не выбрасываются в принципе');
  const rtSk = SG.createRuntime(pInv);
  rtSk.start('s1');
  ok(M.itemDroppable(pInv.items.find((x) => x.id === 'sk_stealth')) === false, 'навык нельзя выбросить, даже если в данных стоит droppable: true');
  ok(M.itemDroppable(pInv.items.find((x) => x.id === 'ach_first')) === false, 'достижение нельзя выбросить');
  ok(rtSk.dropItem('sk_stealth', false) === false && rtSk.itemCount('sk_stealth') === 1, 'рантайм: навык остался на месте');
  ok(rtSk.dropItem('ach_first', true) === false && rtSk.itemCount('ach_first') === 1, 'рантайм: достижение осталось на месте');
  const cardSk = q('#content [data-item="sk_stealth"]');
  ok(!!cardSk && !cardSk.querySelector('[data-if="droppable"]') && /не выбрасываются/.test(cardSk.textContent), 'в карточке навыка нет галочки выброса, есть пояснение');
  ok(!plInv.host.querySelector('[data-drop="sk_stealth"], [data-drop="ach_first"], [data-drop-all="sk_stealth"], [data-drop-all="ach_first"]'), 'в игровом инвентаре у навыков и достижений нет кнопок выброса');

  /* ---------- 4. Подсказка-значок ---------- */
  console.log('\n[4] Подсказка по формулам — значок «?» с title');
  SG.app.applyProject(pgProject(w)); await wait(120);
  SG.app.setTab('menu'); await wait(150);
  click(q('#content [data-act="addPersistent"]')); await wait(120);
  const perHost = q('#content [data-per-actions="0"]');
  click(perHost.querySelector('[data-act="add"]')); await wait(100);
  const rowP = perHost.querySelector('.cond-row[data-i="0"]');
  const tip = rowP ? rowP.querySelector('.help-tip') : null;
  ok(!!tip && tip.textContent.trim() === '?', 'у действия с параметром есть маленький значок «?»');
  const tipTitle = tip ? tip.getAttribute('title') || '' : '';
  ok(/Формула:/.test(tipTitle) && /\[Имя\]/.test(tipTitle) && /Выносливость/.test(tipTitle), 'в title — полная подсказка по формулам с примером');
  ok(!Array.from(rowP.querySelectorAll('div.hint, .hint')).some((h) => /Формула:/.test(h.textContent)), 'длинной строки-подсказки под каждым действием больше нет');
  const cssA = fs.readFileSync(path.join(root, 'css/app.css'), 'utf8');
  ok(/\.help-tip\s*\{[\s\S]{0,260}width: 18px; height: 18px;[\s\S]{0,160}border-radius: 50%/.test(cssA), 'CSS: значок — кружок 18×18 px');

  /* ---------- 5. Порядок параметров ---------- */
  console.log('\n[5] Параметры: порядок меняется стрелками вверх/вниз');
  const pOrd = pgProject(w);
  SG.app.applyProject(pOrd); await wait(120);
  SG.app.setTab('params'); await wait(150);
  const order = () => qa('#content [data-param]').map((c) => c.getAttribute('data-param'));
  ok(order().join(',') === 'p_a,p_b,p_c', 'исходный порядок: Сила, Здоровье, Выносливость');
  ok(!!q('#content [data-param="p_a"] [data-act="pup"]').disabled, 'у первого параметра стрелка вверх неактивна');
  ok(!!q('#content [data-param="p_c"] [data-act="pdown"]').disabled, 'у последнего параметра стрелка вниз неактивна');
  click(q('#content [data-param="p_a"] [data-act="pdown"]')); await wait(140);
  ok(order().join(',') === 'p_b,p_a,p_c', '«Здоровье» опущено ниже «Силы»: порядок p_b, p_a, p_c');
  click(q('#content [data-param="p_c"] [data-act="pup"]')); await wait(140);
  ok(order().join(',') === 'p_b,p_c,p_a', '«Выносливость» поднята выше «Силы»: порядок p_b, p_c, p_a');
  ok(/^#1/.test(q('#content [data-param="p_b"] .idx').textContent) && /^#3/.test(q('#content [data-param="p_a"] .idx').textContent), 'номера карточек пересчитаны');
  const savedOrd = M.normalize(JSON.parse(JSON.stringify(SG.store.project)));
  ok(savedOrd.params.map((x) => x.id).join(',') === 'p_b,p_c,p_a', 'порядок сохраняется в проекте (JSON)');
  const plOrd = makePlayer(w, savedOrd, { start: true });
  await wait(90);
  const statNames = qa('.pg-stat .nm', plOrd.host).map((x) => x.textContent.trim()).slice(0, 3);
  ok(statNames.join(',') === 'Здоровье,Выносливость,Сила', 'в игре параметры показываются в новом порядке: ' + statNames.join(', '));

  /* ---------- 6. Сообщения о выдаче/отнятии предмета ---------- */
  console.log('\n[6] Сообщение при выдаче/отнятии предмета: по умолчанию, свой текст, без сообщения');
  ok(SG.act.itemMsgDefault('give', 'ru') === 'Получен предмет: {name}, {n} шт.', 'шаблон по умолчанию для выдачи: «Получен предмет: {name}, {n} шт.»');
  ok(SG.act.itemMsgDefault('take', 'ru') === 'Отнят предмет: {name}, {n} шт.', 'шаблон по умолчанию для отнятия: «Отнят предмет: {name}, {n} шт.»');
  const pMsg = pgProject(w);
  const rtMsg = SG.createRuntime(pMsg);
  rtMsg.start('s1');
  rtMsg.runActions([{ t: 'item', id: 'i_key', op: 'give', value: 2 }], 'test');
  let ms = rtMsg.drainMessages();
  ok(ms.length === 1 && ms[0].texts.ru === 'Получен предмет: Ключ, 2 шт.', 'выдача 2 ключей: «' + (ms[0] && ms[0].texts.ru) + '»');
  rtMsg.runActions([{ t: 'item', id: 'i_key', op: 'take', value: 1 }], 'test');
  ms = rtMsg.drainMessages();
  ok(ms.length === 1 && ms[0].texts.ru === 'Отнят предмет: Ключ, 1 шт.', 'отнятие 1 ключа: «' + (ms[0] && ms[0].texts.ru) + '»');
  rtMsg.runActions([{ t: 'item', id: 'i_key', op: 'give', value: 1, texts: { ru: 'Вы нашли: {name} × {n}', en: 'You found: {name} × {n}' } }], 'test');
  ms = rtMsg.drainMessages();
  ok(ms.length === 1 && ms[0].texts.ru === 'Вы нашли: Ключ × 1' && ms[0].texts.en === 'You found: Key × 1',
    'свой текст переводится: {name} подставляется на каждом языке (Ключ / Key)');
  rtMsg.runActions([{ t: 'item', id: 'i_key', op: 'give', value: 1, texts: { ru: '' } }], 'test');
  ms = rtMsg.drainMessages();
  ok(ms.length === 0, 'пустой текст в действии — сообщение не выводится');
  const pLamp = baseProject(w, { items: [{ id: 'i_lamp', names: { ru: 'Фонарик' }, category: 'item', stackable: false, initial: 0 }], scenes: [{ id: 's1', texts: { ru: 'x' }, buttons: [] }], start: 's1' });
  const rtLamp = SG.createRuntime(pLamp);
  rtLamp.start('s1');
  rtLamp.runActions([{ t: 'item', id: 'i_lamp', op: 'give', value: 1 }], 'test');
  ok(rtLamp.drainMessages().length === 1, 'первый фонарик выдан — сообщение есть');
  rtLamp.runActions([{ t: 'item', id: 'i_lamp', op: 'give', value: 1 }], 'test');
  ok(rtLamp.drainMessages().length === 0, 'фонарик уже есть (количество не изменилось) — лишнего сообщения нет');
  rtLamp.runActions([{ t: 'item', id: 'i_lamp', op: 'set', value: 0 }], 'test');
  ok(rtLamp.drainMessages().length === 0, 'операция «=» сообщений по умолчанию не выводит');

  /* сообщение реально появляется в игре */
  const pPlay = pgProject(pw);
  const plMsg = makePlayer(pw, pPlay, { start: true });
  await wait(90);
  click(plMsg.host.querySelector('.pg-buttons button'));
  await wait(120);
  const toastMsg = plMsg.host.querySelector('.pg-msg');
  ok(!!toastMsg && toastMsg.textContent === 'Получен предмет: Ключ, 2 шт.', 'в плеере после нажатия кнопки показано «Получен предмет: Ключ, 2 шт.»');
  if (toastMsg) click(toastMsg);
  await wait(320);
  click(plMsg.host.querySelectorAll('.pg-buttons button')[2]); /* b_custom */
  await wait(120);
  const toastMsg2 = plMsg.host.querySelector('.pg-msg');
  ok(!!toastMsg2 && toastMsg2.textContent === 'Вы нашли: Ключ × 1', 'свой текст из действия выводится в плеере: «' + (toastMsg2 && toastMsg2.textContent) + '»');

  /* редактор: текст сообщения хранится в действии и редактируется по языкам */
  SG.app.applyProject(pgProject(w)); await wait(120);
  SG.app.setTab('menu'); await wait(150);
  click(q('#content [data-act="addPersistent"]')); await wait(120);
  const host2 = q('#content [data-per-actions="0"]');
  click(host2.querySelector('[data-act="add"]')); await wait(100);
  change(host2.querySelector('.cond-row[data-i="0"] [data-role="t"]'), 'item'); await wait(120);
  change(host2.querySelector('.cond-row[data-i="0"] [data-role="id"]'), 'i_key'); await wait(150);
  let act = SG.store.project.persistent[0].actions[0];
  ok(act.t === 'item' && act.texts && typeof act.texts === 'object', 'у нового действия с предметом есть поле texts для сообщения');
  let tas = qa('#content [data-per-actions="0"] [data-role="itemmsg"]');
  ok(tas.length === 2, 'в действии показаны поля сообщения для каждого языка (ru и en)');
  ok(tas[0].value === 'Получен предмет: {name}, {n} шт.' && tas[1].value === 'Item received: {name}, {n} pcs.',
    'поля сразу заполнены шаблоном по умолчанию на своём языке');
  change(tas[0], 'Взяли: {name} ({n})'); await wait(140);
  act = SG.store.project.persistent[0].actions[0];
  ok(act.texts.ru === 'Взяли: {name} ({n})' && act.texts.en === 'Item received: {name}, {n} pcs.', 'правка русского текста сохраняется, английский шаблон остаётся');
  tas = qa('#content [data-per-actions="0"] [data-role="itemmsg"]');
  change(tas[0], ''); await wait(140);
  act = SG.store.project.persistent[0].actions[0];
  ok(act.texts.ru === '' && act.texts.en === 'Item received: {name}, {n} pcs.', 'очистка русского поля сохраняется как пустой текст (для русских игроков — без сообщения)');
  /* шаблон для «забрать» */
  click(q('#content [data-per-actions="0"] [data-act="add"]')); await wait(100);
  const row2 = qa('#content [data-per-actions="0"] .cond-row')[1];
  change(row2.querySelector('[data-role="t"]'), 'item'); await wait(120);
  const row2b = qa('#content [data-per-actions="0"] .cond-row')[1];
  change(row2b.querySelector('[data-role="id"]'), 'i_key'); await wait(130);
  const row2c = qa('#content [data-per-actions="0"] .cond-row')[1];
  change(row2c.querySelector('[data-role="op"]'), 'take'); await wait(150);
  const tas2 = qa('#content [data-per-actions="0"] .cond-row')[1].querySelectorAll('[data-role="itemmsg"]');
  ok(tas2.length === 2 && tas2[0].value === 'Отнят предмет: {name}, {n} шт.', 'для «забрать» подставляется шаблон «Отнят предмет: {name}, {n} шт.»');
  /* у навыка поля сообщения о предмете не показываются */
  const pSk = pgProject(w);
  SG.app.applyProject(pSk); await wait(120);
  SG.app.setTab('menu'); await wait(150);
  click(q('#content [data-act="addPersistent"]')); await wait(120);
  const host3 = q('#content [data-per-actions="0"]');
  click(host3.querySelector('[data-act="add"]')); await wait(100);
  change(host3.querySelector('.cond-row[data-i="0"] [data-role="t"]'), 'skill'); await wait(120);
  change(host3.querySelector('.cond-row[data-i="0"] [data-role="id"]'), 'sk_stealth'); await wait(140);
  ok(!q('#content [data-per-actions="0"] [data-role="itemmsg"]'), 'у действия с навыком нет поля «Получен предмет»');

  console.log('\nИтог: ' + pass + ' успешно, ' + fail + ' провалено');
  if (B.errors.length || P.errors.length) console.log('Ошибки консоли: ' + B.errors.concat(P.errors).slice(0, 3).join(' | '));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

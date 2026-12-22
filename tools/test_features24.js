/* Доработки 1.5.12:
   1) окно предмета по клику на иконку в инвентаре: картинка ~350×350, ниже только доступные кнопки
      «Использовать» и «Выбросить»;
   2) использование предмета в любой момент: расход / замена на другой предмет / многоразовое,
      влияние на параметры игрока, картинка действия;
   3) поиск предмета в действии не срывается при переходе с поля ввода на найденный список.
   node tools/test_features24.js */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  \u2714 ' + l); } else { fail++; console.log('  \u2718 ' + l); } };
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
    meta: { id: 'f24', title: '\u041f\u0440\u043e\u0432\u0435\u0440\u043a\u0430 1.5.12' }, defaultLang: 'ru',
    languages: [{ code: 'ru', name: '\u0420\u0443\u0441\u0441\u043a\u0438\u0439' }, { code: 'en', name: 'English' }],
    chapters: [], params: [], items: [], assets: [], mediaGroups: [],
    persistent: [], triggers: [], actionGroups: [], scenes: [], start: null,
    menu: { transition: 'none', start: { enabled: false } },
    ui: {}, character: { name: '\u0413\u0435\u0440\u043e\u0439', description: '\u041e\u043f\u0438\u0441\u0430\u043d\u0438\u0435.' }
  };
  Object.assign(base, extra || {});
  return w.SG.model.normalize(JSON.parse(JSON.stringify(base)));
}

function useProject(w) {
  return baseProject(w, {
    assets: [
      { id: 'a_icon', name: 'water.png', kind: 'image', mime: 'image/png', data: PNG, hasAlpha: true },
      { id: 'a_icon2', name: 'dumbbell.png', kind: 'image', mime: 'image/png', data: PNG, hasAlpha: true },
      { id: 'a_act', name: 'drink.png', kind: 'image', mime: 'image/png', data: PNG }
    ],
    params: [
      { id: 'p_health', names: { ru: '\u0417\u0434\u043e\u0440\u043e\u0432\u044c\u0435' }, type: 'number', initial: 100, widget: 'value' },
      { id: 'p_str', names: { ru: '\u0421\u0438\u043b\u0430' }, type: 'number', initial: 3, widget: 'value' }
    ],
    items: [
      { id: 'i_water', names: { ru: '\u0411\u0443\u0442\u044b\u043b\u043a\u0430 \u0441 \u0432\u043e\u0434\u043e\u0439' }, descriptions: { ru: '\u041c\u043e\u0436\u043d\u043e \u0432\u044b\u043f\u0438\u0442\u044c' },
        category: 'item', icon: 'a_icon', initial: 3, stackable: true,
        use: { enabled: true, mode: 'consume', image: 'a_act', actions: [{ t: 'param', id: 'p_health', op: 'add', value: 5 }] } },
      { id: 'i_bottle', names: { ru: '\u041f\u043e\u043b\u043d\u0430\u044f \u0431\u0443\u0442\u044b\u043b\u043a\u0430' }, descriptions: { ru: '\u041e\u0434\u043d\u043e\u0440\u0430\u0437\u043e\u0432\u0430\u044f' },
        category: 'item', icon: 'a_icon', initial: 1, stackable: false,
        use: { enabled: true, mode: 'replace', replaceId: 'i_empty', image: 'a_act', actions: [{ t: 'param', id: 'p_health', op: 'add', value: 10 }] } },
      { id: 'i_empty', names: { ru: '\u041f\u0443\u0441\u0442\u0430\u044f \u0431\u0443\u0442\u044b\u043b\u043a\u0430' }, category: 'item', icon: 'a_icon', initial: 0, stackable: true },
      { id: 'i_db', names: { ru: '\u0413\u0430\u043d\u0442\u0435\u043b\u044c' }, descriptions: { ru: '\u0417\u0430\u043d\u044f\u0442\u0438\u0435' },
        category: 'item', icon: 'a_icon2', initial: 1, stackable: false,
        use: { enabled: true, mode: 'keep', image: 'a_act', actions: [{ t: 'param', id: 'p_str', op: 'add', value: 1 }] } },
      { id: 'i_locked', names: { ru: '\u041a\u043b\u044e\u0447\u0435\u0432\u043e\u0439 \u043f\u0440\u0435\u0434\u043c\u0435\u0442' }, category: 'item', icon: 'a_icon', initial: 1, stackable: false, droppable: false },
      { id: 'i_plain', names: { ru: '\u041f\u0440\u043e\u0441\u0442\u043e \u0432\u0435\u0449\u044c' }, category: 'item', icon: 'a_icon', initial: 1, stackable: false }
    ],
    scenes: [{ id: 's1', title: '\u0421\u0446\u0435\u043d\u0430', texts: { ru: '\u0422\u0435\u043a\u0441\u0442' }, media: { bg: { asset: null }, images: [], videos: [] }, buttons: [] }],
    start: 's1'
  });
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

(async function () {
  /* ================= Плеер: окно предмета и использование ================= */
  const P = await openPage('player.html');
  const pw = P.w;
  const pClick = (el) => { if (!el) throw new Error('\u044d\u043b\u0435\u043c\u0435\u043d\u0442 \u043d\u0435 \u043d\u0430\u0439\u0434\u0435\u043d'); el.dispatchEvent(new pw.MouseEvent('click', { bubbles: true, cancelable: true })); };
  const cssP = fs.readFileSync(path.join(root, 'css/player.css'), 'utf8');
  const project = useProject(pw);
  const pl = makePlayer(pw, project);

  const openItem = (id) => {
    const ic = pl.host.querySelector('.pg-inv-item[data-inv-item="' + id + '"] img.pg-inv-icon');
    pClick(ic);
    return pl.host.querySelector('.pg-item-dialog');
  };
  const closeDialog = (dlg) => { pClick(dlg.querySelector('[data-close]')); };

  console.log('\n[1] \u041e\u043a\u043d\u043e \u043f\u0440\u0435\u0434\u043c\u0435\u0442\u0430 \u043f\u043e \u043a\u043b\u0438\u043a\u0443 \u043d\u0430 \u0438\u043a\u043e\u043d\u043a\u0443 \u0432 \u0438\u043d\u0432\u0435\u043d\u0442\u0430\u0440\u0435');
  let dlg = openItem('i_water');
  await wait(30);
  ok(!!dlg, '\u043a\u043b\u0438\u043a \u043f\u043e \u0438\u043a\u043e\u043d\u043a\u0435 \u0432 \u0438\u043d\u0432\u0435\u043d\u0442\u0430\u0440\u0435 \u043e\u0442\u043a\u0440\u044b\u0432\u0430\u0435\u0442 \u043e\u043a\u043d\u043e \u043f\u0440\u0435\u0434\u043c\u0435\u0442\u0430');
  const big = dlg ? dlg.querySelector('.pg-itemview-img img') : null;
  ok(!!big && big.getAttribute('src') === PNG, '\u0432 \u043e\u043a\u043d\u0435 \u043f\u043e\u043a\u0430\u0437\u0430\u043d\u0430 \u043a\u0430\u0440\u0442\u0438\u043d\u043a\u0430 \u043f\u0440\u0435\u0434\u043c\u0435\u0442\u0430');
  ok(/\.pg-itemview-img\s*\{[^}]*width:\s*350px;\s*height:\s*350px/.test(cssP), '\u043a\u0430\u0440\u0442\u0438\u043d\u043a\u0430 \u0432 \u043e\u043a\u043d\u0435 \u2014 350\u00d7350 px');
  ok(dlg.querySelector('.pg-itemview-name').textContent.indexOf('\u0411\u0443\u0442\u044b\u043b\u043a\u0430 \u0441 \u0432\u043e\u0434\u043e\u0439') >= 0, '\u0432 \u043e\u043a\u043d\u0435 \u0435\u0441\u0442\u044c \u043d\u0430\u0437\u0432\u0430\u043d\u0438\u0435 \u043f\u0440\u0435\u0434\u043c\u0435\u0442\u0430');
  ok(dlg.querySelector('.pg-itemview-name').textContent.indexOf('\u00d73') >= 0, '\u043f\u043e\u043a\u0430\u0437\u0430\u043d\u043e \u043a\u043e\u043b\u0438\u0447\u0435\u0441\u0442\u0432\u043e \u0448\u0442\u0443\u043a');
  ok(dlg.querySelector('.pg-itemview-desc').textContent.indexOf('\u041c\u043e\u0436\u043d\u043e \u0432\u044b\u043f\u0438\u0442\u044c') >= 0, '\u0432 \u043e\u043a\u043d\u0435 \u0435\u0441\u0442\u044c \u043e\u043f\u0438\u0441\u0430\u043d\u0438\u0435 \u043f\u0440\u0435\u0434\u043c\u0435\u0442\u0430');
  const useBtn = dlg.querySelector('[data-item-use="i_water"]');
  const dropBtn = dlg.querySelector('[data-item-drop="i_water"]');
  ok(!!useBtn && /\u0418\u0441\u043f\u043e\u043b\u044c\u0437\u043e\u0432\u0430\u0442\u044c/.test(useBtn.textContent), '\u043d\u0438\u0436\u0435 \u043a\u0430\u0440\u0442\u0438\u043d\u043a\u0438 \u0435\u0441\u0442\u044c \u043a\u043d\u043e\u043f\u043a\u0430 \u00ab\u0418\u0441\u043f\u043e\u043b\u044c\u0437\u043e\u0432\u0430\u0442\u044c\u00bb');
  ok(!!dropBtn && /\u0412\u044b\u0431\u0440\u043e\u0441\u0438\u0442\u044c/.test(dropBtn.textContent), '\u0438 \u043a\u043d\u043e\u043f\u043a\u0430 \u00ab\u0412\u044b\u0431\u0440\u043e\u0441\u0438\u0442\u044c\u00bb');
  const btns = dlg.querySelector('.pg-itemview-btns');
  const imgEl = dlg.querySelector('.pg-itemview-img');
  ok(!!btns && !!(imgEl.compareDocumentPosition(btns) & pw.Node.DOCUMENT_POSITION_FOLLOWING), '\u043a\u043d\u043e\u043f\u043a\u0438 \u0440\u0430\u0441\u043f\u043e\u043b\u043e\u0436\u0435\u043d\u044b \u043d\u0438\u0436\u0435 \u043a\u0430\u0440\u0442\u0438\u043d\u043a\u0438');
  closeDialog(dlg);
  await wait(20);
  ok(!pl.host.querySelector('.pg-item-dialog'), '\u043e\u043a\u043d\u043e \u0437\u0430\u043a\u0440\u044b\u0432\u0430\u0435\u0442\u0441\u044f \u043a\u043d\u043e\u043f\u043a\u043e\u0439 \u00ab\u0417\u0430\u043a\u0440\u044b\u0442\u044c\u00bb');

  dlg = openItem('i_locked');
  const lockedUse = dlg.querySelector('[data-item-use]');
  const lockedDrop = dlg.querySelector('[data-item-drop], [data-item-dropall]');
  ok(!lockedDrop && !lockedUse, '\u0443 \u043d\u0435\u0432\u044b\u0431\u0440\u0430\u0441\u044b\u0432\u0430\u0435\u043c\u043e\u0433\u043e \u043f\u0440\u0435\u0434\u043c\u0435\u0442\u0430 \u043d\u0435\u0442 \u043d\u0438 \u00ab\u0412\u044b\u0431\u0440\u043e\u0441\u0438\u0442\u044c\u00bb, \u043d\u0438 \u00ab\u0418\u0441\u043f\u043e\u043b\u044c\u0437\u043e\u0432\u0430\u0442\u044c\u00bb');
  closeDialog(dlg);

  dlg = openItem('i_plain');
  ok(!!dlg.querySelector('[data-item-drop="i_plain"]') && !dlg.querySelector('[data-item-use]'), '\u0443 \u043e\u0431\u044b\u0447\u043d\u043e\u0433\u043e \u043f\u0440\u0435\u0434\u043c\u0435\u0442\u0430 \u0435\u0441\u0442\u044c \u00ab\u0412\u044b\u0431\u0440\u043e\u0441\u0438\u0442\u044c\u00bb, \u043d\u043e \u043d\u0435\u0442 \u00ab\u0418\u0441\u043f\u043e\u043b\u044c\u0437\u043e\u0432\u0430\u0442\u044c\u00bb');
  closeDialog(dlg);

  console.log('\n[2] \u0418\u0441\u043f\u043e\u043b\u044c\u0437\u043e\u0432\u0430\u043d\u0438\u0435 \u043f\u0440\u0435\u0434\u043c\u0435\u0442\u043e\u0432');
  ok(typeof pl.rt.useItem === 'function' && typeof pl.rt.canUseItem === 'function', '\u0443 \u0440\u0430\u043d\u0442\u0430\u0439\u043c\u0430 \u0435\u0441\u0442\u044c useItem \u0438 canUseItem');
  ok(pl.rt.canUseItem('i_water') === true && pl.rt.canUseItem('i_plain') === false, 'canUseItem \u0443\u0447\u0438\u0442\u044b\u0432\u0430\u0435\u0442 \u043d\u0430\u0441\u0442\u0440\u043e\u0439\u043a\u0443 \u043f\u0440\u0435\u0434\u043c\u0435\u0442\u0430');
  ok(pl.rt.useItem('i_plain').ok === false, '\u043d\u0435\u043d\u0430\u0441\u0442\u0440\u043e\u0435\u043d\u043d\u044b\u0439 \u043f\u0440\u0435\u0434\u043c\u0435\u0442 \u0438\u0441\u043f\u043e\u043b\u044c\u0437\u043e\u0432\u0430\u0442\u044c \u043d\u0435\u043b\u044c\u0437\u044f');

  /* расход: бутылка воды (3 шт.) -> 2 шт., здоровье +5, картинка действия */
  dlg = openItem('i_water');
  pClick(dlg.querySelector('[data-item-use="i_water"]'));
  await wait(40);
  ok(pl.rt.state.items.i_water === 2, '\u043e\u0434\u043d\u043e\u0440\u0430\u0437\u043e\u0432\u0430\u044f \u0431\u0443\u0442\u044b\u043b\u043a\u0430: \u043a\u043e\u043b\u0438\u0447\u0435\u0441\u0442\u0432\u043e 3 \u2192 2');
  ok(pl.rt.state.params.p_health === 105, '\u0438\u0441\u043f\u043e\u043b\u044c\u0437\u043e\u0432\u0430\u043d\u0438\u0435 \u043c\u0435\u043d\u044f\u0435\u0442 \u043f\u0430\u0440\u0430\u043c\u0435\u0442\u0440 \u0438\u0433\u0440\u043e\u043a\u0430: \u0417\u0434\u043e\u0440\u043e\u0432\u044c\u0435 100 \u2192 105');
  const shot = pl.host.querySelector('.pg-dialog.pg-shot-dialog');
  ok(!!shot && !!shot.querySelector('.pg-shot img'), '\u043f\u043e\u043a\u0430\u0437\u0430\u043d\u0430 \u043a\u0430\u0440\u0442\u0438\u043d\u043a\u0430 \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u044f (\u0438\u0433\u0440\u043e\u043a \u043f\u044c\u0451\u0442 \u0438\u0437 \u0431\u0443\u0442\u044b\u043b\u043a\u0438)');
  ok(!pl.host.querySelector('.pg-item-dialog'), '\u043e\u043a\u043d\u043e \u043f\u0440\u0435\u0434\u043c\u0435\u0442\u0430 \u0437\u0430\u043a\u0440\u044b\u0442\u043e \u043f\u043e\u0441\u043b\u0435 \u043d\u0430\u0436\u0430\u0442\u0438\u044f');
  pClick(shot.querySelector('[data-close]'));
  await wait(30);
  ok(!pl.host.querySelector('.pg-shot-dialog'), '\u043a\u0430\u0440\u0442\u0438\u043d\u043a\u0430 \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u044f \u0437\u0430\u043a\u0440\u044b\u0432\u0430\u0435\u0442\u0441\u044f, \u0438\u0433\u0440\u0430 \u043f\u0440\u043e\u0434\u043e\u043b\u0436\u0430\u0435\u0442\u0441\u044f');
  ok(pl.host.querySelector('.pg-inv-item[data-inv-item="i_water"] .cnt').textContent.indexOf('\u00d72') >= 0, '\u0432 \u0438\u043d\u0432\u0435\u043d\u0442\u0430\u0440\u0435 \u0441\u0440\u0430\u0437\u0443 \u0432\u0438\u0434\u043d\u043e \u00d72');

  /* замена: полная бутылка -> пустая бутылка */
  dlg = openItem('i_bottle');
  pClick(dlg.querySelector('[data-item-use="i_bottle"]'));
  await wait(30);
  ok(pl.rt.state.items.i_bottle === 0 && pl.rt.state.items.i_empty === 1, '\u0437\u0430\u043c\u0435\u043d\u0430 \u043d\u0430 \u0434\u0440\u0443\u0433\u043e\u0439 \u043f\u0440\u0435\u0434\u043c\u0435\u0442: \u043f\u043e\u043b\u043d\u0430\u044f \u0431\u0443\u0442\u044b\u043b\u043a\u0430 \u2192 \u043f\u0443\u0441\u0442\u0430\u044f');
  ok(pl.rt.state.params.p_health === 115, '\u0438 \u0441\u0432\u043e\u0451 \u0432\u043b\u0438\u044f\u043d\u0438\u0435 \u043d\u0430 \u043f\u0430\u0440\u0430\u043c\u0435\u0442\u0440\u044b: \u0417\u0434\u043e\u0440\u043e\u0432\u044c\u0435 \u2192 115');
  const shot2 = pl.host.querySelector('.pg-dialog.pg-shot-dialog');
  if (shot2) pClick(shot2.querySelector('[data-close]'));
  await wait(30);
  ok(!!pl.host.querySelector('.pg-inv-item[data-inv-item="i_empty"]'), '\u043f\u0443\u0441\u0442\u0430\u044f \u0431\u0443\u0442\u044b\u043b\u043a\u0430 \u043f\u043e\u044f\u0432\u0438\u043b\u0430\u0441\u044c \u0432 \u0438\u043d\u0432\u0435\u043d\u0442\u0430\u0440\u0435');
  ok(!pl.host.querySelector('.pg-inv-item[data-inv-item="i_bottle"]'), '\u0438\u0437\u0440\u0430\u0441\u0445\u043e\u0434\u043e\u0432\u0430\u043d\u043d\u043e\u0439 \u0431\u0443\u0442\u044b\u043b\u043a\u0438 \u0432 \u0438\u043d\u0432\u0435\u043d\u0442\u0430\u0440\u0435 \u0431\u043e\u043b\u044c\u0448\u0435 \u043d\u0435\u0442');

  /* многоразовое: гантель остаётся, параметр растёт при каждом использовании */
  dlg = openItem('i_db');
  pClick(dlg.querySelector('[data-item-use="i_db"]'));
  await wait(30);
  let sh = pl.host.querySelector('.pg-dialog.pg-shot-dialog');
  if (sh) pClick(sh.querySelector('[data-close]'));
  await wait(30);
  ok(pl.rt.state.items.i_db === 1, '\u043c\u043d\u043e\u0433\u043e\u0440\u0430\u0437\u043e\u0432\u043e\u0435 \u0438\u0441\u043f\u043e\u043b\u044c\u0437\u043e\u0432\u0430\u043d\u0438\u0435: \u0433\u0430\u043d\u0442\u0435\u043b\u044c \u043e\u0441\u0442\u0430\u043b\u0430\u0441\u044c');
  ok(pl.rt.state.params.p_str === 4, '\u043f\u0435\u0440\u0432\u043e\u0435 \u0437\u0430\u043d\u044f\u0442\u0438\u0435: \u0421\u0438\u043b\u0430 3 \u2192 4');
  dlg = openItem('i_db');
  pClick(dlg.querySelector('[data-item-use="i_db"]'));
  await wait(30);
  sh = pl.host.querySelector('.pg-dialog.pg-shot-dialog');
  if (sh) pClick(sh.querySelector('[data-close]'));
  await wait(30);
  ok(pl.rt.state.params.p_str === 5 && pl.rt.state.items.i_db === 1, '\u0432\u0442\u043e\u0440\u043e\u0435 \u0437\u0430\u043d\u044f\u0442\u0438\u0435: \u0421\u0438\u043b\u0430 4 \u2192 5, \u0433\u0430\u043d\u0442\u0435\u043b\u044c \u0432\u0441\u0451 \u0442\u0430\u043a \u0436\u0435 \u043e\u0434\u043d\u0430');

  /* \u0438\u0441\u0442\u043e\u0449\u0438\u043b\u0430\u0441\u044c \u0432\u043e\u0434\u0430 \u2014 \u043a\u043d\u043e\u043f\u043a\u0438 \u00ab\u0418\u0441\u043f\u043e\u043b\u044c\u0437\u043e\u0432\u0430\u0442\u044c\u00bb \u0431\u043e\u043b\u044c\u0448\u0435 \u043d\u0435\u0442 */
  for (let n = 0; n < 2; n++) {
    dlg = openItem('i_water');
    if (dlg && dlg.querySelector('[data-item-use="i_water"]')) {
      pClick(dlg.querySelector('[data-item-use="i_water"]'));
      await wait(20);
      sh = pl.host.querySelector('.pg-dialog.pg-shot-dialog');
      if (sh) pClick(sh.querySelector('[data-close]'));
      await wait(20);
    }
  }
  ok(pl.rt.state.items.i_water === 0 && pl.rt.canUseItem('i_water') === false, '\u043a\u043e\u0433\u0434\u0430 \u0448\u0442\u0443\u043a\u0438 \u0437\u0430\u043a\u043e\u043d\u0447\u0438\u043b\u0438\u0441\u044c, \u043f\u0440\u0435\u0434\u043c\u0435\u0442 \u0431\u043e\u043b\u044c\u0448\u0435 \u043d\u0435\u043b\u044c\u0437\u044f \u0438\u0441\u043f\u043e\u043b\u044c\u0437\u043e\u0432\u0430\u0442\u044c');
  ok(!pl.host.querySelector('.pg-inv-item[data-inv-item="i_water"]'), '\u0438\u0437\u0440\u0430\u0441\u0445\u043e\u0434\u043e\u0432\u0430\u043d\u043d\u0430\u044f \u0432\u043e\u0434\u0430 \u0438\u0441\u0447\u0435\u0437\u043b\u0430 \u0438\u0437 \u0438\u043d\u0432\u0435\u043d\u0442\u0430\u0440\u044f');

  /* ---------- \u043a\u043e\u043d\u0441\u0442\u0440\u0443\u043a\u0442\u043e\u0440: \u043d\u0430\u0441\u0442\u0440\u043e\u0439\u043a\u0430 \u0438\u0441\u043f\u043e\u043b\u044c\u0437\u043e\u0432\u0430\u043d\u0438\u044f \u043d\u0430 \u043a\u0430\u0440\u0442\u043e\u0447\u043a\u0435 \u043f\u0440\u0435\u0434\u043c\u0435\u0442\u0430 ---------- */
  const B = await openPage('index.html');
  const w = B.w, SG = w.SG, M = SG.model, UI = SG.ui, doc = w.document;
  const q = (s) => doc.querySelector(s);
  const click = (el) => { if (!el) throw new Error('\u044d\u043b\u0435\u043c\u0435\u043d\u0442 \u043d\u0435 \u043d\u0430\u0439\u0434\u0435\u043d'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); };
  const change = (el, value, opts) => {
    if (!el) throw new Error('\u043f\u043e\u043b\u0435 \u043d\u0435 \u043d\u0430\u0439\u0434\u0435\u043d\u043e');
    if (value !== undefined) el.value = value;
    if (opts && opts.checked !== undefined) el.checked = opts.checked;
    el.dispatchEvent(new w.Event('change', { bubbles: true }));
  };
  const input = (el, value) => { if (!el) throw new Error('\u043f\u043e\u043b\u0435 \u043d\u0435 \u043d\u0430\u0439\u0434\u0435\u043d\u043e'); el.value = value; el.dispatchEvent(new w.Event('input', { bubbles: true })); };
  const tab = async (name) => { click(q('#tabs button[data-tab="' + name + '"]')); await wait(140); };
  const fresh = (mut) => { const p = M.newProject('\u041f\u0440\u043e\u0432\u0435\u0440\u043a\u0430 1.5.12'); if (mut) mut(p); SG.app.applyProject(M.normalize(p)); return SG.store.project; };

  console.log('\n[3] \u041f\u043e\u0438\u0441\u043a \u043f\u0440\u0435\u0434\u043c\u0435\u0442\u0430 \u0432 \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u0438: \u043f\u0435\u0440\u0435\u0445\u043e\u0434 \u0441 \u043f\u043e\u043b\u044f \u0432\u0432\u043e\u0434\u0430 \u043d\u0430 \u043d\u0430\u0439\u0434\u0435\u043d\u043d\u044b\u0435 \u043f\u0440\u0435\u0434\u043c\u0435\u0442\u044b');
  fresh((p) => {
    for (let i = 1; i <= 24; i++) p.items.push({ id: 'it_grass_' + i, names: { ru: '\u0422\u0440\u0430\u0432\u0430 \u2116' + i }, category: 'item', initial: 0 });
    p.items.push({ id: 'it_key_gold', names: { ru: '\u0417\u043e\u043b\u043e\u0442\u043e\u0439 \u043a\u043b\u044e\u0447' }, category: 'item', initial: 0 });
    p.items.push({ id: 'it_key_silver', names: { ru: '\u0421\u0435\u0440\u0435\u0431\u0440\u044f\u043d\u044b\u0439 \u043a\u043b\u044e\u0447' }, category: 'item', initial: 1 });
    p.items.push({ id: 'it_rope', names: { ru: '\u0412\u0435\u0440\u0451\u0432\u043a\u0430' }, category: 'item', initial: 0 });
  });
  const actHost = doc.createElement('div');
  doc.body.appendChild(actHost);
  const actList = [{ t: 'item', id: 'it_key_silver', op: 'give', value: 1, texts: {} }];
  UI.actionList(actHost, actList, { project: SG.store.project, onChange: () => { } });
  let filter = actHost.querySelector('[data-role="idFilter"]');
  let sel = actHost.querySelector('select[data-role="id"]');
  const refresh = () => { filter = actHost.querySelector('[data-role="idFilter"]'); sel = actHost.querySelector('select[data-role="id"]'); };
  const opts = () => Array.from(sel.options).filter((o) => o.value).map((o) => o.textContent);

  input(filter, '\u043a\u043b\u044e\u0447');
  ok(opts().length === 2, '\u043f\u043e\u0438\u0441\u043a \u00ab\u043a\u043b\u044e\u0447\u00bb \u0441\u0443\u0437\u0438\u043b \u0441\u043f\u0438\u0441\u043e\u043a \u0434\u043e 2 \u043f\u0440\u0435\u0434\u043c\u0435\u0442\u043e\u0432');
  /* \u0432 \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0435 \u043f\u0440\u0438 \u0443\u0445\u043e\u0434\u0435 \u0444\u043e\u043a\u0443\u0441\u0430 \u0441 \u043f\u043e\u043b\u044f \u043f\u043e\u0438\u0441\u043a\u0430 \u043d\u0430 \u0441\u043f\u0438\u0441\u043e\u043a \u0441 \u043d\u0438\u043c \u043f\u0440\u0438\u0445\u043e\u0434\u0438\u0442 change */
  change(filter);
  ok(actHost.contains(filter) && actHost.querySelector('[data-role="idFilter"]') === filter, '\u0443\u0445\u043e\u0434 \u0444\u043e\u043a\u0443\u0441\u0430 \u0441 \u043f\u043e\u043b\u044f \u043f\u043e\u0438\u0441\u043a\u0430 \u043d\u0435 \u043f\u0435\u0440\u0435\u0441\u043e\u0437\u0434\u0430\u0451\u0442 \u0441\u0442\u0440\u043e\u043a\u0443');
  ok(filter.value === '\u043a\u043b\u044e\u0447' && opts().length === 2, '\u0432\u0432\u0435\u0434\u0451\u043d\u043d\u044b\u0439 \u043f\u043e\u0438\u0441\u043a \u0438 \u043d\u0430\u0439\u0434\u0435\u043d\u043d\u044b\u0439 \u0441\u043f\u0438\u0441\u043e\u043a \u043e\u0441\u0442\u0430\u044e\u0442\u0441\u044f \u043d\u0430 \u043c\u0435\u0441\u0442\u0435');
  ok(sel.value === 'it_key_silver', '\u0432\u044b\u0431\u0440\u0430\u043d\u043d\u044b\u0439 \u043f\u0440\u0435\u0434\u043c\u0435\u0442 \u043d\u0435 \u0441\u0431\u0440\u043e\u0441\u0438\u043b\u0441\u044f');
  ok((actHost.querySelector('[data-role="idCount"]') || {}).textContent.indexOf('2') >= 0, '\u0441\u0447\u0451\u0442\u0447\u0438\u043a \u043d\u0430\u0439\u0434\u0435\u043d\u043d\u044b\u0445 \u043d\u0430 \u043c\u0435\u0441\u0442\u0435');

  change(sel, 'it_key_gold');
  refresh();
  ok(actList[0].id === 'it_key_gold', '\u0432\u044b\u0431\u043e\u0440 \u0438\u0437 \u043d\u0430\u0439\u0434\u0435\u043d\u043d\u043e\u0433\u043e \u0441\u043f\u0438\u0441\u043a\u0430 \u0437\u0430\u043f\u0438\u0441\u0430\u043b \u043f\u0440\u0435\u0434\u043c\u0435\u0442 \u0432 \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u0435');
  ok(filter.value === '' && sel.value === 'it_key_gold', '\u043f\u043e\u0441\u043b\u0435 \u0432\u044b\u0431\u043e\u0440\u0430 \u043f\u043e\u0438\u0441\u043a \u043e\u0447\u0438\u0449\u0435\u043d, \u0432\u044b\u0431\u0440\u0430\u043d\u043d\u044b\u0439 \u043f\u0440\u0435\u0434\u043c\u0435\u0442 \u0432\u0438\u0434\u0435\u043d');
  ok(sel.options.length === 28, '\u0432 \u0441\u043f\u0438\u0441\u043a\u0435 \u0441\u043d\u043e\u0432\u0430 \u0432\u0441\u0435 \u043f\u0440\u0435\u0434\u043c\u0435\u0442\u044b: ' + sel.options.length);

  /* \u0432\u044b\u0431\u0440\u0430\u043d\u043d\u044b\u0439 \u043f\u0440\u0435\u0434\u043c\u0435\u0442 \u043d\u0435 \u043f\u043e\u0434\u0445\u043e\u0434\u0438\u0442 \u043f\u043e\u0434 \u043f\u043e\u0438\u0441\u043a \u2014 \u0432 \u0441\u043f\u0438\u0441\u043a\u0435 \u043f\u043e\u0434\u0441\u043a\u0430\u0437\u043a\u0430,
     \u0435\u0451 \u0441\u043b\u0443\u0447\u0430\u0439\u043d\u044b\u0439 \u0432\u044b\u0431\u043e\u0440 \u043d\u0435 \u0434\u043e\u043b\u0436\u0435\u043d \u0441\u0442\u0438\u0440\u0430\u0442\u044c \u0443\u0436\u0435 \u0432\u044b\u0431\u0440\u0430\u043d\u043d\u044b\u0439 \u043f\u0440\u0435\u0434\u043c\u0435\u0442 */
  input(filter, '\u0432\u0435\u0440\u0451\u0432');
  ok(sel.value === '' && opts().length === 1, '\u043f\u043e\u0434 \u043f\u043e\u0438\u0441\u043a \u043f\u043e\u0434\u0445\u043e\u0434\u0438\u0442 \u0442\u043e\u043b\u044c\u043a\u043e \u00ab\u0412\u0435\u0440\u0451\u0432\u043a\u0430\u00bb, \u043f\u043e\u043a\u0430\u0437\u0430\u043d\u0430 \u043f\u043e\u0434\u0441\u043a\u0430\u0437\u043a\u0430');
  change(sel, '');
  refresh();
  ok(actList[0].id === 'it_key_gold', '\u043f\u0443\u0441\u0442\u0430\u044f \u043f\u043e\u0434\u0441\u043a\u0430\u0437\u043a\u0430 \u043d\u0435 \u0441\u0442\u0438\u0440\u0430\u0435\u0442 \u0443\u0436\u0435 \u0432\u044b\u0431\u0440\u0430\u043d\u043d\u044b\u0439 \u043f\u0440\u0435\u0434\u043c\u0435\u0442');
  ok(filter.value === '' && sel.value === 'it_key_gold' && sel.options.length === 28, '\u043f\u043e\u0438\u0441\u043a \u043e\u0447\u0438\u0449\u0435\u043d, \u0432\u044b\u0431\u0440\u0430\u043d\u043d\u044b\u0439 \u043f\u0440\u0435\u0434\u043c\u0435\u0442 \u043d\u0430 \u043c\u0435\u0441\u0442\u0435');

  /* \u043f\u043e\u0441\u043b\u0435 \u0432\u044b\u0431\u043e\u0440\u0430 \u043f\u043e\u0438\u0441\u043a \u0441\u043d\u043e\u0432\u0430 \u0440\u0430\u0431\u043e\u0442\u0430\u0435\u0442 */
  input(filter, '\u0437\u043e\u043b\u043e\u0442');
  ok(opts().length === 1 && opts()[0] === '\u0417\u043e\u043b\u043e\u0442\u043e\u0439 \u043a\u043b\u044e\u0447', '\u043f\u043e\u0438\u0441\u043a \u0441\u043d\u043e\u0432\u0430 \u0440\u0430\u0431\u043e\u0442\u0430\u0435\u0442: \u00ab\u0437\u043e\u043b\u043e\u0442\u00bb \u2192 \u0417\u043e\u043b\u043e\u0442\u043e\u0439 \u043a\u043b\u044e\u0447');
  input(filter, '');
  ok(sel.options.length === 28, '\u043e\u0447\u0438\u0441\u0442\u043a\u0430 \u043f\u043e\u0438\u0441\u043a\u0430 \u0432\u043e\u0437\u0432\u0440\u0430\u0449\u0430\u0435\u0442 \u0432\u0435\u0441\u044c \u0441\u043f\u0438\u0441\u043e\u043a');

  console.log('\n[4] \u041a\u043e\u043d\u0441\u0442\u0440\u0443\u043a\u0442\u043e\u0440: \u043d\u0430\u0441\u0442\u0440\u043e\u0439\u043a\u0430 \u00ab\u0438\u0441\u043f\u043e\u043b\u044c\u0437\u043e\u0432\u0430\u0442\u044c \u0432 \u043b\u044e\u0431\u043e\u0439 \u043c\u043e\u043c\u0435\u043d\u0442\u00bb');
  fresh((p) => {
    p.assets.push({ id: 'a_icon', name: 'icon.png', kind: 'image', mime: 'image/png', data: PNG, hasAlpha: true });
    p.items.push({ id: 'i_water', names: { ru: '\u0411\u0443\u0442\u044b\u043b\u043a\u0430 \u0441 \u0432\u043e\u0434\u043e\u0439' }, category: 'item', initial: 1, icon: 'a_icon' });
    p.items.push({ id: 'i_empty', names: { ru: '\u041f\u0443\u0441\u0442\u0430\u044f \u0431\u0443\u0442\u044b\u043b\u043a\u0430' }, category: 'item', initial: 0 });
    p.params.push({ id: 'p_health', names: { ru: '\u0417\u0434\u043e\u0440\u043e\u0432\u044c\u0435' }, type: 'number', initial: 100 });
  });
  await tab('items');
  let card = q('#content [data-item="i_water"]');
  ok(!!card, '\u043a\u0430\u0440\u0442\u043e\u0447\u043a\u0430 \u043f\u0440\u0435\u0434\u043c\u0435\u0442\u0430 \u043e\u0442\u0440\u0438\u0441\u043e\u0432\u0430\u043d\u0430');
  ok(!!card.querySelector('.use-box input[data-use="enabled"]'), '\u0443 \u043f\u0440\u0435\u0434\u043c\u0435\u0442\u0430 \u0435\u0441\u0442\u044c \u0433\u0430\u043b\u043e\u0447\u043a\u0430 \u00ab\u0438\u0441\u043f\u043e\u043b\u044c\u0437\u043e\u0432\u0430\u0442\u044c \u0438\u0437 \u0438\u043d\u0432\u0435\u043d\u0442\u0430\u0440\u044f \u0432 \u043b\u044e\u0431\u043e\u0439 \u043c\u043e\u043c\u0435\u043d\u0442\u00bb');
  ok(!card.querySelector('select[data-use="mode"]'), '\u043f\u043e\u043a\u0430 \u0433\u0430\u043b\u043e\u0447\u043a\u0430 \u0441\u043d\u044f\u0442\u0430 \u2014 \u043d\u0430\u0441\u0442\u0440\u043e\u0435\u043a \u043d\u0435\u0442');
  change(card.querySelector('input[data-use="enabled"]'), undefined, { checked: true });
  await wait(80);
  let p = SG.store.project;
  let it = M.itemById(p, 'i_water');
  ok(!!it.use && it.use.enabled === true, '\u0433\u0430\u043b\u043e\u0447\u043a\u0430 \u0441\u043e\u0445\u0440\u0430\u043d\u0435\u043d\u0430 \u0432 \u043d\u0430\u0441\u0442\u0440\u043e\u0439\u043a\u0430\u0445 \u043f\u0440\u0435\u0434\u043c\u0435\u0442\u0430');
  ok(M.itemUseCfg(it) && M.itemUseCfg(it).mode === 'consume', '\u043f\u043e \u0443\u043c\u043e\u043b\u0447\u0430\u043d\u0438\u044e \u2014 \u0440\u0430\u0441\u0445\u043e\u0434\u0443\u0435\u0442\u0441\u044f');
  card = q('#content [data-item="i_water"]');
  ok(!!card.querySelector('select[data-use="mode"]') && !!card.querySelector('select[data-use="image"]'), '\u043f\u043e\u044f\u0432\u0438\u043b\u0438\u0441\u044c \u043f\u043e\u043b\u044f \u0440\u0435\u0436\u0438\u043c\u0430 \u0438 \u043a\u0430\u0440\u0442\u0438\u043d\u043a\u0438 \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u044f');
  ok(!!card.querySelector('[data-use-actions] .cond-row, [data-use-actions] [data-act="add"]'), '\u0435\u0441\u0442\u044c \u0440\u0435\u0434\u0430\u043a\u0442\u043e\u0440 \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u0439 \u043f\u0440\u0438 \u0438\u0441\u043f\u043e\u043b\u044c\u0437\u043e\u0432\u0430\u043d\u0438\u0438');
  change(card.querySelector('select[data-use="mode"]'), 'replace');
  await wait(80);
  p = SG.store.project; it = M.itemById(p, 'i_water');
  ok(it.use.mode === 'replace', '\u0440\u0435\u0436\u0438\u043c \u00ab\u0437\u0430\u043c\u0435\u043d\u044f\u0435\u0442\u0441\u044f \u043d\u0430 \u0434\u0440\u0443\u0433\u043e\u0439 \u043f\u0440\u0435\u0434\u043c\u0435\u0442\u00bb \u0441\u043e\u0445\u0440\u0430\u043d\u0451\u043d');
  card = q('#content [data-item="i_water"]');
  const repSel = card.querySelector('select[data-use="replaceId"]');
  ok(!!repSel, '\u043f\u043e\u044f\u0432\u0438\u043b\u0441\u044f \u0432\u044b\u0431\u043e\u0440 \u043f\u0440\u0435\u0434\u043c\u0435\u0442\u0430 \u0437\u0430\u043c\u0435\u043d\u044b');
  change(repSel, 'i_empty');
  await wait(80);
  p = SG.store.project; it = M.itemById(p, 'i_water');
  ok(it.use.replaceId === 'i_empty', '\u043f\u0440\u0435\u0434\u043c\u0435\u0442 \u0437\u0430\u043c\u0435\u043d\u044b \u0441\u043e\u0445\u0440\u0430\u043d\u0451\u043d: \u043f\u0443\u0441\u0442\u0430\u044f \u0431\u0443\u0442\u044b\u043b\u043a\u0430');
  /* \u043c\u043d\u043e\u0433\u043e\u0440\u0430\u0437\u043e\u0432\u043e\u0435 \u0438\u0441\u043f\u043e\u043b\u044c\u0437\u043e\u0432\u0430\u043d\u0438\u0435 \u0442\u043e\u0436\u0435 \u0437\u0430\u0434\u0430\u0451\u0442\u0441\u044f */
  card = q('#content [data-item="i_water"]');
  change(card.querySelector('select[data-use="mode"]'), 'keep');
  await wait(80);
  ok(M.itemUseCfg(M.itemById(SG.store.project, 'i_water')).mode === 'keep', '\u0440\u0435\u0436\u0438\u043c \u00ab\u043e\u0441\u0442\u0430\u0451\u0442\u0441\u044f (\u043c\u043d\u043e\u0433\u043e\u0440\u0430\u0437\u043e\u0432\u043e\u0435 \u0438\u0441\u043f\u043e\u043b\u044c\u0437\u043e\u0432\u0430\u043d\u0438\u0435)\u00bb \u0441\u043e\u0445\u0440\u0430\u043d\u0451\u043d');
  /* \u043d\u0430\u0441\u0442\u0440\u043e\u0439\u043a\u0430 \u0432\u044b\u0436\u0438\u0432\u0430\u0435\u0442 \u0441\u043e\u0445\u0440\u0430\u043d\u0435\u043d\u0438\u0435/\u0437\u0430\u0433\u0440\u0443\u0437\u043a\u0443 \u043f\u0440\u043e\u0435\u043a\u0442\u0430 */
  const norm = M.normalize(JSON.parse(JSON.stringify(p)));
  const kept = M.itemUseCfg(M.itemById(norm, 'i_water'));
  ok(!!kept && kept.enabled === true && kept.mode === 'keep', '\u043d\u0430\u0441\u0442\u0440\u043e\u0439\u043a\u0430 \u043f\u0435\u0440\u0435\u0436\u0438\u0432\u0430\u0435\u0442 \u0441\u043e\u0445\u0440\u0430\u043d\u0435\u043d\u0438\u0435 \u0438 \u0437\u0430\u0433\u0440\u0443\u0437\u043a\u0443 \u043f\u0440\u043e\u0435\u043a\u0442\u0430');

  const errs = P.errors.concat(B.errors).filter((e) => !/not implemented|Could not parse CSS/i.test(e));
  ok(errs.length === 0, '\u043e\u0448\u0438\u0431\u043e\u043a \u0432 \u043a\u043e\u043d\u0441\u043e\u043b\u0438 \u043d\u0435\u0442' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));

  console.log('\n\u0418\u0442\u043e\u0433: ' + pass + ' \u0443\u0441\u043f\u0435\u0448\u043d\u043e, ' + fail + ' \u043f\u0440\u043e\u0432\u0430\u043b\u0435\u043d\u043e');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });

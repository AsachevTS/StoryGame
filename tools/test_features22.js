/* 1.5.10 — срочные исправления плеера:
   1) входной экран (выбор файла .storygame) больше не ломается правилами кнопок выброса инвентаря;
   2) окна со стартового экрана (настройки и др.) открываются ПОВЕРХ него и не всплывают на следующей сцене.
   node tools/test_features22.js */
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

function project(w) {
  const base = {
    format: 'storygame', formatVersion: 2, projectVersion: 2,
    meta: { id: 'f22', title: 'Проверка 1.5.10' }, defaultLang: 'ru',
    languages: [{ code: 'ru', name: 'Русский' }],
    chapters: [], params: [], items: [], assets: [], mediaGroups: [],
    persistent: [], triggers: [], actionGroups: [], scenes: [], start: null,
    menu: { transition: 'none', start: { enabled: true }, labels: { start: { ru: 'Начать' }, settings: { ru: 'Настройки' }, settingsTitle: { ru: 'Настройки' }, done: { ru: 'Готово' } } },
    ui: {}, character: { name: 'Герой', description: 'Описание.' }
  };
  base.scenes = [{ id: 's1', title: 'Сцена 1', texts: { ru: 'Вы в зале.' }, buttons: [] }];
  base.start = 's1';
  base.items = [
    { id: 'i_key', names: { ru: 'Ключ' }, descriptions: { ru: 'Железный ключ' }, category: 'item', initial: 2, stackable: true }
  ];
  return w.SG.model.normalize(JSON.parse(JSON.stringify(base)));
}

function makePlayer(w, p) {
  const rt = w.SG.createRuntime(p);
  rt.start(p.start);
  const host = w.document.createElement('div');
  w.document.body.appendChild(host);
  const api = w.SG.PlayerUI.create({ root: host, project: p, rt: rt, mode: 'play' });
  return { host: host, api: api, rt: rt };
}

(async () => {
  const css = fs.readFileSync(path.join(root, 'css/player.css'), 'utf8');
  const cssNoComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const blocks = (sel) => {
    const out = [];
    const re = new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}', 'g');
    let m;
    while ((m = re.exec(cssNoComments))) out.push(m[1]);
    return out;
  };
  const lastDecl = (sel, prop) => {
    const b = blocks(sel);
    let v = null;
    b.forEach((body) => {
      const re = new RegExp('(?:^|;)\\s*' + prop + '\\s*:\\s*([^;]+)', 'g');
      let m;
      while ((m = re.exec(body))) v = m[1].trim();
    });
    return v;
  };

  /* ---------- 1. Входной экран ---------- */
  console.log('\n[1] Входной экран плеера не сжат правилами инвентаря');
  const P = await openPage('player.html');
  const doc = P.doc, w = P.w;
  const picker = doc.querySelector('.pg-drop');
  ok(!!picker, 'входной экран «Откройте файл игры» отрисован классом .pg-drop');
  ok(!!picker && !!picker.querySelector('input[type="file"]') && !!picker.querySelector('button'), 'на входном экране есть выбор файла и кнопка');
  const dropBlocks = blocks('.pg-drop');
  ok(dropBlocks.length > 0 && dropBlocks.some((b) => /display\s*:\s*flex/.test(b) && /min-height\s*:\s*70vh/.test(b)),
    'большая область .pg-drop по-прежнему flex-блок на всю высоту');
  ok(!dropBlocks.some((b) => /(?:^|;)\s*width\s*:\s*20px/.test(b) || /(?:^|;)\s*height\s*:\s*20px/.test(b) || /flex\s*:\s*0\s+0\s+auto/.test(b)),
    'ни одно правило .pg-drop не задаёт кнопочные 20×20 px и flex: 0 0 auto');
  ok(!/\.pg-drop(?:\.[\w-]+)?\s*\{[^}]*(?:width|height)\s*:\s*20px/.test(cssNoComments), 'в CSS нет правила, сжимающего .pg-drop до 20 px');
  const pickerCs = w.getComputedStyle(picker);
  ok(pickerCs.display === 'flex' && pickerCs.flexDirection === 'column', 'вычисленный стиль входного экрана: flex-колонка');
  ok(!/width\s*:\s*20px/.test(pickerCs.width || ''), 'вычисленная ширина входного экрана не 20 px (получено: ' + (pickerCs.width || '—') + ')');

  const srcUi = fs.readFileSync(path.join(root, 'js/player_ui.js'), 'utf8');
  ok(/class="pg-inv-drop" data-drop=/.test(srcUi) && /class="pg-inv-drop all" data-drop-all=/.test(srcUi), 'кнопки выброса инвентаря используют свой класс pg-inv-drop');
  ok(!/class="pg-drop/.test(srcUi), 'в разметке инвентаря больше нет класса .pg-drop');
  ok(blocks('.pg-inv-drop').some((b) => /width\s*:\s*20px/.test(b) && /height\s*:\s*20px/.test(b)), 'CSS: .pg-inv-drop — компактная кнопка 20×20');
  ok(!blocks('.pg-drop').some((b) => /background\s*:\s*transparent/.test(b)), 'CSS: у области выбора файла не осталось кнопочных стилей инвентаря');

  /* ---------- 2. Окна поверх стартового экрана ---------- */
  console.log('\n[2] Настройки со стартового экрана открываются поверх него и не всплывают на сцене');
  const zStart = Number(lastDecl('.pg-start', 'z-index'));
  const zOverlay = Number(lastDecl('.pg-overlay', 'z-index'));
  ok(isFinite(zStart) && isFinite(zOverlay) && zOverlay > zStart,
    'z-index всплывающего окна (' + zOverlay + ') выше стартового экрана (' + zStart + ')');
  const zZoom = Number(lastDecl('.pg-zoom', 'z-index'));
  const zTr = Number(lastDecl('.pg-tr', 'z-index'));
  ok(zZoom > zOverlay && zTr > zOverlay, 'просмотр картинки и переходы сцены по-прежнему выше окон (' + zZoom + '/' + zTr + ' > ' + zOverlay + ')');

  const p1 = project(w);
  const pl = makePlayer(w, p1);
  await wait(100);
  ok(!pl.host.querySelector('.pg-start').hidden, 'стартовый экран показан до начала игры');
  const btnSettings = pl.host.querySelector('.pg-start-btns [data-s="settings"]');
  ok(!!btnSettings, 'на стартовом экране есть кнопка «Настройки»');
  btnSettings.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(80);
  const ov = pl.host.querySelector('.pg-overlay');
  ok(!!ov && !!ov.querySelector('.pg-dialog'), 'после нажатия «Настройки» появилось всплывающее окно');
  ok(!!ov && /Настройки/.test(ov.textContent), 'в окне — настройки игры');
  ok(!!ov && ov.parentElement === pl.host.querySelector('.pg'), 'окно в том же слое .pg, что и стартовый экран (сравнение z-index корректно)');
  ok(w.getComputedStyle(ov).zIndex === String(zOverlay) || Number(w.getComputedStyle(ov).zIndex) === zOverlay, 'вычисленный z-index окна — ' + zOverlay);
  ok(w.getComputedStyle(pl.host.querySelector('.pg-start')).zIndex === String(zStart), 'вычисленный z-index стартового экрана — ' + zStart);

  /* сценарий из жалобы: окно не должно «переехать» на следующую сцену */
  const startBtn = pl.host.querySelector('.pg-start-btns [data-s="start"]');
  startBtn.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(120);
  ok(!pl.host.querySelector('.pg-overlay'), 'после «Начать» открытых окон со старта не остаётся — настройки не всплывают на сцене');
  ok(pl.host.querySelector('.pg-start').hidden, 'стартовый экран скрыт, игра началась');
  ok(/Вы в зале/.test(pl.host.querySelector('.pg-text').textContent), 'показана первая сцена');

  /* обычное открытие и закрытие настроек на старте */
  const pl2 = makePlayer(w, project(w));
  await wait(90);
  const s2 = pl2.host.querySelector('.pg-start-btns [data-s="settings"]');
  s2.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(60);
  const ov2 = pl2.host.querySelector('.pg-overlay');
  ok(!!ov2, 'настройки открываются на старте');
  const closeBtn = ov2 ? ov2.querySelector('[data-close]') : null;
  ok(!!closeBtn, 'в окне настроек есть кнопка закрытия');
  closeBtn.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(60);
  ok(!pl2.host.querySelector('.pg-overlay'), 'после закрытия окно исчезает, стартовый экран остаётся');
  ok(!pl2.host.querySelector('.pg-start').hidden, 'стартовый экран на месте после закрытия настроек');

  /* окно загрузки сохранения со старта тоже закрывается при начале игры */
  const pl3 = makePlayer(w, project(w));
  await wait(90);
  pl3.host.querySelector('.pg-start-btns [data-s="start"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
  await wait(90);
  ok(!pl3.host.querySelector('.pg-overlay') && pl3.host.querySelector('.pg-start').hidden, 'повторный старт игры проходит без окон');

  console.log('\nИтог: ' + pass + ' успешно, ' + fail + ' провалено');
  if (P.errors.length) console.log('Ошибки консоли: ' + P.errors.slice(0, 3).join(' | '));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/* Плеер: загрузка файла, сохранения, медиа (node tools/test_player2.js) */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  ✔ ' + l); } else { fail++; console.log('  ✘ ' + l); } };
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

function patchPlatform(w) {
  w.CompressionStream = globalThis.CompressionStream;
  w.DecompressionStream = globalThis.DecompressionStream;
  w.Response = globalThis.Response;
  w.Blob = globalThis.Blob;
  /* file:// в jsdom — непрозрачный origin, localStorage бросает SecurityError: подменяем своим */
  Object.defineProperty(w, 'localStorage', { value: memStorage(), configurable: true });
  Object.defineProperty(w, 'sessionStorage', { value: memStorage(), configurable: true });
}

async function openPlayer(opts) {
  opts = opts || {};
  const html = fs.readFileSync(path.join(root, 'player.html'), 'utf8');
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push('jsdomError: ' + e.message));
  vc.on('error', (...a) => errors.push('console.error: ' + a.join(' ')));
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', resources: 'usable',
    url: opts.url || ('file://' + path.join(root, 'player.html')),
    pretendToBeVisual: true, virtualConsole: vc,
    beforeParse: (w) => {
      patchPlatform(w);
      if (opts.fetch) w.fetch = opts.fetch;
    }
  });
  const w = dom.window;
  await new Promise((res) => { w.addEventListener('load', res); setTimeout(res, 4000); });
  await wait(300);
  return { dom, w, errors, doc: w.document };
}

function makeProject(w, extra) {
  const raw = JSON.parse(fs.readFileSync(path.join(root, 'examples', 'demo.project.json'), 'utf8'));
  Object.assign(raw, extra || {});
  return w.SG.model.normalize(raw);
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

const click = (w, el) => { el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); };
const txt = (n) => (n ? n.textContent : '');

(async () => {
  /* ---------- 1. контейнер и версии ---------- */
  console.log('\n[Контейнер] формат, версия, повреждение');
  const P = await openPlayer();
  const w = P.w;
  const project = makeProject(w);

  const packed = await w.SG.container.pack(project, { compress: false });
  ok(packed.bytes.length > 100, 'файл игры упакован, ' + packed.bytes.length + ' Б');
  const head = w.SG.container.headerOf(packed.bytes);
  ok(head && head.title === project.meta.title, 'headerOf читает название: ' + (head && head.title));
  ok(head && head.formatVersion === 1, 'версия формата в заголовке: ' + (head && head.formatVersion));

  const newer = new Uint8Array(packed.bytes);
  const hLen = new DataView(newer.buffer).getUint32(4, true);
  const hStr = new w.TextDecoder().decode(newer.subarray(8, 8 + hLen)).replace('"formatVersion":1', '"formatVersion":9');
  ok(new w.TextEncoder().encode(hStr).length === hLen, 'подмена версии не меняет длину заголовка');
  newer.set(new w.TextEncoder().encode(hStr), 8);
  let verErr = null;
  try { await w.SG.container.unpack(newer, null); } catch (e) { verErr = e; }
  ok(!!verErr && verErr.code === 'format-newer', 'формат новее поддерживаемого отклонён с кодом format-newer');
  ok(!!verErr && /поддерживает до 2/.test(verErr.message), 'в сообщении указан предел: ' + (verErr && verErr.message));

  const broken = new Uint8Array(packed.bytes);
  broken[0] = 0; broken[1] = 0;
  ok(!w.SG.container.isContainer(broken), 'битый файл не распознан как контейнер');
  let badErr = null;
  try { await w.SG.container.unpack(broken, null); } catch (e) { badErr = e; }
  ok(!!badErr && /не файл \.storygame/.test(badErr.message), 'сообщение о неверной сигнатуре');

  let cutErr = null;
  try { await w.SG.container.unpack(packed.bytes.slice(0, 16), null); } catch (e) { cutErr = e; }
  ok(!!cutErr, 'обрезанный файл не открывается: ' + (cutErr && cutErr.message));

  /* ---------- 2. экран открытия ---------- */
  console.log('\n[Экран открытия] иконка, подсказки, подпись');
  const doc = P.doc;
  const brandImg = doc.querySelector('.pg-brand img');
  ok(!!brandImg && /assets\/player\/icon-128\.png/.test(brandImg.getAttribute('src')),
    'иконка плеера на экране: ' + (brandImg && brandImg.getAttribute('src')));
  ok(doc.querySelectorAll('link[rel="icon"]').length >= 3, 'favicon плеера подключён несколькими размерами');
  ok(/assets\/player\/favicon\.ico/.test(doc.head.innerHTML), 'в head ссылка на favicon плеера');
  const picker = doc.querySelector('.pg-drop');
  ok(/Перетащите файл \.storygame/.test(txt(picker)), 'подсказка про перетаскивание файла');
  ok(!!doc.querySelector('.pg-drop input[type="file"]'), 'есть поле выбора файла');
  ok(/Инструмент для ваших игровых идей/.test(txt(doc.querySelector('.pg-credit'))), 'подпись инструмента внизу');

  /* ---------- 3. загрузка файла с индикацией ---------- */
  console.log('\n[Загрузка] прогресс чтения и распаковка');
  const input = doc.querySelector('.pg-drop input[type="file"]');
  const fakeFile = new w.File([packed.bytes], 'demo.storygame', { type: 'application/x-storygame' });
  Object.defineProperty(input, 'files', { value: [fakeFile], configurable: true });
  input.dispatchEvent(new w.Event('change', { bubbles: true }));
  await wait(20);
  const prog = doc.querySelector('.pg-progress');
  ok(!!prog, 'во время загрузки показан индикатор прогресса');
  ok(/Чтение файла|распаковка/i.test(txt(prog)), 'текст прогресса: ' + txt(prog).slice(0, 60));
  await wait(600);
  ok(/Порт|Тени|demo/i.test(txt(doc.querySelector('.pg-title')) || '') || !!doc.querySelector('.pg-start'),
    'игра открылась: заголовок «' + txt(doc.querySelector('.pg-title')).slice(0, 40) + '»');
  ok(doc.querySelector('.pg-progress') === null, 'индикатор убран после открытия');

  /* ---------- 4. ошибки загрузки ---------- */
  console.log('\n[Ошибки] неверный файл и новая версия формата');
  const P2 = await openPlayer();
  const w2 = P2.w;
  const input2 = P2.doc.querySelector('.pg-drop input[type="file"]');
  const junk = new w2.File([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13])], 'note.txt');
  Object.defineProperty(input2, 'files', { value: [junk], configurable: true });
  input2.dispatchEvent(new w2.Event('change', { bubbles: true }));
  await wait(400);
  ok(/Это не файл игры/.test(txt(P2.doc.querySelector('.pg-drop .big'))), 'понятная ошибка для постороннего файла');
  ok(/\.storygame/.test(txt(P2.doc.querySelectorAll('.pg-note')[0])), 'в тексте сказано, какой файл нужен');

  click(w2, P2.doc.querySelector('.pg-drop button'));
  await wait(20);
  const input3 = P2.doc.querySelector('.pg-drop input[type="file"]');
  const newFile = new w2.File([newer], 'future.storygame');
  Object.defineProperty(input3, 'files', { value: [newFile], configurable: true });
  input3.dispatchEvent(new w2.Event('change', { bubbles: true }));
  await wait(400);
  ok(/Версия формата не поддерживается/.test(txt(P2.doc.querySelector('.pg-drop .big'))), 'новая версия формата объяснена');

  /* ---------- 5. игра с сервера ---------- */
  console.log('\n[Сервер] загрузка игры, лежащей рядом с платформой');
  ok(!!w.SG.playerLoader, 'загрузчик игр доступен страницам платформы (SG.playerLoader)');
  ok(w.SG.playerLoader.fmtSize(26244) === '25.6 КБ', 'размер файла читается: ' + w.SG.playerLoader.fmtSize(26244));

  const calls = [];
  const serverFetch = (url, opts) => {
    calls.push({ url: url, method: (opts && opts.method) || 'GET' });
    if (opts && opts.method === 'HEAD') return Promise.resolve({ ok: true, status: 200 });
    return Promise.resolve({
      ok: true, status: 200,
      headers: { get: () => String(packed.bytes.length) },
      body: null,
      arrayBuffer: () => Promise.resolve(packed.bytes.buffer.slice(
        packed.bytes.byteOffset, packed.bytes.byteOffset + packed.bytes.length))
    });
  };

  const holder = w.document.createElement('div');
  w.document.body.appendChild(holder);
  const srvHost = w.document.createElement('div');
  holder.appendChild(srvHost);
  w.fetch = serverFetch;
  w.SG.playerLoader.openServerGame(srvHost, 'http://127.0.0.1:8765/game.storygame');
  ok(!!srvHost.querySelector('.pg-progress'), 'показан прогресс загрузки с сервера');
  await wait(600);
  ok(calls.some((c) => c.method === 'GET' && /game\.storygame$/.test(c.url)), 'файл запрошен по адресу игры на сервере');
  ok(/Порт|Тени|demo/i.test(txt(srvHost.querySelector('.pg-title')) || '') || !!srvHost.querySelector('.pg-start'),
    'игра с сервера открылась');

  /* проба сервера: кнопка появляется, только если файл рядом есть */
  ok(w.SG.playerLoader.serverGameUrl() === null,
    'на странице с диска (file://) адреса игры нет — открываем выбором файла');
  ok(/\/game\.storygame$/.test(w.SG.playerLoader.serverGameUrl('http://127.0.0.1:8765/player.html') || ''),
    'адрес игры рядом с платформой: ' + w.SG.playerLoader.serverGameUrl('http://127.0.0.1:8765/player.html'));

  let probed = 'not-called';
  w.SG.playerLoader.probeServerGame(function (url) { probed = url; }, 'http://127.0.0.1:8765/player.html');
  await wait(60);
  ok(probed && /game\.storygame$/.test(probed), 'проба сервера вернула адрес игры: ' + probed);

  let noneProbed = 'not-called';
  w.fetch = () => Promise.resolve({ ok: false, status: 404 });
  w.SG.playerLoader.probeServerGame(function (url) { noneProbed = url; }, 'http://127.0.0.1:8765/player.html');
  await wait(60);
  ok(noneProbed === null, 'если файла на сервере нет — кнопки не будет');

  /* ---------- 6. сохранения ---------- */
  console.log('\n[Сохранения] слоты, перезапись, чужая игра, автосохранение');
  const w4 = w;
  const proj = makeProject(w4);
  const A = playHost(w4, proj);
  const prefix = 'sgb:save:' + (proj.meta.id || 'game') + ':';
  try { w4.localStorage.clear(); } catch (e) { }
  A.api.sync();

  const menuBtn = (name) => A.host.querySelector('.pg-menu button[data-m="' + name + '"]');
  ok(!!menuBtn('save'), 'кнопка «Сохранить» в меню игры есть');
  click(w4, menuBtn('save'));
  await wait(20);
  const dlg = A.host.querySelector('.pg-dialog');
  ok(!!dlg && /Сохранить/.test(txt(dlg.querySelector('h3'))), 'окно сохранения открылось');
  ok(dlg.querySelectorAll('.pg-slot').length >= 1, 'видны слоты: ' + dlg.querySelectorAll('.pg-slot').length);

  const slot1 = dlg.querySelector('button[data-slot="1"]');
  click(w4, slot1);
  await wait(20);
  const rec1 = JSON.parse(w4.localStorage.getItem(prefix + '1') || 'null');
  ok(!!rec1, 'слот 1 записан в localStorage');
  ok(rec1 && rec1.kind === 'storygame-save', 'запись помечена как сохранение StoryGame');
  ok(rec1 && rec1.gameId === proj.meta.id, 'в записи есть id игры');
  ok(rec1 && rec1.formatVersion === w4.SG.container.MAX_FORMAT, 'в записи есть версия формата: ' + (rec1 && rec1.formatVersion));
  ok(rec1 && rec1.state && rec1.state.state && rec1.state.state.scene, 'сохранено состояние: сцена ' + (rec1 && rec1.state.state.scene));

  const savedAt1 = rec1 && rec1.savedAt;
  await wait(1100);
  click(w4, slot1);
  await wait(20);
  const warn = A.host.querySelector('.pg-warn');
  ok(!!warn && /Перезаписать слот 1/.test(txt(warn)), 'перезапись требует подтверждения');
  click(w4, A.host.querySelector('[data-cancel]'));
  await wait(20);
  const rec1b = JSON.parse(w4.localStorage.getItem(prefix + '1') || 'null');
  ok(rec1b && rec1b.savedAt === savedAt1, 'после «Отмена» сохранение не изменилось');

  click(w4, A.host.querySelector('button[data-slot="1"]'));
  await wait(20);
  click(w4, A.host.querySelector('[data-do="overwrite"]'));
  await wait(20);
  const rec1c = JSON.parse(w4.localStorage.getItem(prefix + '1') || 'null');
  ok(rec1c && rec1c.savedAt !== savedAt1, 'после подтверждения слот перезаписан');

  /* чужая игра */
  const alien = { kind: 'storygame-save', savedAt: new Date().toISOString(), gameId: 'game_other_123',
    gameTitle: 'Другая история', formatVersion: 1, state: rec1c.state };
  w4.localStorage.setItem(prefix + '2', JSON.stringify(alien));
  click(w4, A.host.querySelector('[data-close]') || A.host.querySelector('.pg-overlay'));
  await wait(20);
  click(w4, menuBtn('load'));
  await wait(20);
  const slot2row = A.host.querySelector('.pg-slot.bad');
  ok(!!slot2row && /Сохранение от другой игры/.test(txt(slot2row)), 'чужое сохранение помечено в списке');
  const load2 = A.host.querySelector('button[data-slot="2"]');
  click(w4, load2);
  await wait(20);
  ok(/Загрузить всё равно\?/.test(txt(A.host.querySelector('.pg-dialog'))),
    'загрузка чужого сохранения — отдельное подтверждение');
  click(w4, A.host.querySelector('[data-cancel]'));
  await wait(20);

  /* несовместимая сцена */
  const brokenState = JSON.parse(JSON.stringify(rec1c));
  brokenState.state.state.scene = 'scene_that_does_not_exist';
  w4.localStorage.setItem(prefix + '3', JSON.stringify(brokenState));
  click(w4, menuBtn('load'));
  await wait(20);
  ok(/несовместимо с этой версией игры/.test(txt(A.host.querySelector('.pg-dialog'))),
    'несовместимость по сценам видна в списке');
  click(w4, A.host.querySelector('[data-close]'));
  await wait(20);

  /* автосохранение */
  ok(!!w4.localStorage.getItem(prefix + 'auto'), 'автосохранение записано при показе сцены');
  click(w4, menuBtn('load'));
  await wait(20);
  ok(/Автосохранение/.test(txt(A.host.querySelector('.pg-dialog'))), 'строка автосохранения в окне загрузки');
  click(w4, A.host.querySelector('[data-close]'));
  await wait(20);

  /* экспорт/импорт */
  click(w4, menuBtn('save'));
  await wait(20);
  ok(!!A.host.querySelector('[data-do="export"]'), 'кнопка «Сохранить в файл» есть');
  ok(!!A.host.querySelector('[data-do="import"]'), 'кнопка «Загрузить из файла» есть');

  /* настройки */
  click(w4, A.host.querySelector('[data-close]'));
  await wait(20);
  click(w4, menuBtn('settings'));
  await wait(20);
  const autoBox = A.host.querySelector('#pg-auto');
  ok(!!autoBox && autoBox.checked, 'в настройках есть автосохранение и оно включено');
  autoBox.checked = false;
  autoBox.dispatchEvent(new w4.Event('change', { bubbles: true }));
  ok(w4.localStorage.getItem(prefix + 'auto') === null, 'выключение автосохранения удаляет запись');
  click(w4, A.host.querySelector('[data-close]'));
  await wait(20);

  /* ---------- 7. медиа: видео, резерв, освобождение ---------- */
  console.log('\n[Медиа] видео, резервное изображение, освобождение ресурсов');
  const proj2 = makeProject(w4);
  const imgId = 'media_fallback_test';
  const vidId = 'media_video_test';
  proj2.assets.push({ id: imgId, name: 'fallback.png', kind: 'image', mime: 'image/png',
    data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' });
  proj2.assets.push({ id: vidId, name: 'clip.mp4', kind: 'video', mime: 'video/mp4',
    data: 'data:video/mp4;base64,AAAAHGZ0eXBtcDQyAAAAAG1wNDJpc29t' });
  const scV = proj2.scenes[0];
  scV.media = scV.media || {};
  scV.media.videos = [{ asset: vidId, x: 50, y: 50, w: 70, loop: true, muted: true, autoplay: true, fallback: imgId }];
  const B = playHost(w4, proj2);
  B.api.sync();
  await wait(120);
  const mediaBox = B.host.querySelector('.pg-media');
  ok(!!mediaBox, 'блок медиа сцены отрисован');
  ok(!!mediaBox.querySelector('img.overlay'), 'при несовместимом видео показано резервное изображение');
  ok(/видео/i.test(txt(B.host.querySelector('.pg-msg'))), 'игроку сказано про видео: ' + txt(B.host.querySelector('.pg-msg')).slice(0, 70));

  /* переход в сцену без медиа — старые узлы должны уйти */
  const noMedia = proj2.scenes.find((s) => s.id !== scV.id) || scV;
  noMedia.media = { bg: { asset: null }, images: [], videos: [] };
  B.rt.start(noMedia.id);
  B.api.sync();
  await wait(120);
  const box2 = B.host.querySelector('.pg-media');
  ok(box2.querySelectorAll('video').length === 0, 'видео прошлой сцены удалено из DOM');
  ok(box2.querySelectorAll('img').length === 0, 'картинки прошлой сцены освобождены');
  ok(!/url\(/.test(box2.style.backgroundImage || ''), 'фон прошлой сцены снят');

  /* ---------- 8. адаптивность и иконка в сборке ---------- */
  console.log('\n[Адаптивность] зафиксированные экраны');
  const css = fs.readFileSync(path.join(root, 'css', 'player.css'), 'utf8');
  ok(/@media \(max-width: 780px\)/.test(css), 'планшетный режим — до 780 px');
  ok(/@media \(max-width: 520px\)/.test(css), 'телефонный режим — до 520 px');
  ok(/@media \(max-height: 480px\) and \(orientation: landscape\)/.test(css), 'телефон в горизонте — по высоте');
  ok(/name="viewport" content="width=device-width/.test(fs.readFileSync(path.join(root, 'player.html'), 'utf8')),
    'viewport для мобильных подключён');

  const icons = ['icon-16.png', 'icon-32.png', 'icon-64.png', 'icon-128.png', 'icon-256.png', 'icon-512.png', 'favicon.ico'];
  const missing = icons.filter((f) => !fs.existsSync(path.join(root, 'assets', 'player', f)));
  ok(missing.length === 0, 'набор иконок плеера на месте' + (missing.length ? ': нет ' + missing.join(', ') : ''));
  ok(fs.existsSync(path.join(root, 'desktop', 'build', 'icon-player.ico')), 'иконка для exe плеера собрана');
  const big = fs.statSync(path.join(root, 'assets', 'player', 'icon-512.png')).size;
  ok(big > 10000, 'иконка 512 px не пустая: ' + big + ' Б');

  /* ---------- итог ---------- */
  console.log('\nИтог: ' + pass + ' успешно, ' + fail + ' провалено');
  const errs = [].concat(P.errors, P2.errors).filter((e) => !/Not implemented|Could not parse CSS/.test(e));
  if (errs.length) console.log('Замечания консоли:\n  ' + errs.slice(0, 8).join('\n  '));
  process.exit(fail ? 1 : 0);
})();

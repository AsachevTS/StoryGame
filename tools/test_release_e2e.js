/* Сквозная проверка: собираем .storygame конструктором и открываем его плеером (node tools/test_release_e2e.js) */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.join(__dirname, '..');
const demoFile = path.join(root, 'examples', 'demo.project.json');

let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  ✔ ' + l); } else { fail++; console.log('  ✘ ' + l); } };

function makeDom(html, url) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push('jsdomError: ' + e.message));
  vc.on('error', (...a) => errors.push('console.error: ' + a.join(' ')));
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', resources: 'usable', url: url,
    pretendToBeVisual: true, virtualConsole: vc,
    /* платформенные штуки нужны до запуска скриптов страницы */
    beforeParse: patchPlatform
  });
  return { dom, w: dom.window, errors };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms || 80));

/* В jsdom нет потоков сжатия, Response и Blob.stream — берём реализации node */
function patchPlatform(w) {
  w.CompressionStream = globalThis.CompressionStream;
  w.DecompressionStream = globalThis.DecompressionStream;
  w.Response = globalThis.Response;
  w.Blob = globalThis.Blob;
}

(async () => {
  console.log('\n[E2E] Сборка релизной версии конструктором');
  const builderHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const A = makeDom(builderHtml, 'file://' + path.join(root, 'index.html'));
  await new Promise((res) => { A.w.addEventListener('load', res); setTimeout(res, 4000); });
  await wait(400);

  const wA = A.w;
  /* jsdom не умеет gzip и Blob.stream — подкладываем настоящие из node,
     чтобы проверялась реальная упаковка SGF1, а не заглушка */
  ok(!!wA.SG && !!wA.SG.exporter, 'конструктор поднялся');
  ok(typeof wA.SG.exporter.release === 'function', 'кнопка релизной сборки подключена к экспортёру');

  const project = wA.SG.model.normalize(JSON.parse(fs.readFileSync(demoFile, 'utf8')));
  ok(!!project.menu.subtitle.en, 'в демо есть английский подзаголовок');
  /* как настоящий автор: привязываем картинку к первой детали персонажа */
  const imgAsset = project.assets.find((a) => a.data && a.kind === 'image');
  ok(!!imgAsset, 'в проекте есть изображение с данными');
  project.character.details[0].asset = imgAsset.id;
  project.character.portraitAsset = imgAsset.id;

  const res = await wA.SG.exporter.buildRelease(project);
  const bytes = res.bytes;
  ok(bytes.length > 1000, 'файл собран: ' + wA.SG.util.bytes(bytes.length));
  ok(bytes[0] === 0x53 && bytes[1] === 0x47, 'подпись SGF1 на месте');

  const b64 = Buffer.from(bytes).toString('base64');
  ok(b64.length > 100, 'файл помещается в player.html: base64 ' + Math.round(b64.length / 1024) + ' КБ');

  console.log('\n[E2E] Плеер открывает .storygame');
  let playerHtml = fs.readFileSync(path.join(root, 'player.html'), 'utf8');
  playerHtml = playerHtml.replace('<script src="js/util.js"></script>',
    '<script>window.__SG_GAME__ = "' + b64 + '";</script>\n<script src="js/util.js"></script>');

  const B = makeDom(playerHtml, 'file://' + path.join(root, 'player.html'));
  await new Promise((res2) => { B.w.addEventListener('load', res2); setTimeout(res2, 4000); });
  await wait(600);

  const wB = B.w, host = wB.document.getElementById('app');
  ok(!!host, 'окно плеера на месте');
  ok(!host.querySelector('.big'), 'экран выбора файла не показан — игра загрузилась сама');
  ok(!!host.querySelector('.pg-start'), 'стартовый экран отрисован');
  ok(wB.document.title.indexOf(project.meta.title) === 0 || wB.document.title.indexOf('Порто') >= 0,
    'заголовок окна — название игры: ' + wB.document.title);

  const startBtns = Array.from(host.querySelectorAll('.pg-start-btns button')).map((b) => b.textContent.trim());
  ok(startBtns.length >= 2, 'на старте есть кнопки: ' + startBtns.join(', '));
  ok(startBtns[0] === 'Начать', 'первая кнопка — «Начать»');
  ok((host.querySelector('.pg-start-sub') || {}).textContent === 'Интерактивная история в трёх сценах',
    'подзаголовок из сборки: ' + (host.querySelector('.pg-start-sub') || {}).textContent);

  console.log('\n[E2E] Перевод меню в собранной игре');
  const lang = host.querySelector('.pg-lang');
  ok(!!lang, 'переключатель языка в собранной игре');
  lang.value = 'en';
  lang.dispatchEvent(new wB.Event('change', { bubbles: true }));
  await wait(200);
  ok(host.querySelector('.pg-start-btns [data-s="start"]').textContent.trim() === 'Start',
    'кнопка «Начать» по-английски в релизной сборке');
  ok((host.querySelector('.pg-start-sub') || {}).textContent === 'An interactive story in three scenes',
    'подзаголовок переключился на английский');

  console.log('\n[E2E] Игра запускается и играется');
  host.querySelector('.pg-start-btns [data-s="start"]').dispatchEvent(new wB.MouseEvent('click', { bubbles: true }));
  await wait(150);
  const txt = (host.querySelector('.pg-text') || {}).textContent || '';
  ok(txt.length > 20, 'текст первой сцены есть: ' + txt.slice(0, 48).replace(/\s+/g, ' ') + '…');
  const sceneBtns = host.querySelectorAll('.pg-buttons button');
  ok(sceneBtns.length >= 1, 'кнопки переходов в сцене: ' + sceneBtns.length);

  console.log('\n[E2E] Картинки в полном размере в собранной игре');
  const detBtn = host.querySelector('[data-m="details"]');
  ok(!!detBtn && detBtn.textContent.trim() === 'Details', 'кнопка «Детали» переведена: ' + (detBtn && detBtn.textContent.trim()));
  detBtn.dispatchEvent(new wB.MouseEvent('click', { bubbles: true }));
  await wait(120);
  const zoomable = host.querySelectorAll('.pg-detail.zoomable');
  ok(zoomable.length >= 1, 'детали с картинками кликабельны: ' + zoomable.length);
  zoomable[0].dispatchEvent(new wB.MouseEvent('click', { bubbles: true }));
  await wait(120);
  const zoom = host.querySelector('.pg-zoom');
  ok(!!zoom && !!zoom.querySelector('img'), 'картинка открылась в полный размер');
  zoom.dispatchEvent(new wB.MouseEvent('click', { bubbles: true }));
  await wait(80);
  ok(!host.querySelector('.pg-zoom'), 'просмотр закрывается');

  console.log('\n[E2E] В собранном файле нет данных карты и сцен конструктора');
  host.querySelector('.pg-overlay [data-close]').dispatchEvent(new wB.MouseEvent('click', { bubbles: true }));
  await wait(60);
  const packed = await wB.SG.container.unpack(bytes);
  const g = packed.game;
  ok(g.mode === 'player' && g.runtimeOnly === true, 'файл помечен как версия для игрока');
  ok(g.scenes.every((sc) => sc.pos === undefined && sc.notes === undefined), 'ни у одной сцены нет координат и заметок карты');
  ok(!g.folder && !g.mediaGroups && !g.view, 'каталог проекта, группы медиа и вид карты отсутствуют');
  ok(!!g.menu.labels.start.en, 'переводы меню внутри файла');
  ok(g.assets.some((a) => a.data), 'медиа внутри файла');
  ok(typeof wB.SG.view_map === 'undefined' && !wB.document.querySelector('script[src*="view_map"]'),
    'в плеере вообще нет кода карты');

  console.log('\nОшибки JS: ' + ((A.errors.length + B.errors.length) ? '\n  ' + A.errors.concat(B.errors).join('\n  ') : 'нет'));
  console.log('\nИтог: ' + pass + ' успешно, ' + fail + ' провалено');
  process.exit(fail || A.errors.length || B.errors.length ? 1 : 0);
})().catch((e) => { console.error('Сбой:', e); process.exit(1); });

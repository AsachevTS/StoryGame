/* Проверка демо-материалов из examples/: node tools/test_examples.js (npm i jsdom) */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.join(__dirname, '..');
const ex = path.join(root, 'examples');
let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  ✔ ' + l); } else { fail++; console.log('  ✘ ' + l); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms || 80));

/* jsdom без потоков сжатия, Response и crypto.subtle — берём реализации node */
function patch(w) {
  w.CompressionStream = globalThis.CompressionStream;
  w.DecompressionStream = globalThis.DecompressionStream;
  w.Response = globalThis.Response;
  w.Blob = globalThis.Blob;
  /* window.crypto у jsdom только для чтения — подменяем свойством */
  Object.defineProperty(w, 'crypto', { value: globalThis.crypto, configurable: true, writable: true });
}

/* Окно плеера поднимается один раз: в нём проверяем контейнер (.storygame)
   и уже собранную одиночную страницу */
function open(htmlPath, inject) {
  let html = fs.readFileSync(htmlPath, 'utf8');
  if (inject) {
    html = html.replace('<script src="js/util.js"></script>',
      '<script>window.__SG_GAME__ = "' + inject + '";</script>\n<script src="js/util.js"></script>');
  }
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push('jsdomError: ' + e.message));
  vc.on('error', (...a) => errors.push('console.error: ' + a.join(' ')));
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', resources: 'usable',
    url: 'file://' + htmlPath, pretendToBeVisual: true,
    virtualConsole: vc, beforeParse: patch
  });
  return { dom, w: dom.window, errors };
}

function ready(w) {
  return new Promise((res) => { w.addEventListener('load', res); setTimeout(res, 4000); }).then(() => wait(500));
}

(async () => {
  const bytes = (f) => new Uint8Array(fs.readFileSync(path.join(ex, f)));

  console.log('\n[EX] Контейнер .storygame');
  const A = open(path.join(root, 'player.html'));
  await ready(A.w);
  const C = A.w.SG.container;
  ok(!!C, 'плеер поднялся, контейнер доступен');

  const plain = await C.unpack(bytes('demo.storygame'));
  ok(plain.header.encoding === 'gzip', 'demo.storygame сжат gzip: ' + fs.statSync(path.join(ex, 'demo.storygame')).size + ' Б');
  ok(!plain.header.encryption, 'demo.storygame без пароля');
  ok(plain.game.meta.title === 'Тени над Порто-Веккьо', 'название игры: ' + plain.game.meta.title);
  ok(plain.game.scenes.length === 8, 'сцен в демо: ' + plain.game.scenes.length);
  ok(plain.game.menu.labels.start && plain.game.menu.labels.start.en === 'Start', 'английская подпись «Начать» внутри файла');

  const raw = await C.unpack(bytes('demo_plain.storygame'));
  ok(raw.header.encoding === 'json', 'demo_plain.storygame без сжатия — открывается старым плеером');
  ok(raw.game.scenes.length === 8, 'сцены в несжатом файле: ' + raw.game.scenes.length);

  console.log('\n[EX] Файл под паролем');
  const locked = bytes('demo_locked.storygame');
  let needPw = false, wrongPw = false;
  try { await C.unpack(locked); } catch (e) { needPw = !!e.needPassword; }
  ok(needPw, 'без пароля файл просит пароль');
  try { await C.unpack(locked, 'не тот'); } catch (e) { wrongPw = !!e.wrongPassword; }
  ok(wrongPw, 'неверный пароль распознан отдельно от «нужен пароль»');
  const opened = await C.unpack(locked, 'demo123');
  ok(opened.game.meta.title === 'Тени над Порто-Веккьо', 'пароль demo123 открывает ту же игру');
  ok(opened.game.scenes.length === plain.game.scenes.length, 'под паролем те же сцены: ' + opened.game.scenes.length);

  console.log('\n[EX] Готовая одиночная страница');
  const B = open(path.join(ex, 'demo_standalone.html'));
  await ready(B.w);
  const doc = B.w.document;
  ok(!!doc.querySelector('.pg-start'), 'страница открылась сразу в меню игры');
  ok(doc.querySelector('.pg-start-title').textContent.trim() === 'Тени над Порто-Веккьо',
    'название на стартовом экране: ' + doc.querySelector('.pg-start-title').textContent.trim());
  ok((doc.querySelector('.pg-start-sub') || {}).textContent === 'Интерактивная история в трёх сценах',
    'русский подзаголовок: ' + (doc.querySelector('.pg-start-sub') || {}).textContent);
  const lang = doc.querySelector('.pg-lang');
  ok(!!lang, 'переключатель языка на месте');
  lang.value = 'en';
  lang.dispatchEvent(new B.w.Event('change', { bubbles: true }));
  await wait(200);
  ok(doc.querySelector('.pg-start-btns [data-s="start"]').textContent.trim() === 'Start',
    'кнопка по-английски: ' + doc.querySelector('.pg-start-btns [data-s="start"]').textContent.trim());
  ok((doc.querySelector('.pg-start-sub') || {}).textContent === 'An interactive story in three scenes',
    'английский подзаголовок: ' + (doc.querySelector('.pg-start-sub') || {}).textContent);
  doc.querySelector('.pg-start-btns [data-s="start"]').dispatchEvent(new B.w.MouseEvent('click', { bubbles: true }));
  await wait(150);
  ok((doc.querySelector('.pg-text') || { textContent: '' }).textContent.length > 20, 'игра стартует и показывает текст');

  console.log('\n[EX] Каталог проекта');
  const folderDir = path.join(ex, 'demo_folder');
  const proj = JSON.parse(fs.readFileSync(path.join(folderDir, 'project.json'), 'utf8'));
  ok(proj.scenes.length === 8, 'сцен в project.json: ' + proj.scenes.length);
  const mediaFiles = fs.readdirSync(path.join(folderDir, 'media'));
  ok(mediaFiles.length === (proj.assets || []).length, 'файлов медиа в каталоге столько же, сколько записей: ' + mediaFiles.length);
  const missing = (proj.assets || []).filter((a) => a.file && !fs.existsSync(path.join(folderDir, 'media', a.file)));
  ok(missing.length === 0, 'все ссылки на медиа ведут на существующие файлы');
  const readme = fs.readFileSync(path.join(folderDir, 'README.txt'), 'utf8');
  ok(readme.indexOf(String(proj.scenes.length)) >= 0, 'README называет столько же сцен');
  ok(fs.existsSync(path.join(folderDir, 'pages')), 'страницы игрока выложены в pages/');

  const zip = fs.statSync(path.join(ex, 'demo_folder.zip'));
  ok(zip.size > 1000, 'архив каталога собран: ' + Math.round(zip.size / 1024) + ' КБ');

  console.log('\n[EX] Исходник демо');
  const src = A.w.SG.model.normalize(JSON.parse(fs.readFileSync(path.join(ex, 'demo.project.json'), 'utf8')));
  ok(src.scenes.length === 8, 'demo.project.json — 8 сцен');
  ok(src.menu.subtitle.en === 'An interactive story in three scenes', 'в исходнике есть английский подзаголовок');
  ok(Object.keys(src.menu.labels).length >= 8, 'подписей меню в исходнике: ' + Object.keys(src.menu.labels).length);

  const errs = A.errors.concat(B.errors);
  console.log('\nОшибки JS: ' + (errs.length ? '\n  ' + errs.join('\n  ') : 'нет'));
  console.log('\nИтог: ' + pass + ' успешно, ' + fail + ' провалено');
  process.exit(fail || errs.length ? 1 : 0);
})().catch((e) => { console.error('Сбой:', e); process.exit(1); });

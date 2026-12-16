/* Проверка предохранителя: интерфейс видит, что сервер отдаёт другую сборку.
   node tools/test_stale.js */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.join(__dirname, '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };

let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  ✔ ' + name); } else { fail++; console.log('  ✘ ' + name); } }

const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/api/ping') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    // нарочно «прежняя» сборка: другой номер версии и метка сборки
    res.end(JSON.stringify({ desktop: true, app: 'StoryGame Builder', version: '1.0', build: '2026-12-01', pid: 4242, exe: 'C:\\Users\\you\\Downloads\\StoryGameBuilder.exe' }));
    return;
  }
  const file = path.join(root, url === '/' ? 'index.html' : url.replace(/^\//, ''));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end('nope'); return;
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push(e.message));

  const dom = await JSDOM.fromURL('http://127.0.0.1:' + port + '/', {
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      window.fetch = (u, o) => fetch(new URL(u, 'http://127.0.0.1:' + port + '/').href, o);
    }
  });
  const w = dom.window;
  await new Promise((r) => { w.addEventListener('load', r); setTimeout(r, 5000); });
  await new Promise((r) => setTimeout(r, 800));

  const d = w.document;
  console.log('\n[DOM] Рассинхрон сборок');
  ok(!errors.length, 'нет ошибок JS' + (errors.length ? ': ' + errors[0] : ''));
  const bar = d.querySelector('.stale-banner');
  ok(!!bar, 'показано предупреждение о прежней сборке');
  ok(bar && bar.textContent.indexOf('Работает прежняя сборка') >= 0, 'заголовок предупреждения на месте');
  ok(bar && bar.textContent.indexOf('v1.0') >= 0 && bar.textContent.indexOf('2026-12-01') >= 0, 'видны версия и сборка сервера');
  ok(bar && bar.textContent.indexOf('StoryGameBuilder.exe') >= 0, 'показан путь к запущенному файлу');
  ok(!!d.getElementById('staleQuit'), 'есть кнопка остановки прежнего экземпляра');
  ok(/^StoryGame Builder \d+\.\d+\.\d+/.test(d.title || ''), 'в заголовке вкладки номер версии: ' + d.title);

  console.log('\nИтог: ' + pass + ' успешно, ' + fail + ' провалено');
  server.close();
  process.exit(fail ? 1 : 0);
})();

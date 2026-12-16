/* Живой сервер плеера: файл игры рядом с exe (node tools/test_server_game.js)
   Запускает собранный бинарник, кладёт рядом game.storygame и проверяет отдачу:
   HEAD для кнопки «Играть с сервера», GET целиком, докачку по Range. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');
/* запускаем сборку под текущую систему, иконку проверяем у Windows-файла */
const exe = (process.platform === 'win32'
  ? ['StoryGamePlayer.exe', 'StoryGamePlayer']
  : ['StoryGamePlayer', 'StoryGamePlayer.exe'])
  .map((f) => path.join(dist, f))
  .find((p) => fs.existsSync(p));
const winExe = path.join(dist, 'StoryGamePlayer.exe');

let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  ✔ ' + l); } else { fail++; console.log('  ✘ ' + l); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms || 100));

function req(url, opts) {
  return new Promise((resolve, reject) => {
    const r = http.request(url, Object.assign({ timeout: 4000 }, opts || {}), (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    r.on('error', reject);
    r.on('timeout', () => { r.destroy(new Error('таймаут')); });
    r.end();
  });
}

(async () => {
  console.log('\n[Иконка] exe плеера');
  {
    const { spawnSync } = require('child_process');
    if (!fs.existsSync(winExe)) {
      console.log('  · StoryGamePlayer.exe не собран — проверка иконки пропущена');
    } else {
      const r = spawnSync('python3', [path.join(root, 'tools', 'check_exe_icon.py'), winExe,
        '--expect', path.join(root, 'assets', 'player', 'icon-256.png')], { encoding: 'utf8' });
      ok(r.status === 0, 'в StoryGamePlayer.exe встроена иконка плеера (проверка ресурсов PE)');
      if (r.stdout) process.stdout.write(r.stdout.split('\n').filter(Boolean).map((l) => '    ' + l).join('\n') + '\n');
    }
  }

  console.log('\n[Сервер] игра рядом с платформой');
  if (!exe) {
    console.log('  · бинарник не собран — пропуск (./tools/build_exe.sh all)');
    console.log('\nИтог: 0 успешно, 0 провалено');
    return;
  }
  const gameSrc = path.join(root, 'examples', 'demo.storygame');
  ok(fs.existsSync(gameSrc), 'есть файл игры для проверки: examples/demo.storygame');
  const bytes = fs.readFileSync(gameSrc);

  const placed = path.join(dist, 'game.storygame');
  const had = fs.existsSync(placed);
  fs.copyFileSync(gameSrc, placed);

  const port = 8901 + Math.floor(Math.random() * 40);
  const proc = spawn(exe, ['--port', String(port), '--no-browser'], { cwd: dist, stdio: 'ignore' });
  let alive = true;
  proc.on('exit', () => { alive = false; });

  try {
    let ready = false;
    for (let i = 0; i < 40 && !ready; i++) {
      await wait(150);
      try {
        const r = await req('http://127.0.0.1:' + port + '/api/ping');
        ready = r.status === 200;
      } catch (e) { }
    }
    ok(ready, 'сервер поднялся на порту ' + port);
    if (!ready) throw new Error('сервер не отвечает');

    const head = await req('http://127.0.0.1:' + port + '/game.storygame', { method: 'HEAD' });
    ok(head.status === 200, 'HEAD /game.storygame — 200 (по этому ответу плеер показывает кнопку)');

    const full = await req('http://127.0.0.1:' + port + '/game.storygame');
    ok(full.status === 200, 'GET /game.storygame — 200');
    ok(/application\/x-storygame/.test(full.headers['content-type'] || ''), 'тип файла: ' + full.headers['content-type']);
    ok(full.body.length === bytes.length, 'размер совпадает: ' + full.body.length + ' Б');
    ok(full.body.equals(bytes), 'содержимое совпадает байт в байт');

    const part = await req('http://127.0.0.1:' + port + '/game.storygame', { headers: { Range: 'bytes=0-15' } });
    ok(part.status === 206, 'докачка по Range — 206');
    ok(part.body.length === 16, 'получено 16 байт из диапазона');

    const page = await req('http://127.0.0.1:' + port + '/');
    const html = page.body.toString('utf8');
    ok(page.status === 200 && /<title>Плеер StoryGame<\/title>/.test(html), 'корень отдаёт страницу плеера');
    ok(/assets\/player\/favicon\.ico/.test(html), 'в странице плеера ссылки на иконки плеера');
    const icon = await req('http://127.0.0.1:' + port + '/assets/player/favicon.ico');
    ok(icon.status === 200 && icon.body.length > 1000, 'иконка плеера отдаётся: ' + icon.body.length + ' Б');
    const doc = await req('http://127.0.0.1:' + port + '/docs/PLAYER.md');
    ok(doc.status === 200 && /ТЗ №2/.test(doc.body.toString('utf8')), 'документ плеера лежит внутри сборки');

    const ico = path.join(dist, 'icon-player.ico');
    ok(fs.existsSync(ico) && fs.statSync(ico).size > 1000,
      'рядом с exe лежит icon-player.ico: ' + (fs.existsSync(ico) ? fs.statSync(ico).size + ' Б' : 'нет'));

    const noGame = await req('http://127.0.0.1:' + port + '/no_such_game.storygame');
    ok(noGame.status === 404, 'несуществующий файл игры — 404, а не ошибка сервера');
  } finally {
    if (!had) { try { fs.unlinkSync(placed); } catch (e) { } }
    if (alive) { try { proc.kill(); } catch (e) { } }
    await wait(200);
  }

  console.log('\nИтог: ' + pass + ' успешно, ' + fail + ' провалено');
  process.exit(fail ? 1 : 0);
})();

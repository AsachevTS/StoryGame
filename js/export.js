/* StoryGame Builder — экспорт и резервные копии */
(function () {
  const SG = window.SG, U = SG.util, M = SG.model;
  const E = {};

  E.STANDALONE_FILES = [
    'js/util.js', 'js/richtext.js', 'js/model.js', 'js/cond.js', 'js/actions.js', 'js/runtime.js',
    'js/container.js', 'js/player_ui.js', 'js/player_boot.js'
  ];

  E.estimate = function (project, opts) {
    const game = M.toGame(project, { authorData: opts.authorData });
    const raw = new Blob([JSON.stringify(game)]).size;
    const img = (project.assets || []).filter(function (a) { return a.kind === 'image'; });
    const vid = (project.assets || []).filter(function (a) { return a.kind === 'video'; });
    const sumImg = img.reduce(function (n, a) { return n + (a.size || 0); }, 0);
    const sumVid = vid.reduce(function (n, a) { return n + (a.size || 0); }, 0);
    return {
      jsonBytes: raw,
      approx: opts.compress ? Math.round(raw * 0.72) : raw,
      imageBytes: sumImg, videoBytes: sumVid, mediaBytes: sumImg + sumVid, videoCount: vid.length
    };
  };

  E.estimateText = function (e) {
    return 'примерный размер сборки: ' + U.bytes(e.approx) + ' · данные ' + U.bytes(e.jsonBytes) +
      ' · медиа ' + U.bytes(e.mediaBytes) + ' (видео ' + U.bytes(e.videoBytes) + ')';
  };

  E.warnings = function (e) {
    const out = [];
    if (e.approx > 20 * 1024 * 1024) out.push('Файл крупнее 20 МБ — загрузка на слабом соединении займёт время.');
    if (e.approx > 60 * 1024 * 1024) out.push('Файл крупнее 60 МБ — возможны проблемы с загрузкой и на мобильных устройствах.');
    if (e.videoBytes > 100 * 1024 * 1024) out.push('Видео занимает более 100 МБ. Рассмотрите снижение битрейта или разрешения.');
    if (e.videoCount > 20) out.push('Видеороликов больше 20 — проверьте, все ли они нужны в одной сборке.');
    return out;
  };

  /* ---------- релизная версия для игрока ---------- */

  /* Собирает .storygame из релизных данных: без карты, позиций сцен и каталога проекта */
  E.buildRelease = function (project, opts) {
    opts = opts || {};
    const game = M.toRelease(project, { password: opts.password });
    return SG.container.pack(game, { compress: opts.compress !== false, password: opts.password || null })
      .then(function (res) {
        return { game: game, bytes: res.bytes, blob: res.blob, header: res.header };
      });
  };

  E.release = function (project, actions) {
    const check = SG.validate.run(project);
    if (check.errors.length) {
      SG.ui.toast('Сборка заблокирована: ' + check.errors.length + ' ошибок в сценарии', 'err');
      if (actions && actions.openTab) actions.openTab('check');
      return;
    }
    const warnings = (check.warnings || []).length;
    const ask = warnings
      ? SG.ui.confirm('В проекте ' + warnings + ' предупреждений проверки. Всё равно сформировать версию?', 'Сформировать')
      : Promise.resolve(true);
    ask.then(function (go) {
      if (!go) return;
      E.buildRelease(project, { compress: true }).then(function (res) {
        const name = U.slug(project.meta.title) + SG.container.EXT;
        const size = U.bytes(res.bytes.length);
        U.download(name, res.blob);
        SG.ui.modal({
          title: 'Версия для игрока готова',
          body:
            '<p><b>' + U.esc(name) + '</b> · ' + size + '</p>' +
            '<div class="hint" style="margin-top:10px">Внутри только то, что нужно игре: сцены, тексты, ' +
            'кнопки, параметры, предметы, персонаж, медиа и настройки меню. Данные карты, координаты сцен, ' +
            'заметки и каталог проекта вырезаны — открыть файл в конструкторе для правки карты уже не получится.</div>' +
            '<div class="hint" style="margin-top:8px">Открыть: <b>StoryGamePlayer.exe</b> (плеер из той же папки) ' +
            'или <b>player.html</b> — перетащите файл в окно. Для публикации в интернете используйте одиночный HTML.</div>',
          buttons: [
            { label: 'Закрыть', kind: 'ghost' },
            {
              label: 'Скачать одиночный HTML', onClick: function () {
                E.buildStandalone(project, { authorData: false, password: null }).then(function (html) {
                  U.download(U.slug(project.meta.title) + '.html', new Blob([html], { type: 'text/html' }));
                  SG.ui.toast('HTML-версия готова', 'ok');
                }).catch(function (err) {
                  SG.ui.toast('Не удалось собрать HTML: ' + err.message, 'err');
                });
              }
            }
          ]
        });
      }).catch(function (err) {
        SG.ui.toast('Ошибка сборки: ' + err.message, 'err');
      });
    });
  };

  E.open = function (project, actions) {
    const check = SG.validate.run(project);
    const state = { authorData: true, compress: true, encrypt: false };

    const body = document.createElement('div');
    body.innerHTML =
      '<div class="section"><div class="sec-head"><b>Параметры сборки</b></div><div class="sec-body">' +
      '<label class="chk"><input type="checkbox" data-opt="authorData" checked> включать авторские данные (заметки, координаты карты)</label>' +
      '<label class="chk"><input type="checkbox" data-opt="compress" checked> сжимать данные (gzip)</label>' +
      '<label class="chk"><input type="checkbox" data-opt="encrypt"> защитить паролем (AES-GCM, PBKDF2)</label>' +
      '<div class="row" data-pass hidden><div class="field"><label>Пароль</label><input type="password" data-pass1></div>' +
      '<div class="field"><label>Повтор пароля</label><input type="password" data-pass2></div></div>' +
      '<div class="hint">Шифрование и упаковка затрудняют обычный просмотр, но не делают извлечение невозможным: расшифровка выполняется на стороне игрока.</div>' +
      '</div></div>' +
      '<div class="section"><div class="sec-head"><b>Оценка размера</b></div><div class="sec-body" data-est></div></div>' +
      '<div class="section"><div class="sec-head"><b>Состояние проверки</b></div><div class="sec-body" data-issues></div></div>' +
      '<div class="section"><div class="sec-head"><b>Одиночный HTML-файл (опционально)</b></div><div class="sec-body">' +
      '<div class="hint">Основной формат — .storygame. Дополнительно можно собрать автономный HTML, который открывается двойным кликом без плеера. Если кнопка недоступна, соберите файл скриптом tools/bundle.py.</div>' +
      '</div></div>';

    const est = body.querySelector('[data-est]');
    const issues = body.querySelector('[data-issues]');
    const passRow = body.querySelector('[data-pass]');

    function refresh() {
      state.authorData = body.querySelector('[data-opt="authorData"]').checked;
      state.compress = body.querySelector('[data-opt="compress"]').checked;
      state.encrypt = body.querySelector('[data-opt="encrypt"]').checked;
      passRow.hidden = !state.encrypt;
      const e = E.estimate(project, state);
      let html = '<div class="mono">' + U.esc(E.estimateText(e)) + '</div>';
      E.warnings(e).forEach(function (w) {
        html += '<div class="issue warn"><span class="ic">!</span><div>' + U.esc(w) + '</div></div>';
      });
      est.innerHTML = html;
      issues.innerHTML = check.errors.length
        ? '<div class="issue err"><span class="ic">✘</span><div>Ошибок: ' + check.errors.length + ' — экспорт заблокирован. ' +
          U.esc(check.errors.slice(0, 3).map(function (x) { return x.msg; }).join('; ')) + (check.errors.length > 3 ? '…' : '') + '</div></div>'
        : '<div class="issue" style="background:#1d2a1d;border-color:#3d5c3d"><span class="ic">✔</span><div>Ошибок нет. Предупреждений: ' + check.warnings.length + '.</div></div>';
    }

    body.addEventListener('change', refresh);
    refresh();

    SG.ui.modal({
      title: 'Экспорт игры',
      body: body,
      buttons: [
        { label: 'Отмена', kind: 'ghost' },
        { label: 'Скачать одиночный HTML', onClick: function () { buildStandalone(project, state); return false; } },
        {
          label: 'Собрать .storygame', kind: 'primary', onClick: function (api) {
            if (check.errors.length) {
              SG.ui.toast('Экспорт заблокирован: ' + check.errors.length + ' ошибок в сценарии', 'err');
              return false;
            }
            let password = null;
            if (state.encrypt) {
              const p1 = body.querySelector('[data-pass1]').value;
              const p2 = body.querySelector('[data-pass2]').value;
              if (!p1) { SG.ui.toast('Введите пароль', 'err'); return false; }
              if (p1 !== p2) { SG.ui.toast('Пароли не совпадают', 'err'); return false; }
              if (p1.length < 6) { SG.ui.toast('Пароль короче 6 символов', 'err'); return false; }
              password = p1;
            }
            const game = M.toGame(project, { authorData: state.authorData });
            api.close();
            SG.container.pack(game, { compress: state.compress, password: password }).then(function (res) {
              const name = U.slug(project.meta.title) + SG.container.EXT;
              U.download(name, res.blob);
              SG.ui.toast('Собрано: ' + name + ' · ' + U.bytes(res.bytes.length), 'ok');
            }).catch(function (err) { SG.ui.toast('Ошибка сборки: ' + err.message, 'err'); });
            return false;
          }
        }
      ]
    });
  };

  /* Автономная HTML-страница игры: скрипты встраиваются целиком.
     Используется кнопкой экспорта и сохранением в каталог проекта. */
  E.buildStandalone = function (project, opts) {
    opts = opts || {};
    const game = M.toGame(project, { authorData: !!opts.authorData });
    return Promise.all([
      fetch('css/player.css').then(function (r) { if (!r.ok) throw new Error('css'); return r.text(); }),
      Promise.all(E.STANDALONE_FILES.map(function (f) {
        return fetch(f).then(function (r) { if (!r.ok) throw new Error(f); return r.text(); });
      }))
    ]).then(function (res) {
      /* в одиночном HTML данные кладём без gzip: файл должен открываться
         и в браузерах без DecompressionStream */
      return SG.container.pack(game, { compress: false, password: opts.password || null }).then(function (pk) {
        return '<!doctype html>\n<html lang="ru"><head><meta charset="utf-8">' +
          '<meta name="viewport" content="width=device-width,initial-scale=1">' +
          '<title>' + U.esc(project.meta.title) + '</title><style>' + res[0] + '</style></head>' +
          '<body style="margin:0;background:#101216;height:100vh"><div id="app" style="height:100vh"></div>' +
          res[1].map(function (s) { return '<script>' + s + '<\/script>'; }).join('\n') +
          '<script>window.__SG_GAME__="' + U.b64enc(pk.bytes) + '";' +
          'document.addEventListener("DOMContentLoaded",function(){SG.playerBoot(document.getElementById("app"));});<\/script>' +
          '</body></html>';
      });
    });
  };

  function buildStandalone(project, state) {
    const p1 = document.querySelector('[data-pass1]');
    const password = state.encrypt && p1 ? p1.value : null;
    E.buildStandalone(project, { authorData: state.authorData, password: password }).then(function (html) {
      U.download(U.slug(project.meta.title) + '.html', new Blob([html], { type: 'text/html' }));
      SG.ui.toast('Одиночный HTML-файл собран', 'ok');
    }).catch(function () {
      SG.ui.toast('Не удалось собрать HTML: нужен запуск через http-сервер или tools/bundle.py', 'err');
    });
  }

  E.backup = function (project) {
    U.download(U.slug(project.meta.title) + '.project.json', new Blob([JSON.stringify(project)], { type: 'application/json' }));
    SG.ui.toast('Резервная копия проекта сохранена', 'ok');
  };

  SG.exporter = E;
})();

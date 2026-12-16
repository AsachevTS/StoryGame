/* Плеер платформы: открывает .storygame и запускает игру.
   Загрузка: файл с диска, файл с сервера рядом с платформой (?game=… или game.storygame),
   готовый .html с вшитой игрой (window.__SG_GAME__). */
(function () {
  const SG = window.SG, U = SG.util, M = SG.model;
  const CREDIT = 'Инструмент для ваших игровых идей (с) 2026';
  const DEFAULT_SERVER_GAME = 'game.storygame';

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function fmtSize(b) {
    b = Number(b) || 0;
    if (b < 1024) return b + ' Б';
    if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' КБ';
    if (b < 1024 * 1024 * 1024) return (b / 1048576).toFixed(1) + ' МБ';
    return (b / 1073741824).toFixed(2) + ' ГБ';
  }

  /* иконка плеера в шапке экрана загрузки; пропадает, если файла нет (сборка без assets) */
  function brand(box) {
    const wrap = el('div', 'pg-brand');
    const img = document.createElement('img');
    img.src = 'assets/player/icon-128.png';
    img.alt = '';
    img.width = 64; img.height = 64;
    img.onerror = function () { img.remove(); };
    wrap.appendChild(img);
    box.appendChild(wrap);
    return wrap;
  }

  function shell(host) {
    host.innerHTML = '';
    const wrap = el('div', 'pg');
    const box = el('div', 'pg-drop');
    wrap.appendChild(box);
    host.appendChild(wrap);
    return box;
  }

  function foot(box, extra) {
    const f = el('div', 'pg-credit');
    f.textContent = CREDIT + (extra ? ' · ' + extra : '');
    box.appendChild(f);
    return f;
  }

  function showError(host, title, msg, opts) {
    opts = opts || {};
    const box = shell(host);
    brand(box);
    box.appendChild(el('div', 'big', title || 'Не удалось открыть игру'));
    box.appendChild(el('div', 'pg-note', msg || ''));
    if (opts.hint) box.appendChild(el('div', 'pg-note pg-hint', opts.hint));
    const btn = el('button', null, opts.retryText || 'Выбрать другой файл');
    box.appendChild(btn);
    btn.onclick = function () { startPicker(host); };
    foot(box, 'плеер ' + (SG.VERSION || '') + (SG.BUILD ? ' от ' + SG.BUILD : ''));
  }

  function askPassword(host, message) {
    return new Promise(function (res) {
      const box = shell(host);
      brand(box);
      box.appendChild(el('div', 'big', 'Файл защищён паролем'));
      box.appendChild(el('div', 'pg-note', message || 'Введите пароль, чтобы открыть игру'));
      const inp = document.createElement('input');
      inp.type = 'password';
      inp.placeholder = 'Пароль';
      inp.style.maxWidth = '260px';
      inp.setAttribute('autocomplete', 'current-password');
      box.appendChild(inp);
      const btn = el('button', null, 'Открыть');
      box.appendChild(btn);
      inp.focus();
      const go = function () { res(inp.value); };
      btn.onclick = go;
      inp.onkeydown = function (e) { if (e.key === 'Enter') go(); };
      foot(box);
    });
  }

  /* ---------- индикация загрузки ---------- */

  function progressBlock(box) {
    const wrap = el('div', 'pg-progress');
    const bar = el('div', 'pg-bar');
    const fill = el('i');
    bar.appendChild(fill);
    const label = el('div', 'pg-note');
    wrap.appendChild(bar);
    wrap.appendChild(label);
    box.appendChild(wrap);
    return {
      set: function (text, pct) {
        label.textContent = text || '';
        if (pct == null || isNaN(pct)) {
          wrap.classList.add('spin');
          fill.style.width = '100%';
        } else {
          wrap.classList.remove('spin');
          fill.style.width = Math.max(2, Math.min(100, Math.round(pct * 100))) + '%';
        }
      },
      remove: function () { wrap.remove(); }
    };
  }

  function readFileProgress(file, onProgress) {
    return new Promise(function (res, rej) {
      const fr = new FileReader();
      fr.onprogress = function (e) {
        if (onProgress && e.lengthComputable) onProgress(e.loaded, e.total);
      };
      fr.onload = function () { res(new Uint8Array(fr.result)); };
      fr.onerror = function () { rej(new Error('Не удалось прочитать файл: ' + (fr.error && fr.error.message || 'ошибка чтения'))); };
      fr.readAsArrayBuffer(file);
    });
  }

  function hasFetch() {
    try { return typeof fetch === 'function'; } catch (e) { return false; }
  }

  async function fetchProgress(url, onProgress) {
    if (!hasFetch()) throw new Error('Браузер не умеет загружать файлы по сети (fetch недоступен)');
    const resp = await fetch(url, { cache: 'no-store' });
    if (!resp.ok) throw new Error('Сервер ответил ' + resp.status + ' на запрос ' + url);
    const total = Number(resp.headers.get('content-length')) || 0;
    if (!resp.body || typeof resp.body.getReader !== 'function') {
      const buf = await resp.arrayBuffer();
      if (onProgress) onProgress(buf.byteLength, buf.byteLength || total);
      return new Uint8Array(buf);
    }
    const reader = resp.body.getReader();
    const parts = [];
    let loaded = 0;
    for (;;) {
      const step = await reader.read();
      if (step.done) break;
      parts.push(step.value);
      loaded += step.value.length;
      if (onProgress) onProgress(loaded, total || loaded);
    }
    const out = new Uint8Array(loaded);
    let at = 0;
    parts.forEach(function (p) { out.set(p, at); at += p.length; });
    return out;
  }

  /* ---------- открытие ---------- */

  function loadBytes(host, bytes, name) {
    return SG.container.unpack(bytes, null).catch(function (err) {
      if (err.needPassword) {
        return askPassword(host, err.wrongPassword ? 'Неверный пароль. Попробуйте снова.' : null).then(function (pw) {
          if (pw == null) throw new Error('Ввод пароля отменён');
          return SG.container.unpack(bytes, pw);
        });
      }
      throw err;
    }).then(function (res) {
      play(host, M.normalize(res.game), res.header);
    }).catch(function (err) {
      const t = String(err && err.message || err || '');
      if (err && err.code === 'format-newer') {
        showError(host, 'Версия формата не поддерживается', t,
          { hint: 'Файл создан в более новом конструкторе. Откройте его в текущей версии StoryGame Builder — она предложит обновить проект.' });
        return;
      }
      if (!SG.container.isContainer(bytes)) {
        showError(host, 'Это не файл игры', 'Выбранный файл (' + (name || 'без имени') + ') не похож на .storygame. ' +
          'Похоже, это другой файл или он скачан не полностью.',
          { hint: 'Нужен один файл .storygame, который выдаёт конструктор: «Сформировать версию в .storygame».' });
        return;
      }
      showError(host, 'Файл повреждён', t + ' Размер файла: ' + fmtSize(bytes.length) + '.',
        { hint: 'Скачайте файл заново или попросите автора пересобрать его.' });
    });
  }

  function openFile(host, file) {
    if (!file) return;
    const box = shell(host);
    brand(box);
    box.appendChild(el('div', 'big', 'Открываем игру'));
    box.appendChild(el('div', 'pg-note', file.name + ' · ' + fmtSize(file.size)));
    const pr = progressBlock(box);
    pr.set('Чтение файла…', 0);
    readFileProgress(file, function (loaded, total) {
      pr.set('Чтение файла: ' + fmtSize(loaded) + ' из ' + fmtSize(total || file.size), total ? loaded / total : null);
    }).then(function (bytes) {
      pr.set('Проверка формата и распаковка… данные ' + fmtSize(bytes.length), null);
      return new Promise(function (r) { setTimeout(r, 30); }).then(function () { return loadBytes(host, bytes, file.name); });
    }).catch(function (err) {
      showError(host, 'Не удалось прочитать файл', String(err && err.message || err));
    });
  }

  function openServerGame(host, url) {
    const box = shell(host);
    brand(box);
    box.appendChild(el('div', 'big', 'Загружаем игру с сервера'));
    box.appendChild(el('div', 'pg-note', url));
    const pr = progressBlock(box);
    pr.set('Соединение…', null);
    fetchProgress(url, function (loaded, total) {
      pr.set('Загрузка: ' + fmtSize(loaded) + (total ? ' из ' + fmtSize(total) : ''), total ? loaded / total : null);
    }).then(function (bytes) {
      pr.set('Проверка формата и распаковка…', null);
      return loadBytes(host, bytes, url);
    }).catch(function (err) {
      showError(host, 'Игра с сервера не открылась', String(err && err.message || err),
        { hint: 'Проверьте, что файл игры лежит рядом с платформой и доступен по этому адресу.' });
    });
  }

  function play(host, project, header) {
    host.innerHTML = '';
    const rt = SG.createRuntime(project);
    const api = SG.PlayerUI.create({ root: host, project: project, rt: rt, mode: 'play' });
    if (api.state.started) rt.start(project.start);
    const title = project.meta.title || 'Игра';
    document.title = title + ' — плеер StoryGame';
    try {
      host.setAttribute('data-game', project.meta.id || '');
      if (header) host.setAttribute('data-format-version', String(header.formatVersion || ''));
    } catch (e) { }
  }

  function serverUrl() {
    try {
      const q = new URLSearchParams(location.search);
      return q.get('game') || null;
    } catch (e) { return null; }
  }

  /* адрес игры, лежащей рядом с платформой; на file:// его нет — страница открыта с диска */
  function serverGameUrl(base) {
    try {
      const u = new URL(DEFAULT_SERVER_GAME, base || location.href).href;
      return /^https?:/i.test(u) ? u : null;
    } catch (e) { return null; }
  }

  function probeServerGame(cb, base) {
    if (!hasFetch()) return cb(null);
    const url = serverGameUrl(base);
    if (!url) { cb(null); return; }
    fetch(url, { method: 'HEAD', cache: 'no-store' }).then(function (r) {
      cb(r && r.ok ? url : null);
    }).catch(function () { cb(null); });
  }

  function startPicker(host) {
    const box = shell(host);
    brand(box);
    box.appendChild(el('div', 'big', 'Откройте файл игры'));
    box.appendChild(el('div', 'pg-note', 'Перетащите файл .storygame в это окно или выберите его на диске. ' +
      'Игра — это один файл: сцены и медиа уже внутри.'));
    const btn = el('button', null, 'Выбрать файл');
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.storygame,application/x-storygame';
    inp.style.display = 'none';
    box.appendChild(btn);
    box.appendChild(inp);

    const serverSlot = el('div', 'pg-server');
    box.appendChild(serverSlot);

    btn.onclick = function () { inp.click(); };
    inp.onchange = function () {
      const f = inp.files[0];
      if (!f) return;
      openFile(host, f);
    };

    const wrap = box.parentElement;
    wrap.addEventListener('dragover', function (e) { e.preventDefault(); box.classList.add('drag'); });
    wrap.addEventListener('dragleave', function () { box.classList.remove('drag'); });
    wrap.addEventListener('drop', function (e) {
      e.preventDefault();
      box.classList.remove('drag');
      const f = e.dataTransfer.files[0];
      if (!f) return;
      openFile(host, f);
    });

    /* игра, лежащая рядом с платформой на сервере */
    probeServerGame(function (url) {
      if (!url) return;
      const b = el('button', 'pg-server-btn', 'Играть в игру с сервера');
      b.onclick = function () { openServerGame(host, url); };
      serverSlot.appendChild(b);
    });

    foot(box, 'плеер ' + (SG.VERSION || '') + (SG.BUILD ? ' от ' + SG.BUILD : ''));
  }

  SG.playerBoot = function (host) {
    host = host || document.getElementById('app');
    if (!host || host.dataset.booted) return;
    host.dataset.booted = '1';
    if (window.__SG_GAME__) {
      try { loadBytes(host, U.b64dec(window.__SG_GAME__), 'встроенная игра'); }
      catch (e) { showError(host, 'Встроенная игра повреждена', String(e && e.message || e)); }
      return;
    }
    const direct = serverUrl();
    if (direct) { openServerGame(host, direct); return; }
    startPicker(host);
  };

  /* точка входа для тестов и для страниц платформы, которые хотят открыть игру сами */
  SG.playerLoader = {
    openFile: openFile,
    openServerGame: openServerGame,
    startPicker: startPicker,
    probeServerGame: probeServerGame,
    serverGameUrl: serverGameUrl,
    fmtSize: fmtSize
  };

  document.addEventListener('DOMContentLoaded', function () {
    SG.playerBoot(document.getElementById('app'));
  });
})();

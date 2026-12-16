/* StoryGame Builder — каталог проекта: переносимый набор файлов */
(function () {
  const SG = window.SG, U = SG.util, M = SG.model;
  const PF = {};

  PF.VERSION = 1;
  PF.KIND = 'storygame-folder';
  PF.handle = null;

  /* ---------------- содержимое каталога (чистые функции) ---------------- */

  /* проект для записи: без встроенных данных, медиа — отдельными файлами */
  PF.storableProject = function (project) {
    const p = M.toGame(project, { authorData: true });
    p.folder = {
      kind: PF.KIND, version: PF.VERSION,
      name: (project.folder && project.folder.name) || '',
      savedAt: U.nowIso(),
      files: 0
    };
    delete p.folder.autosave;
    return p;
  };

  /* собирает список файлов: project.json, media/*, (game/*, pages/* из opts) */
  PF.collect = function (project, opts) {
    opts = opts || {};
    const p = PF.storableProject(project);
    const used = {};
    const media = [];

    (p.assets || []).forEach(function (a) {
      const src = (project.assets || []).find(function (x) { return x.id === a.id; }) || a;
      const name = U.uniqueName(a.path ? a.path.replace(/^media\//, '') : (src.name || a.id), used);
      a.path = 'media/' + name;
      const data = src.data || a.data;
      if (data) {
        const bytes = U.dataUrlBytes(data);
        if (bytes && bytes.length) media.push({ path: a.path, bytes: bytes, mime: a.mime || '' });
      }
      delete a.data;
    });

    const files = [{ path: 'project.json', text: JSON.stringify(p, null, 2) }]
      .concat(media)
      .concat(opts.extra || []);

    return {
      project: p,
      files: files,
      counts: { media: media.length, total: files.length, assets: (p.assets || []).length }
    };
  };

  PF.readme = function (project) {
    const p = project;
    return [
      'StoryGame Builder — каталог проекта',
      '==================================',
      '',
      'Игра: ' + (p.meta.title || 'без названия'),
      'Автор: ' + (p.meta.author || '—'),
      'Языки: ' + M.langList(p).map(function (l) { return l.name + ' (' + l.code + ')'; }).join(', '),
      'Сцен: ' + (p.scenes || []).length + ' · медиа: ' + (p.assets || []).length + ' · каталогов медиа: ' + (p.mediaGroups || []).length,
      'Сохранено: ' + U.nowIso(),
      'Формат каталога: ' + PF.KIND + ' v' + PF.VERSION,
      '',
      'Что внутри:',
      '  project.json          — весь сценарий, настройки, языки, тексты',
      '  media/                — изображения и видео (project.json ссылается на них по пути)',
      '  pages/                — автономные HTML-страницы игры',
      '  game/                 — собранный файл .storygame для платформы',
      '',
      'Как перенести на другой компьютер:',
      '  1) скопируйте этот каталог целиком (или архивом);',
      '  2) в конструкторе нажмите «Каталог» → «Открыть из каталога» и укажите папку;',
      '  3) если браузер не поддерживает доступ к каталогам — «Каталог» → «Импорт папки»,',
      '     выберите ту же папку: проект и все медиа восстановятся по путям.',
      '',
      'Файл project.json открывается и кнопкой «Открыть» (✱.project.json),',
      'но тогда медиа не подтянутся — используйте открытие каталога.',
      ''
    ].join('\n');
  };

  PF.zip = function (files) {
    const enc = new TextEncoder();
    const parts = [];
    const central = [];
    let offset = 0;
    files.forEach(function (f) {
      const nameBytes = enc.encode(f.path);
      const data = f.bytes || enc.encode(f.text == null ? '' : f.text);
      const crc = U.crc32(data);
      const size = data.length;

      const local = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);   // имена в UTF-8
      lv.setUint16(8, 0, true);        // без сжатия
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      local.set(nameBytes, 30);

      const cd = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(cd.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, offset, true);
      cd.set(nameBytes, 46);

      parts.push(local, data);
      central.push(cd);
      offset += local.length + data.length;
    });

    const cdSize = central.reduce(function (n, c) { return n + c.length; }, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);

    const total = offset + cdSize + eocd.length;
    const out = new Uint8Array(total);
    let pos = 0;
    parts.concat(central).forEach(function (chunk) { out.set(chunk, pos); pos += chunk.length; });
    out.set(eocd, pos);
    return out;
  };

  PF.hydrate = function (raw, getFile) {
    const p = M.normalize(raw);
    const jobs = (p.assets || []).filter(function (a) { return a.path; }).map(function (a) {
      return Promise.resolve(getFile(a.path, a)).then(function (bytes) {
        if (bytes && bytes.length && !a.data) a.data = U.bytesToDataUrl(bytes, a.mime);
      }).catch(function () { });
    });
    return Promise.all(jobs).then(function () { return p; });
  };

  /* ---------------- доступ к каталогу (File System Access API) ---------------- */

  PF.supported = function () { return typeof window.showDirectoryPicker === 'function'; };
  PF.connected = function () { return !!PF.handle; };
  PF.label = function (project) {
    const name = (project && project.folder && project.folder.name) || '';
    return name || (PF.handle ? PF.handle.name : '');
  };

  PF.persist = function (handle) {
    return new Promise(function (res) {
      try {
        const req = indexedDB.open('storygame-builder', 1);
        req.onupgradeneeded = function () {
          const db = req.result;
          if (!db.objectStoreNames.contains('drafts')) db.createObjectStore('drafts');
        };
        req.onsuccess = function () {
          const db = req.result;
          try {
            const tx = db.transaction('drafts', 'readwrite');
            if (handle) tx.objectStore('drafts').put(handle, 'folderHandle');
            else tx.objectStore('drafts').delete('folderHandle');
            tx.oncomplete = function () { res(true); };
          } catch (e) { res(false); }
        };
        req.onerror = function () { res(false); };
      } catch (e) { res(false); }
    });
  };

  PF.restore = function () {
    return new Promise(function (res) {
      try {
        const req = indexedDB.open('storygame-builder', 1);
        req.onsuccess = function () {
          const db = req.result;
          if (!db.objectStoreNames.contains('drafts')) return res(null);
          const tx = db.transaction('drafts', 'readonly');
          const rq = tx.objectStore('drafts').get('folderHandle');
          rq.onsuccess = function () {
            const h = rq.result || null;
            if (h) PF.handle = h;
            res(h);
          };
          rq.onerror = function () { res(null); };
        };
        req.onerror = function () { res(null); };
      } catch (e) { res(null); }
    });
  };

  PF.pick = function () {
    if (!PF.supported()) return Promise.reject(new Error('Браузер не поддерживает выбор каталога'));
    return window.showDirectoryPicker({ id: 'sgb-project', mode: 'readwrite' }).then(function (h) {
      PF.handle = h;
      return PF.persist(h).then(function () { return h; });
    });
  };

  PF.permission = function () {
    if (!PF.handle) return Promise.resolve(false);
    if (!PF.handle.queryPermission) return Promise.resolve(true);
    return PF.handle.queryPermission({ mode: 'readwrite' }).then(function (state) {
      if (state === 'granted') return true;
      return PF.handle.requestPermission({ mode: 'readwrite' }).then(function (r) { return r === 'granted'; });
    }).catch(function () { return false; });
  };

  async function dirFor(root, name) {
    return root.getDirectoryHandle(name, { create: true });
  }

  async function writeFile(dir, name, content) {
    const fh = await dir.getFileHandle(name, { create: true });
    const w = await fh.createWritable();
    await w.write(typeof content === 'string' ? new Blob([content], { type: 'text/plain;charset=utf-8' }) : new Blob([content]));
    await w.close();
  }

  PF.writeFiles = async function (handle, files) {
    let written = 0;
    for (const f of files) {
      const parts = f.path.split('/');
      const fileName = parts.pop();
      let dir = handle;
      for (const part of parts) dir = await dirFor(dir, part);
      const data = f.bytes || f.text;
      await writeFile(dir, fileName, data);
      written++;
    }
    return written;
  };

  PF.save = async function (project, opts) {
    opts = opts || {};
    if (!PF.handle) throw new Error('Каталог не выбран');
    const ok = await PF.permission();
    if (!ok) throw new Error('Нет разрешения на запись в каталог');

    const collected = PF.collect(project, { extra: opts.extra || [] });
    let files = collected.files.slice();
    if (opts.projectOnly) {
      /* автосохранение: только сценарий, медиа пишутся при загрузке файла */
      files = files.filter(function (f) { return f.path === 'project.json'; });
    }
    files.push({ path: 'README.txt', text: PF.readme(project) });

    let pages = 0;
    if (opts.pageHtml) {
      files.push({ path: 'pages/' + U.slug(project.meta.title) + '.html', text: opts.pageHtml });
      pages = 1;
    }
    if (opts.containerBytes) {
      files.push({ path: 'game/' + U.slug(project.meta.title) + '.storygame', bytes: opts.containerBytes });
    }

    const written = await PF.writeFiles(PF.handle, files);

    project.folder = Object.assign({}, project.folder, {
      name: PF.handle.name, savedAt: U.nowIso(), files: written
    });
    /* запоминаем пути к медиа в самом проекте */
    (project.assets || []).forEach(function (a) {
      const saved = (collected.project.assets || []).find(function (x) { return x.id === a.id; });
      if (saved && saved.path) a.path = saved.path;
    });
    return { files: written, media: collected.counts.media, pages: pages };
  };

  PF.readDirFiles = async function (handle) {
    const out = new Map();
    async function walk(dir, prefix) {
      for await (const entry of dir.values()) {
        const path = prefix ? prefix + '/' + entry.name : entry.name;
        if (entry.kind === 'directory') {
          if (path === 'media' || path === 'pages' || path === 'game') await walk(entry, path);
        } else {
          out.set(path, entry);
        }
      }
    }
    await walk(handle, '');
    return out;
  };

  PF.open = async function () {
    const handle = PF.handle || await PF.pick();
    const ok = await PF.permission();
    if (!ok) throw new Error('Нет разрешения на чтение каталога');
    const files = await PF.readDirFiles(handle);
    const pj = files.get('project.json') || files.get('game/project.json');
    if (!pj) throw new Error('В каталоге нет project.json — выберите папку проекта');
    const raw = JSON.parse(U.text(new Uint8Array(await (await pj.getFile()).arrayBuffer())));
    const project = await PF.hydrate(raw, async function (path) {
      const entry = files.get(path) || files.get(path.replace(/^media\//, ''));
      if (!entry) return null;
      return new Uint8Array(await (await entry.getFile()).arrayBuffer());
    });
    project.folder = Object.assign({}, project.folder, { name: handle.name, savedAt: U.nowIso() });
    return { project: project, files: files.size };
  };

  /* импорт без File System Access API: папка через <input webkitdirectory> */
  PF.importFolder = function () {
    return new Promise(function (resolve, reject) {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.multiple = true;
      inp.webkitdirectory = true;
      inp.style.display = 'none';
      document.body.appendChild(inp);
      inp.onchange = function () {
        const files = Array.from(inp.files || []);
        inp.remove();
        if (!files.length) return resolve(null);
        const rootName = (files[0].webkitRelativePath || '').split('/')[0] || 'каталог';
        const map = new Map();
        files.forEach(function (f) {
          const rel = (f.webkitRelativePath || '').split('/').slice(1).join('/');
          map.set(rel, f);
        });
        const pj = map.get('project.json');
        if (!pj) return reject(new Error('В выбранной папке нет project.json'));
        U.readFile(pj, 'text').then(function (txt) {
          return PF.hydrate(JSON.parse(txt), function (path) {
            const f = map.get(path) || map.get(path.replace(/^media\//, ''));
            if (!f) return null;
            return U.readFile(f, 'arraybuffer').then(function (buf) { return new Uint8Array(buf); });
          });
        }).then(function (project) {
          project.folder = Object.assign({}, project.folder, { name: rootName, savedAt: U.nowIso() });
          resolve({ project: project, files: files.length });
        }).catch(reject);
      };
      inp.click();
    });
  };

  /* новый файл сразу кладём в media/ выбранного каталога */
  PF.onAssetAdded = function (asset) {
    if (!PF.handle || !asset || !asset.data) return Promise.resolve(false);
    const name = U.safeName(asset.name || asset.id);
    const path = 'media/' + name;
    const bytes = U.dataUrlBytes(asset.data);
    if (!bytes) return Promise.resolve(false);
    return PF.writeFiles(PF.handle, [{ path: path, bytes: bytes }])
      .then(function () {
        asset.path = path;
        return true;
      }).catch(function () { return false; });
  };

  /* ---------------- скачивание переносимого набора ---------------- */
  PF.downloadZip = async function (project, opts) {
    opts = opts || {};
    const collected = PF.collect(project, { extra: opts.extra || [] });
    const files = collected.files.slice();
    files.push({ path: 'README.txt', text: PF.readme(project) });
    if (opts.pageHtml) files.push({ path: 'pages/' + U.slug(project.meta.title) + '.html', text: opts.pageHtml });
    if (opts.containerBytes) files.push({ path: 'game/' + U.slug(project.meta.title) + '.storygame', bytes: opts.containerBytes });
    const zip = PF.zip(files);
    U.download(U.slug(project.meta.title) + '-project.zip', new Blob([zip], { type: 'application/zip' }));
    return { files: files.length, media: collected.counts.media, size: zip.length };
  };

  /* ---------------- автосохранение прямо в каталог ----------------
     Пока каталог подключён и не запрещён в настройках, каждая правка уходит в него,
     а браузерный черновик не пишется. Если доступа к каталогу нет (браузер требует
     подтверждения после перезапуска), работа продолжает сохраняться в черновик,
     пока пользователь не разрешит запись. */

  PF.needsPermission = false;

  PF.active = function (project) {
    const p = project || (SG.store && SG.store.project);
    if (!PF.handle || !PF.supported()) return false;
    if (!p || !p.folder || p.folder.autosave === false) return false;
    return !PF.needsPermission;
  };

  PF.status = function (text) {
    const el = document.getElementById('statusRight');
    if (el) el.textContent = text;
  };

  PF._running = null;
  PF._queued = false;

  /* одна запись за раз: пока идёт сохранение, следующее схлопывается в одну догоняющую */
  PF.saveNow = function () {
    const p = SG.store && SG.store.project;
    if (!p || !PF.handle) return Promise.resolve(null);
    if (PF._running) { PF._queued = true; return PF._running; }
    PF._running = PF.save(p, { extra: [], projectOnly: true }).then(function (res) {
      PF.needsPermission = false;
      PF.status('каталог «' + (PF.label(p) || 'проект') + '» обновлён ' + new Date().toLocaleTimeString('ru-RU') + ' · файлов ' + res.files);
      return res;
    }).catch(function (err) {
      const msg = (err && err.message) || 'не удалось записать каталог';
      if (/разрешени/i.test(msg)) {
        PF.needsPermission = true;
        PF.status('каталог: нет разрешения на запись · сохраняю в черновик браузера');
      } else {
        PF.status('каталог: ' + msg + ' · сохраняю в черновик браузера');
      }
      return null;
    }).then(function (res) {
      PF._running = null;
      if (PF._queued) { PF._queued = false; return PF.saveNow(); }
      return res;
    });
    return PF._running;
  };

  /* вызывается при каждой правке проекта */
  PF.autosave = U.debounce(function () {
    if (!PF.active()) return;
    PF.saveNow();
  }, 700);

  /* полная запись: сценарий и все медиафайлы (после загрузки/удаления файлов) */
  PF.saveAll = function () {
    const p = SG.store && SG.store.project;
    if (!p || !PF.handle) return Promise.resolve(null);
    return PF.permission().then(function (ok) {
      if (!ok) { PF.needsPermission = true; return null; }
      return PF.save(p, { extra: [] }).then(function (res) {
        PF.needsPermission = false;
        PF.status('каталог «' + (PF.label(p) || 'проект') + '»: файлов ' + res.files + ', медиа ' + res.media);
        return res;
      });
    }).catch(function () { return null; });
  };

  SG.folder = PF;
})();

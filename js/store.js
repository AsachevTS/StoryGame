/* StoryGame Builder — состояние, undo/redo, черновик */
(function () {
  const SG = window.SG, U = SG.util;
  const S = {};

  S.project = null;
  S.view = {
    tab: 'map', sceneId: null, search: '', chapter: '', tag: '', collapsed: {},
    highlightBranch: true, edge: null, editLang: null, mediaGroup: '', menuSection: 'general',
    /* карта: привязка блоков к сетке; шаг — в единицах видимого масштаба (0,2 = 20 px при 100%) */
    snapGrid: false, gridStep: 0.2
  };
  S.undoStack = [];
  S.redoStack = [];
  S.listeners = [];
  S.dirty = false;
  S.lastTouchedScene = null;
  S._session = null;

  function snap(p) {
    const out = {};
    Object.keys(p).forEach(function (k) { out[k] = (k === 'assets') ? p.assets.slice() : U.clone(p[k]); });
    return out;
  }

  S.init = function (project) {
    S.project = project;
    S.undoStack = [];
    S.redoStack = [];
    S._session = null;
    S.dirty = false;
    S.view.editLang = null;
    S.lastTouchedScene = project.meta.lastScene || null;
    if (!S.view.sceneId || !SG.model.sceneById(project, S.view.sceneId)) {
      S.view.sceneId = project.start || (project.scenes[0] && project.scenes[0].id) || null;
    }
    S.emit({ type: 'load' });
  };

  S.on = function (fn) { S.listeners.push(fn); };
  S.emit = function (evt) {
    (S.listeners || []).forEach(function (f) {
      try { f(evt || {}); } catch (e) { console.error(e); }
    });
  };

  /* язык, на котором сейчас пишется сцена */
  S.editLang = function () {
    const p = S.project;
    if (!p) return 'ru';
    const codes = SG.model.langCodes(p);
    if (S.view.editLang && codes.indexOf(S.view.editLang) >= 0) return S.view.editLang;
    return SG.model.defaultLang(p);
  };
  S.setEditLang = function (code) {
    S.view.editLang = code;
    S.emit({ type: 'lang', lang: code });
  };

  S.beginEdit = function () { if (!S._session) S._session = snap(S.project); };
  S.commitEdit = function () {
    if (!S._session) return;
    S.undoStack.push(S._session);
    S._session = null;
    if (S.undoStack.length > 60) S.undoStack.shift();
    S.redoStack = [];
  };

  S.markTouched = function () {
    if (!S.project) return;
    const id = S.view.sceneId;
    if (!id) return;
    S.lastTouchedScene = id;
    S.project.meta.lastScene = id;
  };

  S.edit = function (fn, reason) {
    S.beginEdit();
    S.commitEdit();
    fn(S.project);
    S.markTouched();
    S.dirty = true;
    S.project.meta.modified = U.nowIso();
    S.emit({ type: 'edit', reason: reason || '' });
    S.autoDraft();
  };

  S.touch = function (reason) {
    S.commitEdit();
    if (S.project) {
      S.markTouched();
      S.project.meta.modified = U.nowIso();
    }
    S.dirty = true;
    S.emit({ type: 'edit', reason: reason || '', soft: true });
    S.autoDraft();
  };

  S.canUndo = function () { return S.undoStack.length > 0; };
  S.canRedo = function () { return S.redoStack.length > 0; };
  S.undo = function () {
    if (!S.undoStack.length) return false;
    S.redoStack.push(snap(S.project));
    S.project = S.undoStack.pop();
    S.dirty = true;
    S.emit({ type: 'load' });
    S.autoDraft();
    return true;
  };
  S.redo = function () {
    if (!S.redoStack.length) return false;
    S.undoStack.push(snap(S.project));
    S.project = S.redoStack.pop();
    S.dirty = true;
    S.emit({ type: 'load' });
    S.autoDraft();
    return true;
  };

  const DB_NAME = 'storygame-builder', STORE = 'drafts';
  let dbPromise = null;
  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (res, rej) {
      if (typeof indexedDB === 'undefined') return rej(new Error('no idb'));
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      req.onsuccess = function () { res(req.result); };
      req.onerror = function () { rej(req.error); };
    });
    return dbPromise;
  }

  S.saveDraft = function (project) {
    const payload = { savedAt: U.nowIso(), project: project };
    return openDB().then(function (db) {
      return new Promise(function (res, rej) {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(payload, 'current');
        tx.oncomplete = function () { res(true); };
        tx.onerror = function () { rej(tx.error); };
      });
    }).catch(function () {
      try { localStorage.setItem('sgb:draft', JSON.stringify(payload)); return true; } catch (e) { return false; }
    });
  };

  S.loadDraft = function () {
    return openDB().then(function (db) {
      return new Promise(function (res) {
        const tx = db.transaction(STORE, 'readonly');
        const rq = tx.objectStore(STORE).get('current');
        rq.onsuccess = function () { res(rq.result || null); };
        rq.onerror = function () { res(null); };
      });
    }).catch(function () {
      try { return JSON.parse(localStorage.getItem('sgb:draft') || 'null'); } catch (e) { return null; }
    });
  };

  S.clearDraft = function () {
    return openDB().then(function (db) {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete('current');
      localStorage.removeItem('sgb:draft');
    }).catch(function () { });
  };

  /* правка уходит в подключённый каталог сразу; браузерный черновик — только запасной вариант */
  S.saveFallback = function () {
    S.saveDraft(S.project).then(function () {
      const el = document.getElementById('statusRight');
      if (el) el.textContent = 'черновик сохранён ' + new Date().toLocaleTimeString('ru-RU');
    });
  };

  S.autoDraft = U.debounce(function () {
    if (!S.project) return;
    const folder = SG.folder;
    if (folder && folder.active && folder.active(S.project)) {
      folder.autosave();
      return;
    }
    S.saveFallback();
  }, 700);

  SG.store = S;
})();

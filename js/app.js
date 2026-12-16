/* StoryGame Builder — точка входа конструктора */
(function () {
  const SG = window.SG, U = SG.util, M = SG.model;
  const app = SG.app = {};
  let currentTab = 'map';

  const actions = {
    rerender: function () { render(); },
    selectScene: function (id) {
      SG.store.view.sceneId = id;
      app.renderSidebar();
      if (currentTab === 'map' || currentTab === 'scene') render();
    },
    openScene: function (id, btn) {
      SG.store.view.sceneId = id;
      setTab('scene', { focusButton: btn });
    },
    openMenu: function () { setTab('menu'); },
    openTab: function (tab) { if (tab) setTab(tab); },
    /* Переход из проверки сценария: {tab, sceneId, buttonId, anchor} */
    goTo: function (t) {
      if (!t) return;
      if (t.sceneId) {
        SG.store.view.sceneId = t.sceneId;
        setTab('scene', { focusButton: t.buttonId || null });
      } else if (t.tab) {
        setTab(t.tab);
      }
      if (t.anchor) focusAnchor(t.anchor);
    },
    addScene: function () {
      let created = null;
      SG.store.edit(function (p) {
        const s = M.newScene('Сцена ' + (p.scenes.length + 1));
        s.chapter = SG.store.view.chapter || null;
        s.pos = { x: 120 + (p.scenes.length % 6) * 240, y: 100 + Math.floor(p.scenes.length / 6) * 160 };
        p.scenes.push(s);
        created = s.id;
      }, 'scene-add');
      SG.store.view.sceneId = created;
      SG.ui.toast('Сцена добавлена', 'ok');
      app.renderSidebar();
      render();
    },
    deleteScene: function (id) {
      const sc = M.sceneById(project(), id);
      if (!sc) return;
      SG.ui.confirm('Удалить сцену «' + sc.title + '»? Переходы на неё станут ошибками.', 'Удалить').then(function (ok) {
        if (!ok) return;
        SG.store.edit(function (p) {
          p.scenes = p.scenes.filter(function (s) { return s.id !== id; });
          if (p.start === id) p.start = p.scenes[0] ? p.scenes[0].id : null;
        }, 'scene-del');
        if (SG.store.view.sceneId === id) {
          SG.store.view.sceneId = project().start || (project().scenes[0] || {}).id || null;
        }
        app.renderSidebar();
        render();
      });
    }
  };

  function project() { return SG.store.project; }

  /* Показать нужное поле: раскрыть свёрнутые блоки, прокрутить и подсветить.
     Автору не надо искать, где живёт «портрет игрока». */
  app.focusAnchor = focusAnchor;
  function focusAnchor(sel) {
    if (!sel) return;
    setTimeout(function () {
      let el = null;
      try { el = document.querySelector(sel); } catch (e) { el = null; }
      if (!el) return;
      let sec = el.closest('.section.collapsed');
      while (sec) {
        sec.classList.remove('collapsed');
        sec = sec.parentElement ? sec.parentElement.closest('.section.collapsed') : null;
      }
      try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { }
      el.classList.add('flash');
      setTimeout(function () { el.classList.remove('flash'); }, 1800);
    }, 40);
  }

  app.syncTitle = function () {
    const inp = document.getElementById('projectTitle');
    if (inp && project()) inp.value = project().meta.title || '';
    document.title = 'StoryGame Builder ' + (SG.VERSION || '') +
      (project() && project().meta.title ? ' — ' + project().meta.title : '');
  };

  /* ---------------- боковая панель ---------------- */
  app.renderSidebar = function () {
    const p = project();
    if (!p) return;
    const view = SG.store.view;
    const sb = document.getElementById('sidebar');
    const langCount = M.langList(p).length;

    function chapterOpts() {
      let o = '<option value="">все главы</option>';
      (p.chapters || []).forEach(function (c) {
        o += '<option value="' + U.esc(c.id) + '"' + (view.chapter === c.id ? ' selected' : '') + '>' + U.esc(c.name) + '</option>';
      });
      return o;
    }

    sb.innerHTML =
      '<div class="side-menu' + (currentTab === 'menu' ? ' active' : '') + '" data-act="menu">' +
      '<span class="ic">⚙</span>' +
      '<span class="txt"><b>МЕНЮ ИГРЫ</b><small>' + U.esc(p.meta.title || 'без названия') + ' · ' +
      langCount + ' ' + (langCount === 1 ? 'язык' : (langCount < 5 ? 'языка' : 'языков')) + '</small></span>' +
      '<span class="lock" title="Постоянный блок, нельзя удалить">🔒</span></div>' +
      '<div class="side-head">' +
      '<input class="filter" data-search placeholder="Поиск: название, id, метка" value="' + U.esc(view.search) + '">' +
      '<div class="row" style="gap:4px"><select class="filter" data-chapter style="flex:1">' + chapterOpts() + '</select>' +
      '<input class="filter" data-tag placeholder="метка" value="' + U.esc(view.tag) + '" style="max-width:90px"></div>' +
      '</div><div class="side-list"></div>' +
      '<div class="side-foot"><button class="btn small" data-act="addScene">+ сцена</button>' +
      '<button class="btn small" data-act="addChapter">+ глава</button></div>';

    const list = sb.querySelector('.side-list');
    const groups = [{ id: null, name: 'Без главы', items: [] }];
    (p.chapters || []).forEach(function (c) { groups.push({ id: c.id, name: c.name, items: [] }); });
    (p.scenes || []).forEach(function (s) {
      const g = groups.find(function (x) { return x.id === (s.chapter || null); }) || groups[0];
      g.items.push(s);
    });

    groups.forEach(function (g) {
      if (!g.items.length) return;
      const collapsed = !!view.collapsed[g.id || '_none'];
      const block = document.createElement('div');
      block.className = 'chapter-block';
      block.innerHTML = '<div class="chapter-head" data-ch="' + (g.id || '') + '">' +
        '<span>' + (collapsed ? '▸' : '▾') + '</span><span style="flex:1">' + U.esc(g.name) + '</span>' +
        '<span class="badge">' + g.items.length + '</span></div>' +
        '<div class="chapter-items"' + (collapsed ? ' hidden' : '') + '>' +
        g.items.map(function (s) {
          const filled = M.filledLangs(s, 'texts').length;
          return '<div class="scene-item' + (s.id === view.sceneId ? ' active' : '') + '" data-id="' + U.esc(s.id) + '" title="' +
            U.esc(M.langList(p).map(function (l) {
              const has = M.filledLangs(s, 'texts').indexOf(l.code) >= 0;
              return l.name + ': ' + (has ? 'есть' : 'нет');
            }).join('\n')) + '">' +
            '<span class="s-title">' + U.esc(s.title) + '</span>' +
            (p.start === s.id ? '<span class="badge green">▶</span>' : '') +
            (s.isEnd ? '<span class="badge red">■</span>' : '') +
            (langCount > 1 ? '<span class="badge tiny' + (filled >= langCount ? ' green' : '') + '">' + filled + '/' + langCount + '</span>' : '') +
            ((s.buttons || []).length ? '<span class="badge">' + s.buttons.length + '</span>' : '') + '</div>';
        }).join('') + '</div>';
      list.appendChild(block);
    });

    function applyFilter() {
      const q = (view.search || '').toString().trim().toLowerCase();
      list.querySelectorAll('.scene-item').forEach(function (el) {
        const s = M.sceneById(p, el.getAttribute('data-id'));
        const hay = ((s.title || '') + ' ' + s.id + ' ' + (s.tags || []).join(' ')).toLowerCase();
        el.style.display = (!q || hay.indexOf(q) >= 0) ? '' : 'none';
      });
    }
    applyFilter();

    sb.querySelector('[data-act="menu"]').addEventListener('click', function () { setTab('menu'); });
    sb.querySelector('[data-search]').addEventListener('input', function (e) { view.search = e.target.value; applyFilter(); });
    sb.querySelector('[data-search]').addEventListener('change', function () { render(); });
    sb.querySelector('[data-chapter]').addEventListener('change', function (e) { view.chapter = e.target.value; render(); });
    sb.querySelector('[data-tag]').addEventListener('change', function (e) { view.tag = e.target.value; render(); });

    list.addEventListener('click', function (e) {
      const ch = e.target.closest('[data-ch]');
      if (ch) {
        const key = ch.getAttribute('data-ch') || '_none';
        view.collapsed[key] = !view.collapsed[key];
        app.renderSidebar();
        if (currentTab === 'map') render();
        return;
      }
      const item = e.target.closest('.scene-item');
      if (item) actions.selectScene(item.getAttribute('data-id'));
    });
    list.addEventListener('dblclick', function (e) {
      const item = e.target.closest('.scene-item');
      if (item) actions.openScene(item.getAttribute('data-id'));
    });

    sb.querySelector('[data-act="addScene"]').onclick = actions.addScene;
    sb.querySelector('[data-act="addChapter"]').onclick = function () {
      SG.ui.prompt('Новая глава', 'Название главы', 'Глава ' + ((project().chapters || []).length + 1)).then(function (name) {
        if (!name) return;
        SG.store.edit(function (p) { p.chapters.push(M.newChapter(name)); }, 'chapter-add');
        app.renderSidebar();
        render();
      });
    };
  };

  /* ---------------- основная область ---------------- */
  function render() {
    const p = project();
    if (!p) return;
    const host = document.getElementById('content');
    const args = [host, p, SG.store.view, actions];
    if (currentTab === 'map') SG.views.map.render.apply(null, args);
    else if (currentTab === 'menu') SG.views.menu.render.apply(null, args);
    else if (currentTab === 'groups') SG.views.groups.render.apply(null, args);
    else if (currentTab === 'scene') SG.views.scene.render(host, p, SG.store.view, actions, SG.store.view.edge);
    else if (currentTab === 'params') SG.views.params.apply(null, args);
    else if (currentTab === 'items') SG.views.items.apply(null, args);
    else if (currentTab === 'media') SG.views.media.apply(null, args);
    else if (currentTab === 'ui') SG.views.ui.apply(null, args);
    else if (currentTab === 'check') SG.views.check.render.apply(null, args);
    else if (currentTab === 'test') SG.views.test.render.apply(null, args);
    else if (currentTab === 'ai') SG.views.ai.render.apply(null, args);
    updateStatus();
  }

  function setTab(tab, opts) {
    currentTab = tab;
    SG.store.view.tab = tab;
    SG.store.view.edge = (opts && opts.focusButton) || null;
    document.querySelectorAll('#tabs button').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-tab') === tab);
    });
    render();
    app.renderSidebar();
  }
  app.setTab = setTab;
  /* полная перерисовка: нужна при смене языка интерфейса — подписи берутся из исходника заново */
  app.rerenderAll = function () { app.renderSidebar(); render(); };
  app.updateStatus = updateStatus;
  app.applyProject = applyProject;

  function updateStatus() {
    const p = project();
    if (!p) return;
    const v = SG.validate.run(p);
    document.getElementById('statusText').textContent =
      'сцен: ' + p.scenes.length + ' · языков: ' + M.langList(p).length + ' · параметров: ' + p.params.length +
      ' · элементов: ' + p.items.length + ' · файлов: ' + p.assets.length +
      ' · ошибок: ' + v.errors.length + ' · предупреждений: ' + v.warnings.length;
    const folderName = SG.folder && SG.folder.label(p);
    document.getElementById('statusRight').textContent =
      (SG.store.dirty ? 'есть несохранённые изменения' : 'сохранено') + ' · ' + U.fmtDate(p.meta.modified) +
      ' · ' + (folderName ? 'каталог: ' + folderName : 'каталог не подключён') +
      ' · v' + (SG.VERSION || '1.1.0');
  }

  /* ---------------- файлы ---------------- */
  function applyProject(p) {
    SG.store.init(p);
    app.syncTitle();
    app.renderSidebar();
    render();
    SG.ui.toast('Проект открыт: «' + p.meta.title + '»', 'ok');
  }

  function openFromFile(file) {
    if (!file) return;
    U.readFile(file, 'arraybuffer').then(function (buf) {
      const u8 = new Uint8Array(buf);
      if (SG.container.isContainer(u8)) {
        return SG.container.unpack(u8, null).catch(function (err) {
          if (!err.needPassword) throw err;
          return SG.ui.prompt('Файл зашифрован', 'Пароль', '').then(function (pw) {
            if (!pw) throw new Error('Отменено');
            return SG.container.unpack(u8, pw);
          });
        }).then(function (res) {
          applyProject(M.normalize(res.game));
        });
      }
      return applyProject(M.normalize(JSON.parse(new TextDecoder().decode(u8))));
    }).catch(function (err) {
      SG.ui.toast('Не удалось открыть файл: ' + err.message, 'err');
    });
  }

  /* ---------------- завершение работы ---------------- */
  function quitDialog() {
    SG.ui.modal({
      title: 'Завершить работу',
      body: '<p>Черновик будет сохранён, приложение закроется полностью — процесс в диспетчере задач тоже.</p>' +
        '<div class="hint" style="margin-top:8px">Если проект подключён к каталогу, файлы уже на диске.</div>',
      buttons: [
        { label: 'Отмена', kind: 'ghost' },
        { label: 'Завершить без сохранения', kind: 'danger', onClick: function () { doQuit(false); } },
        { label: 'Сохранить и завершить', kind: 'primary', onClick: function () { doQuit(true); } }
      ]
    });
  }

  function doQuit(save) {
    const body = document.getElementById('statusText');
    if (body) body.textContent = 'завершаю работу…';
    const saving = save
      ? SG.store.saveDraft(project()).catch(function () { })
      : Promise.resolve();
    saving.then(function () {
      try { fetch('api/quit', { method: 'POST', cache: 'no-store' }).catch(function () { }); } catch (e) { }
      return new Promise(function (res) { setTimeout(res, 900); });
    }).then(function () {
      return fetch('api/ping', { cache: 'no-store' })
        .then(function () { return true; })
        .catch(function () { return false; });
    }).then(function (alive) {
      if (!alive) {
        document.body.classList.add('quitting');
        SG.ui.modal({
          title: 'Работа завершена',
          body: '<p>Приложение остановлено. Если окно браузера осталось — его можно закрыть.</p>',
          buttons: [{ label: 'Хорошо', kind: 'primary' }]
        });
        try { setTimeout(function () { window.close(); }, 300); } catch (e) { }
      } else {
        SG.ui.modal({
          title: 'Процесс не завершён',
          body: '<p>Конструктор открыт не как exe: локальный сервер не отвечает на запрос завершения. ' +
            'В этом режиме закрывать нечего — просто закройте вкладку браузера.</p>',
          buttons: [{ label: 'Понятно', kind: 'primary' }]
        });
      }
    });
  }

  /* ---------------- настольный режим ---------------- */
  function desktopProbe() {
    if (typeof fetch !== 'function') return;
    let p;
    try { p = fetch('api/ping', { cache: 'no-store' }); } catch (e) { return; }
    p.then(function (r) { return r.ok ? r.json() : null; }).then(function (info) {
      if (!info || !info.desktop) return;
      document.body.classList.add('desktop');
      checkBuild(info);
    }).catch(function () { });
  }

  /* Если сервер отвечает другой версией или сборкой — значит запущен прежний exe,
     а не тот файл, который только что положили рядом. Показываем это явно. */
  function checkBuild(info) {
    const srvVer = String(info.version || '');
    const srvBuild = String(info.build || '');
    const mismatch = (srvVer && srvVer !== SG.VERSION) ||
      (srvBuild && SG.BUILD && srvBuild !== SG.BUILD);
    if (!mismatch) return;

    const bar = document.createElement('div');
    bar.className = 'stale-banner';
    bar.innerHTML =
      '<div class="stale-main"><b>Работает прежняя сборка.</b> ' +
      'Интерфейс — v' + U.esc(SG.VERSION || '?') + ' (сборка ' + U.esc(SG.BUILD || '—') + '), ' +
      'а локальный сервер отвечает v' + U.esc(srvVer || '?') + ' (сборка ' + U.esc(srvBuild || '—') + '). ' +
      '<div class="stale-exe">запущен файл: ' + U.esc(info.exe || 'неизвестно') + '</div>' +
      '<div class="stale-hint">Новый exe не вступил в силу: порт держит прежний экземпляр или запускается файл из другой папки.</div></div>' +
      '<div class="stale-actions"><button class="btn small" id="staleQuit">Остановить прежний экземпляр</button>' +
      '<span class="stale-hint">затем запустите новый exe</span></div>';
    document.body.insertBefore(bar, document.body.firstChild);

    const btn = document.getElementById('staleQuit');
    if (btn) btn.onclick = function () {
      btn.disabled = true;
      btn.textContent = 'останавливаю…';
      fetch('api/quit', { method: 'POST' }).catch(function () { });
      setTimeout(function () {
        btn.textContent = 'остановлено — запустите новый exe';
      }, 600);
    };
  }

  /* ---------------- запуск ---------------- */
  app.quitDialog = quitDialog;
  app.quit = doQuit;

  app.boot = function () {
    document.getElementById('tabs').addEventListener('click', function (e) {
      const t = e.target.getAttribute('data-tab');
      if (t) setTab(t);
    });

    document.getElementById('btnNew').onclick = function () {
      SG.ui.confirm('Создать новый проект? Текущий проект будет потерян, если не сохранён.', 'Создать').then(function (ok) {
        if (ok) applyProject(M.newProject('Новая игра'));
      });
    };
    document.getElementById('btnOpen').onclick = function () {
      const inp = document.getElementById('filePicker');
      inp.value = '';
      inp.click();
    };
    document.getElementById('btnSave').onclick = function () {
      SG.store.saveDraft(project()).then(function (ok) {
        SG.store.dirty = false;
        updateStatus();
        SG.ui.toast(ok ? 'Проект сохранён в браузере' : 'Не удалось сохранить черновик', ok ? 'ok' : 'err');
      });
    };
    document.getElementById('btnBackup').onclick = function () { SG.exporter.backup(project()); };
    document.getElementById('btnFolder').onclick = function () { SG.views.folder.open(project(), actions); };
    document.getElementById('btnExport').onclick = function () { SG.exporter.open(project(), actions); };
    document.getElementById('btnRelease').onclick = function () { SG.exporter.release(project(), actions); };
    document.getElementById('btnQuit').onclick = quitDialog;

    document.getElementById('projectTitle').addEventListener('input', function (e) {
      project().meta.title = e.target.value;
      SG.store.touch('title');
    });

    document.getElementById('filePicker').addEventListener('change', function (e) { openFromFile(e.target.files[0]); });

    document.addEventListener('keydown', function (e) {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod && currentTab === 'map' && !/input|textarea|select/i.test((e.target.tagName || ''))) {
        if (e.key === 'f' || e.key === 'F' || e.key === 'а' || e.key === 'А') {
          e.preventDefault();
          const host = document.getElementById('content');
          SG.views.map.locateLast(host, project(), SG.store.view, actions);
          return;
        }
        if (e.key === 's' || e.key === 'S' || e.key === 'ы' || e.key === 'Ы') {
          e.preventDefault();
          const host = document.getElementById('content');
          SG.views.map.locateStart(host, project(), SG.store.view, actions);
          return;
        }
      }
      if (!mod) return;
      if (e.key === 'z' && !e.shiftKey) { e.preventDefault(); if (SG.store.undo()) { app.renderSidebar(); render(); } }
      else if ((e.key === 'z' && e.shiftKey) || e.key === 'y') { e.preventDefault(); if (SG.store.redo()) { app.renderSidebar(); render(); } }
      else if (e.key === 's') { e.preventDefault(); SG.store.saveDraft(project()).then(function () { SG.ui.toast('Сохранено', 'ok'); }); }
      else if (e.key === 'q' || e.key === 'Q' || e.key === 'й' || e.key === 'Й') { e.preventDefault(); quitDialog(); }
    });

    document.getElementById('content').addEventListener('focusin', function (e) {
      if (e.target.matches('input, textarea, select')) SG.store.beginEdit();
    });

    SG.store.on(function (evt) {
      if (evt.type === 'load') return;
      updateStatus();
      if (SG.folder) SG.folder.autosave();
      if (evt.type === 'edit' && !evt.soft) {
        if (currentTab === 'map') render();
        app.renderSidebar();
      }
    });

    desktopProbe();

    if (SG.folder) {
      SG.folder.restore().then(function (h) {
        if (!h) return;
        const cur = project();
        if (!cur) return;
        cur.folder.name = cur.folder.name || h.name;
        updateStatus();
        SG.app.renderSidebar();
      }).catch(function () { });
    }

    SG.store.loadDraft().then(function (draft) {
      let p;
      if (draft && draft.project) {
        p = M.normalize(draft.project);
        SG.ui.toast('Восстановлен черновик от ' + U.fmtDate(draft.savedAt), 'ok');
      } else {
        p = M.newProject('Новая игра');
      }
      SG.store.init(p);
    }).catch(function () {
      SG.store.init(M.newProject('Новая игра'));
    }).then(function () {
      app.syncTitle();
      app.renderSidebar();
      if (SG.i18n) SG.i18n.init();
      const ver = document.getElementById('appVersion');
      if (ver) ver.textContent = 'v' + (SG.VERSION || '') + ' от ' + (SG.BUILD || '');
      setTab('map');
    });
  };

  document.addEventListener('DOMContentLoaded', app.boot);
})();

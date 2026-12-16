/* StoryGame Builder — окно «Каталог проекта» */
(function () {
  const SG = window.SG, U = SG.util, M = SG.model, UI = SG.ui;
  const V = {};

  function statusLine(project) {
    const f = project.folder || {};
    if (SG.folder.connected()) {
      return '<span class="ok-dot"></span> каталог подключён: <b>' + U.esc(SG.folder.label(project)) + '</b>' +
        (f.savedAt ? ' · сохранено ' + U.fmtDate(f.savedAt) + ' (' + (f.files || 0) + ' файлов)' : ' · ещё не сохраняли');
    }
    if (f.name) return '<span class="warn-dot"></span> каталог <b>' + U.esc(f.name) + '</b> запомнен, но доступ не подтверждён — нажмите «Сохранить в каталог»';
    return '<span class="warn-dot"></span> каталог не выбран';
  }

  V.open = function (project, actions) {
    const f = project.folder = Object.assign({ name: '', autosave: false, savedAt: null, files: 0 }, project.folder || {});
    const mediaCount = (project.assets || []).length;
    const api = UI.modal({
      title: 'Каталог проекта',
      body:
        '<p style="margin-top:0">' + statusLine(project) + '</p>' +
        '<div class="hint" style="margin-bottom:10px">В каталоге проекта лежит всё, что нужно для переноса на другой компьютер: ' +
        'сценарий, медиафайлы, страницы игры и готовая сборка. Файлы связаны относительными путями, поэтому папку можно копировать целиком.</div>' +
        '<div class="folder-tree mono">' +
        '<div>📁 ' + U.esc(SG.folder.label(project) || 'каталог проекта') + '/</div>' +
        '<div class="lv2">📄 project.json — сценарий, языки, настройки</div>' +
        '<div class="lv2">📁 media/ — ' + mediaCount + ' файлов (изображения, видео)</div>' +
        '<div class="lv2">📁 pages/ — автономные HTML-страницы игры</div>' +
        '<div class="lv2">📁 game/ — собранный .storygame</div>' +
        '<div class="lv2">📄 README.txt — как перенести проект</div>' +
        '</div>' +
        '<div class="row" style="margin-top:12px">' +
        '<button class="btn primary" data-f="pick">Выбрать каталог…</button>' +
        '<button class="btn" data-f="save">Сохранить в каталог</button>' +
        '<button class="btn" data-f="open">Открыть из каталога…</button>' +
        '<button class="btn" data-f="zip">Скачать комплект (.zip)</button>' +
        '<button class="btn" data-f="import">Импорт папки…</button>' +
        '</div>' +
        '<div class="row" style="margin-top:10px">' +
        '<label class="chk"><input type="checkbox" data-f="autosave"' + (f.autosave ? ' checked' : '') + '> сохранять в каталог автоматически (после правок)</label>' +
        '</div>' +
        '<div class="hint" style="margin-top:8px">' +
        (SG.folder.supported()
          ? 'Браузер поддерживает прямой доступ к каталогу: сохранение идёт без диалогов, повторное подтверждение нужно только после перезапуска.'
          : 'Этот браузер не даёт прямой доступ к каталогу — используйте «Скачать комплект (.zip)» или «Импорт папки» (через выбор папки).') +
        '</div>'
    });

    function refresh() {
      const p = api.body.querySelector('p');
      if (p) p.innerHTML = statusLine(project);
    }

    api.body.addEventListener('click', function (e) {
      const act = e.target.getAttribute('data-f');
      if (!act) return;
      if (act === 'pick') {
        SG.folder.pick().then(function (h) {
          project.folder.name = h.name;
          SG.store.touch('folder');
          refresh();
          UI.toast('Каталог подключён: ' + h.name, 'ok');
          if (SG.app) SG.app.renderSidebar();
        }).catch(function (err) {
          if (err && err.name === 'AbortError') return;
          UI.toast('Не удалось выбрать каталог: ' + err.message, 'err');
        });
      } else if (act === 'save') {
        saveToFolder(project, actions, refresh);
      } else if (act === 'open') {
        SG.folder.open().then(function (res) {
          project.folder.name = res.project.folder.name;
          api.close();
          if (SG.app) SG.app.applyProject(res.project);
          UI.toast('Открыт каталог «' + res.project.folder.name + '» (' + res.files + ' файлов)', 'ok');
        }).catch(function (err) {
          if (err && err.name === 'AbortError') return;
          UI.toast('Не удалось открыть каталог: ' + err.message + '. Если браузер не поддерживает доступ, используйте «Импорт папки».', 'err');
        });
      } else if (act === 'zip') {
        buildExtras(project).then(function (extra) {
          return SG.folder.downloadZip(project, extra);
        }).then(function (res) {
          UI.toast('Комплект сохранён: файлов ' + res.files + ', медиа ' + res.media + ', ' + U.bytes(res.size), 'ok');
        }).catch(function (err) { UI.toast('Ошибка: ' + err.message, 'err'); });
      } else if (act === 'import') {
        SG.folder.importFolder().then(function (res) {
          if (!res) return;
          api.close();
          if (SG.app) SG.app.applyProject(res.project);
          UI.toast('Импортирован каталог «' + res.project.folder.name + '» (' + res.files + ' файлов)', 'ok');
        }).catch(function (err) { UI.toast('Ошибка импорта: ' + err.message, 'err'); });
      }
    });

    api.body.addEventListener('change', function (e) {
      if (e.target.getAttribute('data-f') !== 'autosave') return;
      project.folder.autosave = e.target.checked;
      SG.store.touch('folder-autosave');
      if (e.target.checked) UI.toast('Автосохранение в каталог включено', 'ok');
    });
  };

  /* дополнительное содержимое: страница и сборка */
  function buildExtras(project) {
    const extra = {};
    const page = (SG.exporter.buildStandalone ? SG.exporter.buildStandalone(project) : Promise.reject(new Error('нет сборщика')))
      .catch(function () { return null; });
    const pack = SG.container.pack(M.toGame(project, { authorData: true }), { compress: true })
      .then(function (pk) { return pk.bytes; })
      .catch(function () { return null; });
    return Promise.all([page, pack]).then(function (res) {
      if (res[0]) extra.pageHtml = res[0];
      if (res[1]) extra.containerBytes = res[1];
      return extra;
    });
  }
  V.buildExtras = buildExtras;

  function saveToFolder(project, actions, refresh) {
    buildExtras(project).then(function (extra) {
      return SG.folder.save(project, extra);
    }).then(function (res) {
      SG.store.touch('folder-save');
      refresh();
      if (SG.app) { SG.app.renderSidebar(); SG.app.updateStatus && SG.app.updateStatus(); }
      UI.toast('Сохранено в каталог: ' + res.files + ' файлов, медиа ' + res.media + (res.pages ? ', страницы: да' : ''), 'ok');
    }).catch(function (err) {
      UI.toast('Не удалось сохранить в каталог: ' + err.message, 'err');
    });
  }

  SG.views = SG.views || {};
  SG.views.folder = V;
})();

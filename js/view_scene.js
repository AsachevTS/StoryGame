/* StoryGame Builder — редактор сцены */
(function () {
  const SG = window.SG, U = SG.util, M = SG.model, UI = SG.ui;
  const V = {};

  function setPath(obj, path, value) {
    const parts = path.split('.');
    let o = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      if (o[parts[i]] == null) o[parts[i]] = {};
      o = o[parts[i]];
    }
    o[parts[parts.length - 1]] = value;
  }

  V.render = function (host, project, view, actions, focusButton) {
    const sc = M.sceneById(project, view.sceneId);
    if (!sc) {
      host.innerHTML = '<div class="empty">Сцена не выбрана. Выберите сцену в списке слева или создайте новую.</div>';
      return;
    }
    const pane = document.createElement('div');
    pane.className = 'pane';
    host.innerHTML = '';
    host.appendChild(pane);

    const isStart = project.start === sc.id;
    const lang = SG.store.editLang();
    const langs = M.langList(project);
    const defLang = M.defaultLang(project);
    const filled = M.filledLangs(sc, 'texts');
    const baseText = M.localized(sc, 'texts', project, defLang);
    const curText = sc.texts[lang] != null ? sc.texts[lang] : '';

    /* --- шапка --- */
    let html = '<div class="row" style="margin-bottom:10px;align-items:center">' +
      '<h2 style="margin:0;flex:1">' + U.esc(sc.title) + '</h2>' +
      '<span class="badge">' + U.esc(sc.id) + '</span>' +
      '<button class="btn small" data-act="copy">Копировать</button>' +
      '<button class="btn small" data-act="preview">Предпросмотр</button>' +
      '<button class="btn small danger" data-act="delete">Удалить</button></div>';

    /* --- языковая панель --- */
    let pills = langs.map(function (l) {
      const has = filled.indexOf(l.code) >= 0;
      return '<button class="lang-pill' + (l.code === lang ? ' active' : '') + (has ? '' : ' empty') + '" data-lang="' + U.esc(l.code) + '" title="' +
        (has ? 'текст есть' : 'текста нет') + '">' + U.esc(l.name) +
        (l.code === defLang ? ' <span class="dot">•</span>' : '') + '</button>';
    }).join('');
    const missingLangs = langs.filter(function (l) {
      return l.code !== defLang && !M.localizedExact(sc, 'texts', l.code).trim();
    }).length;
    html += '<div class="lang-bar">' +
      '<span class="hint">Язык сцены:</span>' + pills +
      (langs.length > 1
        ? '<button class="btn small" data-act="trScene" title="Перевести текст сцены и её кнопки с основного языка на остальные">перевести на другие языки</button>'
        : '') +
      '<span class="hint" style="margin-left:auto">пишется на: <b>' + U.esc(M.langName(project, lang)) + '</b>' +
      (missingLangs ? ' · без перевода: ' + missingLangs : '') + '</span>' +
      '</div>';

    /* --- основное --- */
    html += UI.collapsibleSection('Основное',
      '<div class="row"><div class="field grow"><label>Название для автора</label>' +
      '<input type="text" data-field="title" value="' + U.esc(sc.title) + '"></div></div>' +
      '<div class="row">' +
      '<div class="field"><label>Глава</label><select data-field="chapter">' + UI.chapterOpts(project, sc.chapter) + '</select></div>' +
      '<div class="field"><label>Метки (через запятую)</label><input type="text" data-field="tags" value="' + U.esc((sc.tags || []).join(', ')) + '"></div>' +
      '</div>' +
      '<div class="row">' +
      '<label class="chk"><input type="checkbox" data-field="isStart"' + (isStart ? ' checked' : '') + '> начальная сцена</label>' +
      '<label class="chk"><input type="checkbox" data-field="isEnd"' + (sc.isEnd ? ' checked' : '') + '> завершающая сцена</label>' +
      '<label class="chk"><input type="checkbox" data-field="display.hideText"' + (sc.display.hideText ? ' checked' : '') + '> скрыть текст</label>' +
      '<div class="field" style="max-width:180px"><label>Выравнивание текста</label><select data-field="display.textAlign">' +
      ['inherit', 'left', 'center', 'justify'].map(function (v) {
        return '<option value="' + v + '"' + ((sc.display.textAlign || 'inherit') === v ? ' selected' : '') + '>' + v + '</option>';
      }).join('') + '</select></div></div>');

    /* --- текст --- */
    const defInfo = (lang !== defLang && !curText.trim() && baseText.trim())
      ? '<div class="hint" style="color:#d8bd77">На этом языке текста нет — игрок увидит текст на основном языке (' + U.esc(M.langName(project, defLang)) + ').</div>' +
      '<div><button class="btn small" data-act="copyBase">← взять текст с основного языка</button></div>'
      : '';
    html += UI.collapsibleSection('Текст сцены — ' + M.langName(project, lang),
      '<div class="row" style="align-items:center">' +
      '<div class="field" style="max-width:220px"><label>Редактируемый язык</label><select data-edit-lang>' + UI.langOpts(project, lang) + '</select></div>' +
      '<span class="hint">переключение не меняет текст, только то, куда он пишется</span></div>' +
      UI.richTools('sceneText') +
      '<textarea id="sceneText" rows="10" data-lang-text placeholder="Текст, который увидит игрок на языке «' + U.esc(M.langName(project, lang)) + '»">' + U.esc(curText) + '</textarea>' +
      '<div class="row" style="align-items:center;margin-top:6px">' +
      '<button class="btn small" type="button" data-act="improveText" title="Переписать текст через ИИ по промту из вкладки «ИИ» → «Улучшение и стилизация текста». Новый текст заменит текущий.">Обработать через ИИ</button>' +
      '<span class="hint" data-improve-state></span></div>' +
      defInfo +
      '<div class="preview-box"><div class="hint" style="margin-bottom:4px">как увидит игрок:</div>' +
      '<div class="rich-preview" data-no-i18n>' + SG.richtext.render(curText || '—') + '</div></div>');

    /* --- медиа --- */
    let media = '<div class="row">' +
      '<div class="field" style="max-width:240px"><label>Фон сцены</label>' +
      UI.imgBox(project, sc.media.bg.asset, { caption: 'Фон сцены', cls: 'slot-img' }) +
      UI.assetField(project, sc.media.bg.asset, 'image', 'scene-bg', { attrs: ' data-field="media.bg.asset"' }) + '</div>' +
      '<div class="field" style="max-width:230px"><label>Вписывание</label><select data-field="media.bg.fit">' +
      UI.fitOpts('bg', sc.media.bg.fit) + '</select>' + UI.fitHint(sc.media.bg.fit) + '</div>' +
      '<div class="field" style="max-width:150px"><label>Прозрачность</label><input type="number" step="0.1" min="0" max="1" data-field="media.bg.opacity" value="' + (sc.media.bg.opacity == null ? 1 : sc.media.bg.opacity) + '"></div></div>';

    /* --- фон сцены: музыка/звук, который играет, пока открыта сцена --- */
    const au = sc.media.audio || {};
    const auAsset = au.asset ? M.assetById(project, au.asset) : null;
    media += '<div class="row" style="margin-top:10px;align-items:flex-start">' +
      '<div class="field" style="max-width:300px"><label>Фон сцены — звук</label>' +
      '<span class="asset-field"><select data-field="media.audio.asset">' + UI.assetOpts(project, au.asset, 'audio') + '</select>' +
      '<button class="btn small up" type="button" data-upload="scene-audio" data-kind="audio" title="Загрузить аудиофайл">↑</button>' +
      (auAsset && auAsset.data ? '<button class="btn small" type="button" data-act="playSceneAudio" title="Прослушать">▶</button>' : '') +
      '</span></div>' +
      '<div class="field" style="max-width:120px"><label>Громкость</label>' +
      '<input type="number" min="0" max="1" step="0.05" data-field="media.audio.volume" value="' + (au.volume == null ? 1 : au.volume) + '"></div>' +
      '<label class="chk" style="margin-top:18px"><input type="checkbox" data-field="media.audio.loop"' + (au.loop !== false ? ' checked' : '') + '> повторять</label>' +
      '<div class="hint" style="flex-basis:100%">Звук включается при входе в сцену. При переходе в другую сцену он прекращается или сменяется её звуком, а возврат в ту же сцену не перезапускает файл.</div>' +
      '</div>';

    media += '<div><label class="hint">Иллюстрации поверх фона</label>' +
      (sc.media.images || []).map(function (im, i) {
        return '<div class="cond-row" data-img="' + i + '">' +
          '<span class="mini-thumb">' + UI.imgBox(project, im.asset, { caption: '', emptyCls: 'tiny' }) + '</span>' +
          '<span class="asset-field" style="flex:1 1 240px">' +
          '<select data-img-field="asset">' + UI.assetOpts(project, im.asset, 'image') + '</select>' +
          '<button class="btn small up" data-upload="img:' + i + '" data-kind="image" title="Загрузить файл">↑</button></span>' +
          '<input type="number" data-img-field="x" value="' + (im.x == null ? 50 : im.x) + '" title="X, %" style="width:70px">' +
          '<input type="number" data-img-field="y" value="' + (im.y == null ? 50 : im.y) + '" title="Y, %" style="width:70px">' +
          '<input type="number" data-img-field="w" value="' + (im.w == null ? 40 : im.w) + '" title="Ширина, %" style="width:80px">' +
          '<select data-img-field="fit">' + UI.fitOpts('image', im.fit) + '</select>' +
          '<button class="del" data-act="delImage" data-i="' + i + '">×</button></div>';
      }).join('') +
      '<button class="btn small" data-act="addImage" style="margin-top:6px">+ изображение</button> ' +
      '<button class="btn small" data-act="uploadImage">↑ загрузить файл</button></div>';

    media += '<div style="margin-top:10px"><label class="hint">Видео</label>' +
      (sc.media.videos || []).map(function (v, i) {
        return '<div class="card" data-vid="' + i + '">' +
          '<div class="row">' +
          '<div class="field"><label>Файл</label>' +
          '<span class="mini-thumb">' + UI.imgBox(project, v.asset, { caption: '', emptyCls: 'tiny' }) + '</span>' +
          '<span class="asset-field"><select data-vid-field="asset">' + UI.assetOpts(project, v.asset, 'video') + '</select>' +
          '<button class="btn small up" data-upload="vid:' + i + '" data-kind="video" title="Загрузить видео">↑</button></span></div>' +
          '<div class="field" style="max-width:90px"><label>X, %</label><input type="number" data-vid-field="x" value="' + (v.x == null ? 50 : v.x) + '"></div>' +
          '<div class="field" style="max-width:90px"><label>Y, %</label><input type="number" data-vid-field="y" value="' + (v.y == null ? 50 : v.y) + '"></div>' +
          '<div class="field" style="max-width:90px"><label>Ширина, %</label><input type="number" data-vid-field="w" value="' + (v.w == null ? 80 : v.w) + '"></div>' +
          '<button class="btn small danger" data-act="delVideo" data-i="' + i + '">удалить</button></div>' +
          '<div class="row">' +
          '<label class="chk"><input type="checkbox" data-vid-field="loop"' + (v.loop ? ' checked' : '') + '> повтор</label>' +
          '<label class="chk"><input type="checkbox" data-vid-field="muted"' + (v.muted ? ' checked' : '') + '> без звука</label>' +
          '<label class="chk"><input type="checkbox" data-vid-field="autoplay"' + (v.autoplay !== false ? ' checked' : '') + '> автозапуск</label>' +
          '<div class="field" style="max-width:190px"><label>После окончания</label><select data-vid-field="onEnd">' +
          [['stop', 'остановить'], ['hide', 'скрыть'], ['goto', 'перейти в сцену'], ['end', 'завершить игру']].map(function (o) {
            return '<option value="' + o[0] + '"' + ((v.onEnd || 'stop') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
          }).join('') + '</select></div>' +
          '<div class="field"><label>Сцена перехода</label><select data-vid-field="target">' + UI.sceneOpts(project, v.target) + '</select></div>' +
          '<div class="field"><label>Резервное изображение</label>' +
          '<span class="asset-field"><select data-vid-field="fallback">' + UI.assetOpts(project, v.fallback, 'image') + '</select>' +
          '<button class="btn small up" data-upload="fb:' + i + '" data-kind="image" title="Загрузить изображение">↑</button></span></div>' +
          '</div>' +
          '<div class="hint">Автозапуск со звуком браузер может заблокировать — плеер покажет кнопку запуска. Рекомендуется «без звука».</div></div>';
      }).join('') +
      '<button class="btn small" data-act="addVideo" style="margin-top:6px">+ видео</button></div>';

    html += UI.collapsibleSection('Медиа сцены', media,
      { right: '<span class="badge">' + ((sc.media.images || []).length + (sc.media.videos || []).length + (sc.media.bg.asset ? 1 : 0)) + '</span>' });

    html += UI.collapsibleSection('Условия и действия при входе',
      '<div><label class="hint">Условие (справочно; вычисляется при входе)</label><div data-cond-entry></div></div>' +
      '<div style="margin-top:10px"><label class="hint">Действия при входе (по порядку)</label><div data-act-entry></div></div>',
      { collapsed: true });

    /* --- кнопки --- */
    let btnHtml = '';
    if (!(sc.buttons || []).length) btnHtml += '<div class="hint">Кнопок нет — сцена не имеет выходов.</div>';
    (sc.buttons || []).forEach(function (b, i) {
      const btnText = b.texts && b.texts[lang] != null ? b.texts[lang] : '';
      const baseBtn = M.buttonText(project, b, defLang);
      const swatches = M.COLORS.map(function (c) {
        return '<button type="button" class="swatch' + ((b.color || '') === c.hex ? ' sel' : '') + (c.hex ? '' : ' none') + '"' +
          ' data-btn-color="' + b.id + '" data-hex="' + c.hex + '" title="' + c.label + '"' +
          (c.hex ? ' style="background:' + c.hex + '"' : '') + '></button>';
      }).join('');
      btnHtml += '<div class="card" data-btn-id="' + b.id + '">' +
        '<div class="card-head"><span class="idx">#' + (i + 1) + '</span>' +
        '<input type="text" class="grow" data-btn-text="' + b.id + '" value="' + U.esc(btnText) + '"' +
        ' placeholder="' + U.esc((lang !== defLang ? '[' + M.langName(project, defLang) + '] ' + baseBtn : 'Текст кнопки')) + '">' +
        '<span class="badge">' + U.esc(M.langName(project, lang)) + '</span>' +
        '<button class="btn small" data-act="btnUp" data-i="' + i + '" title="Выше">↑</button>' +
        '<button class="btn small" data-act="btnDown" data-i="' + i + '" title="Ниже">↓</button>' +
        '<button class="btn small" data-act="btnDup" data-i="' + i + '" title="Дублировать">⧉</button>' +
        '<button class="btn small danger" data-act="btnDel" data-i="' + i + '">×</button></div>' +
        '<div class="row"><span class="hint" style="align-self:center">Цвет:</span>' +
        '<span class="swatches">' + swatches + '</span>' +
        '<input type="color" class="btn-color" data-btn-color="' + b.id + '" value="' + (b.color || '#c8a24a') + '" title="Свой цвет">' +
        '<button class="btn small" data-btn-color="' + b.id + '" data-hex="">сброс</button></div>' +
        '<div class="row">' +
        '<div class="field" style="max-width:170px"><label>Действие кнопки</label><select data-btn-field="action">' +
        [['goto', 'переход в сцену'], ['end', 'завершить игру'], ['none', 'только действия']].map(function (o) {
          return '<option value="' + o[0] + '"' + ((b.action || 'goto') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
        }).join('') + '</select></div>' +
        '<div class="field"><label>Сцена назначения</label><select data-btn-field="target">' + UI.sceneOpts(project, b.target) + '</select></div>' +
        '<div class="field" style="max-width:190px" title="С какой стороны карточки выходит линия связи на карте. «Авто» — как раньше: влево или вправо."><label>Выход на карте</label><select data-btn-field="mapSide">' +
        [['auto', 'авто'], ['right', 'вправо →'], ['bottom', 'вниз ↓'], ['left', 'влево ←'], ['top', 'вверх ↑']].map(function (o) {
          return '<option value="' + o[0] + '"' + ((b.mapSide || 'auto') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
        }).join('') + '</select></div>' +
        '<div class="field" style="max-width:200px"><label>Показ</label><select data-btn-field="visibility">' +
        [['always', 'всегда активна'], ['conditional', 'только при условиях'], ['disabled', 'неактивна без условий']].map(function (o) {
          return '<option value="' + o[0] + '"' + ((b.visibility || 'always') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
        }).join('') + '</select></div>' +
        '<div class="field"><label>Причина недоступности</label><input type="text" data-btn-field="reason" value="' + U.esc(b.reason || '') + '" placeholder="например: нужен ключ"></div>' +
        '</div>' +
        '<div><label class="hint">Условия</label><div data-cond-btn="' + b.id + '"></div></div>' +
        '<div><label class="hint">Действия после выбора</label><div data-act-btn="' + b.id + '"></div></div>' +
        '<div class="hint">Переводы кнопки: ' + (M.filledLangs(b, 'texts').map(function (c) { return M.langName(project, c); }).join(', ') || 'нет') + '</div>' +
        '</div>';
    });
    btnHtml += '<button class="btn" data-act="btnAdd">+ кнопка</button>';
    html += UI.collapsibleSection('Кнопки и переходы', btnHtml, {
      right: '<span class="badge">' + (sc.buttons || []).length + '</span>'
    });

    html += UI.collapsibleSection('Заметки автора (не видны игроку)',
      '<textarea data-field="notes" rows="4">' + U.esc(sc.notes || '') + '</textarea>', { collapsed: true });

    pane.innerHTML = html;
    UI.bindRichTools(pane);

    /* --- монтирование редакторов условий и действий --- */
    if (!sc.entry.conditions) sc.entry.conditions = { op: 'and', items: [] };
    UI.condEditor(pane.querySelector('[data-cond-entry]'), sc.entry.conditions, {
      project: project, onChange: function () { SG.store.touch('cond'); }
    });
    UI.actionList(pane.querySelector('[data-act-entry]'), sc.entry.actions, {
      project: project, onChange: function () { SG.store.touch('actions'); }
    });
    pane.querySelectorAll('[data-cond-btn]').forEach(function (h) {
      const b = sc.buttons.find(function (x) { return x.id === h.getAttribute('data-cond-btn'); });
      if (!b) return;
      if (!b.conditions) b.conditions = { op: 'and', items: [] };
      UI.condEditor(h, b.conditions, { project: project, onChange: function () { SG.store.touch('cond'); } });
    });
    pane.querySelectorAll('[data-act-btn]').forEach(function (h) {
      const b = sc.buttons.find(function (x) { return x.id === h.getAttribute('data-act-btn'); });
      if (b) UI.actionList(h, b.actions, { project: project, onChange: function () { SG.store.touch('actions'); } });
    });

    if (focusButton) {
      const target = pane.querySelector('[data-btn-id="' + focusButton + '"]');
      if (target) {
        target.style.outline = '2px solid var(--accent)';
        target.scrollIntoView({ block: 'center' });
        setTimeout(function () { target.style.outline = ''; }, 1600);
      }
    }

    /* --- загрузка медиа прямо из полей сцены --- */
    /* Новый файл, загруженный в сцену-локацию, сразу получает читаемое имя по её названию
       (старые файлы и файлы, взятые из медиатеки повторно, не переименовываются). */
    function renameFreshForScene(list, role, index, multi) {
      const fresh = (list && list.created) || [];
      let renamed = false;
      SG.store.edit(function () {
        fresh.forEach(function (f, k) {
          if (f.kind !== 'image') return;
          const idx = multi ? (index || 1) + k : (index || 0);
          const nn = M.withAssetExt(M.sceneAssetBase(sc, role, idx), f.name);
          if (nn && nn !== f.name) { f.name = nn; renamed = true; }
        });
      }, 'scene-upload-rename');
      return renamed;
    }

    function applyUpload(key, kind) {
      return UI.uploadMedia(project, kind).then(function (list) {
        if (!list.length) return;
        const a = list[0];
        const parts = key.split(':');
        const head = parts[0];
        const idx = Number(parts[1]);
        SG.store.edit(function () {
          if (head === 'scene-bg') sc.media.bg.asset = a.id;
          else if (head === 'scene-audio') { sc.media.audio = sc.media.audio || {}; sc.media.audio.asset = a.id; }
          else if (head === 'img') sc.media.images[idx].asset = a.id;
          else if (head === 'vid') sc.media.videos[idx].asset = a.id;
          else if (head === 'fb') sc.media.videos[idx].fallback = a.id;
        }, 'media-upload');
        if (head === 'scene-bg') renameFreshForScene(list, 'bg', 0);
        else if (head === 'img') renameFreshForScene(list, 'image', sc.media.images.length > 1 ? idx + 1 : 0);
        else if (head === 'fb') renameFreshForScene(list, 'fallback', 0);
        actions.rerender();
        SG.ui.toast('Файл добавлен: ' + a.name, 'ok');
      });
    }

    /* --- события --- */
    pane.addEventListener('change', function (e) {
      const t = e.target;
      if (t.hasAttribute('data-edit-lang')) {
        SG.store.setEditLang(t.value);
        actions.rerender();
        return;
      }
      if (t.id === 'sceneText') return;
      if (t.hasAttribute('data-field')) {
        applyField(sc, t, project, pane);
      } else if (t.hasAttribute('data-btn-text')) {
        const id = t.getAttribute('data-btn-text');
        const b = sc.buttons.find(function (x) { return x.id === id; });
        if (b) { M.setLocalized(b, 'texts', lang, t.value); SG.store.touch('button-text'); }
      } else if (t.hasAttribute('data-btn-field')) {
        const card = t.closest('[data-btn-id]');
        const b = sc.buttons.find(function (x) { return x.id === card.getAttribute('data-btn-id'); });
        if (!b) return;
        const f = t.getAttribute('data-btn-field');
        b[f] = t.type === 'checkbox' ? t.checked : t.value;
        if (f === 'visibility' && t.value === 'disabled' && !b.reason) b.reason = 'Условия не выполнены';
        SG.store.touch('button-field');
        if (f === 'action' || f === 'visibility') actions.rerender();
      } else if (t.hasAttribute('data-img-field')) {
        const row = t.closest('[data-img]');
        const i = Number(row.getAttribute('data-img'));
        sc.media.images[i][t.getAttribute('data-img-field')] = t.type === 'number' ? U.num(t.value) : t.value;
        SG.store.touch('image');
      } else if (t.hasAttribute('data-vid-field')) {
        const card = t.closest('[data-vid]');
        const i = Number(card.getAttribute('data-vid'));
        const f = t.getAttribute('data-vid-field');
        sc.media.videos[i][f] = t.type === 'checkbox' ? t.checked : t.value;
        SG.store.touch('video');
      }
    });

    pane.addEventListener('input', function (e) {
      const t = e.target;
      if (t.id === 'sceneText') {
        M.setLocalized(sc, 'texts', lang, t.value);
        SG.store.touch('scene-text');
        const prev = pane.querySelector('.rich-preview');
        if (prev) prev.innerHTML = SG.richtext.render(t.value || '—');
        return;
      }
      if (t.hasAttribute('data-field') && (t.tagName === 'TEXTAREA' || t.getAttribute('data-field') === 'title')) {
        applyField(sc, t, project, pane);
        if (t.getAttribute('data-field') === 'title' && SG.app) SG.app.renderSidebar();
      } else if (t.hasAttribute('data-btn-text')) {
        const b = sc.buttons.find(function (x) { return x.id === t.getAttribute('data-btn-text'); });
        if (b) { M.setLocalized(b, 'texts', lang, t.value); SG.store.touch('button-text'); }
      }
    });

    pane.addEventListener('click', function (e) {
      const secHead = e.target.closest('[data-sec-toggle]');
      if (secHead && !e.target.closest('button, input, select, textarea, a')) {
        secHead.parentElement.classList.toggle('collapsed');
        return;
      }

      if (e.target.getAttribute('data-act') === 'trScene') {
        if (!SG.ai.hasKey()) {
          UI.alert('Перевод через модель недоступен: не задан ключ API. Вкладка «ИИ» → «Подключение».');
          return;
        }
        const btn = e.target;
        btn.setAttribute('disabled', 'disabled');
        btn.textContent = 'перевожу…';
        SG.translate.runScene(project, sc).then(function (n) {
          if (!n) UI.alert('Все тексты этой сцены уже переведены на выбранные языки.');
          actions.rerender();
        }).catch(function (err) {
          btn.removeAttribute('disabled');
          btn.textContent = 'перевести на другие языки';
          UI.alert('Перевод не удался: ' + err.message);
        });
        return;
      }
      /* переключатель языка сцены — только кнопки-«пилюли»;
         у полей ввода редактора действий тоже есть data-lang, их трогать нельзя,
         иначе повторный рендер выбивает каретку из поля текста сообщения */
      const langBtn = e.target.closest('button[data-lang].lang-pill');
      if (langBtn) {
        SG.store.setEditLang(langBtn.getAttribute('data-lang'));
        actions.rerender();
        return;
      }

      const up = e.target.getAttribute('data-upload');
      if (up) { e.preventDefault(); applyUpload(up, e.target.getAttribute('data-kind') || 'image'); return; }

      if (e.target.getAttribute('data-act') === 'playSceneAudio') {
        const a = sc.media.audio && sc.media.audio.asset ? M.assetById(project, sc.media.audio.asset) : null;
        if (a && a.data && typeof Audio !== 'undefined') {
          const probe = new Audio(a.data);
          probe.volume = sc.media.audio.volume == null ? 1 : Math.max(0, Math.min(1, Number(sc.media.audio.volume)));
          probe.play().catch(function () { SG.ui.toast('Браузер не дал прослушать файл', 'err'); });
        }
        return;
      }

      const colorBtn = e.target.closest('[data-btn-color]');
      if (colorBtn && colorBtn !== pane) {
        const id = colorBtn.getAttribute('data-btn-color');
        const hex = colorBtn.getAttribute('data-hex') != null && colorBtn.tagName === 'BUTTON'
          ? colorBtn.getAttribute('data-hex') : colorBtn.value;
        const b = sc.buttons.find(function (x) { return x.id === id; });
        if (b) {
          SG.store.edit(function () { b.color = hex || ''; }, 'btn-color');
          actions.rerender();
        }
        return;
      }

      const act = e.target.getAttribute('data-act');
      if (!act) return;
      const i = Number(e.target.getAttribute('data-i'));
      if (act === 'improveText') {
        const ta = pane.querySelector('#sceneText');
        const stateBox = pane.querySelector('[data-improve-state]');
        const src = ta ? String(ta.value || '') : '';
        if (!src.trim()) { SG.ui.toast('Сначала напишите текст, который нужно обработать', 'err'); return; }
        if (!SG.ai.hasKey()) { SG.ui.alert('Обработка через ИИ недоступна: не задан ключ API. Вкладка «ИИ» → «Подключение».'); return; }
        const btn = e.target.closest('[data-act="improveText"]');
        if (btn) btn.setAttribute('disabled', 'disabled');
        if (stateBox) stateBox.textContent = 'обрабатываю…';
        SG.ai.improveText(src, { lang: lang }).then(function (r) {
          SG.store.edit(function () { sc.texts[lang] = r.text; }, 'ai-improve');
          if (ta) ta.value = r.text;
          const prev = pane.querySelector('.rich-preview');
          if (prev) prev.innerHTML = SG.richtext.render(r.text || '—');
          if (stateBox) stateBox.textContent = '✔ текст заменён (' + (r.model || 'ИИ') + ')';
          SG.ui.toast('Текст обработан через ИИ', 'ok');
        }).catch(function (err) {
          if (stateBox) stateBox.textContent = '✘ ' + (err && err.message ? err.message : 'ошибка');
          SG.ui.toast('ИИ не смог обработать текст: ' + (err && err.message ? err.message : 'ошибка'), 'err');
        }).then(function () { if (btn) btn.removeAttribute('disabled'); });
        return;
      }
      if (act === 'addImage' || act === 'uploadImage') {
        if (act === 'uploadImage') {
          UI.uploadMedia(project, 'image').then(function (list) {
            if (!list.length) return;
            SG.store.edit(function () {
              list.forEach(function (a) { sc.media.images.push({ asset: a.id, x: 50, y: 50, w: 40, fit: 'contain' }); });
            }, 'upload-image');
            const totalImgs = sc.media.images.length;
            renameFreshForScene(list, 'image', totalImgs > 1 ? totalImgs - list.length + 1 : 0, totalImgs > 1);
            actions.rerender();
          });
          return;
        }
        SG.store.edit(function () { sc.media.images.push({ asset: null, x: 50, y: 50, w: 40, fit: 'contain' }); }, 'add-image');
        actions.rerender();
      } else if (act === 'delImage') {
        SG.store.edit(function () { sc.media.images.splice(i, 1); }, 'del-image');
        actions.rerender();
      } else if (act === 'addVideo') {
        SG.store.edit(function () {
          sc.media.videos.push({ asset: null, x: 50, y: 50, w: 80, loop: false, muted: true, autoplay: true, onEnd: 'stop', target: null, fallback: null });
        }, 'add-video');
        actions.rerender();
      } else if (act === 'delVideo') {
        SG.store.edit(function () { sc.media.videos.splice(i, 1); }, 'del-video');
        actions.rerender();
      } else if (act === 'btnAdd') {
        SG.store.edit(function () { sc.buttons.push(M.newButton(lang === defLang ? 'Дальше' : '')); }, 'btn-add');
        actions.rerender();
      } else if (act === 'btnDel') {
        SG.store.edit(function () { sc.buttons.splice(i, 1); }, 'btn-del');
        actions.rerender();
      } else if (act === 'btnDup') {
        SG.store.edit(function () {
          const copy = U.clone(sc.buttons[i]);
          copy.id = U.uid('btn');
          sc.buttons.splice(i + 1, 0, copy);
        }, 'btn-dup');
        actions.rerender();
      } else if (act === 'btnUp' && i > 0) {
        SG.store.edit(function () { const t = sc.buttons[i - 1]; sc.buttons[i - 1] = sc.buttons[i]; sc.buttons[i] = t; }, 'btn-move');
        actions.rerender();
      } else if (act === 'btnDown' && i < sc.buttons.length - 1) {
        SG.store.edit(function () { const t = sc.buttons[i + 1]; sc.buttons[i + 1] = sc.buttons[i]; sc.buttons[i] = t; }, 'btn-move');
        actions.rerender();
      } else if (act === 'copyBase') {
        const area = pane.querySelector('#sceneText');
        const val = area ? area.value : '';
        M.setLocalized(sc, 'texts', lang, baseText);
        SG.store.touch('copy-base');
        actions.rerender();
        void val;
      } else if (act === 'copy') {
        SG.store.edit(function () {
          const copy = U.clone(sc);
          copy.id = U.uid('scene');
          copy.title = sc.title + ' (копия)';
          copy.pos = { x: sc.pos.x + 40, y: sc.pos.y + 40 };
          if (SG.store.view.snapGrid && SG.views.map && SG.views.map.gridCell) {
            const cell = SG.views.map.gridCell();
            copy.pos.x = Math.round(copy.pos.x / cell) * cell;
            copy.pos.y = Math.round(copy.pos.y / cell) * cell;
          }
          project.scenes.push(copy);
          SG.store.view.sceneId = copy.id;
        }, 'scene-copy');
        actions.rerender();
      } else if (act === 'delete') {
        actions.deleteScene(sc.id);
      } else if (act === 'preview') {
        const rt = SG.createRuntime(project);
        const api = UI.modal({
          title: 'Предпросмотр сцены: ' + sc.title + ' — окно можно растянуть за правый нижний угол',
          body: '<div class="preview-stage" id="__prev"></div>',
          footer: false, className: 'modal-preview', resizable: true
        });
        SG.PlayerUI.create({ root: api.body.querySelector('#__prev'), project: project, rt: rt, mode: 'test' });
        rt.start(sc.id);
      }
    });
  };

  function applyField(sc, t, project, pane) {
    const f = t.getAttribute('data-field');
    let v;
    if (t.type === 'checkbox') v = t.checked;
    else if (t.type === 'number') v = U.num(t.value);
    else v = t.value;
    if (f === 'isStart') {
      SG.store.edit(function (p) { p.start = t.checked ? sc.id : (p.start === sc.id ? null : p.start); }, 'set-start');
      if (SG.app) SG.app.renderSidebar();
      return;
    }
    if (f === 'tags') v = v.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
    if (f === 'media.bg.asset' || f === 'media.audio.asset') v = v || null;
    if (f === 'chapter') v = v || null;
    setPath(sc, f, v);
    if (f === 'title' && pane) {
      const h2 = pane.querySelector('h2');
      if (h2) h2.textContent = v;
    }
    SG.store.touch('field:' + f);
  }

  SG.views = SG.views || {};
  SG.views.scene = V;
})();

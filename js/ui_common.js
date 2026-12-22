/* StoryGame Builder — общие элементы интерфейса */
(function () {
  const SG = window.SG, U = SG.util, M = SG.model;
  const UI = {};

  UI.toast = function (msg, kind) {
    let host = document.getElementById('toasts');
    if (!host) {
      host = document.createElement('div');
      host.id = 'toasts';
      document.body.appendChild(host);
    }
    const el = document.createElement('div');
    el.className = 'toast' + (kind ? ' ' + kind : '');
    el.textContent = msg;
    host.appendChild(el);
    setTimeout(function () {
      el.style.transition = 'opacity .3s';
      el.style.opacity = '0';
      setTimeout(function () { el.remove(); }, 320);
    }, kind === 'err' ? 5200 : 2800);
  };

  UI.modal = function (opts) {
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML =
      '<div class="modal' + (opts.className ? ' ' + U.esc(opts.className) : '') + (opts.resizable ? ' resizable' : '') + '">' +
      '<div class="modal-head">' + U.esc(opts.title || '') + '<button class="x" data-close>×</button></div>' +
      '<div class="modal-body"></div>' +
      (opts.footer === false ? '' : '<div class="modal-foot"></div>') +
      (opts.resizable ? '<div class="modal-resize" title="Потяните, чтобы изменить размер"></div>' : '') +
      '</div>';
    const modalEl = back.querySelector('.modal');
    const body = back.querySelector('.modal-body');
    if (typeof opts.body === 'string') body.innerHTML = opts.body;
    else if (opts.body) body.appendChild(opts.body);
    const foot = back.querySelector('.modal-foot');
    const api = {
      root: back, body: body,
      close: function () { back.remove(); document.removeEventListener('keydown', onKey); }
    };
    if (foot) {
      (opts.buttons || [{ label: 'Закрыть', kind: 'ghost' }]).forEach(function (b) {
        const el = document.createElement('button');
        el.className = 'btn ' + (b.kind || '');
        el.textContent = b.label;
        el.onclick = function () {
          if (b.onClick && b.onClick(api) === false) return;
          if (b.close !== false) api.close();
        };
        foot.appendChild(el);
      });
    }
    function onKey(e) { if (e.key === 'Escape') api.close(); }
    back.querySelector('[data-close]').onclick = api.close;
    back.addEventListener('mousedown', function (e) { if (e.target === back) api.close(); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(back);
    if (opts.resizable) {
      const grip = back.querySelector('.modal-resize');
      if (grip) grip.addEventListener('mousedown', function (e) {
        e.preventDefault();
        e.stopPropagation();
        const r = modalEl.getBoundingClientRect();
        const sx = e.clientX, sy = e.clientY, sw = r.width, sh = r.height;
        const maxW = Math.max(320, window.innerWidth - 24), maxH = Math.max(260, window.innerHeight - 24);
        function move(ev) {
          const w = Math.max(420, Math.min(maxW, sw + ev.clientX - sx));
          const h = Math.max(320, Math.min(maxH, sh + ev.clientY - sy));
          modalEl.style.width = w + 'px';
          modalEl.style.height = h + 'px';
        }
        function up() {
          document.removeEventListener('mousemove', move);
          document.removeEventListener('mouseup', up);
        }
        document.addEventListener('mousemove', move);
        document.addEventListener('mouseup', up);
      });
    }
    if (opts.onMount) opts.onMount(api);
    return api;
  };

  UI.confirm = function (text, okLabel) {
    return new Promise(function (res) {
      let done = false;
      const finish = function (v) { if (!done) { done = true; res(v); } };
      UI.modal({
        title: 'Подтверждение',
        body: '<p>' + U.esc(text) + '</p>',
        buttons: [
          { label: 'Отмена', kind: 'ghost', onClick: function () { finish(false); } },
          { label: okLabel || 'OK', kind: 'primary', onClick: function () { finish(true); } }
        ],
        onMount: function (api) {
          const close = api.close;
          api.close = function () { close(); finish(false); };
        }
      });
    });
  };

  /* Информационное окно с одной кнопкой */
  UI.alert = function (text, title) {
    return new Promise(function (res) {
      let done = false;
      const finish = function () { if (!done) { done = true; res(true); } };
      UI.modal({
        title: title || 'Сообщение',
        body: '<p>' + U.esc(text) + '</p>',
        buttons: [{ label: 'Понятно', kind: 'primary', onClick: finish }],
        onMount: function (api) {
          const close = api.close;
          api.close = function () { close(); finish(); };
        }
      });
    });
  };

  UI.prompt = function (title, label, def) {
    return new Promise(function (res) {
      let done = false;
      const finish = function (v) { if (!done) { done = true; res(v); } };
      UI.modal({
        title: title,
        body: '<div class="field"><label>' + U.esc(label) + '</label><input type="text" id="__p" value="' + U.esc(def || '') + '"></div>',
        buttons: [
          { label: 'Отмена', kind: 'ghost', onClick: function () { finish(null); } },
          { label: 'OK', kind: 'primary', onClick: function (api) { finish(api.body.querySelector('#__p').value); } }
        ],
        onMount: function (api) {
          const close = api.close;
          api.close = function () { close(); finish(null); };
          const inp = api.body.querySelector('#__p');
          inp.focus(); inp.select();
          inp.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') { finish(inp.value); api.close(); }
          });
        }
      });
    });
  };

  /* Подпись пункта списка — всегда текст: объект по языкам, число или строка превращаются
     в читаемое название, поэтому «[object Object]» в выпадающих списках не появится. */
  UI.optionLabel = function (o) {
    const raw = (o && typeof o === 'object' && o.label != null) ? o.label
      : (o && typeof o === 'object' && o.name != null ? o.name : o);
    const text = M.textOf(raw);
    if (String(text).trim()) return text;
    return (o && typeof o === 'object' && o.id != null) ? String(o.id) : '';
  };
  UI.options = function (list, selected, emptyLabel) {
    let html = emptyLabel ? '<option value="">' + U.esc(emptyLabel) + '</option>' : '';
    (list || []).forEach(function (o) {
      const val = (o && typeof o === 'object' && o.id != null) ? o.id : o;
      const label = UI.optionLabel(o);
      html += '<option value="' + U.esc(val) + '"' + (String(val) === String(selected) ? ' selected' : '') + '>' + U.esc(label) + '</option>';
    });
    return html;
  };

  /* Варианты вписывания фона и картинок. Значения хранятся по-английски (cover, contain…),
     а подписи — на языке интерфейса: иначе автор видел в списке «cover» и не понимал, что это. */
  UI.BG_FITS = [
    ['cover', 'Заполнить'],
    ['contain', 'Вписать'],
    ['stretch', 'Растянуть'],
    ['auto', 'Как есть'],
    ['center', 'По центру, края в темноту']
  ];
  UI.IMAGE_FITS = [
    ['contain', 'Вписать'],
    ['cover', 'Заполнить'],
    ['fill', 'Растянуть']
  ];
  UI.fitOpts = function (kind, sel) {
    const list = kind === 'image' ? UI.IMAGE_FITS : UI.BG_FITS;
    const v = sel || (kind === 'image' ? 'contain' : 'cover');
    return list.map(function (o) {
      return '<option value="' + o[0] + '"' + (o[0] === v ? ' selected' : '') + '>' + U.esc(o[1]) + '</option>';
    }).join('');
  };
  /* Пояснение только к выбранному варианту — чтобы автор понимал, что получится */
  UI.fitHint = function (v) {
    const notes = {
      center: 'Картинка по центру заданной высоты, по бокам — её смазанные края, уходящие в темноту. Высоту задаёт поле «Высота фона по центру» во вкладке «Интерфейс».'
    };
    return notes[v] ? '<div class="hint" style="margin-top:4px">' + U.esc(notes[v]) + '</div>' : '';
  };

  UI.paramOpts = function (p, sel) {
    const lang = M.defaultLang(p);
    return UI.options((p.params || []).map(function (x) {
      const mark = x.color ? '● ' : '';
      const nm = M.paramName(p, x, lang) || x.id;
      return { id: x.id, label: mark + nm + ' (' + x.type + ')' };
    }), sel, '— параметр —');
  };
  UI.itemOpts = function (p, sel, category) {
    const lang = M.defaultLang(p);
    const catNames = { item: 'предмет', skill: 'навык', achievement: 'достижение', status: 'изменение' };
    const list = (p.items || []).filter(function (x) {
      /* выбранный элемент показываем всегда, даже если его категория другая:
         иначе смена типа действия молча сбрасывала бы ссылку */
      return !category || x.category === category || x.id === sel;
    });
    return UI.options(list.map(function (x) {
      /* без названия — показываем категорию и id, чтобы пункт нельзя было спутать */
      const nm = M.itemName(p, x, lang) || ('[' + (x.id || '?') + ']');
      const other = category && x.category !== category;
      return { id: x.id, label: M.textOf(nm) + (other ? ' (' + (catNames[x.category] || 'другой раздел') + ')' : '') };
    }), sel, '— ' + (catNames[category] || 'элемент') + ' —');
  };
  UI.actionGroupOpts = function (p, sel) {
    return UI.options((p.actionGroups || []).map(function (g) {
      return { id: g.id, label: M.actionGroupName(g) + ' · ' + (g.actions || []).length + ' действ.' };
    }), sel, '— группа —');
  };
  UI.sceneOpts = function (p, sel) {
    return UI.options((p.scenes || []).map(function (x) { return { id: x.id, label: x.title }; }), sel, '— сцена —');
  };
  UI.assetOpts = function (p, sel, kind) {
    return UI.options((p.assets || []).filter(function (a) { return !kind || a.kind === kind; })
      .map(function (a) {
        const g = M.groupById(p, a.group);
        return { id: a.id, label: (g ? g.name + ' / ' : '') + a.name };
      }), sel, '— ресурс —');
  };
  UI.chapterOpts = function (p, sel) {
    return UI.options((p.chapters || []).map(function (c) { return { id: c.id, label: c.name }; }), sel, '— без главы —');
  };
  UI.groupOpts = function (p, sel) {
    return UI.options((p.mediaGroups || []).map(function (g) { return { id: g.id, label: g.name }; }), sel, '— без каталога —');
  };
  UI.langOpts = function (p, sel) {
    return UI.options(M.langList(p).map(function (l) { return { id: l.code, label: l.name + ' (' + l.code + ')' }; }), sel);
  };
  UI.catOpts = function (p, sel, withEmpty) {
    const list = M.ITEM_CATEGORIES.map(function (c) { return { id: c.id, label: c.label }; });
    /* старая категория «Изменения» больше не предлагается, но у старых элементов выбор не слетает */
    if (sel === 'status') list.push({ id: 'status', label: 'Изменения (устаревшее)' });
    if (withEmpty) list.unshift({ id: '', label: '-- без раздела --' });
    return UI.options(list, sel);
  };

  /* поле выбора ресурса с кнопкой загрузки */
  UI.assetField = function (p, value, kind, key, opts) {
    opts = opts || {};
    return '<span class="asset-field">' +
      '<select data-asset-select="' + U.esc(key) + '"' + (opts.attrs || '') + '>' + UI.assetOpts(p, value, kind) + '</select>' +
      '<button class="btn small up" type="button" data-upload="' + U.esc(key) + '" data-kind="' + (kind || 'image') + '" title="Загрузить файл">↑</button>' +
      '</span>';
  };

  /* Место под изображение: картинка, если файл выбран, иначе заглушка. */
  UI.imgBox = function (p, assetId, opts) {
    opts = opts || {};
    const a = assetId ? SG.model.assetById(p, assetId) : null;
    const has = !!(a && a.data);
    return '<div class="img-box' + (opts.cls ? ' ' + opts.cls : '') + '"' +
      (opts.style ? ' style="' + opts.style + '"' : '') + '>' +
      (has ? '<img src="' + a.data + '" alt="' + U.esc(a.name || '') + '"' +
             ' data-zoom-img="1" data-zoom-cap="' + U.esc(a.name || opts.caption || '') + '"' +
             ' title="\u041e\u0442\u043a\u0440\u044b\u0442\u044c \u0432 \u043f\u043e\u043b\u043d\u043e\u043c \u0440\u0430\u0437\u043c\u0435\u0440\u0435">'
           : U.imgPlaceholder(opts.caption || '', opts.emptyCls)) +
      '</div>';
  };

  /* загрузка файлов в проект: возвращает промис со списком созданных ресурсов */
  /* Диалог «да/нет» на Promise: крестик или Esc считаются отказом */
  UI.ask = function (opts) {
    return new Promise(function (resolve) {
      let done = false;
      const fin = function (v) { if (!done) { done = true; resolve(v); } };
      const api = UI.modal({
        title: opts.title,
        body: opts.body,
        buttons: [
          { label: opts.cancelLabel || 'Отмена', kind: 'ghost', onClick: function () { fin(false); } },
          { label: opts.okLabel || 'OK', kind: opts.okKind || 'primary', onClick: function () { fin(true); } }
        ]
      });
      const close = api.close;
      api.close = function () { fin(false); close(); };
    });
  };

  /* Предупреждение о видео крупнее 800 точек */
  UI.videoWarning = function (draft) {
    const size = draft.width && draft.height ? draft.width + '×' + draft.height : 'неизвестное разрешение';
    return UI.ask({
      title: 'Крупное видео',
      okLabel: 'Всё равно добавить',
      cancelLabel: 'Не добавлять',
      body: '<p><b>' + U.esc(draft.name) + '</b> — ' + U.esc(size) + ' пикселей, вес ' + U.bytes(draft.size || 0) + '.</p>' +
        '<p style="margin-top:8px">Видео с разрешением свыше 800 точек нагрузят игру лишним весом: ' +
        'файл лежит внутри сборки и загружается целиком у каждого игрока.</p>' +
        '<p style="margin-top:8px">Лучше уменьшить до 800 точек по большей стороне или снизить битрейт.</p>'
    });
  };

  /* Просмотр картинки во весь экран в самом конструкторе:
     клик по любому изображению, закрытие — клик по фону или Esc */
  UI.lightbox = function (src, caption) {
    const old = document.querySelector('.lb-back');
    if (old) old.remove();
    const back = document.createElement('div');
    back.className = 'lb-back';
    back.innerHTML = '<figure><img src="' + src + '" alt="' + U.esc(caption || '') + '">' +
      (caption ? '<figcaption>' + U.esc(caption) + '</figcaption>' : '') +
      '<div class="lb-hint">клик по фону или Esc — закрыть</div></figure>';
    const onKey = function (e) { if (e.key === 'Escape') close(); };
    const close = function () {
      document.removeEventListener('keydown', onKey);
      back.remove();
    };
    back.addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    document.body.appendChild(back);
    return close;
  };

  document.addEventListener('click', function (e) {
    const img = e.target.closest && e.target.closest('img[data-zoom-img]');
    if (!img) return;
    e.preventDefault();
    UI.lightbox(img.getAttribute('src'), img.getAttribute('data-zoom-cap') || '');
  });

  UI.audioWarning = function (draft) {
    const secs = draft.duration ? Math.round(draft.duration * 10) / 10 + ' сек' : 'длительность неизвестна';
    return UI.ask({
      title: 'Длинное аудио',
      okLabel: 'Всё равно добавить',
      cancelLabel: 'Не добавлять',
      body: '<p><b>' + U.esc(draft.name) + '</b> — ' + U.esc(secs) + ', вес ' + U.bytes(draft.size || 0) + '.</p>' +
        '<p style="margin-top:8px">Звук лежит внутри сборки целиком: для коротких фраз это удобно, ' +
        'для длинных записей — лишний вес у каждого игрока.</p>' +
        '<p style="margin-top:8px">Обычно хватает фразы на 1–3 секунды в формате mp3 или ogg.</p>'
    });
  };

  /* Положить уже разобранные импортом файлы (drafts из SG.imaging.importFiles) в медиатеку.
     Если файл с таким именем и типом уже есть — второй раз не грузим: в выбранное место
     возвращается существующий ресурс (пункт «повторная загрузка не плодит дубликаты»).
     В массив результата кладём .created (новые) и .reused (взятые из медиатеки). */
  UI.ingestDrafts = function (project, drafts, opts) {
    opts = opts || {};
    const added = [], created = [], reused = [];
    let squeezed = 0;
    (drafts || []).forEach(function (d) {
      const same = M.findAssetByName(project, d.name, d.kind);
      if (same) { reused.push(same); added.push(same); return; }
      const a = {
        id: U.uid('media'), name: d.name, kind: d.kind, mime: d.mime || '',
        size: d.size || 0, data: d.data, group: opts.group || null, addedAt: U.nowIso(),
        /* прозрачность нужна для правил иконок инвентаря */
        hasAlpha: d.mime === 'image/png'
      };
      if (d.width) { a.width = d.width; a.height = d.height; }
      if (d.resized) squeezed++;
      SG.store.edit(function (p) { p.assets.push(a); }, 'asset-add');
      created.push(a); added.push(a);
      if (SG.folder) SG.folder.onAssetAdded(a);
    });
    added.created = created;
    added.reused = reused;
    if (!opts.silent) {
      if (created.length) {
        UI.toast('Загружено файлов: ' + created.length +
          (squeezed ? ' · сжато до ' + SG.imaging.MAX_IMAGE + ' px: ' + squeezed : '') +
          (reused.length ? ' · уже были в медиатеке: ' + reused.length : ''), 'ok');
      } else if (reused.length) {
        UI.toast(reused.length === 1
          ? 'Файл уже есть в медиатеке — использован существующий: «' + reused[0].name + '»'
          : 'Файлы уже есть в медиатеке — использованы существующие: ' + reused.length, 'ok');
      }
    }
    return added;
  };

  UI.uploadMedia = function (project, kind, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.multiple = true;
      inp.accept = kind === 'video' ? 'video/*' : (kind === 'audio' ? 'audio/*' : (kind === 'any' ? 'image/*,video/*,audio/*' : 'image/*'));
      inp.style.display = 'none';
      document.body.appendChild(inp);
      inp.onchange = function () {
        const files = Array.from(inp.files || []);
        inp.remove();
        if (!files.length) return resolve([]);
        const empty = [];
        empty.created = []; empty.reused = [];
        SG.imaging.importFiles(files, {
          warnVideo: UI.videoWarning,
          warnAudio: UI.audioWarning,
          onError: function (err) { UI.toast('Ошибка загрузки: ' + err.message, 'err'); }
        }).then(function (drafts) {
          resolve(UI.ingestDrafts(project, drafts, opts));
        }).catch(function (err) {
          UI.toast('Ошибка загрузки: ' + err.message, 'err');
          resolve(empty);
        });
      };
      inp.click();
    });
  };

  /* панель мини-разметки для текстового поля */
  UI.richTools = function (targetId) {
    return '<div class="rich-tools">' +
      '<button type="button" class="btn small" data-rich="bold" data-rich-for="' + targetId + '" title="Жирный (**текст**)"><b>Ж</b></button>' +
      '<button type="button" class="btn small" data-rich="italic" data-rich-for="' + targetId + '" title="Курсив (*текст*)"><i>К</i></button>' +
      '<button type="button" class="btn small" data-rich="underline" data-rich-for="' + targetId + '" title="Подчёркнутый (__текст__)"><u>Ч</u></button>' +
      '<span class="hint">' + U.esc(SG.richtext.HINTS) + '</span></div>';
  };

  UI.bindRichTools = function (host) {
    host.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-rich]');
      if (!btn) return;
      e.preventDefault();
      const area = host.querySelector('#' + btn.getAttribute('data-rich-for')) ||
        document.getElementById(btn.getAttribute('data-rich-for'));
      if (!area) return;
      const res = SG.richtext.wrap(area.value, area.selectionStart, area.selectionEnd, btn.getAttribute('data-rich'));
      area.value = res.value;
      area.focus();
      area.setSelectionRange(res.caretStart, res.caretEnd);
      area.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };

  /* ---------- редактор условий ---------- */
  function nodeAt(root, path) {
    if (!path) return root;
    let n = root;
    const parts = path.split('.').map(Number);
    for (let i = 0; i < parts.length; i++) {
      if (!n.items) return null;
      n = n.items[parts[i]];
      if (!n) return null;
    }
    return n;
  }
  function ensureGroups(cond) {
    if (!cond) return { op: 'and', items: [] };
    if (!cond.items) cond.items = [];
    cond.items.forEach(function (it) { if (it && it.op) ensureGroups(it); });
    return cond;
  }

  function valueControl(it, project) {
    if (it.t === 'flag') {
      return '<select data-role="value"><option value="true"' + (it.value !== false ? ' selected' : '') + '>да</option>' +
        '<option value="false"' + (it.value === false ? ' selected' : '') + '>нет</option></select>';
    }
    if (it.t === 'param') {
      const p = M.paramById(project, it.id);
      if (p && p.type === 'boolean') {
        return '<select data-role="value"><option value="true"' + (it.value !== false ? ' selected' : '') + '>да</option>' +
          '<option value="false"' + (it.value === false ? ' selected' : '') + '>нет</option></select>';
      }
      if (p && p.type === 'enum') return '<select data-role="value">' + UI.options(p.options || [], it.value) + '</select>';
      if (p && p.type === 'text') return '<input type="text" data-role="value" value="' + U.esc(it.value == null ? '' : it.value) + '" style="min-width:140px">';
      return '<input type="number" data-role="value" value="' + U.esc(it.value == null ? 0 : it.value) + '">';
    }
    return '<input type="number" data-role="value" value="' + U.esc(it.value == null ? 1 : it.value) + '">';
  }

  function condRow(it, path, ctx) {
    const project = ctx.project;
    const t = it.t || 'param';
    let idCtrl;
    if (t === 'param') idCtrl = '<select data-role="id">' + UI.paramOpts(project, it.id) + '</select>';
    else if (t === 'item') idCtrl = '<select data-role="id">' + UI.itemOpts(project, it.id) + '</select>';
    else if (t === 'visited') idCtrl = '<select data-role="id">' + UI.sceneOpts(project, it.id) + '</select>';
    else idCtrl = '<input type="text" data-role="id" value="' + U.esc(it.id || 'flag') + '" style="min-width:110px" placeholder="имя признака">';
    const cmpCtrl = t === 'flag' ? '' : '<select data-role="cmp">' + UI.options(SG.cond.OPS, it.cmp || '==') + '</select>';
    return '<div class="cond-row" data-path="' + path + '" data-row="1">' +
      '<select data-role="t">' +
      '<option value="param"' + (t === 'param' ? ' selected' : '') + '>параметр</option>' +
      '<option value="item"' + (t === 'item' ? ' selected' : '') + '>предмет</option>' +
      '<option value="visited"' + (t === 'visited' ? ' selected' : '') + '>посещение сцены</option>' +
      '<option value="flag"' + (t === 'flag' ? ' selected' : '') + '>признак</option>' +
      '</select>' + idCtrl + cmpCtrl + valueControl(it, project) +
      '<button class="del" data-act="delRow" title="Удалить">×</button></div>';
  }

  function condGroup(cond, path, ctx, depth) {
    cond = ensureGroups(cond);
    const op = cond.op === 'or' ? 'or' : 'and';
    let html = '<div class="cond-group" data-path="' + path + '" data-group="1">' +
      '<div class="cond-head">' +
      '<select data-role="op" style="width:auto"><option value="and"' + (op === 'and' ? ' selected' : '') + '>И (все)</option>' +
      '<option value="or"' + (op === 'or' ? ' selected' : '') + '>ИЛИ (любое)</option></select>' +
      '<button class="btn small" data-act="addCond" data-path="' + path + '">+ условие</button>' +
      '<button class="btn small" data-act="addGroup" data-path="' + path + '">+ группа</button>' +
      (depth > 0 ? '<button class="btn small danger" data-act="delGroup" data-path="' + path + '">удалить группу</button>' : '') +
      '</div>';
    if (!cond.items.length) html += '<div class="hint">Условий нет — элемент доступен всегда.</div>';
    cond.items.forEach(function (it, i) {
      const p = path ? path + '.' + i : String(i);
      html += it && it.op ? condGroup(it, p, ctx, depth + 1) : condRow(it || {}, p, ctx);
    });
    return html + '</div>';
  }

  UI.condEditor = function (host, cond, ctx) {
    host.classList.add('cond-editor');
    host.setAttribute('data-cond-host', '1');
    const state = { cond: ensureGroups(cond) };
    function rerender() { host.innerHTML = condGroup(state.cond, '', ctx, 0); }
    function lookup(el) {
      const holder = el.closest('[data-row], [data-group]');
      if (!holder) return null;
      return nodeAt(state.cond, holder.getAttribute('data-path') || '');
    }

    host.addEventListener('change', function (e) {
      const role = e.target.getAttribute('data-role');
      if (!role) return;
      /* условие может жить внутри строки действия — наверх его события не отдаём */
      e.stopPropagation();
      const node = lookup(e.target);
      if (!node) return;
      const v = e.target.value;
      if (role === 'op') node.op = v === 'or' ? 'or' : 'and';
      else if (role === 't') {
        node.t = v; node.cmp = '=='; node.id = null; node.value = v === 'flag' ? true : 1;
      } else if (role === 'id') {
        node.id = v;
        const p = v && M.paramById(ctx.project, v);
        if (p && p.type === 'boolean') node.value = true;
        else if (p && p.type === 'enum') node.value = (p.options || [''])[0];
        else if (p && p.type === 'text') node.value = '';
      } else if (role === 'cmp') node.cmp = v;
      else if (role === 'value') {
        node.value = (v === 'true') ? true : (v === 'false') ? false
          : (e.target.type === 'number' && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v);
      }
      rerender();
      if (ctx.onChange) ctx.onChange(state.cond);
    });

    host.addEventListener('click', function (e) {
      const act = e.target.getAttribute('data-act');
      if (!act) return;
      e.preventDefault();
      e.stopPropagation();
      const path = e.target.getAttribute('data-path') || '';
      if (act === 'addCond') {
        const g = nodeAt(state.cond, path);
        const fp = (ctx.project.params || [])[0], fs = (ctx.project.scenes || [])[0];
        g.items = g.items || [];
        if (fp) g.items.push({ t: 'param', id: fp.id, cmp: '>=', value: 1 });
        else if (fs) g.items.push({ t: 'visited', id: fs.id, cmp: '>=', value: 1 });
        else g.items.push({ t: 'flag', id: 'flag', value: true });
      } else if (act === 'addGroup') {
        const g = nodeAt(state.cond, path);
        g.items = g.items || [];
        g.items.push({ op: 'or', items: [] });
      } else if (act === 'delRow') {
        const holder = e.target.closest('[data-row]');
        const p = holder.getAttribute('data-path').split('.');
        const idx = Number(p.pop());
        const parent = nodeAt(state.cond, p.join('.'));
        if (parent && parent.items) parent.items.splice(idx, 1);
      } else if (act === 'delGroup') {
        const p = path.split('.');
        const idx = Number(p.pop());
        const parent = nodeAt(state.cond, p.join('.'));
        if (parent && parent.items) parent.items.splice(idx, 1);
      } else return;
      rerender();
      if (ctx.onChange) ctx.onChange(state.cond);
    });

    rerender();
    return state.cond;
  };

  /* ---------- редактор действий ---------- */
  UI.actionList = function (host, list, ctx) {
    const project = ctx.project;
    const langs = M.langList(project);
    const audioAssets = function () {
      return (project.assets || []).filter(function (x) { return x.kind === 'audio'; });
    };
    function rerender() {
      /* Поиск по предметам и фокус переживают перерисовку строки: автор вводит слово,
         выбирает найденный предмет из списка — поле поиска и найденный список остаются
         на месте (раньше после выбора поиск сбрасывался и результаты терялись). */
      const activeEl = document.activeElement;
      const activeRow = (activeEl && host.contains(activeEl) && activeEl.closest) ? activeEl.closest('[data-i]') : null;
      const focusIdx = activeRow ? activeRow.getAttribute('data-i') : null;
      const focusRole = (activeRow && activeEl.getAttribute) ? activeEl.getAttribute('data-role') : null;
      const keptFilters = {};
      host.querySelectorAll('[data-role="idFilter"]').forEach(function (inp) {
        const r = inp.closest('[data-i]');
        if (r && String(inp.value || '').trim()) keptFilters[r.getAttribute('data-i')] = inp.value;
      });
      let html = '';
      if (!list.length) html += '<div class="hint">Действий нет.</div>';
      list.forEach(function (a, i) {
        let fields = '';
        if (a.t === 'param') {
          const hasCond = !!a.cond;
          fields = '<select data-role="id">' + UI.paramOpts(project, a.id) + '</select>' +
            '<select data-role="op">' + ['set', 'add', 'sub', 'mul'].map(function (o) {
              return '<option value="' + o + '"' + (a.op === o ? ' selected' : '') + '>' +
                ({ set: '=', add: '+', sub: '−', mul: '×' })[o] + '</option>';
            }).join('') + '</select>' +
            '<input type="text" data-role="value" value="' + U.esc(a.value == null ? 0 : a.value) + '" style="min-width:170px"' +
            ' placeholder="число или формула: 50 - [Выносливость]" title="Число или формула. В квадратных скобках — имя параметра (его значение) или элемента (его количество): 50 - [Выносливость], [Фонарик] * 2">' +
            '<label class="chk" title="Действие выполняется только при выполнении условия; можно задать значение «иначе»"><input type="checkbox" data-role="condOn"' + (hasCond ? ' checked' : '') + '> по условию</label>' +
            (hasCond
              ? '<input type="text" data-role="elseValue" value="' + U.esc(a.elseValue == null ? '' : a.elseValue) + '" style="min-width:170px"' +
                ' placeholder="иначе (пусто — не менять)" title="Значение или формула, если условие НЕ выполнено. Пустое поле — действие пропускается">' +
                '<div class="act-cond"><div class="hint">Условие выполнения действия:</div><div data-act-cond="' + i + '"></div></div>'
              : '') +
            '<span class="help-tip" tabindex="0" role="img" aria-label="Подсказка по формулам" title="Формула: + − × ÷, скобки; [Имя] — параметр или элемент. Пример: если Выносливость &gt; 0, то Здоровье − (50 − [Выносливость]); иначе — другое значение.">?</span>';
        } else if (SG.act.isItemKind(a.t)) {
          const itemObj = a.id ? M.itemById(project, a.id) : null;
          const isItem = !!(itemObj && itemObj.category === 'item');
          const hasMsgEditor = isItem && (a.op === 'give' || a.op === 'take');
          const textsNow = (a.texts && typeof a.texts === 'object') ? a.texts : {};
          const textsEmpty = !Object.keys(textsNow).length;
          const msgBlock = hasMsgEditor
            ? '<div class="act-loc act-itemmsg">' +
              '<div class="hint">Сообщение игроку: {name} — название предмета, {n} — количество штук. Очистите поле, чтобы не выводить сообщение.</div>' +
              langs.map(function (l) {
                const has = Object.prototype.hasOwnProperty.call(textsNow, l.code);
                const val = has ? textsNow[l.code] : (textsEmpty ? SG.act.itemMsgDefault(a.op, l.code) : '');
                return '<div class="loc-row"><span class="loc-code">' + U.esc(l.code) + '</span>' +
                  '<textarea rows="2" data-role="itemmsg" data-lang="' + U.esc(l.code) + '"' +
                  ' placeholder="Получен предмет: {name}, {n} шт.">' + U.esc(val == null ? '' : val) + '</textarea></div>';
              }).join('') + '</div>'
            : '';
          /* поиск по фрагменту названия или id: длинный список предметов больше не надо листать целиком */
          fields = '<input type="text" class="act-item-search" data-role="idFilter" autocomplete="off"' +
            ' placeholder="поиск: часть названия или id" title="Начните вводить слово — в списке останутся только подходящие элементы">' +
            '<select data-role="id" data-filterable="1">' + UI.itemOpts(project, a.id, a.t) + '</select>' +
            '<span class="hint act-item-count" data-role="idCount"></span>' +
            '<select data-role="op">' + ['give', 'take', 'set'].map(function (o) {
              return '<option value="' + o + '"' + (a.op === o ? ' selected' : '') + '>' +
                ({ give: 'выдать', take: 'забрать', set: '=' })[o] + '</option>';
            }).join('') + '</select>' +
            '<input type="number" data-role="value" value="' + U.esc(a.value == null ? 1 : a.value) + '" style="min-width:70px">' +
            msgBlock;
        } else if (a.t === 'flag') {
          fields = '<input type="text" data-role="id" value="' + U.esc(a.id || '') + '" placeholder="имя признака" style="min-width:120px">' +
            '<select data-role="value"><option value="true"' + (a.value !== false ? ' selected' : '') + '>да</option>' +
            '<option value="false"' + (a.value === false ? ' selected' : '') + '>нет</option></select>';
        } else if (a.t === 'goto') {
          fields = '<select data-role="id">' + UI.sceneOpts(project, a.id) + '</select>';
        } else if (a.t === 'look') {
          const slot = a.slot || 'portrait';
          const textSlot = slot === 'name' || slot === 'role';
          const detSlot = slot === 'detail';
          const detList = (project.character && project.character.details) || [];
          fields = '<select data-role="slot">' +
            [['portrait', 'лицо'], ['avatar', 'аватар'], ['full', 'полный образ'],
             ['clothing', 'одежда'], ['detail', 'деталь'], ['name', 'имя'], ['role', 'роль']]
              .map(function (o) {
                return '<option value="' + o[0] + '"' + (slot === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
              }).join('') + '</select>' +
            (detSlot ? '<select data-role="detail">' + detList.map(function (d) {
              return '<option value="' + U.esc(d.id) + '"' + (a.detail === d.id ? ' selected' : '') + '>' + U.esc(d.label) + '</option>';
            }).join('') + '</select>' : '') +
            (textSlot
              ? '<input type="text" data-role="text" value="' + U.esc(a.text == null ? '' : a.text) +
                '" placeholder="новое значение" style="min-width:150px">'
              : '<select data-role="asset">' + UI.assetOpts(project, a.asset, 'image') + '</select>' +
                '<button class="btn small up" type="button" data-role="upload" data-i="' + i + '" title="Загрузить файл">↑</button>' +
                '<span class="mini-thumb">' + UI.imgBox(project, a.asset, { caption: '', emptyCls: 'tiny' }) + '</span>');
        } else if (a.t === 'msg' || a.t === 'text') {
          /* текст сообщения (всплывающее) или большого текста (окно с кнопкой ОК) — на каждом языке проекта */
          const texts = a.texts || {};
          const big = a.t === 'text';
          const ph = big ? ' placeholder="большой текст для окна с кнопкой ОК на языке ' : ' placeholder="текст сообщения на языке ';
          fields = '<div class="act-loc">' + langs.map(function (l) {
            return '<div class="loc-row"><span class="loc-code">' + U.esc(l.code) + '</span>' +
              '<textarea rows="' + (big ? 5 : 2) + '" data-role="msgtext" data-lang="' + U.esc(l.code) + '"' + ph + U.esc(l.name) + '">' +
              U.esc(texts[l.code] == null ? '' : texts[l.code]) + '</textarea></div>';
          }).join('') + '</div>';
        } else if (a.t === 'image') {
          const modes = SG.act.IMAGE_MODES || [];
          fields = '<select data-role="asset">' + UI.assetOpts(project, a.asset, 'image') + '</select>' +
            '<button class="btn small up" type="button" data-role="upload" data-i="' + i + '" title="Загрузить файл">↑</button>' +
            '<select data-role="mode" title="Как показывать картинку">' + modes.map(function (m) {
              return '<option value="' + m.id + '"' + ((a.mode || 'with') === m.id ? ' selected' : '') + '>' + m.label + '</option>';
            }).join('') + '</select>';
        } else if (a.t === 'desc') {
          const texts = a.texts || {};
          const ops = SG.act.DESC_OPS || [];
          fields = '<select data-role="descop">' + ops.map(function (o) {
            return '<option value="' + o.id + '"' + ((a.op || 'append') === o.id ? ' selected' : '') + '>' + o.label + '</option>';
          }).join('') + '</select>' +
            (a.op === 'clear' ? '<span class="hint">текст не нужен — вернётся описание из раздела «Персонаж»</span>'
              : '<div class="act-loc">' + langs.map(function (l) {
                return '<div class="loc-row"><span class="loc-code">' + U.esc(l.code) + '</span>' +
                  '<textarea rows="2" data-role="desctext" data-lang="' + U.esc(l.code) + '"' +
                  ' placeholder="что добавить в описание (' + U.esc(l.name) + ')">' +
                  U.esc(texts[l.code] == null ? '' : texts[l.code]) + '</textarea></div>';
              }).join('') + '</div>');
        } else if (a.t === 'group') {
          const gr = M.actionGroupById(project, a.groupId);
          fields = '<select data-role="groupId">' + UI.actionGroupOpts(project, a.groupId) + '</select>' +
            (gr ? '<span class="hint">' + (gr.actions || []).length + ' действ. — меняются во всех местах сразу</span>'
              : '<span class="hint">выберите группу или создайте её на вкладке «Группы»</span>');
        } else if (a.t === 'sound') {
          const as = a.asset ? M.assetById(project, a.asset) : null;
          const vol = a.volume == null ? 1 : Number(a.volume);
          fields = '<select data-role="asset">' + UI.assetOpts(project, a.asset, 'audio') + '</select>' +
            '<button class="btn small" type="button" data-role="uploadAudio" title="Загрузить аудиофайл">↑</button>' +
            (as && as.data ? '<button class="btn small" type="button" data-role="playSound" title="Послушать">▶</button>' : '') +
            '<input type="number" data-role="volume" min="0" max="1" step="0.05" value="' + U.esc(vol) + '" style="min-width:76px" title="Громкость от 0 до 1">' +
            '<span class="hint">громкость 0…1</span>';
        } else {
          fields = '<span class="hint">игра завершится</span>';
        }
        html += '<div class="cond-row' + ((a.t === 'msg' || a.t === 'text' || a.t === 'sound' || a.t === 'desc' || SG.act.isItemKind(a.t) || (a.t === 'param' && a.cond)) ? ' wide' : '') + '" data-i="' + i + '">' +
          '<select data-role="t">' + SG.act.types.map(function (tt) {
            return '<option value="' + tt.id + '"' + (a.t === tt.id ? ' selected' : '') + '>' + tt.label + '</option>';
          }).join('') + '</select>' + fields +
          '<button class="del" data-act="up" data-i="' + i + '" title="Выше">↑</button>' +
          '<button class="del" data-act="del" data-i="' + i + '" title="Удалить">×</button></div>';
      });
      html += '<div style="margin-top:6px"><button class="btn small" data-act="add">+ действие</button></div>';
      host.innerHTML = html;
      /* возвращаем введённый поиск и найденный список */
      Object.keys(keptFilters).forEach(function (idx) {
        const frow = host.querySelector('[data-i="' + idx + '"]');
        const inp = frow ? frow.querySelector('[data-role="idFilter"]') : null;
        if (!inp) return;
        inp.value = keptFilters[idx];
        filterItemSelect(frow, keptFilters[idx]);
      });
      /* и фокус — туда же, откуда ушёл: в поле поиска или в список найденных предметов */
      if (focusIdx != null && focusRole) {
        const frow = host.querySelector('[data-i="' + focusIdx + '"]');
        const target = frow ? frow.querySelector('[data-role="' + focusRole + '"]') : null;
        if (target && target.focus) {
          try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); }
        }
      }
      host.querySelectorAll('[data-act-cond]').forEach(function (el) {
        const ai = Number(el.getAttribute('data-act-cond'));
        const act = list[ai];
        if (!act || !act.cond) return;
        UI.condEditor(el, act.cond, {
          project: project,
          onChange: function (c) {
            if (c && act.cond !== c) act.cond = c;
            if (ctx.onChange) ctx.onChange();
          }
        });
      });
    }

    /* фильтр выпадающего списка выбора предмета по подстроке (название или id) */
    function filterItemSelect(row, query) {
      const sel = row ? row.querySelector('select[data-role="id"][data-filterable="1"]') : null;
      if (!sel) return;
      if (!sel._allOpts) {
        sel._allOpts = Array.from(sel.options).map(function (o) { return { value: o.value, text: o.textContent }; });
        sel._origValue = sel.value;
      }
      const q = String(query == null ? '' : query).trim().toLowerCase();
      const orig = sel._origValue;
      const all = sel._allOpts;
      const matches = !q ? all : all.filter(function (o) { return o.value && (String(o.text).toLowerCase().indexOf(q) >= 0 || String(o.value).toLowerCase().indexOf(q) >= 0); });
      sel.innerHTML = '';
      const origIn = !q || matches.some(function (o) { return o.value === orig; });
      if (!origIn) {
        const ph = document.createElement('option');
        ph.value = ''; ph.selected = true;
        ph.textContent = matches.length ? '— найдено: ' + matches.length + ', выберите —' : '— не найдено —';
        sel.appendChild(ph);
      }
      matches.forEach(function (o) {
        if (!o.value && q) return;
        const op = document.createElement('option');
        op.value = o.value; op.textContent = o.text;
        if (o.value === orig && origIn) op.selected = true;
        sel.appendChild(op);
      });
      const cnt = row.querySelector('[data-role="idCount"]');
      if (cnt) cnt.textContent = q ? 'найдено: ' + matches.length : '';
    }

    host.addEventListener('input', function (e) {
      if (e.target.getAttribute('data-role') === 'idFilter') {
        filterItemSelect(e.target.closest('[data-i]'), e.target.value);
      }
    });

    host.addEventListener('change', function (e) {
      if (e.target.closest && e.target.closest('.cond-editor')) return;
      const role = e.target.getAttribute('data-role');
      if (!role) return;
      /* поле поиска — не данные действия: уход фокуса из него не должен перерисовывать строку,
         иначе список найденных предметов схлопывается прямо под курсором */
      if (role === 'idFilter') return;
      const row = e.target.closest('[data-i]');
      if (!row) return;
      const a = list[Number(row.getAttribute('data-i'))];
      if (!a) return;
      if (role === 't') {
        const nw = SG.act.template(e.target.value);
        Object.keys(a).forEach(function (k) { delete a[k]; });
        Object.assign(a, nw);
      } else if (role === 'op') a.op = e.target.value;
      else if (role === 'id') {
        /* выбор предмета из найденного списка: пустая подсказка «выберите» не должна сбрасывать
           уже выбранный предмет; после выбора поиск очищается и список снова показывается целиком */
        const fInp = row.querySelector('[data-role="idFilter"]');
        if (fInp) {
          const picked = e.target.value;
          if (picked) a.id = picked;
          fInp.value = '';
        } else {
          a.id = e.target.value;
        }
      }
      else if (role === 'value') a.value = (e.target.value === 'true') ? true : (e.target.value === 'false') ? false : e.target.value;
      else if (role === 'condOn') {
        if (e.target.checked) a.cond = a.cond || SG.cond.empty();
        else { delete a.cond; delete a.elseValue; }
      }
      else if (role === 'elseValue') a.elseValue = e.target.value;
      else if (role === 'slot') {
        a.slot = e.target.value;
        if (a.slot === 'name' || a.slot === 'role') { delete a.asset; delete a.detail; a.text = a.text || ''; }
        else if (a.slot === 'detail') {
          delete a.text;
          a.asset = a.asset || null;
          const dl = (project.character && project.character.details) || [];
          a.detail = a.detail || (dl[0] && dl[0].id) || null;
        } else { delete a.text; delete a.detail; a.asset = a.asset || null; }
      }
      else if (role === 'detail') a.detail = e.target.value;
      else if (role === 'msgtext') {
        a.texts = a.texts || {};
        a.texts[e.target.getAttribute('data-lang')] = e.target.value;
      }
      else if (role === 'itemmsg') {
        /* если автор ещё не трогал текст, сначала сохраняем шаблон по умолчанию для основного
           языка — иначе очистка одного поля не должна превращаться в «язык без текста» */
        if (!a.texts || typeof a.texts !== 'object') a.texts = {};
        if (!Object.keys(a.texts).length) {
          /* при первом редактировании фиксируем шаблоны по умолчанию для всех известных языков */
          const defs = SG.act.itemMsgDefaults(a.op);
          Object.keys(defs).forEach(function (code) { a.texts[code] = defs[code]; });
          const dl = M.defaultLang(project);
          if (a.texts[dl] == null) a.texts[dl] = SG.act.itemMsgDefault(a.op, dl);
        }
        a.texts[e.target.getAttribute('data-lang')] = e.target.value;
      }
      else if (role === 'desctext') {
        a.texts = a.texts || {};
        a.texts[e.target.getAttribute('data-lang')] = e.target.value;
      }
      else if (role === 'descop') a.op = e.target.value;
      else if (role === 'mode') a.mode = e.target.value === 'alone' ? 'alone' : 'with';
      else if (role === 'volume') {
        let v = Number(e.target.value);
        if (!isFinite(v)) v = 1;
        a.volume = Math.max(0, Math.min(1, v));
      }
      else if (role === 'groupId') a.groupId = e.target.value || null;
      else if (role === 'asset') a.asset = e.target.value || null;
      else if (role === 'text') a.text = e.target.value;
      rerender();
      if (ctx.onChange) ctx.onChange();
    });

    host.addEventListener('click', function (e) {
      if (e.target.getAttribute('data-role') === 'playSound') {
        const row = e.target.closest('[data-i]');
        const a = row ? list[Number(row.getAttribute('data-i'))] : null;
        const as = a && a.asset ? M.assetById(project, a.asset) : null;
        if (as && as.data) {
          const probe = new Audio(as.data);
          probe.volume = a.volume == null ? 1 : Math.max(0, Math.min(1, Number(a.volume)));
          probe.play().catch(function () { UI.toast('Браузер не дал прослушать файл', 'err'); });
        }
        return;
      }
      if (e.target.getAttribute('data-role') === 'uploadAudio') {
        const row = e.target.closest('[data-i]');
        const a = row ? list[Number(row.getAttribute('data-i'))] : null;
        if (!a) return;
        UI.uploadMedia(project, 'audio').then(function (made) {
          if (!made.length) return;
          a.asset = made[0].id;
          rerender();
          if (ctx.onChange) ctx.onChange();
        });
        return;
      }
      if (e.target.getAttribute('data-role') === 'upload') {
        const row = e.target.closest('[data-i]');
        const a = row ? list[Number(row.getAttribute('data-i'))] : null;
        if (!a) return;
        UI.uploadMedia(project, 'image').then(function (made) {
          if (!made.length) return;
          a.asset = made[0].id;
          rerender();
          if (ctx.onChange) ctx.onChange();
        });
        return;
      }
      const act = e.target.getAttribute('data-act');
      if (!act) return;
      if (act === 'add') {
        const p = (project.params || [])[0];
        const t = SG.act.template('param');
        if (p) t.id = p.id; else t.t = 'end';
        list.push(t);
      } else if (act === 'del') list.splice(Number(e.target.getAttribute('data-i')), 1);
      else if (act === 'up') {
        const i = Number(e.target.getAttribute('data-i'));
        if (i > 0) { const tmp = list[i - 1]; list[i - 1] = list[i]; list[i] = tmp; }
      } else return;
      rerender();
      if (ctx.onChange) ctx.onChange();
    });

    rerender();
    return list;
  };

  /* Показ перехода между сценами: та же анимация, что в игре, но на макете */
  UI.transitionDemo = function (type) {
    const list = M.TRANSITIONS;
    const t = list.find(function (x) { return x.id === type; }) || list[0];
    if (t.id === 'none') {
      UI.toast('Переход выключен: сцена сменяется сразу', 'info');
      return null;
    }
    const TIMING = { torch: [330, 700], page: [360, 740], doors: [260, 620] };
    function play(api) {
      const stage = api.body.querySelector('[data-tr-stage]');
      if (!stage) return;
      stage.classList.remove('after');
      const prev = stage.querySelector('.tr-stage-over');
      if (prev) prev.remove();
      const over = document.createElement('div');
      over.className = 'pg-tr pg-tr-' + t.id + ' tr-stage-over';
      over.innerHTML = t.id === 'doors'
        ? '<div class="half left"></div><div class="half right"></div>'
        : (t.id === 'page' ? '<div class="sheet"></div>' : '<div class="dark"></div>');
      stage.appendChild(over);
      over.offsetHeight;
      over.classList.add('in');
      const timing = TIMING[t.id] || TIMING.torch;
      setTimeout(function () {
        stage.classList.add('after');
        over.classList.add('out');
        setTimeout(function () { over.remove(); }, timing[1] - timing[0]);
      }, timing[0]);
    }
    return UI.modal({
      title: 'Переход: ' + t.label,
      body: '<div class="tr-stage" data-tr-stage>' +
        '<div class="tr-screen old">сцена, из которой уходим</div>' +
        '<div class="tr-screen new">новая сцена</div>' +
        '</div>' +
        '<div class="hint" style="margin-top:8px">' + U.esc(t.hint) + '. В игре переход срабатывает только ' +
        'между разными сценами — возврат в ту же сцену идёт без анимации.</div>',
      buttons: [
        { label: 'Показать снова', kind: 'ghost', close: false, onClick: function (api) { play(api); } },
        { label: 'Закрыть', kind: 'primary' }
      ],
      onMount: function (api) { setTimeout(function () { play(api); }, 150); }
    });
  };

  UI.collapsibleSection = function (title, bodyHTML, opts) {
    opts = opts || {};
    return '<div class="section' + (opts.collapsed ? ' collapsed' : '') + '">' +
      '<div class="sec-head" data-sec-toggle' + (opts.attrs ? ' ' + opts.attrs : '') + '><b>' + U.esc(title) + '</b>' +
      (opts.right ? '<span style="margin-left:auto">' + opts.right + '</span>' : '') + '</div>' +
      '<div class="sec-body">' + bodyHTML + '</div></div>';
  };

  SG.ui = UI;
})();

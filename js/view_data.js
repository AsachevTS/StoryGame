/* StoryGame Builder — параметры, предметы, медиа, интерфейс */
(function () {
  const SG = window.SG, U = SG.util, M = SG.model, UI = SG.ui;
  const V = {};
  /* свёрнутые категории на вкладке «Предметы и атрибуты» */
  V.folded = {};

  function walkCond(cond, fn) {
    if (!cond || !cond.items) return;
    cond.items.forEach(function (it) {
      if (it.op) walkCond(it, fn);
      else fn(it);
    });
  }

  V.usages = function (project, kind, id) {
    const out = [];
    (project.scenes || []).forEach(function (s) {
      const ref = { scene: s.title, sceneId: s.id };
      walkCond(s.entry && s.entry.conditions, function (it) {
        if (it.t === kind && it.id === id) out.push(Object.assign({ where: 'условие входа' }, ref));
      });
      ((s.entry && s.entry.actions) || []).forEach(function (a) {
        if (a.t === kind && a.id === id) out.push(Object.assign({ where: 'действие при входе' }, ref));
      });
      (s.buttons || []).forEach(function (b) {
        const btext = M.buttonText(project, b, M.defaultLang(project)) || b.id;
        walkCond(b.conditions, function (it) {
          if (it.t === kind && it.id === id) out.push(Object.assign({ where: 'условие кнопки «' + btext + '»' }, ref));
        });
        (b.actions || []).forEach(function (a) {
          if (a.t === kind && a.id === id) out.push(Object.assign({ where: 'действие кнопки «' + btext + '»' }, ref));
        });
      });
    });
    return out;
  };

  V.assetUsage = function (project, assetId) {
    const out = [];
    (project.scenes || []).forEach(function (s) {
      if (s.media && s.media.bg && s.media.bg.asset === assetId) out.push({ sceneId: s.id, scene: s.title, where: 'фон' });
      if (s.media && s.media.audio && s.media.audio.asset === assetId) out.push({ sceneId: s.id, scene: s.title, where: 'Фон Сцены (звук)' });
      ((s.media && s.media.images) || []).forEach(function (im) {
        if (im.asset === assetId) out.push({ sceneId: s.id, scene: s.title, where: 'иллюстрация' });
      });
      ((s.media && s.media.videos) || []).forEach(function (v) {
        if (v.asset === assetId) out.push({ sceneId: s.id, scene: s.title, where: 'видео' });
        if (v.fallback === assetId) out.push({ sceneId: s.id, scene: s.title, where: 'резервное изображение' });
      });
    });
    (project.items || []).forEach(function (i) {
      if (i.icon === assetId) out.push({ where: 'иконка «' + M.itemName(project, i, SG.store.editLang()) + '»' });
    });
    if (project.ui && project.ui.portraitAsset === assetId) out.push({ where: 'портрет игрока' });
    if (project.character && project.character.portraitAsset === assetId) out.push({ where: 'лицо персонажа' });
    if (project.character && project.character.fullAsset === assetId) out.push({ where: 'полный образ персонажа' });
    if (project.character && project.character.clothingAsset === assetId) out.push({ where: 'одежда персонажа' });
    ((project.character && project.character.details) || []).forEach(function (d) {
      if (d.asset === assetId) out.push({ where: 'деталь «' + (d.label || d.id) + '»' });
    });
    (project.scenes || []).forEach(function (s) {
      [].concat(s.entry && s.entry.actions || [], ...(s.buttons || []).map(function (b) { return b.actions || []; }))
        .forEach(function (a) {
          if (a && a.t === 'look' && a.asset === assetId) out.push({ where: 'смена внешности в «' + s.title + '»' });
          if (a && a.t === 'sound' && a.asset === assetId) out.push({ sceneId: s.id, scene: s.title, where: 'звук в сцене' });
        });
    });
    ((project.character && project.character.images) || []).forEach(function (im) {
      if (im.asset === assetId) out.push({ where: 'галерея персонажа' });
    });
    return out;
  };

  /* ---------- параметры ---------- */
  V.renderParams = function (host, project, view, actions) {
    const pane = document.createElement('div');
    pane.className = 'pane';
    const langsP = M.langList(project);
    const defLang = M.defaultLang(project);
    /* фильтры живут между перерисовками вкладки */
    if (!V.paramFilter) V.paramFilter = { vis: 'all', color: null };

    function paramLocRows(pr) {
      return '<div class="field grow"><label>Название · по языкам</label><div class="loc-rows">' +
        langsP.map(function (l) {
          const v = M.localizedExact(pr, 'names', l.code) || (l.code === defLang ? (pr.name || '') : '');
          const missing = !String(v || '').trim() && l.code !== defLang;
          return '<div class="loc-row"><span class="loc-code' + (missing ? ' miss' : '') + '">' + U.esc(l.code) + '</span>' +
            '<input type="text" data-pf="name" data-lang="' + U.esc(l.code) + '" value="' + U.esc(v || '') + '"' +
            ' placeholder="' + U.esc(missing ? 'нет перевода' : '') + '"></div>';
        }).join('') + '</div></div>';
    }

    function colorRow(pr) {
      let out = '<div class="field" style="max-width:330px"><label>Цветной маркер</label><div class="color-row">' +
        '<button type="button" class="color-dot none' + (!pr.color ? ' active' : '') + '" data-act="pcolor" data-color=""' +
        ' title="без маркера"></button>';
      M.PARAM_COLORS.forEach(function (c) {
        out += '<button type="button" class="color-dot' + (pr.color === c.id ? ' active' : '') + '"' +
          ' data-act="pcolor" data-color="' + c.id + '" style="background:' + c.hex + '" title="' + c.label + '"></button>';
      });
      return out + '</div></div>';
    }

    /* Направление полосы: от зелёного к красному (плохо, когда значение большое —
       голод, усталость) или от красного к зелёному (плохо, когда маленькое — здоровье, силы).
       «Акцент проекта» — одна сплошная полоса без перехода, как было раньше. */
    function barRow(pr) {
      const id = M.paramBar(pr);
      const lo = pr.min == null ? 0 : U.num(pr.min);
      const hi = pr.max == null ? Math.max(10, lo + 10) : U.num(pr.max);
      const mid = lo + (hi - lo) / 2;
      const sw = function (v) {
        const c = M.barColor(pr, v, pr.min, pr.max);
        return c ? '<i style="background:' + c + '"></i>' : '<i></i>';
      };
      return '<div class="row"><div class="field" style="max-width:290px"><label>Направление полосы</label>' +
        '<select data-pf="bar">' + M.PARAM_BARS.map(function (b) {
          return '<option value="' + b.id + '"' + (id === b.id ? ' selected' : '') + ' title="' + U.esc(b.hint) + '">' + b.label + '</option>';
        }).join('') + '</select></div>' +
        '<div class="field" style="max-width:240px"><label>Как выглядит</label>' +
        '<div class="bar-preview" data-bar-preview>' + sw(lo) + sw(mid) + sw(hi) + '</div>' +
        '<div class="hint">' + U.esc((M.PARAM_BARS.find(function (b) { return b.id === id; }) || {}).hint || '') + '</div></div></div>';
    }

    const all = project.params || [];
    const nVisible = all.filter(function (x) { return x.visible !== false; }).length;
    const shown = all.filter(function (x) {
      if (V.paramFilter.vis === 'visible' && x.visible === false) return false;
      if (V.paramFilter.vis === 'hidden' && x.visible !== false) return false;
      if (V.paramFilter.color && (x.color || '') !== V.paramFilter.color) return false;
      return true;
    });

    let html = '<div class="row" style="align-items:center;margin-bottom:10px"><h2 style="margin:0;flex:1">Параметры игры</h2>' +
      '<button class="btn primary" data-act="add">+ параметр</button></div>' +
      '<div class="hint" style="margin-bottom:8px">Параметры — характеристики игрока и состояния мира: здоровье, деньги, репутация, флаги сюжета.</div>' +
      /* фильтр по видимости и по цветному маркеру */
      '<div class="row filter-row" style="margin-bottom:10px">' +
      [['all', 'Все'], ['visible', 'Доступные (видны игроку)'], ['hidden', 'Скрытые (системные)']].map(function (o) {
        return '<button type="button" class="chip' + (V.paramFilter.vis === o[0] ? ' active' : '') +
          '" data-act="pfilter" data-vis="' + o[0] + '">' + o[1] + '</button>';
      }).join('') +
      '<span class="sep"></span>' +
      '<button type="button" class="color-dot none' + (!V.paramFilter.color ? ' active' : '') +
      '" data-act="pfilter" data-color="" title="все цвета"></button>' +
      M.PARAM_COLORS.map(function (c) {
        return '<button type="button" class="color-dot' + (V.paramFilter.color === c.id ? ' active' : '') +
          '" data-act="pfilter" data-color="' + c.id + '" style="background:' + c.hex + '" title="' + c.label + '"></button>';
      }).join('') +
      '<span class="hint" style="margin-left:auto">показано ' + shown.length + ' из ' + all.length +
      ' · видимых ' + nVisible + '</span></div>';

    if (!all.length) html += '<div class="empty">Параметров пока нет.</div>';
    else if (!shown.length) html += '<div class="empty">Под этот фильтр ничего не подходит.</div>';

    shown.forEach(function (p) {
      const i = all.indexOf(p);
      const usages = V.usages(project, 'param', p.id);
      const dot = p.color ? '<span class="pdot" style="background:' + M.paramColorHex(p.color) + '"></span>' : '';
      html += '<div class="card" data-param="' + p.id + '">' +
        '<div class="card-head"><span class="idx">#' + (i + 1) + '</span>' + dot +
        '<b class="grow">' + U.esc(M.paramName(project, p, SG.store.editLang())) + '</b>' +
        '<span class="badge mono">' + U.esc(p.id) + '</span>' +
        '<button class="btn small danger" data-act="del" data-i="' + i + '">удалить</button></div>' +
        '<div class="row">' + paramLocRows(p) + '</div>' +
        '<div class="row">' +
        '<div class="field" style="max-width:170px"><label>Тип</label><select data-pf="type">' +
        [['number', 'число'], ['boolean', 'да/нет'], ['text', 'текст'], ['enum', 'список']].map(function (o) {
          return '<option value="' + o[0] + '"' + (p.type === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
        }).join('') + '</select></div>' +
        '<div class="field" style="max-width:140px"><label>Начальное</label><input type="text" data-pf="initial" value="' + U.esc(p.initial) + '"></div>' +
        (p.type === 'number' ?
          '<div class="field" style="max-width:110px"><label>Мин</label><input type="text" data-pf="min" value="' + U.esc(p.min == null ? '' : p.min) + '"></div>' +
          '<div class="field" style="max-width:110px"><label>Макс</label><input type="text" data-pf="max" value="' + U.esc(p.max == null ? '' : p.max) + '"></div>' : '') +
        (p.type === 'enum' ? '<div class="field grow"><label>Значения (через запятую)</label><input type="text" data-pf="options" value="' + U.esc((p.options || []).join(', ')) + '"></div>' : '') +
        '<div class="field" style="max-width:150px"><label>Вид в интерфейсе</label><select data-pf="widget">' +
        [['bar', 'полоска'], ['value', 'значение'], ['text', 'текст']].map(function (o) {
          return '<option value="' + o[0] + '"' + (p.widget === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
        }).join('') + '</select></div>' +
        '<label class="chk"><input type="checkbox" data-pf="visible"' + (p.visible !== false ? ' checked' : '') + '> виден игроку</label></div>' +
        (p.type === 'number' && (p.widget || 'bar') === 'bar' ? barRow(p) : '') +
        '<div class="row">' + colorRow(p) + '</div>' +
        '<div class="hint">Использований: ' + usages.length +
        (usages.length ? ' — ' + usages.slice(0, 4).map(function (u) { return u.scene + ' / ' + u.where; }).join('; ') + (usages.length > 4 ? '…' : '') : '') +
        '</div></div>';
    });

    pane.innerHTML = html;
    host.innerHTML = '';
    host.appendChild(pane);

    pane.addEventListener('change', function (e) {
      const f = e.target.getAttribute('data-pf');
      if (!f) return;
      const card = e.target.closest('[data-param]');
      const p = M.paramById(project, card.getAttribute('data-param'));
      if (!p) return;
      let v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
      if (f === 'name') {
        M.setParamName(project, p, e.target.getAttribute('data-lang') || M.defaultLang(project), v);
        SG.store.touch('param');
        return;
      }
      if (f === 'options') v = String(v).split(',').map(function (x) { return x.trim(); }).filter(Boolean);
      if (f === 'min' || f === 'max') v = (v === '' ? null : U.num(v));
      if (f === 'initial' && p.type === 'number') v = U.num(v);
      if (f === 'initial' && p.type === 'boolean') v = (v === 'true' || v === true);
      p[f] = v;
      if (f === 'type') {
        if (v === 'number') p.initial = U.num(p.initial);
        if (v === 'boolean') p.initial = p.initial === true || p.initial === 'true';
        if (v === 'enum' && !(p.options || []).length) p.options = ['да', 'нет'];
      }
      SG.store.touch('param');
      if (f === 'type' || f === 'options' || f === 'widget' || f === 'bar' || f === 'min' || f === 'max' || f === 'color') actions.rerender();
    });

    pane.addEventListener('click', function (e) {
      const act = e.target.getAttribute('data-act');
      if (act === 'pfilter') {
        const vis = e.target.getAttribute('data-vis');
        if (vis) {
          V.paramFilter.vis = vis;
        } else {
          const color = e.target.getAttribute('data-color') || '';
          V.paramFilter.color = (V.paramFilter.color === color || !color) ? null : color;
        }
        actions.rerender();
        return;
      }
      if (act === 'pcolor') {
        const card = e.target.closest('[data-param]');
        const pr = card ? M.paramById(project, card.getAttribute('data-param')) : null;
        if (!pr) return;
        const color = e.target.getAttribute('data-color') || null;
        SG.store.edit(function () { pr.color = color || null; }, 'param-color');
        SG.store.touch('param-color');
        actions.rerender();
        return;
      }
      if (act === 'add') {
        SG.store.edit(function () { project.params.push(M.newParam()); }, 'param-add');
        actions.rerender();
      } else if (act === 'del') {
        const i = Number(e.target.getAttribute('data-i'));
        const p = project.params[i];
        const usages = V.usages(project, 'param', p.id);
        UI.confirm('Удалить параметр «' + p.name + '»? Он используется в ' + usages.length + ' местах — там появятся ошибки проверки.', 'Удалить')
          .then(function (ok) {
            if (!ok) return;
            SG.store.edit(function () { project.params.splice(i, 1); }, 'param-del');
            actions.rerender();
          });
      }
    });
  };

  /* ---------- предметы и атрибуты ---------- */
  V.renderItems = function (host, project, view, actions) {
    const pane = document.createElement('div');
    pane.className = 'pane';
    const editLang = SG.store.editLang();
    const langs = M.langList(project);
    /* строка переводов одного поля элемента: по вводу на язык */
    function itemLocRow(pr, it, field, label) {
      const rows = langs.map(function (l) {
        const v = M.localizedExact(it, field, l.code);
        const missing = !v.trim() && l.code !== M.defaultLang(pr);
        return '<div class="loc-row"><span class="loc-code' + (missing ? ' miss' : '') + '">' + U.esc(l.code) + '</span>' +
          '<input type="text" data-ifl="' + U.esc(field) + '" data-lang="' + U.esc(l.code) + '"' +
          ' value="' + U.esc(v) + '" placeholder="' + U.esc(missing ? 'нет перевода' : '') + '">' +
          '</div>';
      }).join('');
      return '<div class="field grow"><label>' + U.esc(label) + ' · по языкам</label>' +
        '<div class="loc-rows">' + rows + '</div></div>';
    }
    let html = '<div class="row" style="align-items:center;margin-bottom:10px"><h2 style="margin:0;flex:1">Предметы и атрибуты</h2>' +
      '<button class="btn primary" data-act="add">+ элемент</button></div>' +
      '<div class="hint" style="margin-bottom:10px">Категория задаёт, где элемент появится у игрока: «Предметы» — в инвентаре, «Навыки», «Достижения», «Изменения» — в панели «Атрибуты».</div>';

    M.ITEM_CATEGORIES.forEach(function (cat) {
      const list = (project.items || []).filter(function (x) { return x.category === cat.id; });
      /* категории сворачиваются: развернул предметы — свернул навыки, и наоборот */
      let body = '';
      if (!list.length) body += '<div class="hint">Пока пусто.</div>';
      list.forEach(function (it) {
        const i = project.items.indexOf(it);
        const usages = V.usages(project, 'item', it.id);
        body += '<div class="card" data-item="' + it.id + '">' +
          '<div class="card-head"><span class="idx">#' + (i + 1) + '</span>' +
          '<b class="grow">' + U.esc(M.itemName(project, it, SG.store.editLang())) + '</b>' +
          '<span class="badge mono">' + U.esc(it.id) + '</span>' +
          (langs.length > 1 ? '<button class="btn small" data-act="trItem" data-i="' + i + '" title="Перевести название и описание с основного языка на остальные">перевести</button>' : '') +
          '<button class="btn small danger" data-act="del" data-i="' + i + '">удалить</button></div>' +
          '<div class="row">' + itemLocRow(project, it, 'names', 'Название') + '</div>' +
          '<div class="row">' + itemLocRow(project, it, 'descriptions', 'Описание') + '</div>' +
          '<div class="row">' +
          '<div class="field" style="max-width:190px"><label>Категория</label><select data-if="category">' + UI.catOpts(project, it.category) + '</select></div>' +
          '<div class="field" style="max-width:230px"><label>Иконка</label>' +
          '<span class="mini-thumb sq">' + UI.imgBox(project, it.icon, { caption: 'Иконка', emptyCls: 'tiny' }) + '</span>' +
          '<span class="asset-field"><select data-if="icon">' + UI.assetOpts(project, it.icon, 'image') + '</select>' +
          '<button class="btn small up" data-upload="icon:' + i + '" data-kind="image" title="Загрузить иконку">↑</button></span></div>' +
          '<div class="field" style="max-width:120px"><label>Начальное кол-во</label><input type="number" data-if="initial" value="' + U.num(it.initial) + '"></div>' +
          '<div class="field" style="max-width:120px"><label>Максимум</label><input type="text" data-if="max" value="' + U.esc(it.max == null ? '' : it.max) + '"></div>' +
          '<div class="field" style="max-width:150px" title="Условный объём одной штуки: 1…10. Сумма объёмов ограничивается настройкой инвентаря">' +
          '<label>Объём (1…10)</label><input type="number" min="1" max="10" step="1" data-if="volume" value="' + M.itemVolume(it) + '"></div>' +
          '<div class="field" style="max-width:150px" title="Вес одной штуки в граммах"><label>Вес, граммы</label>' +
          '<input type="number" min="0" step="1" data-if="weight" value="' + M.itemWeight(it) + '"></div>' +
          '<label class="chk"><input type="checkbox" data-if="stackable"' + (it.stackable ? ' checked' : '') + '> складываемый</label>' +
          '<label class="chk"><input type="checkbox" data-if="visible"' + (it.visible !== false ? ' checked' : '') + '> виден игроку</label></div>' +
          '<div class="hint">Использований: ' + usages.length + '</div></div>';
      });
      html += UI.collapsibleSection(cat.label, body, {
        collapsed: !!V.folded[cat.id],
        attrs: ' data-fold="' + U.esc(cat.id) + '"',
        right: '<span class="badge">' + list.length + '</span>'
      });
    });

    pane.innerHTML = html;
    host.innerHTML = '';
    host.appendChild(pane);

    pane.addEventListener('input', function (e) {
      const field = e.target.getAttribute('data-ifl');
      if (!field) return;
      const card = e.target.closest('[data-item]');
      const it = M.itemById(project, card.getAttribute('data-item'));
      if (!it) return;
      M.setLocalized(it, field, e.target.getAttribute('data-lang'), e.target.value);
      const head = card.querySelector('.card-head b');
      if (head) head.textContent = M.itemName(project, it, SG.store.editLang());
      SG.store.touch('item');
    });

    pane.addEventListener('change', function (e) {
      const f = e.target.getAttribute('data-if');
      if (!f) return;
      const card = e.target.closest('[data-item]');
      const it = M.itemById(project, card.getAttribute('data-item'));
      if (!it) return;
      let v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
      if (f === 'initial') v = U.num(v);
      if (f === 'max') v = (v === '' ? null : U.num(v));
      if (f === 'volume') v = M.itemVolume({ volume: v });
      if (f === 'weight') v = M.itemWeight({ weight: v });
      it[f] = v;
      SG.store.touch('item');
      if (f === 'category') actions.rerender();
    });

    pane.addEventListener('click', function (e) {
      /* свёртка категорий: состояние переживает перерисовку вкладки */
      const secHead = e.target.closest('[data-sec-toggle]');
      if (secHead && !e.target.closest('button, input, select, textarea, a')) {
        const sec = secHead.parentElement;
        const collapsed = sec.classList.toggle('collapsed');
        const key = secHead.getAttribute('data-fold');
        if (key) V.folded[key] = collapsed;
        return;
      }
      const up = e.target.getAttribute('data-upload');
      if (up) {
        e.preventDefault();
        const i = Number(up.split(':')[1]);
        UI.uploadMedia(project, 'image').then(function (list) {
          if (!list.length) return;
          const a = list[0];
          const bad = M.iconIssue(project, { icon: a.id });
          if (bad) {
            UI.toast('Иконка не подходит: ' + bad + '. Нужен PNG с прозрачным фоном — файл добавлен в медиа, но иконкой не выбран.', 'err');
            actions.rerender();
            return;
          }
          SG.store.edit(function () { project.items[i].icon = a.id; }, 'icon-upload');
          actions.rerender();
        });
        return;
      }
      const act = e.target.getAttribute('data-act');
      if (act === 'trItem') {
        if (!SG.ai.hasKey()) {
          UI.alert('Перевод через модель недоступен: не задан ключ API. Вкладка «ИИ» → «Подключение».');
          return;
        }
        const i = Number(e.target.getAttribute('data-i'));
        const btn = e.target;
        btn.setAttribute('disabled', 'disabled');
        btn.textContent = 'перевожу…';
        SG.translate.runItems(project, [project.items[i]]).then(function (n) {
          if (!n) UI.alert('Переводить нечего: название и описание этого элемента уже есть на всех языках.');
          actions.rerender();
        }).catch(function (err) {
          btn.removeAttribute('disabled');
          btn.textContent = 'перевести';
          UI.alert('Перевод не удался: ' + err.message);
        });
      } else if (act === 'add') {
        const cat = (project.items[0] && project.items[0].category) || 'item';
        SG.store.edit(function () { project.items.push(M.newItem(cat)); }, 'item-add');
        actions.rerender();
      } else if (act === 'del') {
        const i = Number(e.target.getAttribute('data-i'));
        const it = project.items[i];
        UI.confirm('Удалить «' + M.itemName(project, it, SG.store.editLang()) + '»?', 'Удалить').then(function (ok) {
          if (!ok) return;
          SG.store.edit(function () { project.items.splice(i, 1); }, 'item-del');
          actions.rerender();
        });
      }
    });
  };

  /* ---------- медиа с каталогами ---------- */
  V.renderMedia = function (host, project, view, actions) {
    const pane = document.createElement('div');
    pane.className = 'pane';
    const total = (project.assets || []).reduce(function (n, a) { return n + (a.size || 0); }, 0);
    const groups = project.mediaGroups || [];
    const filter = view.mediaGroup || '';

    function assetsOf(gid) {
      return (project.assets || []).filter(function (a) {
        if (filter === '__none') return !a.group;
        if (filter) return a.group === filter;
        return gid == null ? true : a.group === gid;
      });
    }

    let html = '<div class="row" style="align-items:center;margin-bottom:10px">' +
      '<h2 style="margin:0;flex:1">Медиатека</h2>' +
      '<span class="badge">' + (project.assets || []).length + ' файлов · ' + U.bytes(total) + '</span>' +
      '<button class="btn primary" data-act="upload">+ загрузить</button></div>' +
      '<div class="row" style="margin-bottom:10px">' +
      '<div class="field" style="max-width:260px"><label>Каталог</label><select data-group-filter>' +
      '<option value="">все файлы</option>' +
      groups.map(function (g) {
        return '<option value="' + U.esc(g.id) + '"' + (filter === g.id ? ' selected' : '') + '>' + U.esc(g.name) + '</option>';
      }).join('') +
      '<option value="__none"' + (filter === '__none' ? ' selected' : '') + '>без каталога</option></select></div>' +
      '<div class="field" style="max-width:200px"><label>&nbsp;</label><button class="btn" data-act="addGroup">+ каталог</button></div>' +
      '<div class="field" style="max-width:260px"><label>&nbsp;</label><button class="btn" data-act="autoGroup">разложить по сценам</button></div>' +
      '<div class="field" style="max-width:230px"><label>&nbsp;</label><button class="btn" data-act="squeeze" title="Пережать все картинки до 1024 px по большей стороне">сжать до 1024 px</button></div>' +
      '</div>' +
      '<div class="hint" style="margin-bottom:10px">Каталог нужен, чтобы понимать, к какой сцене относится файл. Файл, использованный в нескольких сценах, попадает в каталог «Общие».</div>' +
      '<input type="file" accept="image/*,video/*,audio/*" multiple hidden data-file-input>';

    function assetCard(a) {
      const i = project.assets.indexOf(a);
      const used = V.assetUsage(project, a.id);
      const sceneNames = {};
      used.forEach(function (u) { if (u.scene) sceneNames[u.sceneId] = u.scene; });
      const sceneList = Object.keys(sceneNames).length;
      const usageHtml = used.length
        ? used.slice(0, 5).map(function (u) {
          return u.sceneId
            ? '<a class="usage-link" data-scene="' + U.esc(u.sceneId) + '">' + U.esc(u.scene) + '</a>'
            : '<span class="usage-tag">' + U.esc(u.where) + '</span>';
        }).join(' ')
        : '<span class="hint">нигде не используется</span>';
      return '<div class="media-card" data-asset="' + a.id + '">' +
        '<div class="thumb" style="' + (a.kind === 'image' ? 'background-image:url(&quot;' + a.data + '&quot;)' : '') + '">' +
        (a.kind === 'video' ? '🎬 видео' : (a.kind === 'audio' ? '🔊 звук' : '')) + '</div>' +
        '<div class="meta"><div class="nm" title="' + U.esc(a.name) + '">' + U.esc(a.name) + '</div>' +
        '<div class="hint">' + (a.kind === 'audio' ? 'звук' : a.kind) + ' · ' + U.bytes(a.size) +
        (a.kind === 'audio' && a.duration ? ' · ' + Math.round(a.duration * 10) / 10 + ' сек' : '') + ' · ' +
        (sceneList > 1 ? 'сцен: ' + sceneList : (sceneList === 1 ? 'одна сцена' : 'без сцен')) + '</div>' +
        '<div class="usage">' + usageHtml + '</div>' +
        '<select data-asset-group="' + a.id + '">' + UI.groupOpts(project, a.group) + '</select>' +
        '<div style="display:flex;gap:4px">' +
        '<button class="btn small" data-act="rename" data-i="' + i + '">имя</button>' +
        '<button class="btn small danger" data-act="del" data-i="' + i + '">×</button></div></div></div>';
    }

    if (!(project.assets || []).length) {
      html += '<div class="empty">Файлов пока нет. Загрузите изображения или видео — их можно сразу выбирать как фон сцены.</div>';
    } else if (filter) {
      const list = assetsOf(null);
      html += '<div class="media-grid">' + (list.map(assetCard).join('') || '<div class="empty">В этом каталоге пусто.</div>') + '</div>';
    } else {
      groups.forEach(function (g) {
        const list = (project.assets || []).filter(function (a) { return a.group === g.id; });
        if (!list.length) return;
        html += '<div class="media-group"><div class="group-head" data-toggle-group="' + U.esc(g.id) + '">' +
          '<b>📁 ' + U.esc(g.name) + '</b><span class="badge">' + list.length + '</span>' +
          '<button class="btn small" data-act="renameGroup" data-gid="' + U.esc(g.id) + '">переименовать</button>' +
          '<button class="btn small danger" data-act="delGroup" data-gid="' + U.esc(g.id) + '">удалить</button></div>' +
          '<div class="media-grid">' + list.map(assetCard).join('') + '</div></div>';
      });
      const rest = (project.assets || []).filter(function (a) { return !a.group; });
      if (rest.length) {
        html += '<div class="media-group"><div class="group-head"><b>📂 Без каталога</b><span class="badge">' + rest.length + '</span></div>' +
          '<div class="media-grid">' + rest.map(assetCard).join('') + '</div></div>';
      }
    }

    pane.innerHTML = html;
    host.innerHTML = '';
    host.appendChild(pane);
    const input = pane.querySelector('[data-file-input]');

    pane.addEventListener('change', function (e) {
      const t = e.target;
      if (t.hasAttribute('data-group-filter')) {
        view.mediaGroup = t.value;
        actions.rerender();
        return;
      }
      const ag = t.getAttribute('data-asset-group');
      if (ag) {
        const a = M.assetById(project, ag);
        if (a) { SG.store.edit(function () { a.group = t.value || null; }, 'asset-group'); }
        return;
      }
    });

    pane.addEventListener('click', function (e) {
      const sceneLink = e.target.getAttribute('data-scene');
      if (sceneLink) { actions.openScene(sceneLink); return; }

      const act = e.target.getAttribute('data-act');
      if (act === 'upload') { input.click(); return; }
      if (act === 'squeeze') {
        e.target.disabled = true;
        e.target.textContent = 'сжимаю…';
        UI.confirm('Пережать все изображения проекта до 1024 px по большей стороне? Файлы, которые уже меньше, не изменятся.', 'Сжать')
          .then(function (go) {
            if (!go) { e.target.disabled = false; e.target.textContent = 'сжать до 1024 px'; return; }
            return SG.imaging.recompressAll(project).then(function (r) {
              UI.toast(r.changed
                ? 'Сжато файлов: ' + r.changed + ' · освобождено ' + U.bytes(r.saved)
                : 'Все изображения уже не больше ' + SG.imaging.MAX_IMAGE + ' px', r.changed ? 'ok' : '');
              actions.rerender();
            });
          }).catch(function (err) {
            UI.toast('Не удалось сжать: ' + err.message, 'err');
            e.target.disabled = false;
            e.target.textContent = 'сжать до 1024 px';
          });
        return;
      }
      if (!act) return;
      const i = Number(e.target.getAttribute('data-i'));
      const gid = e.target.getAttribute('data-gid');

      if (act === 'addGroup') {
        UI.prompt('Новый каталог', 'Название каталога', 'Каталог ' + ((project.mediaGroups || []).length + 1)).then(function (name) {
          if (!name) return;
          SG.store.edit(function () { project.mediaGroups.push(M.newGroup(name)); }, 'group-add');
          actions.rerender();
        });
      } else if (act === 'renameGroup') {
        const g = M.groupById(project, gid);
        if (!g) return;
        UI.prompt('Переименовать каталог', 'Название', g.name).then(function (name) {
          if (!name) return;
          SG.store.edit(function () { g.name = name; }, 'group-rename');
          actions.rerender();
        });
      } else if (act === 'delGroup') {
        UI.confirm('Удалить каталог? Файлы останутся, но без каталога.', 'Удалить').then(function (ok) {
          if (!ok) return;
          SG.store.edit(function () {
            project.assets.forEach(function (a) { if (a.group === gid) a.group = null; });
            project.mediaGroups = project.mediaGroups.filter(function (g) { return g.id !== gid; });
          }, 'group-del');
          actions.rerender();
        });
      } else if (act === 'autoGroup') {
        SG.store.edit(function () {
          const ensured = {};
          function ensure(name) {
            if (ensured[name]) return ensured[name];
            let g = project.mediaGroups.find(function (x) { return x.name === name; });
            if (!g) { g = M.newGroup(name); project.mediaGroups.push(g); }
            ensured[name] = g.id;
            return g.id;
          }
          project.assets.forEach(function (a) {
            const used = V.assetUsage(project, a.id).filter(function (u) { return u.sceneId; });
            const scenes = {};
            used.forEach(function (u) { scenes[u.sceneId] = u.scene; });
            const ids = Object.keys(scenes);
            if (!ids.length) return;
            a.group = ids.length === 1 ? ensure('Сцена: ' + scenes[ids[0]]) : ensure('Общие');
          });
        }, 'auto-group');
        actions.rerender();
        SG.ui.toast('Файлы разложены по каталогам сцен', 'ok');
      } else if (act === 'del') {
        const a = project.assets[i];
        const used = V.assetUsage(project, a.id);
        const run = function () {
          SG.store.edit(function () { project.assets.splice(i, 1); }, 'asset-del');
          actions.rerender();
        };
        if (used.length) UI.confirm('Файл «' + a.name + '» используется в ' + used.length + ' местах. Удалить?', 'Удалить').then(function (ok) { if (ok) run(); });
        else run();
      } else if (act === 'rename') {
        const a = project.assets[i];
        UI.prompt('Переименовать файл', 'Название', a.name).then(function (v) {
          if (!v) return;
          SG.store.edit(function () { a.name = v; }, 'asset-rename');
          actions.rerender();
        });
      }
    });

    input.addEventListener('change', function () {
      const files = Array.from(input.files || []);
      if (!files.length) return;
      SG.imaging.importFiles(files, {
        warnVideo: UI.videoWarning,
        onError: function (err) { UI.toast('Ошибка загрузки: ' + err.message, 'err'); }
      }).then(function (drafts) {
        let squeezed = 0;
        drafts.forEach(function (d) {
          if (d.resized) squeezed++;
          SG.store.edit(function () {
            project.assets.push({
              id: U.uid('media'), name: d.name, kind: d.kind, mime: d.mime || '',
              size: d.size || 0, data: d.data, group: filter && filter !== '__none' ? filter : null,
              width: d.width || null, height: d.height || null,
              addedAt: U.nowIso()
            });
          }, 'asset-add');
          if (SG.folder) SG.folder.onAssetAdded(project.assets[project.assets.length - 1]);
        });
        UI.toast('Загружено файлов: ' + drafts.length +
          (squeezed ? ' · сжато до ' + SG.imaging.MAX_IMAGE + ' px: ' + squeezed : ''), 'ok');
        actions.rerender();
      }).catch(function (err) { UI.toast('Ошибка загрузки: ' + err.message, 'err'); });
    });
  };

  /* ---------- интерфейс ---------- */
  V.renderUI = function (host, project, view, actions) {
    const ui = project.ui = Object.assign(M.defaultUI(), project.ui || {});
    const pane = document.createElement('div');
    pane.className = 'pane';

    let html = '<div class="row" style="align-items:center;margin-bottom:10px"><h2 style="margin:0;flex:1">Интерфейс игрока</h2>' +
      '<button class="btn" data-act="preview">Предпросмотр</button></div>';

    html += UI.collapsibleSection('Общее',
      '<div class="row">' +
      '<div class="field"><label>Название игры (в шапке)</label><input type="text" data-uf="meta.title" value="' + U.esc(project.meta.title) + '"></div>' +
      '<div class="field"><label>Автор</label><input type="text" data-uf="meta.author" value="' + U.esc(project.meta.author || '') + '"></div></div>' +
      '<div class="row"><div class="field grow"><label>Описание игры</label><input type="text" data-uf="meta.description" value="' + U.esc(project.meta.description || '') + '"></div></div>' +
      '<div class="row">' +
      '<div class="field" style="max-width:160px"><label>Тема</label><select data-uf="ui.theme">' +
      [['dark', 'тёмная'], ['light', 'светлая']].map(function (o) {
        return '<option value="' + o[0] + '"' + (ui.theme === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') + '</select></div>' +
      '<div class="field" style="max-width:160px"><label>Шрифт</label><select data-uf="ui.fontFamily">' +
      [['serif', 'с засечками'], ['sans', 'без засечек'], ['mono', 'моноширинный']].map(function (o) {
        return '<option value="' + o[0] + '"' + (ui.fontFamily === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') + '</select></div>' +
      '<div class="field" style="max-width:120px"><label>Размер текста</label><input type="number" data-uf="ui.fontSize" value="' + (ui.fontSize || 17) + '"></div>' +
      '<div class="field" style="max-width:180px"><label>Высота фона по центру, %</label><input type="number" min="20" max="100" step="5" data-uf="ui.bgCenterHeight" value="' + (ui.bgCenterHeight || 70) + '"></div>' +
      '<div class="field" style="max-width:150px"><label>Акцент</label><input type="text" data-uf="ui.accent" value="' + U.esc(ui.accent || '#c8a24a') + '"></div>' +
      '<div class="field" style="max-width:170px"><label>Макет</label><select data-uf="ui.layout">' +
      [['side', 'панель справа'], ['wide', 'широкая панель']].map(function (o) {
        return '<option value="' + o[0] + '"' + (ui.layout === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') + '</select></div>' +
      '<div class="field" style="max-width:170px"><label>Кнопки</label><select data-uf="ui.buttonsStyle">' +
      [['blocks', 'блоки'], ['inline', 'в строку']].map(function (o) {
        return '<option value="' + o[0] + '"' + (ui.buttonsStyle === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') + '</select></div></div>');

    html += UI.collapsibleSection('Постоянные элементы',
      '<div class="row">' +
      '<label class="chk"><input type="checkbox" data-uf="ui.showTitle"' + (ui.showTitle !== false ? ' checked' : '') + '> название игры</label>' +
      '<label class="chk"><input type="checkbox" data-uf="ui.showStats"' + (ui.showStats !== false ? ' checked' : '') + '> характеристики</label>' +
      '<label class="chk"><input type="checkbox" data-uf="ui.showInventory"' + (ui.showInventory !== false ? ' checked' : '') + '> инвентарь</label>' +
      '<label class="chk"><input type="checkbox" data-uf="ui.showPortrait"' + (ui.showPortrait !== false ? ' checked' : '') + '> портрет игрока</label></div>' +
      '<div class="row">' +
      '<div class="field" style="max-width:260px"><label>Портрет в боковой панели</label>' +
      UI.imgBox(project, ui.portraitAsset, { caption: 'Портрет игрока', cls: 'slot-img' }) +
      UI.assetField(project, ui.portraitAsset, 'image', 'ui-portrait', { attrs: ' data-uf="ui.portraitAsset"' }) + '</div>' +
      '<div class="field" style="max-width:180px"><label>Выравнивание текста</label><select data-uf="ui.textAlign">' +
      ['left', 'center', 'justify'].map(function (v) {
        return '<option value="' + v + '"' + (ui.textAlign === v ? ' selected' : '') + '>' + v + '</option>';
      }).join('') + '</select></div>' +
      '<div class="field" style="max-width:140px"><label>Слотов сохранения</label><input type="number" min="1" max="9" data-uf="ui.slots" value="' + (ui.slots || 3) + '"></div></div>' +
      '<div class="hint">Портрет персонажа для меню «Персонаж» задаётся в блоке «Меню игры».</div>');

    html += UI.collapsibleSection('Меню игры',
      '<div class="row">' + [['save', 'сохранить'], ['load', 'загрузить'], ['settings', 'настройки'], ['restart', 'заново']].map(function (o) {
        return '<label class="chk"><input type="checkbox" data-uf="ui.menu.' + o[0] + '"' + (ui.menu[o[0]] !== false ? ' checked' : '') + '> ' + o[1] + '</label>';
      }).join('') + '</div>' +
      '<div class="hint">Панели «Персонаж», «Журнал», «Атрибуты» включаются в блоке «Меню игры».</div>');

    pane.innerHTML = html;
    host.innerHTML = '';
    host.appendChild(pane);

    pane.addEventListener('change', function (e) {
      const f = e.target.getAttribute('data-uf');
      if (!f) return;
      let v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
      if (e.target.type === 'number') v = U.num(v);
      const path = f.split('.');
      let o = project;
      for (let i = 0; i < path.length - 1; i++) o = o[path[i]];
      o[path[path.length - 1]] = v;
      SG.store.touch('ui');
      if (f.indexOf('meta.') !== 0) actions.rerender();
      if (SG.app) { SG.app.renderSidebar(); SG.app.syncTitle(); }
    });

    pane.addEventListener('click', function (e) {
      const up = e.target.getAttribute('data-upload');
      if (up === 'ui-portrait') {
        e.preventDefault();
        UI.uploadMedia(project, 'image').then(function (list) {
          if (!list.length) return;
          SG.store.edit(function () { project.ui.portraitAsset = list[0].id; }, 'ui-portrait');
          actions.rerender();
        });
        return;
      }
      if (e.target.getAttribute('data-act') !== 'preview') return;
      const rt = SG.createRuntime(project);
      const api = UI.modal({
        title: 'Предпросмотр интерфейса',
        body: '<div style="height:66vh;border:1px solid #2f3540;border-radius:8px;overflow:hidden" id="__uiPrev"></div>',
        footer: false
      });
      SG.PlayerUI.create({ root: api.body.querySelector('#__uiPrev'), project: project, rt: rt, mode: 'test' });
      rt.start(project.start);
    });
  };

  SG.views = SG.views || {};
  SG.views.params = V.renderParams;
  SG.views.items = V.renderItems;
  SG.views.media = V.renderMedia;
  SG.views.ui = V.renderUI;
  SG.views.usages = V.usages;
  SG.views.assetUsage = V.assetUsage;
})();

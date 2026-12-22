/* StoryGame Builder — визуальная карта сценария */
(function () {
  const SG = window.SG, U = SG.util, M = SG.model;
  const V = {};
  const CARD_W = 210;
  const st = { zoom: 1, panX: 20, panY: 20, apply: null };

  /* ---------- сетка карты ----------
     Шаг задаётся в единицах видимого масштаба: 1 единица = 100 px при 100%,
     поэтому 0,2 — это 20 px на экране при 100% (деление мелкое). */
  const GRID_UNIT = 100;
  V.GRID_STEPS = [0.1, 0.2, 0.25, 0.5];
  V.GRID_DEFAULT = 0.2;
  function gridCell(view) {
    const step = Number(view && view.gridStep) || V.GRID_DEFAULT;
    return Math.max(4, Math.round(step * GRID_UNIT));
  }
  V.gridCell = function (view) { return gridCell(view || (SG.store && SG.store.view) || {}); };
  function snapVal(v, cell) { return Math.round(Math.max(0, v) / cell) * cell; }
  /* шаг подписи: «0,2 · 20 px» */
  function gridStepLabel(step) {
    return String(step).replace('.', ',') + ' · ' + Math.round(step * GRID_UNIT) + ' px';
  }

  V.MENU_ID = '__menu__';

  function collectEdges(project) {
    const edges = [];
    (project.scenes || []).forEach(function (s) {
      (s.buttons || []).forEach(function (b) {
        if (b.action === 'goto' && b.target) {
          edges.push({
            from: s.id, to: b.target, kind: 'button',
            label: M.buttonText(project, b, M.defaultLang(project)) || 'кнопка',
            buttonId: b.id, side: b.mapSide || 'auto',
            conditional: !!(b.conditions && b.conditions.items && b.conditions.items.length)
          });
        }
        (b.actions || []).forEach(function (a) {
          if (a.t === 'goto' && a.id) {
            edges.push({
              from: s.id, to: a.id, kind: 'action',
              label: (M.buttonText(project, b, M.defaultLang(project)) || 'кнопка') + ' → действие',
              buttonId: b.id, side: b.mapSide || 'auto', conditional: false
            });
          }
        });
      });
      ((s.entry && s.entry.actions) || []).forEach(function (a) {
        if (a.t === 'goto' && a.id) edges.push({ from: s.id, to: a.id, kind: 'entry', label: 'при входе', conditional: false });
      });
      ((s.media && s.media.videos) || []).forEach(function (v) {
        if (v.onEnd === 'goto' && v.target) edges.push({ from: s.id, to: v.target, kind: 'video', label: 'после видео', conditional: false });
      });
    });
    return edges;
  }
  V.collectEdges = collectEdges;

  function visibleScenes(project, view) {
    const q = (view.search || '').trim().toLowerCase();
    const tag = (view.tag || '').trim().toLowerCase();
    return (project.scenes || []).filter(function (s) {
      if (view.chapter && s.chapter !== view.chapter) return false;
      if (tag && !(s.tags || []).some(function (t) { return String(t).toLowerCase().indexOf(tag) >= 0; })) return false;
      if (q) {
        const hay = (s.title + ' ' + s.id + ' ' + (s.tags || []).join(' ') + ' ' + M.filledLangs(s, 'texts').map(function (c) {
          return M.localized(s, 'texts', project, c);
        }).join(' ')).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
  }

  function menuPos(scenes) {
    if (!scenes.length) return { x: 80, y: -180 };
    const minX = Math.min.apply(null, scenes.map(function (s) { return s.pos.x; }));
    const minY = Math.min.apply(null, scenes.map(function (s) { return s.pos.y; }));
    return { x: minX, y: minY - 190 };
  }

  V.render = function (host, project, view, actions) {
    /* у сцен из старых файлов или добавленных кодом может не быть координат */
    (project.scenes || []).forEach(function (s) { if (!s.pos) s.pos = { x: 80, y: 80 }; });
    const scenes = visibleScenes(project, view);
    const byId = {};
    scenes.forEach(function (s) { byId[s.id] = s; });

    const collapsedIds = {};
    Object.keys(view.collapsed || {}).forEach(function (chId) {
      if (view.collapsed[chId]) (project.scenes || []).forEach(function (s) { if (s.chapter === chId) collapsedIds[s.id] = chId; });
    });

    const edges = collectEdges(project).filter(function (e) { return byId[e.from] && byId[e.to]; });

    let hlNodes = null, hlEdges = null;
    if (view.highlightBranch && view.sceneId && byId[view.sceneId]) {
      hlNodes = {}; hlEdges = {};
      const queue = [view.sceneId];
      hlNodes[view.sceneId] = true;
      while (queue.length) {
        const cur = queue.shift();
        edges.forEach(function (e, i) {
          if (e.from === cur && !hlNodes[e.to]) { hlNodes[e.to] = true; hlEdges[i] = true; queue.push(e.to); }
        });
      }
    }

    const mPos = menuPos(scenes);
    const lastTouched = SG.store.lastTouchedScene || project.meta.lastScene;
    const hasLast = lastTouched && byId[lastTouched];

    const wrap = document.createElement('div');
    wrap.className = 'map-wrap';
    wrap.innerHTML =
      '<div class="map-layer"><div class="map-grid" data-grid></div>' +
      '<svg class="map-svg" viewBox="0 0 6000 4000" preserveAspectRatio="none"></svg>' +
      '<div class="nodes"></div></div>' +
      '<div class="map-hud">' +
      '<button class="btn small" data-map="minus" title="Меньше">−</button><span class="mono" data-map="level">100%</span>' +
      '<button class="btn small" data-map="plus" title="Больше">+</button>' +
      '<button class="btn small" data-map="fit" title="Показать все сцены">Вписать</button>' +
      '<span class="hud-sep"></span>' +
      '<button class="btn small' + (hasLast ? ' accent' : '') + '" data-map="locate" title="Вернуться к последнему изменённому блоку (F)">⌖ последний</button>' +
      '<button class="btn small" data-map="locateStart" title="К начальной сцене (S)">▶ старт</button>' +
      '<span class="hud-sep"></span>' +
      '<button class="btn small" data-map="add">+ Сцена</button>' +
      '<label class="chk"><input type="checkbox" data-map="hl"' + (view.highlightBranch ? ' checked' : '') + '> ветка</label>' +
      '<span class="hud-sep"></span>' +
      '<label class="chk" title="Привязка блоков к сетке при перетаскивании; сетка видна на карте"><input type="checkbox" data-map="snap"' + (view.snapGrid ? ' checked' : '') + '> По сетке</label>' +
      '<select data-map="gridStep" title="Шаг сетки: 1 единица = 100 px при масштабе 100%">' + V.GRID_STEPS.map(function (stp) {
        const cur = Math.abs((Number(view.gridStep) || V.GRID_DEFAULT) - stp) < 1e-9;
        return '<option value="' + stp + '"' + (cur ? ' selected' : '') + '>' + gridStepLabel(stp) + '</option>';
      }).join('') + '</select>' +
      '</div>' +
      '<div class="map-hint">перетаскивание — карточка · пустая область — панорама · колесо — масштаб · двойной клик — открыть сцену · сторона выхода — «Выход на карте» у кнопки</div>';

    host.innerHTML = '';
    host.appendChild(wrap);
    /* размер видимой области карты: нужен, чтобы новая сцена появлялась в центре экрана,
       а не в случайном месте за пределами видимой части (в jsdom размеры нулевые — берём окно) */
    st.vw = wrap.clientWidth || host.clientWidth || (typeof window !== 'undefined' && window.innerWidth ? Math.max(320, window.innerWidth - 320) : 900);
    st.vh = wrap.clientHeight || host.clientHeight || (typeof window !== 'undefined' && window.innerHeight ? Math.max(240, window.innerHeight - 140) : 600);

    const layer = wrap.querySelector('.map-layer');
    const svg = wrap.querySelector('.map-svg');
    const nodes = wrap.querySelector('.nodes');
    const gridEl = wrap.querySelector('[data-grid]');
    (function applyGrid() {
      if (!gridEl) return;
      if (!view.snapGrid) { gridEl.style.display = 'none'; return; }
      const cell = gridCell(view);
      const major = cell * 5;
      gridEl.style.display = '';
      gridEl.style.backgroundSize = [major + 'px ' + major + 'px', major + 'px ' + major + 'px',
        cell + 'px ' + cell + 'px', cell + 'px ' + cell + 'px'].join(', ');
    })();

    function applyTransform() {
      layer.style.transform = 'translate(' + st.panX + 'px,' + st.panY + 'px) scale(' + st.zoom + ')';
      wrap.querySelector('[data-map="level"]').textContent = Math.round(st.zoom * 100) + '%';
    }
    st.apply = applyTransform;
    applyTransform();

    /* --- узел «Меню игры»: первый и неудаляемый --- */
    const menuNode = document.createElement('div');
    menuNode.className = 'node menu-node';
    menuNode.style.left = mPos.x + 'px';
    menuNode.style.top = mPos.y + 'px';
    menuNode.innerHTML =
      '<div class="node-head"><span class="t">⚙ МЕНЮ ИГРЫ</span><span class="badge gold">старт</span></div>' +
      '<div class="node-body"><div class="txt">' + U.esc(project.meta.title || 'Без названия') + '</div>' +
      '<div class="mono" style="margin-top:4px">языков: ' + M.langList(project).length + ' · ' + U.esc(M.langName(project, M.defaultLang(project))) + '</div></div>' +
      '<div class="node-foot"><span class="badge">настройки</span><span class="badge">языки</span><span class="badge">персонаж</span></div>';
    menuNode.addEventListener('click', function () { actions.openMenu(); });
    nodes.appendChild(menuNode);

    const startScene = M.sceneById(project, project.start);
    if (startScene && byId[startScene.id]) {
      const p = menuPos(scenes);
      const sx = startScene.pos.x + 100, sy = startScene.pos.y;
      const menuBottom = p.y + 110;
      svg.innerHTML = '<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">' +
        '<path d="M 0 0 L 10 5 L 0 10 z"></path></marker></defs>' +
        '<path class="edge menu-edge" d="M ' + (p.x + 105) + ' ' + menuBottom + ' C ' + (p.x + 105) + ' ' + (sy - 40) + ', ' + sx + ' ' + (sy - 40) + ', ' + sx + ' ' + sy + '" marker-end="url(#arrow)"><title>начало игры</title></path>';
    }

    /* --- группы свёрнутых глав --- */
    const groups = {};
    scenes.forEach(function (s) {
      const ch = collapsedIds[s.id];
      if (!ch) return;
      groups[ch] = groups[ch] || { x: 0, y: 0, n: 0 };
      groups[ch].x += s.pos.x; groups[ch].y += s.pos.y; groups[ch].n++;
    });

    const allEdges = collectEdges(project);
    scenes.forEach(function (s) {
      if (collapsedIds[s.id]) return;
      const isStart = s.id === project.start;
      const el = document.createElement('div');
      el.className = 'node' + (isStart ? ' start' : '') + (s.isEnd ? ' end' : '') +
        (s.id === view.sceneId ? ' sel' : '') + (hlNodes ? (hlNodes[s.id] ? ' hl' : ' dim') : '') +
        (s.id === lastTouched ? ' touched' : '');
      el.style.left = s.pos.x + 'px';
      el.style.top = s.pos.y + 'px';
      el.dataset.id = s.id;
      const outCount = allEdges.filter(function (e) { return e.from === s.id; }).length;
      const preview = M.localized(s, 'texts', project, M.defaultLang(project)) || '—';
      el.innerHTML =
        '<div class="node-head" data-drag="1"><span class="t" data-no-i18n>' + U.esc(s.title) + '</span>' +
        (isStart ? '<span class="badge green">старт</span>' : '') +
        (s.isEnd ? '<span class="badge red">конец</span>' : '') + '</div>' +
        '<div class="node-body"><div class="txt">' + U.esc(SG.richtext.strip(preview).slice(0, 120)) + '</div>' +
        '<div class="mono" style="margin-top:4px;color:#6e6b64">' + U.esc(s.id) + ' · ' +
        M.filledLangs(s, 'texts').length + '/' + M.langList(project).length + '</div></div>' +
        '<div class="node-foot">' +
        (s.buttons || []).slice(0, 4).map(function (b) {
          const missing = b.action === 'goto' && !b.target;
          const btext = M.buttonText(project, b, M.defaultLang(project)) || '…';
          return '<span class="badge' + (missing ? ' red' : '') + (b.color ? ' colored' : '') + '" data-btn="' + b.id + '"' +
            (b.color ? ' style="border-color:' + U.esc(b.color) + ';color:' + U.esc(b.color) + '"' : '') + '>' +
            U.esc(btext.slice(0, 14)) + '</span>';
        }).join('') +
        ((s.buttons || []).length > 4 ? '<span class="badge">+' + (s.buttons.length - 4) + '</span>' : '') +
        (outCount ? '<span class="badge">⇒ ' + outCount + '</span>' : '') + '</div>';
      nodes.appendChild(el);
    });

    Object.keys(groups).forEach(function (chId) {
      const g = groups[chId];
      const ch = (project.chapters || []).find(function (c) { return c.id === chId; });
      const el = document.createElement('div');
      el.className = 'node';
      el.style.left = (g.x / g.n) + 'px';
      el.style.top = (g.y / g.n) + 'px';
      el.style.borderStyle = 'dashed';
      el.innerHTML = '<div class="node-head"><span class="t">▸ ' + U.esc(ch ? ch.name : 'Глава') + '</span></div>' +
        '<div class="node-body">свёрнуто сцен: ' + g.n + ' (клик — развернуть)</div>';
      el.onclick = function () { view.collapsed[chId] = false; actions.rerender(); };
      nodes.appendChild(el);
    });

    function cardSize(id) {
      const el = nodes.querySelector('.node[data-id="' + id + '"]');
      return el ? { w: el.offsetWidth || CARD_W, h: el.offsetHeight || 96 } : { w: CARD_W, h: 96 };
    }

    function edgePath(e) {
      const from = byId[e.from], to = byId[e.to];
      const a = cardSize(e.from), b = cardSize(e.to);
      if (e.from === e.to) {
        const x = from.pos.x + a.w, y = from.pos.y + 20;
        return 'M ' + x + ' ' + y + ' C ' + (x + 70) + ' ' + (y - 50) + ', ' + (x + 70) + ' ' + (y + 70) + ', ' + x + ' ' + (y + 46);
      }
      /* Сторона выхода задана у кнопки: линия идёт от нужного края карточки и приходит
         в противоположный край сцены-получателя. «Авто» — прежнее поведение. */
      const side = e.side || 'auto';
      if (side !== 'auto') {
        const d = 80;
        let x1, y1, x2, y2, c1x, c1y, c2x, c2y;
        if (side === 'right') {
          x1 = from.pos.x + a.w; y1 = from.pos.y + a.h / 2;
          x2 = to.pos.x; y2 = to.pos.y + b.h / 2;
          c1x = x1 + d; c1y = y1; c2x = x2 - d; c2y = y2;
        } else if (side === 'left') {
          x1 = from.pos.x; y1 = from.pos.y + a.h / 2;
          x2 = to.pos.x + b.w; y2 = to.pos.y + b.h / 2;
          c1x = x1 - d; c1y = y1; c2x = x2 + d; c2y = y2;
        } else if (side === 'bottom') {
          x1 = from.pos.x + a.w / 2; y1 = from.pos.y + a.h;
          x2 = to.pos.x + b.w / 2; y2 = to.pos.y;
          c1x = x1; c1y = y1 + d; c2x = x2; c2y = y2 - d;
        } else { /* top */
          x1 = from.pos.x + a.w / 2; y1 = from.pos.y;
          x2 = to.pos.x + b.w / 2; y2 = to.pos.y + b.h;
          c1x = x1; c1y = y1 - d; c2x = x2; c2y = y2 + d;
        }
        return 'M ' + x1 + ' ' + y1 + ' C ' + c1x + ' ' + c1y + ', ' + c2x + ' ' + c2y + ', ' + x2 + ' ' + y2;
      }
      const x1 = from.pos.x + (to.pos.x > from.pos.x ? a.w : 0);
      const y1 = from.pos.y + a.h / 2;
      const x2 = to.pos.x + (to.pos.x > from.pos.x ? 0 : b.w);
      const y2 = to.pos.y + b.h / 2;
      const dx = Math.max(50, Math.abs(x2 - x1) * 0.45);
      return 'M ' + x1 + ' ' + y1 + ' C ' + (x1 + (x2 > x1 ? dx : -dx)) + ' ' + y1 + ', ' +
        (x2 + (x2 > x1 ? -dx : dx)) + ' ' + y2 + ', ' + x2 + ' ' + y2;
    }

    let html = svg.innerHTML;
    edges.forEach(function (e, i) {
      const cls = 'edge' + (e.conditional ? ' cond' : '') + (hlEdges && hlEdges[i] ? ' hl' : (hlEdges ? ' dim' : ''));
      html += '<path class="' + cls + '" data-edge="' + i + '" d="' + edgePath(e) + '" marker-end="url(#arrow)"><title>' +
        U.esc(e.label) + '</title></path>';
    });
    svg.innerHTML = html;

    function redrawEdges() {
      svg.querySelectorAll('path[data-edge]').forEach(function (p) {
        const e = edges[Number(p.dataset.edge)];
        if (e) p.setAttribute('d', edgePath(e));
      });
    }

    nodes.addEventListener('mousedown', function (e) {
      const node = e.target.closest('.node[data-id]');
      if (!node) return;
      const id = node.dataset.id;
      if (e.target.closest('[data-drag]')) {
        const s = M.sceneById(project, id);
        const startX = e.clientX, startY = e.clientY, ox = s.pos.x, oy = s.pos.y;
        const cell = gridCell(view);
        SG.store.beginEdit();
        function move(ev) {
          let nx = Math.max(0, ox + (ev.clientX - startX) / st.zoom);
          let ny = Math.max(0, oy + (ev.clientY - startY) / st.zoom);
          if (view.snapGrid) { nx = snapVal(nx, cell); ny = snapVal(ny, cell); }
          s.pos.x = nx;
          s.pos.y = ny;
          node.style.left = s.pos.x + 'px';
          node.style.top = s.pos.y + 'px';
          redrawEdges();
        }
        function up() {
          document.removeEventListener('mousemove', move);
          document.removeEventListener('mouseup', up);
          SG.store.commitEdit();
          SG.store.touch('move');
          actions.rerender();
        }
        document.addEventListener('mousemove', move);
        document.addEventListener('mouseup', up);
        e.preventDefault();
        return;
      }
      view.sceneId = id;
      if (e.target.closest('[data-btn]')) actions.openScene(id, e.target.closest('[data-btn]').dataset.btn);
      else actions.selectScene(id);
    });

    nodes.addEventListener('dblclick', function (e) {
      const node = e.target.closest('.node[data-id]');
      if (node) actions.openScene(node.dataset.id);
    });

    svg.addEventListener('click', function (e) {
      const p = e.target.closest('path[data-edge]');
      if (!p) return;
      const edge = edges[Number(p.dataset.edge)];
      view.sceneId = edge.from;
      actions.openScene(edge.from, edge.buttonId);
    });

    wrap.addEventListener('mousedown', function (e) {
      if (e.target.closest('.node') || e.target.closest('.map-hud') || e.target.closest('path[data-edge]')) return;
      const sx = e.clientX, sy = e.clientY, px = st.panX, py = st.panY;
      wrap.style.cursor = 'grabbing';
      function move(ev) {
        st.panX = px + (ev.clientX - sx);
        st.panY = py + (ev.clientY - sy);
        applyTransform();
      }
      function up() {
        document.removeEventListener('mousemove', move);
        document.removeEventListener('mouseup', up);
        wrap.style.cursor = '';
      }
      document.addEventListener('mousemove', move);
      document.addEventListener('mouseup', up);
    });

    wrap.addEventListener('wheel', function (e) {
      if (e.target.closest('.map-hud')) return;
      e.preventDefault();
      const rect = wrap.getBoundingClientRect();
      const mx = e.clientX - rect.left, my = e.clientY - rect.top;
      const old = st.zoom;
      st.zoom = Math.max(0.25, Math.min(2.2, st.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
      st.panX = mx - (mx - st.panX) * (st.zoom / old);
      st.panY = my - (my - st.panY) * (st.zoom / old);
      applyTransform();
    }, { passive: false });

    wrap.querySelector('.map-hud').addEventListener('click', function (e) {
      const m = e.target.getAttribute('data-map');
      if (!m) return;
      if (m === 'plus') { st.zoom = Math.min(2.2, st.zoom * 1.2); applyTransform(); }
      if (m === 'minus') { st.zoom = Math.max(0.25, st.zoom / 1.2); applyTransform(); }
      if (m === 'fit') V.fit(host, project, view);
      if (m === 'add') actions.addScene();
      if (m === 'hl') { view.highlightBranch = e.target.checked; actions.rerender(); }
      if (m === 'locate') V.locateLast(host, project, view, actions);
      if (m === 'locateStart') V.locateStart(host, project, view, actions);
    });

    /* «По сетке» и шаг сетки: выбор из списка и флажок приходят событием change
       (клавиатура и подпись-обёртка тоже его дают, в отличие от click) */
    wrap.querySelector('.map-hud').addEventListener('change', function (e) {
      const m = e.target.getAttribute('data-map');
      if (m === 'snap') { view.snapGrid = e.target.checked; actions.rerender(); }
      if (m === 'gridStep') { view.gridStep = Number(e.target.value) || V.GRID_DEFAULT; actions.rerender(); }
    });
  };

  /* --- где сейчас смотрит пользователь ---
     Возвращает точку в координатах карты (не экрана): центр видимой области с учётом панорамы и масштаба.
     Нужна для «+ Сцена»: новый блок появляется ровно посередине того, что видно на экране. */
  V.viewCenter = function () {
    const wrap = typeof document !== 'undefined' ? document.querySelector('#content .map-wrap') : null;
    const w = (wrap && wrap.clientWidth) || st.vw || 900;
    const h = (wrap && wrap.clientHeight) || st.vh || 600;
    return { x: (w / 2 - st.panX) / st.zoom, y: (h / 2 - st.panY) / st.zoom, w: w, h: h };
  };
  /* координаты (левый верхний угол) для новой карточки — по центру видимой области */
  V.centerSpot = function () {
    const c = V.viewCenter();
    const spot = { x: Math.max(0, Math.round(c.x - CARD_W / 2)), y: Math.max(0, Math.round(c.y - 48)) };
    const v = (SG.store && SG.store.view) || {};
    if (v.snapGrid) {
      const cell = gridCell(v);
      spot.x = snapVal(spot.x, cell);
      spot.y = snapVal(spot.y, cell);
    }
    return spot;
  };

  /* --- центрирование на карточке --- */
  V.focusNode = function (host, id) {
    const wrap = host.querySelector('.map-wrap');
    if (!wrap) return false;
    const el = wrap.querySelector('.node[data-id="' + id + '"]');
    if (!el) return false;
    const w = wrap.clientWidth, h = wrap.clientHeight;
    const x = parseFloat(el.style.left) || 0;
    const y = parseFloat(el.style.top) || 0;
    st.zoom = Math.max(0.85, Math.min(1.1, st.zoom));
    st.panX = w / 2 - (x + (el.offsetWidth || CARD_W) / 2) * st.zoom;
    st.panY = h / 2 - (y + (el.offsetHeight || 96) / 2) * st.zoom;
    if (st.apply) st.apply();
    el.classList.add('flash');
    setTimeout(function () { el.classList.remove('flash'); }, 1200);
    return true;
  };

  V.locateLast = function (host, project, view, actions) {
    const last = SG.store.lastTouchedScene || project.meta.lastScene;
    const target = (last && M.sceneById(project, last)) ? last : (project.start || (project.scenes[0] || {}).id);
    if (!target) { SG.ui.toast('В проекте пока нет сцен', 'err'); return; }
    if (!V.focusNode(host, target)) {
      SG.store.view.sceneId = target;
      actions.rerender();
      V.focusNode(host, target);
    }
    const sc = M.sceneById(project, target);
    SG.store.view.sceneId = target;
    actions.selectScene(target);
    SG.ui.toast((last ? 'Последний изменённый блок: ' : 'Первый блок: ') + (sc ? sc.title : target), 'ok');
  };

  V.locateStart = function (host, project, view, actions) {
    const target = project.start || (project.scenes[0] || {}).id;
    if (!target) return;
    SG.store.view.sceneId = target;
    actions.selectScene(target);
    V.focusNode(host, target);
  };

  V.fit = function (host, project, view) {
    const wrap = host.querySelector('.map-wrap');
    if (!wrap) return;
    const scenes = visibleScenes(project, view);
    if (!scenes.length) return;
    const mp = menuPos(scenes);
    let minX = Math.min(mp.x, 1e9), minY = Math.min(mp.y, 1e9), maxX = mp.x + 220, maxY = 1e9;
    scenes.forEach(function (s) {
      minX = Math.min(minX, s.pos.x); minY = Math.min(minY, s.pos.y);
      maxX = Math.max(maxX, s.pos.x + 240); maxY = Math.max(maxY, s.pos.y + 140);
    });
    const w = wrap.clientWidth, h = wrap.clientHeight;
    st.zoom = Math.max(0.25, Math.min(1.2, Math.min(w / (maxX - minX + 80), h / (maxY - minY + 80))));
    st.panX = (w - (maxX - minX) * st.zoom) / 2 - minX * st.zoom;
    st.panY = (h - (maxY - minY) * st.zoom) / 2 - minY * st.zoom;
    if (st.apply) st.apply();
  };

  SG.views = SG.views || {};
  SG.views.map = V;
})();

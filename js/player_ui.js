/* StoryGame Builder — проигрыватель сцены */
(function () {
  const SG = window.SG, U = SG.util, M = SG.model;
  const P = {};
  const SETTINGS_KEY = 'sgb:player-settings';

  function loadSettings() {
    try { return JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'); } catch (e) { return {}; }
  }
  function saveSettings(s) { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch (e) { } }

  P.create = function (opts) {
    const project = opts.project;
    const rt = opts.rt;
    const ui = Object.assign(M.defaultUI(), project.ui || {});
    const menuCfg = Object.assign(M.defaultMenu(), project.menu || {});
    const panels = menuCfg.panels || {};
    const state = {
      root: opts.root, project: project, rt: rt, mode: opts.mode || 'play',
      settings: loadSettings(),
      savePrefix: 'sgb:save:' + (project.meta.id || 'game') + (opts.mode === 'test' ? ':test:' : ':'),
      _lastScene: '__init__', overlay: null, userState: opts.userState || null,
      animating: false, audio: [], videoWarned: false,
      /* фоновый звук сцены: assetId — какой файл сейчас играет */
      sceneAudio: { assetId: null, snd: null, data: null },
      /* стартовый экран с кнопкой «Начать»: в тесте конструктора не мешает */
      started: !(opts.startScreen !== false && opts.mode !== 'test' && menuCfg.start && menuCfg.start.enabled !== false)
    };

    function langCodes() { return M.langCodes(project); }
    function currentLang() {
      const l = state.settings.lang;
      return (l && langCodes().indexOf(l) >= 0) ? l : M.defaultLang(project);
    }
    function L(node, field) { return M.localized(node, field, project, currentLang()); }

    /* Тему выбирает автор игры. Переключатель у игрока — только если автор это
       разрешил; иначе всегда тема из конструктора. */
    function themeNow() {
      const base = ui.theme || ui.themeDefault || 'dark';
      if (!ui.themeEditable) return base;
      const picked = state.settings.theme;
      return (picked === 'light' || picked === 'dark') ? picked : base;
    }

    /* подпись интерфейса игры: перевод автора или значение по умолчанию */
    function t(key) {
      const vals = (menuCfg.labels || {})[key] || {};
      const pick = function (code) {
        const v = vals[code];
        return v == null ? '' : String(v);
      };
      /* откат только на основной язык проекта и на встроенный русский вариант:
         иначе однократно переведённая подпись показывалась бы всем языкам */
      return pick(currentLang()) || pick(M.defaultLang(project)) || M.LABEL_DEFAULTS[key] || key;
    }

    /* строка меню от автора: новый формат — перевод по языкам, старый — просто текст */
    function menuText(field) {
      const v = menuCfg[field];
      if (typeof v === 'string') return v;
      return M.localized(menuCfg, field, project, currentLang());
    }

    state.root.innerHTML =
      '<div class="pg">' +
      '<header class="pg-head"><div class="pg-title"></div>' +
      '<div class="pg-head-right"><select class="pg-lang" title="Язык"></select><div class="pg-menu"></div></div></header>' +
      '<div class="pg-body">' +
      '<main class="pg-main"><div class="pg-media"></div><div class="pg-text"></div><div class="pg-buttons"></div></main>' +
      '<aside class="pg-side"><div class="pg-portrait"></div>' +
      '<div class="pg-stats pg-panel" hidden><h4>Характеристики</h4><div class="list"></div></div>' +
      '<div class="pg-inv pg-panel" hidden><h4>Инвентарь</h4><div class="list"></div></div></aside>' +
      '</div>' +
      '<div class="pg-start" hidden></div>' +
      '<div class="pg-end" hidden><h2>Конец</h2><div class="pg-note pg-end-credit"></div>' +
      '<div class="pg-end-btns"><button class="pg-restart">Начать заново</button><button class="pg-end-menu" hidden>В меню</button></div></div>' +
      '</div>';

    const el = {
      pg: state.root.querySelector('.pg'),
      title: state.root.querySelector('.pg-title'),
      menu: state.root.querySelector('.pg-menu'),
      lang: state.root.querySelector('.pg-lang'),
      media: state.root.querySelector('.pg-media'),
      text: state.root.querySelector('.pg-text'),
      buttons: state.root.querySelector('.pg-buttons'),
      portrait: state.root.querySelector('.pg-portrait'),
      stats: state.root.querySelector('.pg-stats'),
      statsList: state.root.querySelector('.pg-stats .list'),
      inv: state.root.querySelector('.pg-inv'),
      invList: state.root.querySelector('.pg-inv .list'),
      end: state.root.querySelector('.pg-end'),
      start: state.root.querySelector('.pg-start'),
      body: state.root.querySelector('.pg-body')
    };

    /* контейнер для сообщений: живёт вне перерисовки сцены */
    const msgsBox = document.createElement('div');
    msgsBox.className = 'pg-msgs';
    el.pg.appendChild(msgsBox);

    function applyUi() {
      const s = state.settings;
      el.pg.dataset.theme = themeNow();
      el.pg.dataset.layout = ui.layout || 'side';
      el.pg.style.setProperty('--p-size', (s.fontSize || ui.fontSize || 17) + 'px');
      const f = ui.fontFamily;
      el.pg.style.setProperty('--p-font', f === 'sans' ? 'system-ui, "Segoe UI", sans-serif'
        : f === 'mono' ? 'ui-monospace, monospace' : 'Georgia, "Times New Roman", serif');
      el.pg.style.setProperty('--p-accent', ui.accent || '#c8a24a');
      /* Высота картинки локации: если игрок задал свою — берём её; 0 значит «авто».
         Если игрок ничего не выбирал — действует значение автора (ui.mediaHeight). */
      const rawMh = s.mediaHeight != null ? s.mediaHeight : ui.mediaHeight;
      const mh = Math.round(U.num(rawMh));
      if (mh > 0) {
        el.pg.style.setProperty('--p-media-h', Math.max(100, Math.min(1200, mh)) + 'px');
        el.pg.dataset.mediaH = '1';
      } else {
        el.pg.style.removeProperty('--p-media-h');
        delete el.pg.dataset.mediaH;
      }
      el.buttons.className = 'pg-buttons' + (ui.buttonsStyle === 'inline' ? ' inline' : '');
      el.pg.querySelector('.pg-end-credit').textContent = menuText('credits') || 'Инструмент для ваших игровых идей (с) 2026';
      const stHead = el.stats.querySelector('h4');
      if (stHead) stHead.textContent = t('statsTitle');
      const invHead = el.inv.querySelector('h4');
      if (invHead) invHead.textContent = t('invTitle');
    }

    /* ---------- медиа ---------- */
    /* ---------- медиа сцены ----------
       Перед перерисовкой старое медиа освобождается: у видео снимается src и вызывается load(),
       картинки теряют ссылки. Иначе при переходах между сценами в памяти копятся все ролики игры. */
    const VIDEO_OK = (function () {
      try {
        const v = document.createElement('video');
        if (!v.canPlayType) return false;
        return !!(v.canPlayType('video/mp4; codecs="avc1.42E01E"') ||
          v.canPlayType('video/mp4') ||
          v.canPlayType('video/webm; codecs="vp9"') ||
          v.canPlayType('video/webm; codecs="vp8"'));
      } catch (e) { return false; }
    })();

    function releaseMedia() {
      const vids = el.media.querySelectorAll('video');
      for (let i = 0; i < vids.length; i++) {
        const v = vids[i];
        try {
          v.onended = null;
          v.pause();
          v.removeAttribute('src');
          while (v.firstChild) v.removeChild(v.firstChild);
          v.load();
        } catch (e) { }
        v.remove();
      }
      const imgs = el.media.querySelectorAll('img');
      for (let i = 0; i < imgs.length; i++) {
        imgs[i].removeAttribute('src');
        imgs[i].remove();
      }
      el.media.innerHTML = '';
      el.media.style.backgroundImage = '';
      el.media.style.opacity = '';
    }

    function renderMedia(sc) {
      releaseMedia();
      el.media.className = 'pg-media';
      const media = sc.media || {};
      const bg = media.bg || {};
      let has = false;

      if (bg.asset) {
        const a = M.assetById(project, bg.asset);
        if (a && a.data) {
          if (bg.fit === 'center') {
            /* Картинка по центру — на всю высоту блока медиа (её задаёт ползунок «Высота картинки
               локации» в настройках игрока или автора); ширина подтягивается по пропорциям.
               По бокам, если картинка уже блока, — её же смазанные края, уходящие в темноту. */
            const wrap = document.createElement('div');
            wrap.className = 'pg-bgcenter';
            ['l', 'r'].forEach(function (side) {
              const bl = document.createElement('div');
              bl.className = 'pg-bgblur ' + side;
              bl.style.backgroundImage = 'url("' + a.data + '")';
              wrap.appendChild(bl);
            });
            const core = document.createElement('img');
            core.className = 'pg-bgcore';
            core.src = a.data;
            core.alt = '';
            core.style.height = '100%';
            wrap.appendChild(core);
            el.media.appendChild(wrap);
          } else {
            el.media.style.backgroundImage = 'url("' + a.data + '")';
            el.media.style.backgroundSize = bg.fit === 'stretch' ? '100% 100%' : (bg.fit || 'cover');
            el.media.style.backgroundPosition = 'center';
            el.media.style.backgroundRepeat = 'no-repeat';
          }
          el.media.style.opacity = bg.opacity == null ? 1 : bg.opacity;
          has = true;
        }
      }
      (media.images || []).forEach(function (im) {
        const a = M.assetById(project, im.asset);
        if (!a || !a.data) return;
        const img = document.createElement('img');
        img.className = 'overlay';
        img.src = a.data;
        img.alt = '';
        img.style.left = (im.x == null ? 50 : im.x) + '%';
        img.style.top = (im.y == null ? 50 : im.y) + '%';
        img.style.width = (im.w == null ? 40 : im.w) + '%';
        img.style.objectFit = im.fit || 'contain';
        el.media.appendChild(img);
        has = true;
      });
      (media.videos || []).forEach(function (v, idx) {
        const a = M.assetById(project, v.asset);
        if (!a || !a.data) return;

        function showFallback(reason) {
          if (v.fallback) {
            const fa = M.assetById(project, v.fallback);
            if (fa && fa.data) {
              const img = document.createElement('img');
              img.className = 'overlay';
              img.src = fa.data;
              img.alt = '';
              img.style.left = (v.x == null ? 50 : v.x) + '%';
              img.style.top = (v.y == null ? 50 : v.y) + '%';
              img.style.width = (v.w == null ? 80 : v.w) + '%';
              img.style.objectFit = 'contain';
              el.media.appendChild(img);
            }
          }
          if (!state.videoWarned) {
            state.videoWarned = true;
            showMessage({ ru: 'Браузер не может воспроизвести видео (' + (reason || 'кодек не поддерживается') + ') — ' +
              (v.fallback ? 'показано резервное изображение' : 'видео пропущено') });
          }
        }

        if (!VIDEO_OK) { showFallback('нет поддержки видео'); has = true; return; }

        const vid = document.createElement('video');
        vid.src = a.data;
        vid.loop = !!v.loop;
        vid.muted = !!v.muted;
        vid.playsInline = true;
        vid.setAttribute('playsinline', '');
        vid.style.left = (v.x == null ? 50 : v.x) + '%';
        vid.style.top = (v.y == null ? 50 : v.y) + '%';
        vid.style.width = (v.w == null ? 80 : v.w) + '%';
        vid.addEventListener('error', function () {
          try { vid.pause(); vid.removeAttribute('src'); vid.load(); } catch (e) { }
          vid.remove();
          showFallback('файл не открылся');
        });
        vid.addEventListener('ended', function () { if (!v.loop) rt.videoEnded(idx); });
        el.media.appendChild(vid);
        if (v.autoplay !== false) {
          const pr = vid.play();
          if (pr && pr.catch) pr.catch(function () {
            /* автозапуск со звуком браузер может запретить — даём кнопку */
            if (el.media.querySelector('.pg-video-play')) return;
            const btn = document.createElement('button');
            btn.className = 'pg-video-play';
            btn.textContent = '▶ Воспроизвести видео';
            btn.onclick = function () { vid.play(); btn.remove(); };
            el.media.appendChild(btn);
          });
        }
        has = true;
      });
      el.media.style.display = has ? '' : 'none';
    }

    /* ---------- боковые панели ---------- */
    function renderStats() {
      if (ui.showStats === false) { el.stats.hidden = true; return; }
      const params = (project.params || []).filter(function (p) { return p.visible !== false; });
      if (!params.length) { el.stats.hidden = true; return; }
      el.stats.hidden = false;
      el.statsList.innerHTML = params.map(function (p) {
        const v = rt.state.params[p.id];
        const name = U.esc(M.paramName(project, p, currentLang()));
        const hex = M.paramColorHex(p.color);
        const dot = hex ? '<span class="pg-pdot" style="background:' + hex + '"></span>' : '';
        const barHex = M.barColor(p, v, p.min, p.max) || hex;
        if (p.type === 'boolean') {
          return '<div class="pg-stat">' + dot + '<span class="nm">' + name + '</span><span class="vl">' + (v ? 'да' : 'нет') + '</span></div>';
        }
        if (p.type === 'number' && p.widget === 'bar') {
          const min = p.min == null ? 0 : U.num(p.min);
          const max = p.max == null ? Math.max(10, U.num(v)) : U.num(p.max);
          const pct = max > min ? Math.max(0, Math.min(100, (U.num(v) - min) / (max - min) * 100)) : 0;
          return '<div class="pg-stat">' + dot + '<div style="flex:1"><div class="nm">' + name + '</div>' +
            '<div class="pg-bar" data-bar="' + M.paramBar(p) + '"><i' + (barHex ? ' style="background:' + barHex + ';width:' + pct.toFixed(0) + '%"' : ' style="width:' + pct.toFixed(0) + '%"') + '></i></div></div>' +
            '<div class="vl">' + U.esc(v) + '</div></div>';
        }
        return '<div class="pg-stat">' + dot + '<span class="nm">' + name + '</span><span class="vl">' + U.esc(v) + '</span></div>';
      }).join('');
    }

    function invItems(category) {
      return (project.items || []).filter(function (i) {
        return i.visible !== false && i.category === (category || 'item') && U.num(rt.state.items[i.id]) > 0;
      });
    }

    /* Иконки инвентаря всегда квадратные: картинка вписывается в квадрат и не
       растягивает строку, какой бы пропорции ни был файл. */
    function invIcon(i) {
      const a = i.icon ? M.assetById(project, i.icon) : null;
      const bad = M.iconIssue(project, i);
      if (bad) return '<span class="pg-inv-icon pg-inv-empty" title="' + U.esc(bad) + '">?</span>';
      return a && a.data ? '<img class="pg-inv-icon" src="' + a.data + '" alt="">' : '<span class="pg-inv-icon pg-inv-empty"></span>';
    }

    function renderInventory() {
      if (ui.showInventory === false) { el.inv.hidden = true; return; }
      const items = invItems('item');
      el.inv.hidden = false;
      const lim = rt.invLimits ? rt.invLimits() : { maxVolume: 0, maxWeightG: 0 };
      const tot = rt.invTotals ? rt.invTotals() : { volume: 0, weight: 0 };
      const facts = [];
      if (lim.maxVolume) facts.push('объём ' + tot.volume + '/' + lim.maxVolume);
      if (lim.maxWeightG) facts.push('вес ' + tot.weight + ' г / ' + lim.maxWeightG + ' г');
      const head = el.inv.querySelector('h4');
      if (head) head.innerHTML = U.esc(t('invTitle')) + (facts.length ? ' <span class="pg-inv-cap">' + U.esc(facts.join(' · ')) + '</span>' : '');
      if (!items.length) { el.invList.innerHTML = '<div class="pg-note">пусто</div>'; return; }
      el.invList.innerHTML = items.map(function (i) {
        const cnt = U.num(rt.state.items[i.id]);
        const canDrop = M.itemDroppable(i);
        const canDropAll = canDrop && i.stackable && cnt > 1;
        return '<div class="pg-inv-item" data-inv-item="' + U.esc(i.id) + '" title="' + U.esc(M.itemDesc(project, i, currentLang())) + '">' +
          invIcon(i) +
          '<span class="nm">' + U.esc(M.itemName(project, i, currentLang())) + '</span>' +
          (i.stackable && cnt > 1 ? '<span class="cnt">×' + cnt + '</span>' : '') +
          (canDrop
            ? '<button class="pg-inv-drop" data-drop="' + U.esc(i.id) + '" title="Выбросить одну штуку">−</button>' +
              (canDropAll ? '<button class="pg-inv-drop all" data-drop-all="' + U.esc(i.id) + '" title="Выбросить всё">×</button>' : '')
            : '<span class="pg-nodrop" title="Невозможно выбросить" aria-label="Невозможно выбросить">🔒</span>') +
          '</div>';
      }).join('');
    }

    /* Окно предмета: клик по иконке в инвентаре. Картинка (примерно 350×350), название,
       описание и только доступные кнопки: «Использовать» — если автор включил использование
       в настройках предмета, «Выбросить» — если предмет можно выбросить. */
    function openItemWindow(id) {
      const it = M.itemById(project, id);
      if (!it) return null;
      const cnt = U.num(rt.state.items[id]);
      if (cnt <= 0) return null;
      const a = it.icon ? M.assetById(project, it.icon) : null;
      const name = M.itemName(project, it, currentLang());
      const desc = M.itemDesc(project, it, currentLang());
      const canDrop = M.itemDroppable(it);
      const canUse = rt.canUseItem ? rt.canUseItem(id) : false;
      const stack = !!it.stackable && cnt > 1;
      const html = '<div class="pg-itemview">' +
        '<div class="pg-itemview-img">' + (a && a.data
          ? '<img src="' + a.data + '" alt="' + U.esc(name) + '">'
          : U.imgPlaceholder(name, 'pg-itemview-empty')) + '</div>' +
        '<div class="pg-itemview-name">' + U.esc(name) +
          (stack ? ' <span class="cnt">×' + cnt + '</span>' : '') + '</div>' +
        (desc ? '<div class="pg-itemview-desc">' + U.esc(desc) + '</div>' : '') +
        '<div class="pg-itemview-btns">' +
          (canUse ? '<button class="pg-itembtn use" data-item-use="' + U.esc(id) + '">' + U.esc(t('itemUse')) + '</button>' : '') +
          (canDrop ? '<button class="pg-itembtn drop" data-item-drop="' + U.esc(id) + '">' + U.esc(t('itemDrop')) + '</button>' : '') +
          (canDrop && stack ? '<button class="pg-itembtn dropall" data-item-dropall="' + U.esc(id) + '">' + U.esc(t('itemDropAll')) + '</button>' : '') +
        '</div>' +
        '<div class="pg-itemview-close"><button data-close>' + U.esc(t('close')) + '</button></div>' +
        '</div>';
      const back = openOverlay(html, 'pg-item-dialog');
      back.addEventListener('click', function (e) {
        const useB = e.target.closest ? e.target.closest('[data-item-use]') : null;
        if (useB) {
          e.preventDefault();
          const iid = useB.getAttribute('data-item-use');
          closeOverlay();
          const res = rt.useItem ? rt.useItem(iid) : null;
          if (res && !res.ok && res.msg) toast(res.msg, 'err');
          return;
        }
        const dropB = e.target.closest ? e.target.closest('[data-item-drop], [data-item-dropall]') : null;
        if (dropB) {
          e.preventDefault();
          const all = dropB.hasAttribute('data-item-dropall');
          const iid = dropB.getAttribute(all ? 'data-item-dropall' : 'data-item-drop');
          if (rt.dropItem) rt.dropItem(iid, all);
          renderInventory();
          if (U.num(rt.state.items[iid]) > 0) openItemWindow(iid);
          else closeOverlay();
          return;
        }
      });
      return back;
    }

    function renderPortrait() {
      if (ui.showPortrait === false) { el.portrait.innerHTML = ''; return; }
      const look = rt.lookOf();
      const portrait = look.portrait || ui.portraitAsset;
      const a = portrait ? M.assetById(project, portrait) : null;
      el.portrait.innerHTML = '<div class="pg-panel pg-portrait-box">' +
        (a && a.data ? '<img src="' + a.data + '" alt="' + U.esc(a.name || '') + '" class="zoomable"' +
            ' data-zoom="' + U.esc(portrait) + '" data-zoom-label="' + U.esc(a.name || '') + '" title="Открыть в полном размере">'
                     : U.imgPlaceholder('Портрет', 'pg-img-empty')) +
        '</div>';
      const pimg = el.portrait.querySelector('img[data-zoom]');
      if (pimg) pimg.onclick = function () { openZoom(pimg.getAttribute('data-zoom'), pimg.getAttribute('data-zoom-label')); };
    }

    /* место под изображение с подписью: картинка или заглушка */
    function lookBox(assetId, label, cls) {
      const a = assetId ? M.assetById(project, assetId) : null;
      return '<div class="pg-char-slot">' +
        (a && a.data
          ? '<img class="' + cls + '" src="' + a.data + '" alt="' + U.esc(a.name || label) + '"' +
            ' data-zoom="' + U.esc(assetId) + '" data-zoom-label="' + U.esc(label) + '" title="Открыть в полном размере">'
          : U.imgPlaceholder(label, 'pg-img-empty ' + cls)) +
        '<div class="pg-char-slot-cap">' + U.esc(label) + '</div></div>';
    }

    function toast(msg, kind) {
      if (SG.ui && SG.ui.toast) SG.ui.toast(msg, kind);
      else console.log(msg);
    }

    function closeOverlay() { if (state.overlay) { state.overlay.remove(); state.overlay = null; } }

    /* картинка на весь экран: клик по любому изображению в панели */
    function openZoom(assetId, label) {
      const a = assetId ? M.assetById(project, assetId) : null;
      if (!a || !a.data) return;
      if (el.pg.querySelector('.pg-zoom')) el.pg.querySelector('.pg-zoom').remove();
      const back = document.createElement('div');
      back.className = 'pg-zoom';
      const cap = label || a.name || '';
      back.innerHTML = '<figure><img src="' + a.data + '" alt="' + U.esc(cap) + '">' +
        (cap ? '<figcaption>' + U.esc(cap) + '</figcaption>' : '') + '</figure>';
      const close = function () {
        back.remove();
        document.removeEventListener('keydown', onKey);
      };
      function onKey(e) { if (e.key === 'Escape') close(); }
      back.addEventListener('click', close);
      document.addEventListener('keydown', onKey);
      el.pg.appendChild(back);
    }

    function openOverlay(html, cls) {
      closeOverlay();
      const back = document.createElement('div');
      back.className = 'pg-overlay';
      back.innerHTML = '<div class="pg-dialog' + (cls ? ' ' + cls : '') + '">' + html + '</div>';
      back.addEventListener('click', function (e) {
        const z = e.target.closest('[data-zoom]');
        if (z) { openZoom(z.getAttribute('data-zoom'), z.getAttribute('data-zoom-label') || ''); return; }
        if (state.blockingImage === back || state.blockingText === back) return;   /* картинку «отдельно» и большой текст закрывают кнопкой */
        if (e.target === back || e.target.hasAttribute('data-close')) closeOverlay();
      });
      el.pg.appendChild(back);
      state.overlay = back;
      return back;
    }

    /* ---------- панели меню ---------- */
    function openCharacter() {
      const ch = project.character || {};
      const look = rt.lookOf();
      let html = '<h3>' + U.esc(look.name || 'Персонаж') + (look.role ? ' <span class="pg-tag">' + U.esc(look.role) + '</span>' : '') + '</h3>';
      /* лицо · образ · одежда — одной строкой слева направо, инвентарь — под ними */
      html += '<div class="pg-char">';
      html += '<div class="pg-char-media">' +
        lookBox(look.portrait, t('charFace'), 'pg-char-portrait') +
        lookBox(look.full, t('charFull'), 'pg-char-full') +
        lookBox(look.clothing, t('charClothing'), 'pg-char-clothing') +
        ((ch.images || []).length ? '<div class="pg-char-gallery">' + (ch.images || []).map(function (im) {
          const a = M.assetById(project, im.asset);
          return a && a.data
            ? '<img src="' + a.data + '" title="' + U.esc(a.name) + '" data-zoom="' + U.esc(im.asset) + '" data-zoom-label="' + U.esc(a.name || '') + '">'
            : '';
        }).join('') + '</div>' : '') +
        '</div>';
      if (ui.showInventory !== false) {
        const inv = invItems('item');
        html += '<div class="pg-char-inv"><span class="cap">' + U.esc(t('invTitle')) + '</span>' +
          (inv.length ? inv.map(function (i) {
            const a = i.icon ? M.assetById(project, i.icon) : null;
            const cnt = U.num(rt.state.items[i.id]);
            return '<span class="pg-inv-chip" title="' + U.esc(M.itemDesc(project, i, currentLang())) + '">' +
              (a && a.data ? '<img src="' + a.data + '">' : '') +
              '<span>' + U.esc(M.itemName(project, i, currentLang())) + '</span>' +
              (i.stackable && cnt > 1 ? '<span class="n">×' + cnt + '</span>' : '') + '</span>';
          }).join('') : '<span class="pg-note">пусто</span>') + '</div>';
      }
      const descNow = rt.description ? rt.description(currentLang()) : (ch.description || '');
      html += '<div class="pg-char-info">' + (descNow ? SG.richtext.render(descNow) : '<span class="pg-note">описание не задано</span>');
      const own = invItems('skill').concat(invItems('status'));
      if (own.length) {
        html += '<div class="pg-sub">Навыки и состояния</div>' + own.map(function (i) {
          return '<div class="pg-attr-row"><span>' + U.esc(M.itemName(project, i, currentLang())) + '</span><span class="pg-attr-val">' + U.num(rt.state.items[i.id]) + '</span></div>';
        }).join('');
      }
      html += '</div></div>' +
        '<div style="margin-top:10px;text-align:right"><button data-close>' + U.esc(t('close')) + '</button></div>';
      openOverlay(html, 'wide');
    }

    function openDetails() {
      /* автор выключил детали — окно не открываем даже из сохранённой сессии */
      if ((project.character || {}).detailsEnabled === false) return;
      const list = rt.detailsList();
      let html = '<h3>' + U.esc(t('detailsTitle')) + '</h3>';
      if (!list.length) html += '<div class="pg-note">' + U.esc(t('detailsEmpty')) + '</div>';
      else {
        html += '<div class="pg-details">' + list.map(function (d) {
          const a = d.asset ? M.assetById(project, d.asset) : null;
          return '<figure class="pg-detail' + (a && a.data ? ' zoomable' : '') + '"' +
            (a && a.data ? ' data-zoom="' + U.esc(d.asset) + '" data-zoom-label="' + U.esc(d.label) + '" title="Открыть в полном размере"' : '') + '>' +
            (a && a.data ? '<img src="' + a.data + '" alt="' + U.esc(d.label) + '">'
                         : U.imgPlaceholder(d.label, 'pg-img-empty')) +
            '<figcaption>' + U.esc(d.label) + '</figcaption></figure>';
        }).join('') + '</div>';
      }
      html += '<div style="margin-top:10px;text-align:right"><button data-close>' + U.esc(t('close')) + '</button></div>';
      openOverlay(html, 'wide');
    }

    function openJournal() {
      const entries = rt.history.slice().reverse();
      let html = '<h3>' + U.esc(t('journalTitle')) + '</h3>';
      if (!entries.length) html += '<div class="pg-note">Записей пока нет.</div>';
      else {
        html += '<div class="pg-journal">';
        entries.forEach(function (h) {
          const sc = M.sceneById(project, h.scene);
          if (h.type === 'choice') {
            if (menuCfg.journalIncludeChoices === false) return;
            const btn = sc ? (sc.buttons || []).find(function (b) { return b.id === h.button; }) : null;
            const text = btn ? (M.buttonText(project, btn, currentLang()) || btn.id) : (h.text || '');
            html += '<div class="pg-journal-row choice"><span class="ic">→</span><span>' + U.esc(text) + '</span></div>';
          } else {
            html += '<div class="pg-journal-row scene"><span class="ic">◆</span><span>' + U.esc(sc ? sc.title : h.scene) + '</span></div>';
            if (h.via && h.via !== 'start' && h.via.indexOf('button:') !== 0) {
              html += '<div class="pg-journal-row note"><span class="ic"></span><span class="pg-note">' + U.esc(h.via) + '</span></div>';
            }
          }
        });
        html += '</div>';
      }
      html += '<div style="margin-top:10px;text-align:right"><button data-close>' + U.esc(t('close')) + '</button></div>';
      openOverlay(html, 'wide');
    }

    /* Навыки, достижения и изменения — то, что показывает панель «Атрибуты».
       Если их нет, панель и её кнопка не нужны вовсе: пустая надпись только сбивает игрока. */
    function attributeItems() {
      return (project.items || []).filter(function (i) {
        return i.visible !== false && i.category && i.category !== 'item';
      });
    }

    function openAttributes() {
      if (!attributeItems().length) return;
      let html = '<h3>' + U.esc(t('attrsTitle')) + '</h3>';
      const cats = M.ITEM_CATEGORIES.filter(function (c) { return c.id !== 'item'; });
      cats.forEach(function (cat) {
        const list = (project.items || []).filter(function (i) { return i.visible !== false && i.category === cat.id; });
        if (!list.length) return;
        html += '<div class="pg-sub">' + U.esc(cat.label) + '</div>';
        list.forEach(function (i) {
          const cnt = U.num(rt.state.items[i.id]);
          const icon = i.icon ? M.assetById(project, i.icon) : null;
          html += '<div class="pg-attr-row' + (cnt > 0 ? ' got' : '') + '">' +
            (icon && icon.data ? '<img src="' + icon.data + '">' : '<span class="dotmark">' + (cnt > 0 ? '●' : '○') + '</span>') +
            '<span class="pg-attr-name">' + U.esc(M.itemName(project, i, currentLang())) + '</span>' +
            '<span class="pg-attr-val">' + (i.stackable && cnt > 1 ? '×' + cnt : (cnt > 0 ? 'есть' : '—')) + '</span>' +
            (M.itemDesc(project, i, currentLang()) ? '<span class="pg-attr-desc">' + U.esc(M.itemDesc(project, i, currentLang())) + '</span>' : '') +
            '</div>';
        });
      });
      html += '<div style="margin-top:10px;text-align:right"><button data-close>' + U.esc(t('close')) + '</button></div>';
      openOverlay(html);
    }

    /* ---------- сохранения ----------
       Запись: { kind: 'storygame-save', version, savedAt, gameId, gameTitle, formatVersion, app, state }.
       Игра и версия формата пишутся вместе с прохождением: по ним видно, что слот от другой игры. */
    const SAVE_KIND = 'storygame-save';
    const SAVE_VERSION = 'savesave-2';

    function slotKey(n) { return state.savePrefix + n; }
    function autoKey() { return state.savePrefix + 'auto'; }
    function readSlot(n) { try { return JSON.parse(localStorage.getItem(slotKey(n)) || 'null'); } catch (e) { return null; } }
    function readAuto() { try { return JSON.parse(localStorage.getItem(autoKey()) || 'null'); } catch (e) { return null; } }

    function makeSave() {
      return {
        kind: SAVE_KIND, savesave: SAVE_VERSION,
        savedAt: U.nowIso(),
        gameId: project.meta.id || '',
        gameTitle: project.meta.title || '',
        formatVersion: (SG.container && SG.container.MAX_FORMAT) || 2,
        app: (SG.VERSION || '') + (SG.BUILD ? '/' + SG.BUILD : ''),
        state: rt.snapshot()
      };
    }

    /* почему сохранение нельзя грузить как есть; null — всё в порядке */
    function saveProblem(d) {
      if (!d || !d.state) return 'Сохранение повреждено';
      if (d.kind && d.kind !== SAVE_KIND) return 'Файл не похож на сохранение StoryGame';
      if (d.gameId && project.meta.id && d.gameId !== project.meta.id) {
        return 'Сохранение от другой игры' + (d.gameTitle ? ' — «' + d.gameTitle + '»' : '');
      }
      if (d.formatVersion && Number(d.formatVersion) > ((SG.container && SG.container.MAX_FORMAT) || 2)) {
        return 'Сохранение создано в более новой версии формата (' + d.formatVersion + ')';
      }
      const st = d.state.state || {};
      if (st.scene && !M.sceneById(project, st.scene)) {
        return 'Сохранение несовместимо с этой версией игры: сцены «' + st.scene + '» больше нет';
      }
      return null;
    }

    function slotImg(n) {
      const d = n === 'auto' ? readAuto() : readSlot(n);
      if (!d) return null;
      const st = d.state && d.state.state ? d.state.state : {};
      return M.sceneById(project, st.scene);
    }

    function slotLabel(d) {
      if (!d) return '';
      const st = d.state && d.state.state ? d.state.state : {};
      const sc = M.sceneById(project, st.scene);
      return U.fmtDate(d.savedAt) + (sc ? ' · ' + sc.title : '') + (d.gameTitle && d.gameId !== project.meta.id ? ' · ' + d.gameTitle : '');
    }

    function writeAuto() {
      if (state.settings.autosave === false || !state.started || state.mode === 'test') return;
      try { localStorage.setItem(autoKey(), JSON.stringify(makeSave())); } catch (e) { }
    }

    function downloadSave() {
      const data = JSON.stringify(makeSave(), null, 2);
      const name = U.slug(project.meta.title) + '-save-' + U.nowIso().slice(0, 19).replace(/[:T]/g, '-') + '.storysave';
      try {
        const blob = new Blob([data], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = name;
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
        toast('Файл сохранения: ' + name, 'ok');
      } catch (e) {
        toast('Не удалось выгрузить сохранение: ' + e.message, 'err');
      }
    }

    function openSlots(mode, opts) {
      opts = opts || {};
      const count = ui.slots || 3;
      const pending = opts.pending || null;      /* слот, который ждёт подтверждения перезаписи */
      const force = opts.force || null;          /* слот, который грузим несмотря на предупреждение */
      let html = '<h3>' + U.esc(mode === 'save' ? t('saveTitle') : t('loadTitle')) + '</h3>';

      if (pending) {
        const d = readSlot(pending);
        html += '<div class="pg-warn"><b>Перезаписать слот ' + pending + '?</b><br>' +
          'Там уже есть сохранение: ' + U.esc(slotLabel(d)) + '. Прежнее прохождение пропадёт.</div>';
      }
      if (opts.error) html += '<div class="pg-warn">' + U.esc(opts.error) + '</div>';
      if (force) {
        const d = readSlot(force);
        html += '<div class="pg-warn"><b>Загрузить всё равно?</b><br>' + U.esc(saveProblem(d) || '') +
          '</div>';
      }

      if (mode === 'load') {
        const a = readAuto();
        if (a) {
          html += '<div class="pg-slot auto"><div class="info"><b>Автосохранение</b>' + U.esc(slotLabel(a)) + '</div>' +
            '<button data-slot="auto">' + U.esc(t('load')) + '</button></div>';
        }
      }

      for (let i = 1; i <= count; i++) {
        const d = readSlot(i);
        const bad = d ? saveProblem(d) : null;
        html += '<div class="pg-slot' + (bad ? ' bad' : '') + '"><div class="info"><b>Слот ' + i + '</b>' +
          (d ? U.esc(slotLabel(d)) : U.esc(t('slotEmpty'))) +
          (bad ? '<div class="pg-slot-warn">' + U.esc(bad) + '</div>' : '') + '</div>' +
          '<button data-slot="' + i + '"' + (mode === 'save' && d ? ' data-overwrite="1"' : '') + '>' +
          U.esc(mode === 'save' ? t('save') : t('load')) + '</button></div>';
      }

      if (pending) {
        html += '<div class="pg-row"><button data-do="overwrite">Перезаписать</button>' +
          '<button data-cancel>Отмена</button></div>';
      } else if (force) {
        html += '<div class="pg-row"><button data-do="load-anyway">Загрузить всё равно</button>' +
          '<button data-cancel>Отмена</button></div>';
      }

      html += '<div class="pg-row pg-slot-tools">' +
        '<button data-do="export">Сохранить в файл</button>' +
        '<button data-do="import">Загрузить из файла</button></div>';

      html += '<div class="pg-note">Сохранения хранятся в браузере (localStorage) и пропадают при очистке данных сайта. ' +
        'Файл сохранения — переносная копия.</div>' +
        '<div style="margin-top:10px;text-align:right"><button data-close>' + U.esc(t('close')) + '</button></div>';

      const back = openOverlay(html);

      function writeSlot(n) {
        try {
          localStorage.setItem(slotKey(n), JSON.stringify(makeSave()));
          toast('Сохранено в слот ' + n, 'ok');
          return null;
        } catch (err) { return 'Не удалось сохранить: ' + err.message; }
      }

      function loadRecord(d) {
        const bad = saveProblem(d);
        if (bad) return bad;
        try {
          rt.restore(d.state);
        } catch (err) {
          return 'Сохранение несовместимо с текущей версией игры: ' + err.message;
        }
        state.started = true;
        closeOverlay();
        sync(true);
        return null;
      }

      back.addEventListener('click', function (e) {
        if (e.target.hasAttribute('data-cancel')) { openSlots(mode); return; }
        const act = e.target.getAttribute('data-do');

        if (act === 'overwrite' && pending) {
          const err = writeSlot(pending);
          openSlots('save', err ? { error: err } : {});
          return;
        }
        if (act === 'load-anyway' && force) {
          const d = readSlot(force);
          if (!d) { openSlots('load', { error: 'Слот пуст' }); return; }
          try { rt.restore(d.state); } catch (err) { openSlots('load', { error: 'Не удалось загрузить: ' + err.message }); return; }
          state.started = true;
          closeOverlay();
          sync(true);
          return;
        }
        if (act === 'export') { downloadSave(); return; }
        if (act === 'import') {
          const inp = document.createElement('input');
          inp.type = 'file';
          inp.accept = '.storysave,.json,application/json';
          inp.style.display = 'none';
          document.body.appendChild(inp);
          inp.onchange = function () {
            const f = inp.files[0];
            inp.remove();
            if (!f) return;
            U.readFile(f, 'text').then(function (txt) {
              let d = null;
              try { d = JSON.parse(txt); } catch (er) { d = null; }
              if (!d || !d.state) { openSlots(mode, { error: 'Файл не является сохранением StoryGame' }); return; }
              const bad = saveProblem(d);
              if (bad) { openSlots(mode, { error: bad }); return; }
              try { rt.restore(d.state); } catch (er) { openSlots(mode, { error: 'Не удалось загрузить: ' + er.message }); return; }
              state.started = true;
              closeOverlay();
              sync(true);
              toast('Сохранение загружено из файла', 'ok');
            }).catch(function (er) {
              openSlots(mode, { error: 'Не удалось прочитать файл: ' + er.message });
            });
          };
          inp.click();
          return;
        }

        const slot = e.target.getAttribute('data-slot');
        if (!slot) return;

        if (mode === 'save') {
          if (slot === 'auto') return;
          const n = Number(slot);
          if (readSlot(n) && !e.target.hasAttribute('data-overwrite-off')) {
            openSlots('save', { pending: n });
            return;
          }
          const err = writeSlot(n);
          openSlots('save', err ? { error: err } : {});
          return;
        }

        const d = slot === 'auto' ? readAuto() : readSlot(Number(slot));
        if (!d) { openSlots('load', { error: 'Слот пуст' }); return; }
        const bad = saveProblem(d);
        if (bad) { openSlots('load', { force: slot === 'auto' ? null : Number(slot), error: bad }); return; }
        const err = loadRecord(d);
        if (err) openSlots('load', { error: err });
      });
    }

    function openSettings() {
      const s = state.settings;
      const back = openOverlay(
        '<h3>' + U.esc(t('settingsTitle')) + '</h3>' +
        '<div class="field" style="margin-bottom:10px"><label>' + U.esc(t('fontSize')) + '</label>' +
        '<input type="range" min="13" max="26" id="pg-size" value="' + (s.fontSize || ui.fontSize || 17) + '"></div>' +
        '<div class="field" style="margin-bottom:10px"><label>' + U.esc(t('mediaHeight')) + '</label>' +
        '<input type="range" min="120" max="800" step="10" id="pg-media-h" value="' +
        (function () { const v = U.num(s.mediaHeight != null ? s.mediaHeight : ui.mediaHeight); return Math.max(120, Math.min(800, v > 0 ? v : 320)); })() + '">' +
        '<label class="pg-check"><input type="checkbox" id="pg-media-auto"' +
        ((U.num(s.mediaHeight != null ? s.mediaHeight : ui.mediaHeight) > 0) ? '' : ' checked') + '> ' + U.esc(t('mediaHeightAuto')) + '</label></div>' +
        (ui.themeEditable
          ? '<div class="field" style="margin-bottom:10px"><label>' + U.esc(t('theme')) + '</label>' +
            '<select id="pg-theme"><option value="dark"' + (themeNow() !== 'light' ? ' selected' : '') + '>' + U.esc(t('themeDark')) + '</option>' +
            '<option value="light"' + (themeNow() === 'light' ? ' selected' : '') + '>' + U.esc(t('themeLight')) + '</option></select></div>'
          : '') +
        '<div class="field" style="margin-bottom:10px"><label class="pg-check"><input type="checkbox" id="pg-auto"' +
          (state.settings.autosave === false ? '' : ' checked') + '> Автосохранение при переходе между сценами</label></div>' +
        (langCodes().length > 1 ? '<div class="field" style="margin-bottom:10px"><label>' + U.esc(t('language')) + '</label>' +
          '<select id="pg-lang">' + M.langList(project).map(function (l) {
            return '<option value="' + l.code + '"' + (l.code === currentLang() ? ' selected' : '') + '>' + U.esc(l.name) + '</option>';
          }).join('') + '</select></div>' : '') +
        '<div style="margin-top:10px;text-align:right"><button data-close>' + U.esc(t('done')) + '</button></div>'
      );
      const sizeInput = back.querySelector('#pg-size');
      const mediaInput = back.querySelector('#pg-media-h');
      const mediaAuto = back.querySelector('#pg-media-auto');
      const themeInput = back.querySelector('#pg-theme');
      const langInput = back.querySelector('#pg-lang');
      sizeInput.addEventListener('input', function () {
        state.settings.fontSize = Number(sizeInput.value);
        saveSettings(state.settings);
        applyUi();
      });
      if (mediaInput) mediaInput.addEventListener('input', function () {
        state.settings.mediaHeight = Number(mediaInput.value);
        if (mediaAuto) mediaAuto.checked = false;
        saveSettings(state.settings);
        applyUi();
      });
      if (mediaAuto) mediaAuto.addEventListener('change', function () {
        if (mediaAuto.checked) {
          state.settings.mediaHeight = 0;
        } else {
          state.settings.mediaHeight = Number(mediaInput ? mediaInput.value : 320) || 320;
        }
        saveSettings(state.settings);
        applyUi();
      });
      /* переключателя может не быть: тема задана в конструкторе */
      if (themeInput) themeInput.addEventListener('change', function () {
        state.settings.theme = themeInput.value;
        saveSettings(state.settings);
        applyUi();
      });
      const autoInput = back.querySelector('#pg-auto');
      if (autoInput) autoInput.addEventListener('change', function () {
        state.settings.autosave = !!autoInput.checked;
        saveSettings(state.settings);
        if (!autoInput.checked) { try { localStorage.removeItem(autoKey()); } catch (e) { } }
      });
      if (langInput) langInput.addEventListener('change', function () {
        state.settings.lang = langInput.value;
        saveSettings(state.settings);
        closeOverlay();
        sync(true);
      });
    }

    /* ---------- стартовый экран ---------- */
    function hasSaves() {
      const n = U.num(ui.slots) || 3;
      for (let i = 1; i <= n; i++) {
        try { if (localStorage.getItem(slotKey(i))) return true; } catch (e) { }
      }
      return false;
    }

    function safeUrl(u) {
      const v = String(u || '').trim();
      return /^https?:\/\/[^\s]+$/i.test(v) ? v : '';
    }

    function linkButtons() {
      return (menuCfg.links || []).map(function (l) {
        const href = safeUrl(l.url);
        if (!href) return '';
        const cls = l.kind === 'patreon' ? 'pg-start-link patreon' : 'pg-start-link';
        return '<a class="' + cls + '" href="' + U.esc(href) + '" target="_blank" rel="noopener noreferrer">' +
          U.esc(l.label || 'Ссылка') + '</a>';
      }).join('');
    }

    /* титры «Над игрой работали»: рамка под кнопками стартового экрана.
       Никнейм — ссылка на мастерскую, если задана; «чем занимался» — на языке игрока. */
    function teamBlock() {
      const list = (menuCfg.team || []).filter(function (e) {
        if (!e) return false;
        return String(e.nick || '').trim() || String(M.localized(e, 'role', project, currentLang()) || '').trim();
      });
      if (!list.length) return '';
      const rows = list.map(function (e) {
        const nick = String(e.nick || '').trim();
        const href = safeUrl(e.url);
        const role = String(M.localized(e, 'role', project, currentLang()) || '').trim();
        let name = '';
        if (nick) {
          name = href
            ? '<a class="pg-start-team-nick" href="' + U.esc(href) + '" target="_blank" rel="noopener noreferrer">' + U.esc(nick) + '</a>'
            : '<span class="pg-start-team-nick">' + U.esc(nick) + '</span>';
        }
        return '<li class="pg-start-team-row">' + name +
          (role ? (name ? '<span class="pg-start-team-dash">—</span>' : '') +
            '<span class="pg-start-team-role">' + U.esc(role) + '</span>' : '') + '</li>';
      }).join('');
      return '<div class="pg-start-team">' +
        '<div class="pg-start-team-title">' + U.esc(t('creditsTitle')) + '</div>' +
        '<ul class="pg-start-team-list">' + rows + '</ul></div>';
    }

    /* «Нет» в предупреждении: гасим игру и процесс плеера, а не просто прячем окно */
    function quitGame() {
      try { fetch('/api/quit', { method: 'POST' }).catch(function () { }); } catch (e) { }
      try { window.close(); } catch (e) { }
      state.started = false;
      el.pg.innerHTML = '<div class="pg-quit"><div>Игра завершена. Окно можно закрыть.</div></div>';
    }

    /* Предупреждение перед началом: вопрос с «Да/Нет» из настроек конструктора */
    function warningGate() {
      const w = menuCfg.warning || {};
      if (!w.enabled || state.warnShown) return;
      state.warnShown = true;
      const text = M.localized(w, 'texts', project, currentLang()) ||
        'Игра только для лиц со стабильной психикой. Вы готовы продолжить?';
      const yes = M.localized(w, 'yes', project, currentLang()) || 'Да';
      const no = M.localized(w, 'no', project, currentLang()) || 'Нет';
      const back = openOverlay(
        '<h3>' + U.esc(project.meta.title || '') + '</h3>' +
        '<div class="pg-warn-text">' + SG.richtext.render(text) + '</div>' +
        '<div class="pg-warn-btns"><button class="go" data-warn-yes>' + U.esc(yes) + '</button>' +
        '<button data-warn-no>' + U.esc(no) + '</button></div>',
        'pg-warn');
      back.querySelector('[data-warn-yes]').onclick = function () { closeOverlay(); };
      back.querySelector('[data-warn-no]').onclick = function () { quitGame(); };
    }

    function renderStart() {
      const st = menuCfg.start || {};
      const title = ui.showTitle === false ? '' : (project.meta.title || 'Игра');
      let html = '<div class="pg-start-inner">';
      if (title) html += '<h1 class="pg-start-title">' + U.esc(title) + '</h1>';
      const sub = menuText('subtitle');
      if (sub) html += '<div class="pg-start-sub">' + U.esc(sub) + '</div>';
      /* описание игры: текст в разметке автора + картинка, если она выбрана */
      const about = String(project.meta.description || '').trim();
      const aboutImg = project.meta.descriptionAsset ? M.assetById(project, project.meta.descriptionAsset) : null;
      const hasAboutImg = !!(aboutImg && aboutImg.data);
      if (about || hasAboutImg) {
        html += '<div class="pg-start-about">' +
          (hasAboutImg ? '<img src="' + aboutImg.data + '" class="zoomable" alt="' + U.esc(aboutImg.name || '') + '"' +
            ' data-zoom="' + U.esc(project.meta.descriptionAsset) + '" data-zoom-label="' + U.esc(aboutImg.name || '') + '"' +
            ' title="Открыть в полном размере">' : '') +
          (about ? '<div class="pg-start-desc">' + SG.richtext.render(about) + '</div>' : '') +
          '</div>';
      }
      html += '<div class="pg-start-btns">';
      html += '<button class="pg-start-go" data-s="start">' + U.esc(t('start')) + '</button>';
      if (st.showContinue !== false && hasSaves()) html += '<button data-s="continue">' + U.esc(t('continue')) + '</button>';
      if (st.showSettings !== false) html += '<button data-s="settings">' + U.esc(t('settings')) + '</button>';
      html += '</div>';
      const links = linkButtons();
      if (links) html += '<div class="pg-start-links">' + links + '</div>';
      const credits = menuText('credits');
      if (st.showCredits !== false && credits) {
        html += '<div class="pg-start-credit">' + U.esc(credits) + '</div>';
      }
      html += teamBlock();
      html += '</div>';
      el.start.innerHTML = html;

      const aboutPic = el.start.querySelector('.pg-start-about img[data-zoom]');
      if (aboutPic) aboutPic.onclick = function () { openZoom(aboutPic.getAttribute('data-zoom'), aboutPic.getAttribute('data-zoom-label') || ''); };
      el.start.querySelector('[data-s="start"]').onclick = function () { begin(); };
      const cont = el.start.querySelector('[data-s="continue"]');
      if (cont) cont.onclick = function () { openSlots('load'); };
      const set = el.start.querySelector('[data-s="settings"]');
      if (set) set.onclick = function () { openSettings(); };
    }

    function begin() {
      closeOverlay();
      state.started = true;
      state._lastScene = '__init__';
      el.pg.classList.remove('at-start');
      el.start.hidden = true;
      if (!rt.state.scene) rt.start(project.start);
      sync(true);
    }

    function restart() {
      stopSceneAudio();
      state._lastScene = '__init__';
      rt.reset(state.userState || null);
      rt.start(project.start);
      state.started = true;
      closeOverlay();
      sync(true);
    }

    /* вернуться на стартовый экран, не начиная игру заново */
    function backToMenu() {
      closeOverlay();
      if (!menuCfg.start || menuCfg.start.enabled === false) { restart(); return; }
      stopSceneAudio();
      state.started = false;
      state._lastScene = '__init__';
      renderFull();
    }

    /* ---------- меню ---------- */
    function renderMenu() {
      const m = ui.menu || {};
      let html = '';
      if (panels.character !== false) html += '<button data-m="character">' + U.esc(t('character')) + '</button>';
      if (panels.journal !== false) html += '<button data-m="journal">' + U.esc(t('journal')) + '</button>';
      if (panels.attributes !== false && attributeItems().length) html += '<button data-m="attributes">' + U.esc(t('attributes')) + '</button>';
      if (panels.character !== false && (project.character || {}).detailsEnabled !== false) {
        html += '<button data-m="details">' + U.esc(t('details')) + '</button>';
      }
      if (m.save) html += '<button data-m="save">' + U.esc(t('save')) + '</button>';
      if (m.load) html += '<button data-m="load">' + U.esc(t('load')) + '</button>';
      if (m.settings) html += '<button data-m="settings">' + U.esc(t('settings')) + '</button>';
      if (m.restart) html += '<button data-m="restart">' + U.esc(t('restart')) + '</button>';
      el.menu.innerHTML = html;
    }

    function renderLangSwitch() {
      const codes = langCodes();
      if (codes.length < 2 || menuCfg.showLangSwitch === false) {
        el.lang.style.display = 'none';
        el.lang.innerHTML = '';
        return;
      }
      el.lang.style.display = '';
      el.lang.innerHTML = M.langList(project).map(function (l) {
        return '<option value="' + l.code + '"' + (l.code === currentLang() ? ' selected' : '') + '>' + U.esc(l.name) + '</option>';
      }).join('');
    }

    el.lang.addEventListener('change', function () {
      state.settings.lang = el.lang.value;
      saveSettings(state.settings);
      sync(true);
    });

    el.menu.addEventListener('click', function (e) {
      const m = e.target.getAttribute('data-m');
      if (m === 'save') openSlots('save');
      if (m === 'load') openSlots('load');
      if (m === 'settings') openSettings();
      if (m === 'restart') restart();
      if (m === 'character') openCharacter();
      if (m === 'journal') openJournal();
      if (m === 'attributes') openAttributes();
      if (m === 'details') openDetails();
    });

    /* ---------- сообщения из действий ---------- */

    /* текст сообщения: текущий язык игрока, потом основной, потом первый заполненный */
    function msgText(texts) {
      texts = texts || {};
      const order = [currentLang(), M.defaultLang(project)];
      for (let i = 0; i < order.length; i++) {
        const v = texts[order[i]];
        if (v != null && String(v).trim()) return String(v);
      }
      const keys = Object.keys(texts);
      for (let i = 0; i < keys.length; i++) {
        const v = texts[keys[i]];
        if (v != null && String(v).trim()) return String(v);
      }
      return '';
    }

    function showMessage(texts, strict) {
      /* строгий режим (сообщение предмета, заданное автором): только язык игрока;
         пусто на этом языке — сообщение не выводится, без отката на чужой язык */
      const text = strict ? String((texts || {})[currentLang()] == null ? '' : (texts || {})[currentLang()]).trim() : msgText(texts);
      if (!text) return;
      const box = document.createElement('div');
      box.className = 'pg-msg';
      box.setAttribute('role', 'status');
      box.textContent = text;
      box.title = 'Нажмите, чтобы скрыть';
      const close = function () {
        box.classList.add('gone');
        setTimeout(function () { box.remove(); }, 220);
      };
      box.addEventListener('click', close);
      msgsBox.appendChild(box);
      const timer = setTimeout(close, 5200);
      box.addEventListener('click', function () { clearTimeout(timer); });
      setTimeout(function () { box.classList.add('shown'); }, 10);
    }

    /* ---------- фоновый звук сцены ----------
       Файл закреплён за сценой. Пока играет тот же файл — ничего не трогаем:
       ни перезапуска, ни паузы. Меняется сцена или её файл — старый звук
       останавливается, новый начинается с нуля. */
    function sceneAudioSpec(sc) {
      const a = (sc && sc.media && sc.media.audio) || {};
      return {
        assetId: a.asset || null,
        volume: a.volume == null ? 1 : Math.max(0, Math.min(1, Number(a.volume))),
        loop: a.loop !== false
      };
    }

    function stopSceneAudio() {
      const cur = state.sceneAudio;
      if (cur.snd) {
        try { cur.snd.pause(); cur.snd.currentTime = 0; } catch (e) { }
        cur.snd.onended = null;
        cur.snd = null;
      }
      cur.assetId = null;
      cur.data = null;
    }

    function syncSceneAudio(sc) {
      const spec = sceneAudioSpec(sc);
      const cur = state.sceneAudio;
      if (cur.assetId === spec.assetId || (cur.data && cur.data === (M.assetById(project, spec.assetId) || {}).data)) {
        /* Тот же фоновый файл, что уже играет: НЕ останавливаем, НЕ начинаем заново и НЕ ставим
           на паузу — просто продолжаем цикл. Меняются только громкость и зацикливание. */
        if (cur.snd) {
          cur.snd.volume = spec.volume;
          cur.snd.loop = spec.loop;
          /* если воспроизведение всё-таки прервалось (вкладка, автозапуск) — продолжаем с того же места */
          if (cur.snd.paused && !cur.snd.ended) cur.snd.play().catch(function () { });
        }
        cur.assetId = spec.assetId;
        return;
      }
      if (cur.snd) { try { cur.snd.pause(); cur.snd.currentTime = 0; } catch (e) { } cur.snd = null; }
      cur.assetId = spec.assetId;
      cur.data = null;
      if (!spec.assetId || typeof Audio === 'undefined') return;
      const a = M.assetById(project, spec.assetId);
      if (!a || !a.data) return;
      cur.data = a.data;
      const snd = new Audio(a.data);
      snd.volume = spec.volume;
      snd.loop = spec.loop;
      cur.snd = snd;
      const kick = function () {
        if (state.sceneAudio.snd !== snd) return;
        const pr = snd.play();
        if (pr && pr.catch) pr.catch(function () {
          /* автозапуск запрещён до первого касания — включаем по первому клику */
          const onFirst = function () {
            document.removeEventListener('pointerdown', onFirst, true);
            if (state.sceneAudio.snd === snd) snd.play().catch(function () { });
          };
          document.addEventListener('pointerdown', onFirst, true);
        });
      };
      kick();
    }

    function playSound(entry) {
      const a = entry && entry.asset ? M.assetById(project, entry.asset) : null;
      if (!a || !a.data || typeof Audio === 'undefined') return;
      const snd = new Audio(a.data);
      snd.volume = entry.volume == null ? 1 : Math.max(0, Math.min(1, Number(entry.volume)));
      /* держим несколько файлов в памяти, иначе браузер может оборвать воспроизведение */
      state.audio.push(snd);
      if (state.audio.length > 4) state.audio.shift();
      snd.onended = function () {
        state.audio = state.audio.filter(function (x) { return x !== snd; });
      };
      const p = snd.play();
      if (p && p.catch) p.catch(function () { /* автозапуск запрещён до первого клика — молчим */ });
    }

    /* Картинка из действия. «Отдельно» — модальное окно: пока не закрыто,
       дальше ничего не происходит (рантайм держит остаток действий). */
    function showActionImage(entry) {
      const a = entry && entry.asset ? M.assetById(project, entry.asset) : null;
      if (!a || !a.data) return;
      if (entry.mode === 'alone') {
        const back = openOverlay(
          '<div class="pg-shot"><img src="' + a.data + '" alt="' + U.esc(a.name || '') + '"></div>' +
          '<div style="margin-top:10px;text-align:right"><button data-close>' + U.esc(t('close')) + '</button></div>',
          'pg-shot-dialog');
        back.setAttribute('data-blocking', '1');
        const closeBtn = back.querySelector('[data-close]');
        if (closeBtn) closeBtn.onclick = function () { closeBlockingImage(); };
        state.blockingImage = back;
        return;
      }
      /* «вместе» — картинка в области сцены, игре не мешает */
      const box = document.createElement('div');
      box.className = 'pg-media-shot';
      const img = document.createElement('img');
      img.src = a.data;
      img.alt = a.name || '';
      img.className = 'zoomable';
      img.onclick = function () { openZoom(entry.asset, a.name || ''); };
      box.appendChild(img);
      el.media.appendChild(box);
      el.media.style.display = '';
      state.shots = (state.shots || []).concat([box]);
      if (state.shots.length > 3) { const first = state.shots.shift(); first.remove(); }
    }

    function closeBlockingImage() {
      state.blockingImage = null;
      closeOverlay();
      if (rt.resumePending) rt.resumePending();
      sync(true);
    }

    /* Большой текст из действия «вывести текст»: окно с текстовым полем и кнопкой «ОК».
       Не всплывающее сообщение: само не пропадает. Пока «ОК» не нажата, остальные действия
       ждут — рантайм держит остаток очереди (как у картинки «отдельно»). */
    function showActionText(entry) {
      const text = msgText(entry && entry.texts);
      if (!text) return;
      const back = openOverlay(
        '<div class="pg-bigtext" tabindex="0">' + SG.richtext.render(text) + '</div>' +
        '<div class="pg-bigtext-foot"><button class="pg-ok" data-ok>' + U.esc(t('ok')) + '</button></div>',
        'pg-text-dialog');
      back.setAttribute('data-blocking', '1');
      const okBtn = back.querySelector('[data-ok]');
      if (okBtn) okBtn.onclick = function () { closeBlockingText(); };
      state.blockingText = back;
    }

    function closeBlockingText() {
      if (!state.blockingText) return;
      state.blockingText = null;
      closeOverlay();
      if (rt.resumePending) rt.resumePending();
      sync(true);
    }

    /* вынимаем из рантайма всё, что накопилось за шаг */
    function flush() {
      if (rt.drainMessages) {
        rt.drainMessages().forEach(function (m) {
          showMessage(m && m.texts, !!(m && m.strict));
          if (m && m.kind === 'inventory-full') renderInventory();
        });
      }
      if (rt.drainDialogs) {
        rt.drainDialogs().forEach(showActionText);
      }
      if (rt.drainImages) {
        rt.drainImages().forEach(showActionImage);
      }
      if (rt.drainSounds) rt.drainSounds().forEach(playSound);
    }

    /* ---------- переход между сценами ---------- */
    /* Длительности перехода: [когда меняем сцену, когда снимаем занавес].
       Было 330/700 и 260/620 — на глаз сцена менялась раньше, чем глаз успевал её прочитать. */
    const TR_MS = { torch: [560, 1150], page: [600, 1250], doors: [470, 1050] };

    function reduceMotion() {
      try {
        return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      } catch (e) { return false; }
    }

    /* Показываем анимацию или, если переход выключен, сразу меняем сцену */
    function runTransition(swap) {
      const type = M.transitionId(project);
      if (type === 'none' || reduceMotion() || state.animating) { swap(); return; }
      const timing = TR_MS[type] || TR_MS.torch;
      const over = document.createElement('div');
      over.className = 'pg-tr pg-tr-' + type;
      over.setAttribute('aria-hidden', 'true');
      over.innerHTML = type === 'doors'
        ? '<div class="half left"></div><div class="half right"></div>'
        : (type === 'page' ? '<div class="sheet"></div>' : '<div class="dark"></div>');
      state.animating = true;
      el.pg.appendChild(over);
      over.offsetHeight; /* заставляем браузер посчитать стартовое состояние */
      over.classList.add('in');
      setTimeout(function () {
        swap();
        over.classList.add('out');
        setTimeout(function () {
          over.remove();
          state.animating = false;
        }, timing[1] - timing[0]);
      }, timing[0]);
    }

    /* ---------- сцена ---------- */
    function renderButtons() {
      const sc = rt.current;
      el.buttons.innerHTML = '';
      if (!sc || rt.ended) return;
      let shown = 0;
      rt.buttons(sc).forEach(function (info) {
        if (!info.visible) return;
        shown++;
        const b = info.btn;
        const text = M.buttonText(project, b, currentLang()) || '…';
        const btn = document.createElement('button');
        btn.innerHTML = U.esc(text) +
          (!info.enabled && b.reason ? '<span class="why">' + U.esc(b.reason) + '</span>' : '');
        if (b.color) {
          btn.style.borderColor = b.color;
          btn.style.color = b.color;
          btn.style.background = U.rgba(b.color, 0.14);
        }
        btn.disabled = !info.enabled;
        if (!info.enabled && b.reason) btn.title = b.reason;
        btn.onclick = function () {
          const res = rt.choose(b.id);
          if (!res.ok && res.msg) toast(res.msg, 'err');
        };
        el.buttons.appendChild(btn);
      });
      if (!shown) {
        const d = document.createElement('div');
        d.className = 'pg-note';
        d.textContent = sc.isEnd ? t('endNote') : t('noActions');
        el.buttons.appendChild(d);

        /* выхода из сцены нет — даём его кнопками, а не тупиком */
        const row = document.createElement('div');
        row.className = 'pg-deadend';
        const again = document.createElement('button');
        again.className = 'go';
        again.textContent = t('startOver');
        again.onclick = restart;
        row.appendChild(again);
        if (menuCfg.start && menuCfg.start.enabled !== false && state.mode !== 'test') {
          const back = document.createElement('button');
          back.textContent = t('backToMenu');
          back.onclick = backToMenu;
          row.appendChild(back);
        }
        el.buttons.appendChild(row);
      }
    }

    function renderFull() {
      applyUi();
      renderLangSwitch();
      renderMenu();
      el.title.textContent = ui.showTitle === false ? '' : (project.meta.title || '');
      if (!state.started) {
        el.pg.classList.add('at-start');
        el.start.hidden = false;
        renderStart();
        warningGate();
        el.end.hidden = true;
        return;
      }
      el.pg.classList.remove('at-start');
      el.start.hidden = true;
      const sc = rt.current;
      if (!sc) {
        el.media.style.display = 'none';
        el.text.textContent = 'Сцена не загружена.';
        el.buttons.innerHTML = '';
        return;
      }
      renderMedia(sc);
      syncSceneAudio(sc);
      const txt = M.sceneText(project, sc, currentLang());
      if (sc.display && sc.display.hideText) el.text.innerHTML = '';
      else el.text.innerHTML = SG.richtext.render(txt);
      el.text.style.textAlign = (sc.display && sc.display.textAlign && sc.display.textAlign !== 'inherit')
        ? sc.display.textAlign : (ui.textAlign || 'left');
      renderPortrait(); renderStats(); renderInventory(); renderButtons();
      writeAuto();
      el.end.hidden = !rt.ended;
      const endH = el.end.querySelector('h2');
      if (endH) endH.textContent = t('endTitle');
      const endR = el.end.querySelector('.pg-restart');
      if (endR) endR.textContent = t('startOver');
      if (el.endMenu) {
        el.endMenu.textContent = t('backToMenu');
        el.endMenu.hidden = !(menuCfg.start && menuCfg.start.enabled !== false && state.mode !== 'test');
      }
    }

    function sync(force) {
      const sid = rt.state.scene;
      if (force || sid !== state._lastScene) {
        const prev = state._lastScene;
        const changed = sid !== prev;
        const animate = changed && !force && state.started && !state.animating &&
          prev !== null && prev !== '__init__';
        state._lastScene = sid;
        if (animate) {
          /* звук и сообщение действий — сразу по нажатию, не ждут конца перехода */
          flush();
          /* музыка меняется сразу по нажатию, не дожидаясь конца перехода */
          syncSceneAudio(rt.current);
          /* новая сцена — показываем её через выбранный автором переход */
          runTransition(function () { renderFull(); flush(); });
        } else {
          renderFull();
          flush();
        }
      } else {
        renderStats(); renderInventory(); renderButtons();
        el.end.hidden = !rt.ended;
        flush();
      }
    }

    /* выбрасывание предметов: поштучно и всей стопкой */
    if (el.invList) {
      el.invList.addEventListener('click', function (e) {
        const one = e.target.getAttribute('data-drop');
        const all = e.target.getAttribute('data-drop-all');
        if (one || all) {
          e.preventDefault();
          if (rt.dropItem) rt.dropItem(one || all, !!all);
          renderInventory();
          return;
        }
        /* клик по иконке/строке предмета — окно предмета с кнопками «Использовать» и «Выбросить» */
        const row = e.target.closest ? e.target.closest('[data-inv-item]') : null;
        if (row) openItemWindow(row.getAttribute('data-inv-item'));
      });
    }

    el.end.querySelector('.pg-restart').onclick = restart;
    el.end.querySelector('.pg-end-menu').onclick = backToMenu;
    el.endMenu = el.end.querySelector('.pg-end-menu');
    const off = rt.on(function () { sync(false); });

    renderMenu();
    applyUi();
    sync(true);

    return {
      sync: function () { sync(true); },
      destroy: function () { stopSceneAudio(); releaseMedia(); off(); state.root.innerHTML = ''; },
      restart: restart,
      el: el,
      state: state,
      panels: { character: openCharacter, journal: openJournal, attributes: openAttributes, details: openDetails },
      begin: begin,
      backToMenu: backToMenu,
      zoom: openZoom,
      label: t
    };
  };

  SG.PlayerUI = P;
})();

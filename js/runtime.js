/* StoryGame Builder — игровой рантайм (без DOM) */
(function () {
  const SG = window.SG, U = SG.util;
  const MAX_REDIRECT = 32;

  function clampParam(p, v) {
    if (!p) return v;
    if (p.type === 'number') {
      let n = U.num(v);
      if (p.min != null && p.min !== '' && n < U.num(p.min)) n = U.num(p.min);
      if (p.max != null && p.max !== '' && n > U.num(p.max)) n = U.num(p.max);
      return n;
    }
    if (p.type === 'boolean') return v === true || v === 'true' || v === 1;
    if (p.type === 'enum') {
      const opts = p.options || [];
      if (!opts.length) return v == null ? '' : String(v);
      return opts.indexOf(v) >= 0 ? v : opts[0];
    }
    return v == null ? '' : String(v);
  }

  function Runtime(project, opts) {
    opts = opts || {};
    this.project = project;
    this.sceneMap = {};
    this.paramMap = {};
    this.itemMap = {};
    (project.scenes || []).forEach(function (s) { this.sceneMap[s.id] = s; }, this);
    (project.params || []).forEach(function (p) { this.paramMap[p.id] = p; }, this);
    (project.items || []).forEach(function (i) { this.itemMap[i.id] = i; }, this);
    this.state = this.freshState();
    if (opts.state) this.applyUserState(opts.state);
    this.history = [];
    this.log = [];
    this.listeners = [];
    this.ended = false;
    this.current = null;
    /* очереди для проигрывателя: сообщения и звуки, которые нужно показать/сыграть */
    this.out = { messages: [], sounds: [], images: [] };
  }
  const R = Runtime.prototype;

  R.freshState = function () {
    /* look — внешность героя, переопределяемая в ходе игры:
       { portrait, full, clothing, name, role }. Пустой объект = как в проекте. */
    const st = { params: {}, items: {}, visited: {}, flags: {}, look: {}, scene: null,
                 desc: {}, triggered: {} };
    (this.project.params || []).forEach(function (p) { st.params[p.id] = clampParam(p, p.initial); });
    (this.project.items || []).forEach(function (i) { st.items[i.id] = U.num(i.initial); });
    return st;
  };

  R.applyUserState = function (user) {
    if (!user) return;
    Object.assign(this.state.params, user.params || {});
    Object.assign(this.state.items, user.items || {});
    Object.assign(this.state.visited, user.visited || {});
    Object.assign(this.state.flags, user.flags || {});
  };

  R.on = function (fn) {
    this.listeners.push(fn);
    const self = this;
    return function () { self.listeners = self.listeners.filter(function (f) { return f !== fn; }); };
  };
  R.emit = function () {
    this.listeners.forEach(function (f) { try { f(); } catch (e) { console.error(e); } });
  };
  R.note = function (level, msg) {
    this.log.push({ level: level, msg: msg, t: Date.now() });
    if (this.log.length > 600) this.log.shift();
  };

  R.scene = function (id) { return this.sceneMap[id] || null; };
  R.paramById = function (id) { return this.paramMap[id] || null; };
  R.itemById = function (id) { return this.itemMap[id] || null; };

  /* Текущая внешность: свои значения из состояния, иначе — из проекта. */
  R.lookOf = function () {
    const ch = this.project.character || {};
    const L = this.state.look || {};
    const pick = function (key, fallback) {
      return Object.prototype.hasOwnProperty.call(L, key) ? L[key] : (fallback == null ? null : fallback);
    };
    const details = {};
    (ch.details || []).forEach(function (d) { details[d.id] = d.asset || null; });
    const Ld = (L && L.details) || {};
    Object.keys(Ld).forEach(function (k) { details[k] = Ld[k]; });
    return {
      name: pick('name', ch.name || ''),
      role: pick('role', ch.role || ''),
      portrait: pick('portrait', ch.portraitAsset),
      avatar: pick('avatar', pick('portrait', ch.portraitAsset)),
      full: pick('full', ch.fullAsset),
      clothing: pick('clothing', ch.clothingAsset),
      details: details
    };
  };

  /* Детали персонажа: подписи и порядок берём из проекта. */
  /* ---------- описание персонажа ---------- */
  /* Описание меняется по ходу игры: действие может дописать абзац, заменить
     текст целиком или вернуть исходный. Хранится по языкам. */
  R.description = function (lang) {
    const d = this.state.desc || {};
    const code = lang || SG.model.defaultLang(this.project);
    if (d[code] != null && String(d[code]).trim() !== '') return String(d[code]);
    const any = Object.keys(d).find(function (c) { return d[c] != null && String(d[c]).trim() !== ''; });
    if (any) return String(d[any]);
    return String((this.project.character || {}).description || '');
  };

  R.setDescription = function (op, texts, plain) {
    if (!this.state.desc) this.state.desc = {};
    const map = (texts && typeof texts === 'object' && Object.keys(texts).length)
      ? texts : (plain ? { ru: plain } : {});
    const langs = Object.keys(map).filter(function (c) { return map[c] != null && String(map[c]).trim() !== ''; });
    if (op === 'clear' || !langs.length) { this.state.desc = {}; this.emit(); return; }
    langs.forEach(function (c) {
      const add = String(map[c]).trim();
      if (op === 'set') { this.state.desc[c] = add; return; }
      const base = this.state.desc[c] != null && String(this.state.desc[c]).trim() !== ''
        ? String(this.state.desc[c]) : String((this.project.character || {}).description || '');
      this.state.desc[c] = (base ? base.replace(/\s+$/, '') + '\n\n' : '') + add;
    }, this);
    this.emit();
  };

  R.detailsList = function () {
    const ch = this.project.character || {};
    const cur = this.lookOf().details || {};
    return (ch.details || []).map(function (d) {
      return { id: d.id, label: d.label, asset: cur[d.id] || null };
    });
  };

  /* Сменить часть внешности. value = null снимает изображение.
     slot === 'detail' — конкретная деталь (второй аргумент — её id в key). */
  R.setLook = function (slot, value, key) {
    if (slot === 'detail') return this.setDetail(key, value);
    if (!this.state.look) this.state.look = {};
    this.state.look[slot] = value;
    this.emit();
  };

  R.setDetail = function (id, value) {
    if (!id) return;
    if (!this.state.look) this.state.look = {};
    if (!this.state.look.details) this.state.look.details = {};
    this.state.look.details[id] = value;
    this.emit();
  };

  R.resetLook = function () { this.state.look = {}; this.emit(); };

  R.setParam = function (id, v) { this.state.params[id] = clampParam(this.paramMap[id], v); };
  R.itemCount = function (id) { return U.num(this.state.items[id]); };
  R.setItem = function (id, n) {
    const it = this.itemMap[id];
    let v = Math.max(0, U.num(n));
    if (it && !it.stackable) v = v > 0 ? 1 : 0;
    if (it && it.max != null && it.max !== '' && v > U.num(it.max)) v = U.num(it.max);
    this.state.items[id] = v;
  };
  R.giveItem = function (id, n) {
    const it = this.itemMap[id];
    if (!it) return false;
    const want = it.stackable ? (U.num(n) || 1) : 1;
    const problem = this.invProblem(id, want);
    if (problem) {
      /* Инвентарь не резиновый: показываем сообщение и НЕ выдаём предмет. */
      this.out.messages.push({ kind: 'inventory-full', problem: problem, at: Date.now(), texts: {
        ru: 'Достигнут предельный ' + (problem.kind === 'volume' ? 'объём' : 'вес') + ' инвентаря — избавьтесь от ненужного предмета и возьмите новый.',
        en: 'Inventory ' + (problem.kind === 'volume' ? 'volume' : 'weight') + ' limit reached — drop something and pick it up again.'
      } });
      this.note('warn', 'Инвентарь переполнен: «' + SG.model.itemName(this.project, it) + '» не взят (' +
        (problem.kind === 'volume' ? 'объём ' + problem.have + '+' + problem.add + ' > ' + problem.limit
                                   : 'вес ' + problem.have + '+' + problem.add + ' г > ' + problem.limit + ' г') + ')');
      this.emit();
      return false;
    }
    this.setItem(id, it.stackable ? this.itemCount(id) + want : 1);
    return true;
  };

  /* Суммарный объём и вес того, что сейчас в инвентаре */
  R.invLimits = function () {
    const inv = (this.project.ui || {}).inventory || {};
    return { maxVolume: U.num(inv.maxVolume) || 0, maxWeightG: U.num(inv.maxWeightG) || 0 };
  };
  R.invTotals = function () {
    let volume = 0, weight = 0;
    (this.project.items || []).forEach(function (i) {
      const n = this.itemCount(i.id);
      if (n <= 0) return;
      volume += SG.model.itemVolume(i) * n;
      weight += SG.model.itemWeight(i) * n;
    }, this);
    return { volume: volume, weight: weight };
  };
  /* Почему предмет не поместится: null — поместится */
  R.invProblem = function (id, addCount) {
    const it = this.itemMap[id];
    if (!it) return null;
    const lim = this.invLimits();
    if (!lim.maxVolume && !lim.maxWeightG) return null;
    const n = Math.max(1, U.num(addCount) || 1);
    const t = this.invTotals();
    const vAdd = SG.model.itemVolume(it) * n;
    const wAdd = SG.model.itemWeight(it) * n;
    if (lim.maxVolume > 0 && t.volume + vAdd > lim.maxVolume) {
      return { kind: 'volume', have: t.volume, add: vAdd, limit: lim.maxVolume };
    }
    if (lim.maxWeightG > 0 && t.weight + wAdd > lim.maxWeightG) {
      return { kind: 'weight', have: t.weight, add: wAdd, limit: lim.maxWeightG };
    }
    return null;
  };
  /* Выбросить предмет: all=true — всю стопку, иначе одну штуку */
  R.dropItem = function (id, all) {
    const it = this.itemMap[id];
    const cur = this.itemCount(id);
    if (!it || cur <= 0) return false;
    this.setItem(id, all ? 0 : cur - 1);
    this.note('info', 'Выброшено: «' + SG.model.itemName(this.project, it) + '» ' +
      (all ? 'вся стопка (' + cur + ')' : '1 шт.') + ', осталось ' + this.itemCount(id));
    this.emit();
    return true;
  };
  R.takeItem = function (id, n) {
    const it = this.itemMap[id];
    this.setItem(id, it && !it.stackable ? 0 : this.itemCount(id) - (U.num(n) || 1));
  };

  /* Сообщение для игрока: текст по языкам, показывает проигрыватель */
  R.message = function (texts) {
    this.out.messages.push({ texts: texts || {}, at: Date.now() });
  };
  R.drainMessages = function () {
    const list = this.out.messages;
    this.out.messages = [];
    return list;
  };
  /* Короткий звук во время действия: файл и громкость 0…1 */
  R.sound = function (assetId, volume) {
    if (!assetId) return;
    let v = volume == null ? 1 : Number(volume);
    if (!isFinite(v)) v = 1;
    this.out.sounds.push({ asset: assetId, volume: Math.max(0, Math.min(1, v)), at: Date.now() });
  };
  R.drainSounds = function () {
    const list = this.out.sounds;
    this.out.sounds = [];
    return list;
  };

  /* ---------- картинка из действия ---------- */
  /* mode: 'with' — показать вместе с остальными действиями (не блокирует),
     'alone' — отдельно: пока игрок не закроет, дальше ничего не происходит. */
  R.image = function (assetId, mode) {
    if (!assetId) return;
    this.out.images.push({ asset: assetId, mode: mode === 'alone' ? 'alone' : 'with', at: Date.now() });
  };
  R.drainImages = function () {
    const list = this.out.images;
    this.out.images = [];
    return list;
  };

  /* ---------- постоянные события и триггеры ---------- */
  /* Постоянные события: срабатывают после каждого шага игрока. На входе в сцену
     их не применяем — иначе действие «−1 к параметру» считалось бы дважды за
     один переход. */
  R.applyPersistent = function () {
    const out = { goto: null, end: false };
    (this.project.persistent || []).forEach(function (g) {
      if (this.ended) return;
      if (!g || !g.actions || !g.actions.length) return;
      const res = this.runActions(g.actions, 'постоянное событие');
      if (res.end) { this.ended = true; out.end = true; return; }
      if (res.goto) out.goto = res.goto;
    }, this);
    return out;
  };

  /* Триггеры проверяются и после действия игрока, и после каждого перехода —
     автору не нужно ставить проверку в каждую карту. */
  R.tick = function () {
    const before = this.state.scene;
    this.checkTriggers();
    if (this.ended) return;
    if (this.state.scene !== before) return;
  };

  /* Триггер срабатывает сам: не нужно ставить проверку на каждой карте.
     Сработал — игрок немедленно попадает в сцену из настроек. */
  R.checkTriggers = function () {
    if (this._checkingTriggers) return false;
    const list = this.project.triggers || [];
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (!t || !t.sceneId) continue;
      if (t.once && this.state.triggered[t.id]) continue;
      if (!SG.cond.evaluate(t.cond, this.state, this.project)) continue;
      const target = this.sceneMap[t.sceneId];
      if (!target) { this.note('warn', 'Триггер «' + (t.name || t.id) + '»: сцена не найдена — ' + t.sceneId); continue; }
      this.state.triggered[t.id] = true;
      this._checkingTriggers = true;
      this.note('info', 'Триггер «' + (t.name || t.id) + '» сработал → ' + (target.title || t.sceneId));
      const r = this.enter(t.sceneId, { via: 'trigger:' + t.id });
      this._checkingTriggers = false;
      return r;
    }
    return false;
  };

  R.reset = function (userState) {
    this.out = { messages: [], sounds: [], images: [] };
    this.state = this.freshState();
    this.applyUserState(userState);
    this.history = [];
    this.log = [];
    this.ended = false;
    this.current = null;
  };

  R.start = function (sceneId) {
    const id = sceneId || this.project.start;
    if (!id) { this.note('error', 'Не задана начальная сцена'); this.emit(); return false; }
    if (!this.sceneMap[id]) { this.note('error', 'Начальная сцена не найдена: ' + id); this.emit(); return false; }
    this.ended = false;
    this.history = [];
    this.log = [];
    this.out = { messages: [], sounds: [], images: [] };
    this.note('info', 'Старт: ' + (this.sceneMap[id].title || id));
    return this.enter(id, { via: 'start' });
  };

  R.enter = function (id, ctx) {
    ctx = ctx || {};
    const sc = this.sceneMap[id];
    if (!sc) { this.note('error', 'Переход на несуществующую сцену: ' + id); this.emit(); return false; }
    if (this._guard == null) this._guard = 0;
    if (++this._guard > MAX_REDIRECT) {
      this.note('error', 'Слишком много последовательных переходов — возможен цикл в действиях при входе');
      this._guard = 0;
      this.emit();
      return false;
    }
    this.state.scene = id;
    this.state.visited[id] = (this.state.visited[id] || 0) + 1;
    this.current = sc;
    this.history.push({ t: Date.now(), type: 'enter', scene: id, via: ctx.via || null });
    this.note('info', 'Вход в сцену: ' + (sc.title || id));

    const res = this.runActions(sc.entry && sc.entry.actions, 'вход в сцену');
    if (res.end) {
      this.ended = true;
      this._guard = 0;
      this.note('info', 'Игра завершена действием при входе');
      this.emit();
      return true;
    }
    if (res.blocked) {
      this._pending = { rest: res.rest, target: null, enterScene: id };
      this.note('info', 'Показана картинка: дальше — после закрытия');
      this._guard = 0;
      this.emit();
      return true;
    }
    if (res.goto && res.goto !== id) return this.enter(res.goto, { via: 'entry-action' });
    if (res.goto === id) this.note('warn', 'Сцена перенаправляет сама на себя при входе — пропущено');
    this._guard = 0;
    /* постоянные события и триггеры работают и на входе в сцену, а не только
       на нажатиях кнопок */
    this.tick();
    if (this.state.scene !== id) return true;
    this.emit();
    return true;
  };

  R.runActions = function (list, source) {
    const out = { goto: null, end: false, blocked: false, rest: null };
    /* группы действий раскрываются здесь: внутри работают и переход, и завершение игры,
       и «картинка отдельно», и остаток очереди после картинки */
    const arr = (SG.act.expand ? SG.act.expand(list, this.project) : (list || []));
    for (let i = 0; i < arr.length; i++) {
      const a = arr[i];
      if (!a || !a.t) continue;
      if (a.t === 'goto') {
        if (a.id) {
          out.goto = a.id;
          const s = this.sceneMap[a.id];
          this.note('info', 'Действие: переход → ' + (s ? s.title : a.id));
        }
        continue;
      }
      if (a.t === 'end') { out.end = true; this.note('info', 'Действие: завершение игры'); continue; }
      SG.act.apply(a, this);
      /* картинка «отдельно»: пока её не закроют, остальные действия не идут */
      if (a.t === 'image' && a.mode === 'alone' && a.asset) {
        out.blocked = true;
        out.rest = arr.slice(i + 1);
        break;
      }
    }
    return out;
  };

  /* Продолжение после закрытия блокирующей картинки */
  R.resumePending = function () {
    const pend = this._pending;
    if (!pend) return false;
    this._pending = null;
    const res = this.runActions(pend.rest, 'после картинки');
    if (res.blocked) {
      this._pending = { rest: res.rest, target: res.goto || pend.target, enterScene: pend.enterScene };
      return false;
    }
    if (res.end) { this.ended = true; this.note('info', 'Игра завершена после картинки'); this.emit(); return true; }
    const target = res.goto || pend.target;
    if (target) { this.enter(target, { via: 'после картинки' }); return true; }
    if (pend.enterScene) {
      this.tick();
      if (this.state.scene === pend.enterScene) this.emit();
      return true;
    }
    this.tick();
    return true;
  };
  R.hasPending = function () { return !!this._pending; };

  R.buttons = function (sc) {
    sc = sc || this.current;
    if (!sc) return [];
    const self = this;
    return (sc.buttons || []).map(function (b) {
      const ok = SG.cond.evaluate(b.conditions, self.state, self.project);
      const mode = b.visibility || 'always';
      return {
        btn: b, ok: ok,
        visible: mode === 'conditional' ? ok : true,
        enabled: mode === 'disabled' ? ok : true,
        reason: b.reason || 'Условия не выполнены'
      };
    });
  };

  R.choose = function (btnId) {
    const sc = this.current;
    if (!sc) return { ok: false, msg: 'Нет активной сцены' };
    const b = (sc.buttons || []).find(function (x) { return x.id === btnId; });
    if (!b) return { ok: false, msg: 'Кнопка не найдена' };
    const ok = SG.cond.evaluate(b.conditions, this.state, this.project);
    const mode = b.visibility || 'always';
    if (!ok && mode !== 'always') {
      this.note('warn', 'Кнопка недоступна: «' + this.buttonLabel(b) + '» — ' + (b.reason || 'условия не выполнены'));
      this.emit();
      return { ok: false, msg: b.reason || 'Кнопка недоступна' };
    }
    if (this.ended) return { ok: false, msg: 'Игра уже завершена' };

    this.history.push({ t: Date.now(), type: 'choice', scene: sc.id, button: b.id, text: b.text || '' });
    this.note('info', 'Выбор: «' + this.buttonLabel(b) + '»');

    const res = this.runActions(b.actions, 'кнопка');
    if (res.end || b.action === 'end') {
      this.ended = true;
      this.note('info', 'Игра завершена');
      this.emit();
      return { ok: true };
    }
    const target = res.goto || b.target;
    if (res.blocked) {
      this._pending = { rest: res.rest, target: target || null, enterScene: null };
      this.note('info', 'Показана картинка: дальше — после закрытия');
      this.emit();
      return { ok: true };
    }
    /* постоянные события — после действий кнопки, но до перехода */
    const pres = this.applyPersistent();
    if (pres.end) {
      this.ended = true;
      this.emit();
      return { ok: true };
    }
    if (pres.goto && pres.goto !== this.state.scene) {
      this.enter(pres.goto, { via: 'persistent' });
      return { ok: true };
    }
    if (this.ended) { this.emit(); return { ok: true }; }
    if (target) this.enter(target, { via: 'button:' + b.id });
    else {
      this.note('warn', 'У кнопки «' + this.buttonLabel(b) + '» не задана сцена назначения');
      this.tick();
      /* сцена не сменилась — сообщения и картинки этого шага всё равно надо показать */
      if (this.state.scene === sc.id) this.emit();
    }
    return { ok: true };
  };

  R.buttonLabel = function (b) {
    if (!b) return '';
    const M = SG.model;
    return M.buttonText(this.project, b, M.defaultLang(this.project)) || b.id;
  };

  R.videoEnded = function (videoIndex) {
    const sc = this.current;
    if (!sc) return;
    const v = ((sc.media && sc.media.videos) || [])[videoIndex];
    if (!v) return;
    if (v.onEnd === 'goto' && v.target) {
      this.note('info', 'Видео завершено → переход');
      this.enter(v.target, { via: 'video' });
    } else if (v.onEnd === 'end') {
      this.ended = true;
      this.note('info', 'Видео завершено → конец игры');
      this.emit();
    } else {
      this.note('info', 'Видео завершено (остановка)');
    }
  };

  R.snapshot = function () {
    return { state: U.clone(this.state), history: U.clone(this.history), ended: this.ended, log: U.clone(this.log.slice(-100)) };
  };

  R.restore = function (snap) {
    if (!snap) return false;
    this.state = Object.assign(this.freshState(), snap.state || {});
    this.state.params = Object.assign({}, (snap.state && snap.state.params) || {});
    this.state.items = Object.assign({}, (snap.state && snap.state.items) || {});
    this.state.visited = Object.assign({}, (snap.state && snap.state.visited) || {});
    this.state.flags = Object.assign({}, (snap.state && snap.state.flags) || {});
    this.state.look = Object.assign({}, (snap.state && snap.state.look) || {});
    this.history = snap.history || [];
    this.ended = !!snap.ended;
    this.current = this.state.scene ? this.sceneMap[this.state.scene] : null;
    this.emit();
    return !!this.current;
  };

  SG.Runtime = Runtime;
  SG.createRuntime = function (project, opts) { return new Runtime(project, opts); };
})();

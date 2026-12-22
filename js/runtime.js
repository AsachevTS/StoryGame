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
    this.out = { messages: [], sounds: [], images: [], dialogs: [] };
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

  /* Активные правила вкладки «Изменения»: условия проверяются по текущему состоянию,
     правила применяются по порядку (позднее перекрывает раннее). Возвращает итоговые поля:
     только те, что реально указаны в сработавших правилах. */
  R.activeChanges = function () {
    const fields = {};
    const list = [];
    (this.project.changes || []).forEach(function (ch) {
      if (!ch || ch.enabled === false) return;
      const f = ch.fields || {};
      const hasCond = !!(ch.cond && ch.cond.items && ch.cond.items.length);
      if (hasCond && !SG.cond.evaluate(ch.cond, this.state, this.project)) return;
      Object.keys(f).forEach(function (k) {
        if (k === 'details') fields.details = Object.assign({}, fields.details || {}, f.details || {});
        else if (k === 'description') fields.description = f.description;
        else fields[k] = f[k];
      });
      list.push(ch.id);
    }, this);
    return { fields: fields, list: list };
  };

  /* Текущая внешность: проект -> действия «изменить внешность» (state.look) -> активные правила
     «Изменений». Если поле нигде не задано — остаётся исходным. */
  R.lookOf = function () {
    const ch = this.project.character || {};
    const L = this.state.look || {};
    const has = Object.prototype.hasOwnProperty;
    const pick = function (key, fallback) {
      return has.call(L, key) ? L[key] : (fallback == null ? null : fallback);
    };
    const A = this.activeChanges().fields;
    const details = {};
    (ch.details || []).forEach(function (d) { details[d.id] = d.asset || null; });
    const Ld = (L && L.details) || {};
    Object.keys(Ld).forEach(function (k) { details[k] = Ld[k]; });
    if (A.details) Object.keys(A.details).forEach(function (k) { details[k] = A.details[k]; });
    const portrait = has.call(A, 'portrait') ? A.portrait : pick('portrait', ch.portraitAsset);
    const baseAvatar = pick('avatar', pick('portrait', ch.portraitAsset));
    return {
      name: has.call(A, 'name') ? A.name : pick('name', ch.name || ''),
      role: has.call(A, 'role') ? A.role : pick('role', ch.role || ''),
      portrait: portrait,
      avatar: has.call(A, 'avatar') ? A.avatar : (has.call(A, 'portrait') ? portrait : baseAvatar),
      full: has.call(A, 'full') ? A.full : pick('full', ch.fullAsset),
      clothing: has.call(A, 'clothing') ? A.clothing : pick('clothing', ch.clothingAsset),
      details: details
    };
  };

  /* Детали персонажа: подписи и порядок берём из проекта. */
  /* ---------- описание персонажа ---------- */
  /* Описание меняется по ходу игры: действие может дописать абзац, заменить
     текст целиком или вернуть исходный. Хранится по языкам. */
  R.description = function (lang) {
    const code = lang || SG.model.defaultLang(this.project);
    const A = this.activeChanges().fields;
    if (Object.prototype.hasOwnProperty.call(A, 'description')) {
      const map = A.description || {};
      const order = [code, SG.model.defaultLang(this.project)].concat(Object.keys(map));
      for (let i = 0; i < order.length; i++) {
        const v = map[order[i]];
        if (v != null && String(v).trim() !== '') return String(v);
      }
    }
    const d = this.state.desc || {};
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
    /* Навыки, достижения и изменения не выбрасываются в принципе; предметы — только если
       у элемента не снята галочка «можно выбросить». */
    if (!SG.model.itemDroppable(it)) {
      this.note('warn', 'Нельзя выбросить: «' + SG.model.itemName(this.project, it) + '»' +
        (it.category === 'item' ? ' помечен как «невозможно выбросить»' : ' — это не предмет инвентаря'));
      return false;
    }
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

  /* ---------- использование предмета из инвентаря ---------- */
  /* Предмет можно использовать в любой момент игры, если это включено в настройках предмета
     (item.use). mode: consume — минус одна штука; keep — предмет остаётся (многоразовое);
     replace — предмет заменяется на другой (вода → пустая бутылка). Действия — обычный список
     действий автора: параметры, сообщения, звук, картинка. */
  R.itemUseCfg = function (id) {
    return SG.model.itemUseCfg(this.itemMap[id]);
  };
  R.canUseItem = function (id) {
    return !this.ended && this.itemCount(id) > 0 && !!this.itemUseCfg(id);
  };
  R.useItem = function (id) {
    const it = this.itemMap[id];
    if (!it) return { ok: false, msg: 'Предмет не найден' };
    const cfg = this.itemUseCfg(id);
    if (!cfg) return { ok: false, msg: 'Этот предмет нельзя использовать' };
    if (this.itemCount(id) <= 0) return { ok: false, msg: 'Предмета нет в инвентаре' };
    if (this.ended) return { ok: false, msg: 'Игра уже завершена' };

    const name = SG.model.itemName(this.project, it);
    const before = this.itemCount(id);
    if (cfg.mode === 'consume') {
      this.takeItem(id, 1);
    } else if (cfg.mode === 'replace') {
      const to = (cfg.replaceId && cfg.replaceId !== id) ? this.itemMap[cfg.replaceId] : null;
      this.takeItem(id, 1);
      if (to && !this.giveItem(to.id, 1)) {
        /* замене не хватило места в инвентаре — возвращаем предмет как был */
        this.setItem(id, before);
        this.note('warn', 'Использование «' + name + '»: «' + SG.model.itemName(this.project, to) + '» не помещается в инвентарь');
        return { ok: false, msg: '' };
      }
    }
    this.note('info', 'Использован предмет: «' + name + '»' +
      (cfg.mode === 'consume' || cfg.mode === 'replace' ? ' (осталось ' + this.itemCount(id) + ')' : ' (предмет остался)'));

    /* картинка действия — как «показать картинку (отдельно)»: показывается поверх сцены */
    if (cfg.image) this.image(cfg.image, 'alone');

    const res = this.runActions(cfg.actions, 'предмет: ' + name);
    if (res.end) {
      this.ended = true;
      this.note('info', 'Игра завершена (использование предмета)');
      this.emit();
      return { ok: true };
    }
    if (res.blocked) {
      this._pending = { rest: res.rest, target: res.goto || null, enterScene: null };
      this.note('info', 'Показана картинка: далее — после закрытия');
      this.emit();
      return { ok: true };
    }
    const pres = this.applyPersistent();
    if (pres.blocked) {
      this._pending = { rest: pres.rest, target: res.goto || null, enterScene: null, persistAfter: pres.group };
      this.note('info', 'Показан текст: остальные действия ждут нажатия «ОК»');
      this.emit();
      return { ok: true };
    }
    if (pres.end) { this.ended = true; this.emit(); return { ok: true }; }
    if (pres.goto && pres.goto !== this.state.scene) { this.enter(pres.goto, { via: 'persistent' }); return { ok: true }; }
    if (res.goto) { this.enter(res.goto, { via: 'предмет:' + id }); return { ok: true }; }
    this.tick();
    this.emit();
    return { ok: true };
  };

  /* Сообщение для игрока: текст по языкам, показывает проигрыватель */
  R.message = function (texts, strict) {
    this.out.messages.push({ texts: texts || {}, strict: strict === true, at: Date.now() });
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

  /* ---------- большой текст из действия («вывести текст») ---------- */
  /* Окно с текстовым полем и кнопкой «ОК»: пока её не нажали, остальные действия ждут.
     Очередь забирает проигрыватель (drainDialogs). */
  R.dialog = function (texts) {
    this.out.dialogs.push({ texts: texts || {}, at: Date.now() });
  };
  R.drainDialogs = function () {
    const list = this.out.dialogs;
    this.out.dialogs = [];
    return list;
  };

  /* ---------- постоянные события и триггеры ---------- */
  /* Постоянные события: срабатывают после каждого шага игрока. На входе в сцену
     их не применяем — иначе действие «−1 к параметру» считалось бы дважды за
     один переход. */
  /* from — с какого события продолжать (после окна с текстом или картинкой, когда очередь встала).
     blocked — в событии показано окно, которое ждёт нажатия: остаток очереди в res, номер события в group. */
  R.applyPersistent = function (from) {
    const out = { goto: null, end: false, blocked: false, rest: null, group: -1 };
    const groups = this.project.persistent || [];
    for (let i = from == null ? 0 : from; i < groups.length; i++) {
      if (this.ended) break;
      const g = groups[i];
      if (!g || !g.actions || !g.actions.length) continue;
      const res = this.runActions(g.actions, 'постоянное событие');
      if (res.end) { this.ended = true; out.end = true; break; }
      if (res.blocked) { out.blocked = true; out.rest = res.rest; out.group = i; break; }
      if (res.goto) out.goto = res.goto;
    }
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
    this.out = { messages: [], sounds: [], images: [], dialogs: [] };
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
    this.out = { messages: [], sounds: [], images: [], dialogs: [] };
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
      const dialogsBefore = this.out.dialogs.length;
      SG.act.apply(a, this);
      /* картинка «отдельно»: пока её не закроют, остальные действия не идут */
      if (a.t === 'image' && a.mode === 'alone' && a.asset) {
        out.blocked = true;
        out.rest = arr.slice(i + 1);
        break;
      }
      /* большой текст: окно с кнопкой «ОК» — остальные действия ждут нажатия */
      if (a.t === 'text' && this.out.dialogs.length > dialogsBefore) {
        out.blocked = true;
        out.rest = arr.slice(i + 1);
        break;
      }
    }
    return out;
  };

  /* Продолжение после закрытия блокирующего окна (картинка «отдельно» или большой текст):
     доигрываем остаток очереди, затем — остальные постоянные события и переход. */
  R.resumePending = function () {
    const pend = this._pending;
    if (!pend) return false;
    this._pending = null;
    const res = this.runActions(pend.rest, 'после ожидания');
    if (res.blocked) {
      this._pending = { rest: res.rest, target: res.goto || pend.target, enterScene: pend.enterScene, persistAfter: pend.persistAfter };
      return false;
    }
    if (res.end) { this.ended = true; this.note('info', 'Игра завершена после окна'); this.emit(); return true; }
    const target = res.goto || pend.target;
    if (pend.persistAfter != null) {
      /* окно было в постоянном событии: доигрываем события, которые шли после него */
      const pres = this.applyPersistent(pend.persistAfter + 1);
      if (pres.blocked) {
        this._pending = { rest: pres.rest, target: target || null, enterScene: null, persistAfter: pres.group };
        this.emit();
        return false;
      }
      if (pres.end) { this.emit(); return true; }
      if (pres.goto && pres.goto !== this.state.scene) { this.enter(pres.goto, { via: 'persistent' }); return true; }
      if (target) { this.enter(target, { via: 'после ожидания' }); return true; }
      this.tick();
      this.emit();
      return true;
    }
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
    if (pres.blocked) {
      this._pending = { rest: pres.rest, target: target || null, enterScene: null, persistAfter: pres.group };
      this.note('info', 'Показан текст: остальные действия ждут нажатия «ОК»');
      this.emit();
      return { ok: true };
    }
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

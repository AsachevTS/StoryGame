/* StoryGame Builder — действия над состоянием */
(function () {
  const SG = window.SG, U = SG.util;
  const M = SG.model;
  const A = {};

  A.types = [
    { id: 'param', label: 'Изменить параметр' },
    { id: 'item', label: 'Изменить предмет' },
    { id: 'skill', label: 'Изменить навык' },
    { id: 'achievement', label: 'Изменить достижение' },
    /* «Изменить изменение» (t: 'status') убрано из редактора: внешность и прочее меняются
       во вкладке «Изменения». Старые действия t: 'status' продолжают работать в рантайме. */
    { id: 'flag', label: 'Установить признак' },
    { id: 'look', label: 'Изменить внешность персонажа' },
    { id: 'msg', label: 'Вывести сообщение' },
    { id: 'text', label: 'Вывести текст' },
    { id: 'image', label: 'Показать картинку' },
    { id: 'desc', label: 'Изменить описание персонажа' },
    { id: 'group', label: 'Выполнить группу действий' },
    { id: 'sound', label: 'Проиграть звук' },
    { id: 'goto', label: 'Перейти в сцену' },
    { id: 'end', label: 'Завершить игру' }
  ];

  A.LOOK_SLOTS = ['portrait', 'avatar', 'full', 'clothing', 'name', 'role', 'detail'];
  A.LOOK_LABELS = {
    portrait: 'лицо', avatar: 'аватар', full: 'полный образ', clothing: 'одежда',
    name: 'имя', role: 'роль', detail: 'деталь'
  };

  /* Как показывать картинку из действия */
  A.IMAGE_MODES = [
    { id: 'with', label: 'вместе с другими действиями' },
    { id: 'alone', label: 'отдельно: пока не закроют, дальше не идёт' }
  ];
  /* Что делать с описанием персонажа */
  A.DESC_OPS = [
    { id: 'append', label: 'дописать' },
    { id: 'set', label: 'заменить' },
    { id: 'clear', label: 'вернуть исходное' }
  ];

  /* Виды действий над элементами: у каждого своя категория и свой список в редакторе.
     «item» без категории остаётся для старых проектов — он работает с любым элементом. */
  A.ITEM_KINDS = ['item', 'skill', 'achievement', 'status'];
  A.isItemKind = function (t) { return A.ITEM_KINDS.indexOf(t) >= 0; };
  A.kindLabel = function (t) {
    const x = A.types.find(function (y) { return y.id === t; });
    return x ? x.label : 'Изменить предмет';
  };

  A.template = function (type) {
    if (type === 'group') return { t: 'group', groupId: null };
    if (A.isItemKind(type)) return { t: type, id: null, op: 'give', value: 1, texts: {} };
    if (type === 'flag') return { t: 'flag', id: 'flag', value: true };
    if (type === 'look') return { t: 'look', slot: 'portrait', asset: null };
    if (type === 'msg') return { t: 'msg', texts: {} };
    if (type === 'text') return { t: 'text', texts: {} };
    if (type === 'image') return { t: 'image', asset: null, mode: 'with' };
    if (type === 'desc') return { t: 'desc', op: 'append', texts: {} };
    if (type === 'sound') return { t: 'sound', asset: null, volume: 1 };
    if (type === 'goto') return { t: 'goto', id: null };
    if (type === 'end') return { t: 'end' };
    return { t: 'param', id: null, op: 'add', value: 1 };
  };

  /* ---------- формулы в действиях с параметрами ----------
     Значение действия можно задать числом или формулой: «50 - [Выносливость]», «[Фонарик] * 2».
     В квадратных скобках — имя параметра (его текущее значение) или элемента (его количество).
     Можно уточнить вид: [p:Выносливость] — параметр, [i:Фонарик] — элемент.
     Формула считается безопасным разбором (без eval): + - * /, скобки, унарный минус. */
  A.isFormula = function (v) {
    if (typeof v !== 'string') return false;
    const s = v.trim();
    return s !== '' && !/^[+-]?(\d+(?:[.,]\d+)?|\.\d+)$/.test(s);
  };
  A.formulaRefs = function (expr) {
    const out = [];
    String(expr == null ? '' : expr).replace(/\[([^\]]+)\]/g, function (m, name) { out.push(name.trim()); return m; });
    return out;
  };
  A._findFormulaRef = function (name, project, prefer) {
    const raw = String(name == null ? '' : name).trim();
    let kind = null, q = raw;
    if (/^p:/i.test(raw)) { kind = 'param'; q = raw.slice(2).trim(); }
    else if (/^(i|item):/i.test(raw)) { kind = 'item'; q = raw.replace(/^(i|item):/i, '').trim(); }
    const norm = function (x) { return String(x == null ? '' : x).trim().toLowerCase(); };
    const qn = norm(q);
    const matches = function (id, nameOf, names) {
      if (id === q) return true;
      if (norm(nameOf) === qn && qn !== '') return true;
      return Object.keys(names || {}).some(function (c) { return norm(names[c]) === qn && qn !== ''; });
    };
    const param = function () {
      return (project.params || []).find(function (x) {
        return matches(x.id, SG.model.paramName(project, x), x.names);
      }) || null;
    };
    const item = function () {
      return (project.items || []).find(function (x) {
        return matches(x.id, SG.model.itemName(project, x), x.names);
      }) || null;
    };
    if (kind === 'param' || (!kind && prefer !== 'item')) {
      const pr = param();
      if (pr) return { kind: 'param', param: pr };
    }
    if (kind === 'item' || !kind) {
      const it = item();
      if (it) return { kind: 'item', item: it };
    }
    if (kind === 'param') {
      const it2 = item();
      if (it2) return { kind: 'item', item: it2 };
    } else if (kind === 'item') {
      const pr2 = param();
      if (pr2) return { kind: 'param', param: pr2 };
    }
    return null;
  };
  A.resolveFormulaRef = function (name, rt) {
    const f = A._findFormulaRef(name, rt.project, 'param');
    if (!f) throw new Error('не найдено: [' + String(name).trim() + ']');
    if (f.kind === 'param') {
      if (f.param.type !== 'number') throw new Error('«' + String(name).trim() + '» — не числовой параметр');
      return U.num(rt.state.params[f.param.id] != null ? rt.state.params[f.param.id] : f.param.initial);
    }
    return rt.itemCount(f.item.id);
  };
  A.parseFormula = function (expr, resolve) {
    const src = String(expr == null ? '' : expr);
    if (src.length > 800) throw new Error('формула слишком длинная');
    let i = 0;
    function ws() { while (i < src.length && /\s/.test(src[i])) i++; }
    function peek() { ws(); return src[i]; }
    function exprLevel() {
      let v = term();
      for (;;) {
        const c = peek();
        if (c === '+') { i++; v += term(); }
        else if (c === '-') { i++; v -= term(); }
        else return v;
      }
    }
    function term() {
      let v = factor();
      for (;;) {
        const c = peek();
        if (c === '*') { i++; v *= factor(); }
        else if (c === '/') {
          i++;
          const d = factor();
          if (d === 0) throw new Error('деление на ноль');
          v /= d;
        } else return v;
      }
    }
    function factor() {
      const c = peek();
      if (c === '+') { i++; return factor(); }
      if (c === '-') { i++; return -factor(); }
      if (c === '(') {
        i++;
        const v = exprLevel();
        if (peek() !== ')') throw new Error('нет закрывающей скобки )');
        i++;
        return v;
      }
      if (c === '[') {
        i++;
        const end = src.indexOf(']', i);
        if (end < 0) throw new Error('нет закрывающей скобки ]');
        const name = src.slice(i, end);
        i = end + 1;
        return Number(resolve(name));
      }
      const m = /^(\d+(?:[.,]\d+)?|\.\d+)/.exec(src.slice(i));
      if (m) { i += m[0].length; return Number(m[0].replace(',', '.')); }
      throw new Error(c ? 'непонятный символ «' + c + '»' : 'формула не закончена');
    }
    const v = exprLevel();
    ws();
    if (i < src.length) throw new Error('лишний текст: «' + src.slice(i) + '»');
    if (!isFinite(v)) throw new Error('результат не число');
    return v;
  };
  A.evalFormula = function (expr, rt) {
    return A.parseFormula(expr, function (name) { return A.resolveFormulaRef(name, rt); });
  };
  A.resolveValue = function (raw, rt) {
    if (raw == null) return null;
    if (typeof raw === 'number' || typeof raw === 'boolean') return raw;
    const s = String(raw).trim();
    if (s === '') return null;
    if (/^[+-]?(\d+(?:[.,]\d+)?|\.\d+)$/.test(s)) return Number(s.replace(',', '.'));
    return A.evalFormula(s, rt);
  };
  /* Проверка формулы без запуска игры: возвращает текст ошибки или null. */
  A.checkFormula = function (expr, project) {
    if (!A.isFormula(expr)) return null;
    try {
      A.parseFormula(expr, function (name) {
        const f = A._findFormulaRef(name, project, 'param');
        if (!f) throw new Error('не найдено: [' + String(name).trim() + ']');
        if (f.kind === 'param') {
          if (f.param.type !== 'number') throw new Error('«' + String(name).trim() + '» — не числовой параметр');
          return U.num(f.param.initial);
        }
        return 0;
      });
      return null;
    } catch (e) { return e.message; }
  };

  /* ---------- сообщение при выдаче/отнятии предмета ----------
     Шаблон хранится в самом действии (a.texts по языкам), поэтому его можно перевести,
     переписать или очистить (пустой текст — сообщение не выводится). В шаблоне:
       {name} — название предмета на языке игрока, {n} — количество штук.
     Если a.texts пуст или отсутствует — берётся шаблон по умолчанию для give/take. */
  A.itemMsgDefault = function (op, lang) {
    const en = /^en/i.test(String(lang || ''));
    if (op === 'take') return en ? 'Item taken: {name}, {n} pcs.' : 'Отнят предмет: {name}, {n} шт.';
    return en ? 'Item received: {name}, {n} pcs.' : 'Получен предмет: {name}, {n} шт.';
  };
  A.itemMsgDefaults = function (op) {
    return { ru: A.itemMsgDefault(op, 'ru'), en: A.itemMsgDefault(op, 'en') };
  };
  A.formatItemMsg = function (tpl, itemName, n) {
    return String(tpl == null ? '' : tpl)
      .replace(/\{name\}/gi, String(itemName == null ? '' : itemName))
      .replace(/\{(?:n|count)\}/gi, String(n == null ? 0 : n));
  };
  /* Сообщение для конкретного срабатывания: { texts, strict } или null.
     strict=true — автор задал тексты сам: пустой текст на языке игрока означает «не выводить»
     (без отката на другой язык). strict=false — шаблон по умолчанию, работает обычный откат. */
  A.itemMessage = function (a, rt, it, delta) {
    if (!a || !it || it.category !== 'item') return null;
    if (a.op !== 'give' && a.op !== 'take') return null;
    if (!(delta > 0)) return null;
    const hasExplicit = a.texts && typeof a.texts === 'object' && Object.keys(a.texts).length > 0;
    const out = {};
    let any = false;
    if (!hasExplicit) {
      const map = A.itemMsgDefaults(a.op);
      Object.keys(map).forEach(function (code) {
        out[code] = A.formatItemMsg(map[code], M.itemName(rt.project, it, code), delta);
        any = true;
      });
      return any ? { texts: out, strict: false } : null;
    }
    Object.keys(a.texts).forEach(function (code) {
      const tpl = a.texts[code];
      if (tpl == null || String(tpl).trim() === '') { out[code] = ''; return; }
      out[code] = A.formatItemMsg(tpl, M.itemName(rt.project, it, code), delta);
      any = true;
    });
    return any ? { texts: out, strict: true } : null;
  };

  /* Текст сообщения: основной язык проекта, иначе первый заполненный */
  A.textOf = function (a, project) {
    const texts = (a && a.texts) || {};
    const def = project ? M.defaultLang(project) : null;
    const order = def ? [def] : [];
    const keys = order.concat(Object.keys(texts));
    for (let i = 0; i < keys.length; i++) {
      const v = texts[keys[i]];
      if (v != null && String(v).trim()) return String(v);
    }
    return '';
  };

  /* Сколько уровней групп раскрывать: защита от группы, которая ссылается на себя */
  A.GROUP_DEPTH = 6;

  /* Плоский список действий: ссылки на группы заменяются их содержимым ПО ПОРЯДКУ.
     Переход, завершение игры и блокирующая картинка остаются обычными действиями списка,
     поэтому очередь и «картинка отдельно» работают внутри группы так же, как снаружи. */
  A.expand = function (list, project, depth) {
    const d = depth || 0;
    const out = [];
    (list || []).forEach(function (a) {
      if (!a || !a.t) return;
      if (a.t !== 'group') { out.push(a); return; }
      const g = M.actionGroupById(project, a.groupId);
      if (!g || d >= A.GROUP_DEPTH) return;
      A.expand(g.actions, project, d + 1).forEach(function (sub) { out.push(sub); });
    });
    return out;
  };

  A.apply = function (a, rt) {
    if (!a || !a.t) return;
    if (a.t === 'group') {
      /* обычный путь — раскрытие до выполнения (expand), но если действие пришло само по себе,
         выполняем содержимое группы здесь */
      const g = M.actionGroupById(rt.project, a.groupId);
      if (!g) { rt.note('warn', 'Действие ссылается на удалённую группу действий: ' + a.groupId); return; }
      const depth = (rt.state._groupDepth || 0);
      if (depth >= A.GROUP_DEPTH) { rt.note('warn', 'Группы действий вложены слишком глубоко — остановлено'); return; }
      rt.state._groupDepth = depth + 1;
      (g.actions || []).forEach(function (sub) { A.apply(sub, rt); });
      rt.state._groupDepth = depth;
      return;
    }
    if (a.t === 'param') {
      const p = rt.paramById(a.id);
      if (!p) { rt.note('warn', 'Действие ссылается на удалённый параметр: ' + a.id); return; }
      /* Условие действия: не выполнено — берём ветку «иначе» (если она задана) или пропускаем действие. */
      const hasCond = !!(a.cond && a.cond.items && a.cond.items.length);
      const condOk = hasCond ? SG.cond.evaluate(a.cond, rt.state, rt.project) : true;
      let raw = a.value;
      let branch = '';
      if (!condOk) {
        if (a.elseValue == null || String(a.elseValue).trim() === '') {
          rt.note('info', 'Параметр «' + M.paramName(rt.project, p) + '»: условие не выполнено — действие пропущено');
          return;
        }
        raw = a.elseValue;
        branch = ' (ветка «иначе»)';
      }
      const formula = A.isFormula(raw);
      if (formula && p.type !== 'number') {
        rt.note('warn', 'Параметр «' + M.paramName(rt.project, p) + '»: формула допустима только для числового параметра');
        return;
      }
      let x;
      try { x = A.resolveValue(raw, rt); }
      catch (err) {
        rt.note('warn', 'Параметр «' + M.paramName(rt.project, p) + '»: формула не вычислена — ' + err.message);
        return;
      }
      if (x == null) { rt.note('warn', 'Параметр «' + M.paramName(rt.project, p) + '»: пустое значение действия'); return; }
      if (a.op === 'add' || a.op === 'sub' || a.op === 'mul') {
        const cur = U.num(rt.state.params[a.id]);
        rt.setParam(a.id, a.op === 'add' ? cur + x : a.op === 'sub' ? cur - x : cur * x);
        rt.note('info', 'Параметр «' + M.paramName(rt.project, p) + '»: ' + cur + ' → ' + rt.state.params[a.id] +
          ' (' + (a.op === 'add' ? '+' : a.op === 'sub' ? '−' : '×') + (formula ? 'формула ' + raw + ' = ' : '') + x + branch + ')');
      } else {
        let v = formula ? x : raw;
        if (p.type === 'boolean') v = (v === true || v === 'true' || v === 1);
        if (p.type === 'text' || p.type === 'enum') v = v == null ? '' : String(v);
        rt.setParam(a.id, v);
        rt.note('info', 'Параметр «' + M.paramName(rt.project, p) + '» = ' + rt.state.params[a.id] +
          (formula ? ' (формула ' + raw + ' = ' + x + ')' : '') + branch);
      }
      return;
    }
    if (A.isItemKind(a.t)) {
      const it = rt.itemById(a.id);
      if (!it) { rt.note('warn', 'Действие ссылается на удалённый предмет: ' + a.id); return; }
      const before = rt.itemCount(a.id);
      if (a.op === 'take') rt.takeItem(a.id, U.num(a.value) || 1);
      else if (a.op === 'set') rt.setItem(a.id, U.num(a.value));
      else rt.giveItem(a.id, U.num(a.value) || 1);
      const after = rt.itemCount(a.id);
      rt.note('info', 'Предмет «' + M.itemName(rt.project, it) + '»: ' + before + ' → ' + after);
      /* Сообщение игроку: по умолчанию «Получен предмет: …» / «Отнят предмет: …»;
         если автор очистил текст в действии — не выводим ничего. */
      const delta = a.op === 'take' ? before - after : (a.op === 'give' ? after - before : 0);
      const itemMsg = A.itemMessage(a, rt, it, delta);
      if (itemMsg) rt.message(itemMsg.texts, itemMsg.strict);
      return;
    }
    if (a.t === 'look') {
      const slot = a.slot || 'portrait';
      if (slot === 'detail') {
        const det = (rt.project.character && rt.project.character.details || []).find(function (d) { return d.id === a.detail; });
        const dl = det ? det.label : (a.detail || '—');
        const as0 = a.asset ? SG.model.assetById(rt.project, a.asset) : null;
        rt.setDetail(a.detail, a.asset || null);
        rt.note('info', 'Деталь «' + dl + '» → ' + (as0 ? '«' + as0.name + '»' : 'без изображения'));
        return;
      }
      const label = A.LOOK_LABELS[slot] || slot;
      if (slot === 'name' || slot === 'role') {
        const v = a.text == null ? '' : String(a.text);
        rt.setLook(slot, v);
        rt.note('info', 'Внешность: ' + label + ' → ' + (v || 'пусто'));
      } else {
        rt.setLook(slot, a.asset || null);
        const as = a.asset ? SG.model.assetById(rt.project, a.asset) : null;
        rt.note('info', 'Внешность: ' + label + ' → ' + (as ? '«' + as.name + '»' : 'без изображения'));
      }
      return;
    }
    if (a.t === 'msg') {
      const txt = A.textOf(a, rt.project);
      if (!txt) { rt.note('warn', 'Сообщение пустое — выводить нечего'); return; }
      rt.message(a.texts || {});
      rt.note('info', 'Сообщение: «' + txt + '»');
      return;
    }
    /* большой текст: окно с текстовым полем и кнопкой «ОК»; остальные действия ждут нажатия */
    if (a.t === 'text') {
      const txt = A.textOf(a, rt.project);
      if (!txt) { rt.note('warn', 'Текст пустой — выводить нечего'); return; }
      rt.dialog(a.texts || {});
      rt.note('info', 'Текст: «' + txt + '»');
      return;
    }
    if (a.t === 'image') {
      if (!a.asset) { rt.note('warn', 'Показ картинки без файла — пропущено'); return; }
      const as = SG.model.assetById(rt.project, a.asset);
      rt.image(a.asset, a.mode);
      rt.note('info', 'Картинка ' + (a.mode === 'alone' ? '(отдельно) ' : '') + '«' + (as ? as.name : a.asset) + '»');
      return;
    }
    if (a.t === 'desc') {
      const txt = A.textOf(a, rt.project);
      if (a.op !== 'clear' && !txt) { rt.note('warn', 'Изменение описания без текста — пропущено'); return; }
      rt.setDescription(a.op || 'append', a.texts, a.text);
      rt.note('info', 'Описание персонажа: ' + ({ append: 'дописано', set: 'заменено', clear: 'исходное' })[a.op || 'append'] +
        (txt ? ' «' + txt.slice(0, 60) + '»' : ''));
      return;
    }
    if (a.t === 'sound') {
      if (!a.asset) { rt.note('warn', 'Действие «проиграть звук» без файла'); return; }
      const as = SG.model.assetById(rt.project, a.asset);
      if (!as) { rt.note('warn', 'Действие ссылается на удалённый звук: ' + a.asset); return; }
      rt.sound(a.asset, a.volume);
      rt.note('info', 'Звук: «' + (as.name || as.id) + '»');
      return;
    }
    if (a.t === 'flag') {
      rt.state.flags[a.id] = a.value !== false;
      rt.note('info', 'Признак «' + a.id + '» = ' + (a.value !== false ? 'да' : 'нет'));
    }
  };

  A.describe = function (a, project) {
    if (!a || !a.t) return '—';
    if (a.t === 'param') {
      const p = SG.model.paramById(project, a.id);
      const nm = p ? SG.model.paramName(project, p) : '[' + a.id + ']';
      const val = function (v) { return A.isFormula(v) ? 'формула ' + v : String(v); };
      let line = a.op === 'set' ? nm + ' = ' + val(a.value)
        : nm + ' ' + (a.op === 'add' ? '+' : a.op === 'sub' ? '−' : '×') + ' ' + val(a.value);
      if (a.cond && a.cond.items && a.cond.items.length) {
        line += ' [если ' + SG.cond.describe(a.cond, project);
        if (a.elseValue != null && String(a.elseValue).trim() !== '') line += ', иначе ' + val(a.elseValue);
        line += ']';
      }
      return line;
    }
    if (A.isItemKind(a.t)) {
      const it = SG.model.itemById(project, a.id);
      const nm = it ? SG.model.itemName(project, it) : '[' + a.id + ']';
      if (a.op === 'take') return 'забрать «' + nm + '» × ' + (a.value || 1);
      if (a.op === 'set') return '«' + nm + '» = ' + (a.value || 0);
      return 'выдать «' + nm + '» × ' + (a.value || 1);
    }
    if (a.t === 'flag') return 'признак ' + a.id + ' = ' + (a.value !== false ? 'да' : 'нет');
    if (a.t === 'group') {
      const g = SG.model.actionGroupById(project, a.groupId);
      return 'группа «' + (g ? SG.model.actionGroupName(g) : '[' + (a.groupId || '—') + ']') + '»' +
        (g ? ' (' + (g.actions || []).length + ' действ.)' : '');
    }
    if (a.t === 'look') {
      const slot = a.slot || 'portrait';
      if (slot === 'detail') {
        const det = ((project.character && project.character.details) || []).find(function (d) { return d.id === a.detail; });
        const as2 = a.asset ? SG.model.assetById(project, a.asset) : null;
        return 'деталь «' + (det ? det.label : (a.detail || '—')) + '» → ' + (as2 ? '«' + as2.name + '»' : 'без изображения');
      }
      const label = A.LOOK_LABELS[slot] || slot;
      if (slot === 'name' || slot === 'role') return 'внешность: ' + label + ' = «' + (a.text || '—') + '»';
      const as = a.asset ? SG.model.assetById(project, a.asset) : null;
      return 'внешность: ' + label + ' → ' + (as ? '«' + as.name + '»' : 'без изображения');
    }
    if (a.t === 'goto') {
      const s = SG.model.sceneById(project, a.id);
      return 'переход → ' + (s ? '«' + s.title + '»' : '[' + (a.id || '—') + ']');
    }
    if (a.t === 'msg') {
      const t = A.textOf(a, project);
      return 'сообщение «' + (t || '—') + '»';
    }
    if (a.t === 'text') {
      const t = A.textOf(a, project);
      return 'текст «' + (t || '—') + '»';
    }
    if (a.t === 'image') {
      const as = a.asset ? SG.model.assetById(project, a.asset) : null;
      const mode = a.mode === 'alone' ? 'отдельно' : 'вместе';
      return 'картинка ' + (as ? '«' + as.name + '»' : '[—]') + ' (' + mode + ')';
    }
    if (a.t === 'desc') {
      const t = A.textOf(a, project);
      if (a.op === 'clear') return 'описание персонажа → исходное';
      return 'описание персонажа: ' + (a.op === 'set' ? 'заменить' : 'дописать') + ' «' + (t || '—') + '»';
    }
    if (a.t === 'sound') {
      const as = a.asset ? SG.model.assetById(project, a.asset) : null;
      const vol = a.volume == null ? 1 : Number(a.volume);
      return 'звук ' + (as ? '«' + as.name + '»' : '[—]') + (vol < 1 ? ' (' + Math.round(vol * 100) + '%)' : '');
    }
    if (a.t === 'end') return 'завершить игру';
    return '—';
  };

  A.describeList = function (list, project) {
    if (!list || !list.length) return 'нет';
    return list.map(function (a) { return A.describe(a, project); }).join('; ');
  };

  SG.act = A;
})();

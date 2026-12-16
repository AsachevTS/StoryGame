/* StoryGame Builder — действия над состоянием */
(function () {
  const SG = window.SG, U = SG.util;
  const M = SG.model;
  const A = {};

  A.types = [
    { id: 'param', label: 'Изменить параметр' },
    { id: 'item', label: 'Изменить предмет' },
    { id: 'flag', label: 'Установить признак' },
    { id: 'look', label: 'Изменить внешность персонажа' },
    { id: 'msg', label: 'Вывести сообщение' },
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

  A.template = function (type) {
    if (type === 'group') return { t: 'group', groupId: null };
    if (type === 'item') return { t: 'item', id: null, op: 'give', value: 1 };
    if (type === 'flag') return { t: 'flag', id: 'flag', value: true };
    if (type === 'look') return { t: 'look', slot: 'portrait', asset: null };
    if (type === 'msg') return { t: 'msg', texts: {} };
    if (type === 'image') return { t: 'image', asset: null, mode: 'with' };
    if (type === 'desc') return { t: 'desc', op: 'append', texts: {} };
    if (type === 'sound') return { t: 'sound', asset: null, volume: 1 };
    if (type === 'goto') return { t: 'goto', id: null };
    if (type === 'end') return { t: 'end' };
    return { t: 'param', id: null, op: 'add', value: 1 };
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
      if (a.op === 'add' || a.op === 'sub' || a.op === 'mul') {
        const cur = U.num(rt.state.params[a.id]);
        const x = U.num(a.value);
        rt.setParam(a.id, a.op === 'add' ? cur + x : a.op === 'sub' ? cur - x : cur * x);
        rt.note('info', 'Параметр «' + M.paramName(rt.project, p) + '»: ' + cur + ' → ' + rt.state.params[a.id] +
          ' (' + (a.op === 'add' ? '+' : a.op === 'sub' ? '−' : '×') + a.value + ')');
      } else {
        let v = a.value;
        if (p.type === 'boolean') v = (a.value === true || a.value === 'true' || a.value === 1);
        if (p.type === 'text' || p.type === 'enum') v = a.value == null ? '' : String(a.value);
        rt.setParam(a.id, v);
        rt.note('info', 'Параметр «' + M.paramName(rt.project, p) + '» = ' + rt.state.params[a.id]);
      }
      return;
    }
    if (a.t === 'item') {
      const it = rt.itemById(a.id);
      if (!it) { rt.note('warn', 'Действие ссылается на удалённый предмет: ' + a.id); return; }
      const before = rt.itemCount(a.id);
      if (a.op === 'take') rt.takeItem(a.id, U.num(a.value) || 1);
      else if (a.op === 'set') rt.setItem(a.id, U.num(a.value));
      else rt.giveItem(a.id, U.num(a.value) || 1);
      rt.note('info', 'Предмет «' + M.itemName(rt.project, it) + '»: ' + before + ' → ' + rt.itemCount(a.id));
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
      if (a.op === 'set') return nm + ' = ' + a.value;
      return nm + ' ' + (a.op === 'add' ? '+' : a.op === 'sub' ? '−' : '×') + ' ' + a.value;
    }
    if (a.t === 'item') {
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

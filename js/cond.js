/* StoryGame Builder — условия (дерево И/ИЛИ) */
(function () {
  const SG = window.SG;
  const C = {};

  C.OPS = [
    { id: '==', label: '=' }, { id: '!=', label: '≠' }, { id: '>', label: '>' },
    { id: '>=', label: '≥' }, { id: '<', label: '<' }, { id: '<=', label: '≤' }
  ];

  const CMP = {
    '==': function (a, b) { return a === b; },
    '!=': function (a, b) { return a !== b; },
    '>': function (a, b) { return a > b; },
    '>=': function (a, b) { return a >= b; },
    '<': function (a, b) { return a < b; },
    '<=': function (a, b) { return a <= b; }
  };

  function num(v) { const n = Number(v); return isFinite(n) ? n : 0; }
  function isNumLike(v) { return typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && isFinite(Number(v))); }
  function compare(a, b, op) {
    if (isNumLike(a) && isNumLike(b)) return CMP[op](num(a), num(b));
    if (op === '==' || op === '!=') {
      const eq = String(a == null ? '' : a) === String(b == null ? '' : b);
      return op === '==' ? eq : !eq;
    }
    return CMP[op](num(a), num(b));
  }

  C.empty = function () { return { op: 'and', items: [] }; };

  C.evaluate = function (cond, state, project) {
    if (!cond || !cond.items || !cond.items.length) return true;
    const res = cond.items.map(function (it) { return C.evaluateItem(it, state, project); });
    return cond.op === 'or' ? res.some(Boolean) : res.every(Boolean);
  };

  C.evaluateItem = function (it, state, project) {
    if (!it) return true;
    if (it.op) return C.evaluate(it, state, project);
    const cmp = CMP[it.cmp] || CMP['=='];
    if (it.t === 'param') {
      const p = SG.model.paramById(project, it.id);
      if (!p) return false;
      const cur = state.params && state.params[it.id] != null ? state.params[it.id] : p.initial;
      if (p.type === 'boolean') { const want = it.value !== false; return (cur === true || cur === 'true' || cur === 1) === want; }
      return compare(cur, it.value, it.cmp || '==');
    }
    if (it.t === 'item') return cmp(num((state.items && state.items[it.id]) || 0), it.value === undefined || it.value === '' ? 1 : num(it.value));
    if (it.t === 'visited') return cmp(num((state.visited && state.visited[it.id]) || 0), it.value === undefined || it.value === '' ? 1 : num(it.value));
    if (it.t === 'flag') {
      const cur = !!(state.flags && state.flags[it.id]);
      return it.value === false ? !cur : cur;
    }
    return true;
  };

  C.describeItem = function (it, project) {
    if (!it) return '?';
    if (it.op) return '(' + C.describe(it, project) + ')';
    const opLabel = (C.OPS.find(function (o) { return o.id === (it.cmp || '=='); }) || C.OPS[0]).label;
    if (it.t === 'param') {
      const p = SG.model.paramById(project, it.id);
      const name = p ? p.name : '[' + it.id + ']';
      if (p && p.type === 'boolean') return name + (it.value === false ? ' = нет' : ' = да');
      return name + ' ' + opLabel + ' ' + it.value;
    }
    if (it.t === 'item') {
      const i = SG.model.itemById(project, it.id);
      return (i ? i.name : '[' + it.id + ']') + ' ' + opLabel + ' ' + (it.value === undefined || it.value === '' ? 1 : it.value);
    }
    if (it.t === 'visited') {
      const s = SG.model.sceneById(project, it.id);
      return 'посещена ' + (s ? '«' + s.title + '»' : '[' + it.id + ']') + ' ' + opLabel + ' ' + (it.value === undefined || it.value === '' ? 1 : it.value);
    }
    if (it.t === 'flag') return 'признак ' + it.id + ' = ' + (it.value === false ? 'нет' : 'да');
    return '?';
  };

  C.describe = function (cond, project) {
    if (!cond || !cond.items || !cond.items.length) return 'условий нет';
    return cond.items.map(function (it) { return C.describeItem(it, project); }).join(cond.op === 'or' ? ' ИЛИ ' : ' И ');
  };

  C.explain = function (cond, state, project) {
    if (!cond || !cond.items || !cond.items.length) return { value: true, lines: ['условий нет → доступно'] };
    const lines = cond.items.map(function (it) {
      return (C.evaluateItem(it, state, project) ? '✔ ' : '✘ ') + C.describeItem(it, project);
    });
    const value = C.evaluate(cond, state, project);
    lines.push((cond.op === 'or' ? 'ИЛИ' : 'И') + ' → ' + (value ? 'истина' : 'ложь'));
    return { value: value, lines: lines };
  };

  SG.cond = C;
})();

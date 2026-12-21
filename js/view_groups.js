/* StoryGame Builder — группы действий: один раз собранный набор, который
   вставляется в любую кнопку, постоянное событие, триггер или другую группу */
(function () {
  const SG = window.SG, U = SG.util, M = SG.model, UI = SG.ui;
  const V = {};
  /* свёрнутые группы: состояние переживает перерисовку вкладки, по умолчанию все развёрнуты */
  V.folded = {};

  V.render = function (host, project, view, actions) {
    const pane = document.createElement('div');
    pane.className = 'pane';
    const groups = project.actionGroups || [];

    let html = '<div class="row" style="align-items:center;margin-bottom:10px">' +
      '<h2 style="margin:0;flex:1">Группы действий</h2>' +
      '<button class="btn primary" data-act="addGroup">+ группа действий</button></div>' +
      '<div class="hint" style="margin-bottom:10px">Соберите набор действий один раз — например «потерять 1 здоровье» или ' +
      '«получить монету и записать в журнал» — и вставляйте его действием «Выполнить группу действий» ' +
      'в любую кнопку, постоянное событие, триггер или другую группу. Правка группы сразу меняет поведение во всех местах.</div>';

    if (!groups.length) {
      html += '<div class="empty">Групп действий пока нет. Нажмите «+ группа действий».</div>';
    }

    groups.forEach(function (g, gi) {
      const flat = SG.act.expand ? SG.act.expand(g.actions, project) : (g.actions || []);
      const collapsed = !!V.folded[g.id];
      html += '<div class="card grp-card' + (collapsed ? ' collapsed' : '') + '" data-group="' + U.esc(g.id) + '">' +
        '<div class="card-head">' +
        '<button class="btn small grp-toggle" data-act="toggleGroup" data-i="' + gi + '" aria-expanded="' + (collapsed ? 'false' : 'true') + '"' +
        ' title="' + (collapsed ? 'Развернуть группу' : 'Свернуть группу') + '">' + (collapsed ? '▸' : '▾') + '</button>' +
        '<span class="idx">#' + (gi + 1) + '</span>' +
        '<input type="text" class="grow" data-agf="name" data-i="' + gi + '" value="' + U.esc(g.name || '') + '" placeholder="название группы">' +
        '<span class="badge mono">' + U.esc(g.id) + '</span>' +
        (collapsed ? '<span class="badge">действий: ' + flat.length + '</span>' : '') +
        '<button class="btn small danger" data-act="delGroup" data-i="' + gi + '">удалить</button></div>' +
        '<div class="grp-body">' +
        '<div class="row"><div class="field grow"><label>Заметка (видна только вам)</label>' +
        '<input type="text" data-agf="note" data-i="' + gi + '" value="' + U.esc(g.note || '') + '" placeholder="зачем эта группа"></div></div>' +
        '<div data-ag-actions="' + gi + '"></div>' +
        '<div class="hint" style="margin-top:6px">Итого при выполнении: ' +
        (flat.length ? U.esc(SG.act.describeList(flat, project)) : 'ничего не произойдёт — добавьте действия') + '</div>' +
        '</div></div>';
    });

    pane.innerHTML = html;
    host.innerHTML = '';
    host.appendChild(pane);

    pane.querySelectorAll('[data-ag-actions]').forEach(function (h) {
      const gi = Number(h.getAttribute('data-ag-actions'));
      const g = groups[gi];
      if (!g) return;
      UI.actionList(h, g.actions, {
        project: project,
        onChange: function () { SG.store.touch('action-group'); actions.rerender(); }
      });
    });

    pane.addEventListener('change', function (e) {
      const f = e.target.getAttribute('data-agf');
      if (!f) return;
      const gi = Number(e.target.getAttribute('data-i'));
      const g = groups[gi];
      if (!g) return;
      SG.store.edit(function () {
        if (f === 'name') g.name = e.target.value || 'Группа действий';
        else g.note = e.target.value;
      }, 'action-group-' + f);
    });

    pane.addEventListener('click', function (e) {
      const act = e.target.getAttribute('data-act');
      if (!act) return;
      if (act === 'addGroup') {
        SG.store.edit(function () { project.actionGroups.push(M.newActionGroup()); }, 'action-group-add');
        actions.rerender();
        return;
      }
      if (act === 'toggleGroup') {
        const gi = Number(e.target.getAttribute('data-i'));
        const g = groups[gi];
        if (!g) return;
        V.folded[g.id] = !V.folded[g.id];
        actions.rerender();
        return;
      }
      if (act === 'delGroup') {
        const gi = Number(e.target.getAttribute('data-i'));
        const g = groups[gi];
        if (!g) return;
        const used = V.usedBy(project, g.id);
        UI.confirm('Удалить группу «' + (g.name || g.id) + '»?' +
          (used.length ? ' Она используется в ' + used.length + ' местах — там появится ошибка проверки.' : ''),
          'Удалить').then(function (ok) {
          if (!ok) return;
          SG.store.edit(function () { project.actionGroups.splice(gi, 1); }, 'action-group-del');
          actions.rerender();
        });
      }
    });
  };

  /* где группа уже вставлена: чтобы предупредить перед удалением */
  V.usedBy = function (project, groupId) {
    const out = [];
    function scan(list, label) {
      (list || []).forEach(function (a) {
        if (a && a.t === 'group' && a.groupId === groupId) out.push(label);
      });
    }
    (project.persistent || []).forEach(function (g, i) { scan(g.actions, 'постоянное событие #' + (i + 1)); });
    (project.scenes || []).forEach(function (s) {
      scan(s.entry && s.entry.actions, 'вход в ' + s.title);
      (s.buttons || []).forEach(function (b) { scan(b.actions, 'кнопка «' + M.buttonText(project, b) + '»'); });
    });
    (project.actionGroups || []).forEach(function (g) {
      if (g.id !== groupId) scan(g.actions, 'группа «' + (g.name || g.id) + '»');
    });
    return out;
  };

  SG.views = SG.views || {};
  SG.views.groups = V;
})();

/* StoryGame Builder — режим тестирования */
(function () {
  const SG = window.SG, U = SG.util, M = SG.model;
  const V = {};

  V.render = function (host, project, view, actions) {
    host.innerHTML = '';
    const pane = document.createElement('div');
    pane.className = 'pane';
    pane.style.maxWidth = '1400px';

    let html = '<div class="test-grid"><div>' +
      '<div class="section"><div class="sec-head"><b>Запуск прохождения</b></div><div class="sec-body">' +
      '<div class="row">' +
      '<div class="field"><label>Начальная сцена для теста</label><select data-setup="scene">' + SG.ui.sceneOpts(project, view.sceneId || project.start) + '</select></div>' +
      '<div class="field" style="max-width:180px"><label>&nbsp;</label><button class="btn primary" data-act="start">▶ Запустить</button></div>' +
      '<div class="field" style="max-width:180px"><label>&nbsp;</label><button class="btn" data-act="reset">Сбросить состояние</button></div></div>' +
      '<div class="hint">Перед запуском можно вручную задать значения параметров и предметов, чтобы проверить отдельную ветку.</div>' +
      '</div></div>' +
      '<div class="section"><div class="sec-head"><b>Начальное состояние для теста</b></div><div class="sec-body">' +
      '<div class="row">' + (project.params || []).map(function (p) {
        return '<div class="field" style="max-width:170px"><label>' + U.esc(p.name) + '</label>' +
          '<input type="text" data-tp="' + p.id + '" value="' + U.esc(p.initial) + '"></div>';
      }).join('') + '</div>' +
      '<div class="row">' + (project.items || []).map(function (i) {
        return '<div class="field" style="max-width:170px"><label>' + U.esc(i.name) + ' (шт.)</label>' +
          '<input type="text" data-ti="' + i.id + '" value="' + U.esc(i.initial) + '"></div>';
      }).join('') + '</div></div></div>' +
      '<div class="test-frame" data-frame><div class="empty">Нажмите «Запустить», чтобы начать прохождение.</div></div>' +
      '</div><div>' +
      '<div class="section"><div class="sec-head"><b>Отладка</b></div><div class="sec-body" data-debug>' +
      '<div class="hint">Здесь появятся текущая сцена, состояние, история и журнал.</div></div></div>' +
      '</div></div>';

    pane.innerHTML = html;
    host.appendChild(pane);

    const frame = pane.querySelector('[data-frame]');
    const debug = pane.querySelector('[data-debug]');

    function collectUserState() {
      const st = { params: {}, items: {}, visited: {}, flags: {} };
      pane.querySelectorAll('[data-tp]').forEach(function (inp) {
        const id = inp.getAttribute('data-tp');
        const p = M.paramById(project, id);
        let v = inp.value;
        if (p && p.type === 'number') v = U.num(v);
        if (p && p.type === 'boolean') v = (v === 'true' || v === '1' || v === 'да');
        st.params[id] = v;
      });
      pane.querySelectorAll('[data-ti]').forEach(function (inp) {
        st.items[inp.getAttribute('data-ti')] = U.num(inp.value);
      });
      return st;
    }

    function startTest() {
      const startId = pane.querySelector('[data-setup="scene"]').value || project.start;
      const userState = collectUserState();
      frame.innerHTML = '<div style="height:100%"></div>';
      const rt = SG.createRuntime(project, { state: userState });
      SG.PlayerUI.create({ root: frame.firstElementChild, project: project, rt: rt, mode: 'test', userState: userState });
      rt.on(function () { renderDebug(rt); });
      if (!rt.start(startId)) SG.ui.toast('Не удалось запустить: проверьте начальную сцену', 'err');
      renderDebug(rt);
    }

    function renderDebug(rt) {
      const sc = rt.current;
      const btnInfo = sc ? rt.buttons(sc) : [];
      let html = '';
      html += '<div class="kv"><span>Сцена</span><span>' + (sc ? U.esc(sc.title) : '—') + '</span></div>';
      html += '<div class="kv"><span>ID</span><span class="mono">' + (sc ? U.esc(sc.id) : '—') + '</span></div>';
      html += '<div class="kv"><span>Статус</span><span>' + (rt.ended ? 'завершена' : 'идёт') + '</span></div>';

      html += '<div style="margin-top:10px"><b style="font-size:12px;color:#a7a49c">ПАРАМЕТРЫ</b>';
      (project.params || []).forEach(function (p) {
        html += '<div class="kv"><span>' + U.esc(p.name) + '</span><span>' + U.esc(rt.state.params[p.id]) + '</span></div>';
      });
      html += '</div>';

      html += '<div style="margin-top:10px"><b style="font-size:12px;color:#a7a49c">ИНВЕНТАРЬ</b>';
      const owned = (project.items || []).filter(function (i) { return U.num(rt.state.items[i.id]) > 0; });
      if (!owned.length) html += '<div class="hint">пусто</div>';
      owned.forEach(function (i) {
        html += '<div class="kv"><span>' + U.esc(i.name) + '</span><span>' + U.num(rt.state.items[i.id]) + '</span></div>';
      });
      html += '</div>';

      if (btnInfo.length) {
        html += '<div style="margin-top:10px"><b style="font-size:12px;color:#a7a49c">ПРОВЕРКА УСЛОВИЙ КНОПОК</b>';
        btnInfo.forEach(function (info) {
          const ex = SG.cond.explain(info.btn.conditions, rt.state, project);
          html += '<div style="margin:6px 0;padding:6px;border:1px solid #2f3540;border-radius:6px">' +
            '<div style="font-size:13px;margin-bottom:4px">«' + U.esc(SG.model.buttonText(project, info.btn, SG.model.defaultLang(project)) || info.btn.id) + '» → ' +
            (info.visible ? (info.enabled ? '<span style="color:#6aa96b">доступна</span>' : '<span style="color:#d4655a">неактивна</span>')
              : '<span style="color:#6e6b64">скрыта</span>') + '</div>' +
            ex.lines.map(function (l) { return '<div class="hint">' + U.esc(l) + '</div>'; }).join('') + '</div>';
        });
        html += '</div>';
      }

      html += '<div style="margin-top:10px"><b style="font-size:12px;color:#a7a49c">ИСТОРИЯ ПЕРЕХОДОВ</b>';
      const hist = rt.history.slice(-14);
      if (!hist.length) html += '<div class="hint">пусто</div>';
      hist.forEach(function (h) {
        const s = M.sceneById(project, h.scene);
        html += '<div class="kv"><span>' + (h.type === 'choice' ? '→ выбор «' + U.esc(h.text) + '»' : 'вход') + '</span><span>' +
          U.esc(s ? s.title : h.scene) + '</span></div>';
      });
      html += '</div>';

      html += '<div style="margin-top:10px"><b style="font-size:12px;color:#a7a49c">ЖУРНАЛ</b><div class="debug-log">' +
        rt.log.slice(-60).map(function (l) { return '<div class="l-' + l.level + '">' + U.esc(l.msg) + '</div>'; }).join('') +
        '</div></div>';

      debug.innerHTML = html;
    }

    pane.addEventListener('click', function (e) {
      const act = e.target.getAttribute('data-act');
      if (act === 'start') startTest();
      if (act === 'reset') {
        frame.innerHTML = '<div class="empty">Прохождение сброшено. Нажмите «Запустить».</div>';
        debug.innerHTML = '<div class="hint">Здесь появятся текущая сцена, состояние, история и журнал.</div>';
      }
    });
  };

  SG.views = SG.views || {};
  SG.views.test = V;
})();

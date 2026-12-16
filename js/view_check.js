/* StoryGame Builder — проверка сценария */
(function () {
  const SG = window.SG, U = SG.util;
  const V = {};

  V.render = function (host, project, view, actions) {
    const res = SG.validate.run(project);
    const pane = document.createElement('div');
    pane.className = 'pane';

    /* адреса правок: чтобы кнопка «Перейти» знала, куда именно вести автора */
    const targets = [];

    function issueRow(e, cls) {
      let idx = -1;
      if (e.go) { idx = targets.length; targets.push(e.go); }
      return '<div class="issue ' + cls + '">' +
        '<span class="ic">' + (cls === 'err' ? '✘' : '!') + '</span>' +
        '<div class="issue-body">' +
        '<div class="issue-msg">' + U.esc(e.msg) + '</div>' +
        (e.fix ? '<div class="issue-fix">' + U.esc(e.fix) + '</div>' : '') +
        '</div>' +
        (idx >= 0 ? '<span class="where"><button class="btn small" data-go="' + idx + '">Где это? →</button></span>' : '') +
        '</div>';
    }

    let html = '<div class="row" style="align-items:center;margin-bottom:10px">' +
      '<h2 style="margin:0;flex:1">Проверка сценария</h2>' +
      '<button class="btn" data-act="rerun">Проверить снова</button>' +
      '<button class="btn primary" data-act="export">Экспорт…</button></div>' +
      '<div class="row" style="margin-bottom:12px">' +
      '<span class="badge ' + (res.errors.length ? 'red' : 'green') + '">ошибок: ' + res.errors.length + '</span>' +
      '<span class="badge">предупреждений: ' + res.warnings.length + '</span>' +
      '<span class="badge">сцен: ' + res.stats.scenes + '</span>' +
      '<span class="badge">кнопок: ' + res.stats.buttons + '</span>' +
      '<span class="badge">параметров: ' + res.stats.params + '</span>' +
      '<span class="badge">предметов: ' + res.stats.items + '</span>' +
      '<span class="badge">файлов: ' + res.stats.assets + '</span>' +
      '<span class="badge">языков: ' + res.stats.langs + '</span>' +
      '<span class="badge">переводов: ' + res.stats.translated + '</span>' +
      '<span class="badge">каталогов: ' + res.stats.groups + '</span>' +
      '<span class="badge">групп действий: ' + res.stats.actionGroups + '</span></div>';

    if (!res.errors.length && !res.warnings.length) {
      html += '<div class="issue" style="background:#1d2a1d;border-color:#3d5c3d"><span class="ic">✔</span><div>Проблем не найдено. Сценарий можно экспортировать.</div></div>';
    }
    if (res.errors.length) {
      html += '<div class="section"><div class="sec-head"><b>Ошибки — блокируют экспорт</b></div><div class="sec-body">';
      res.errors.forEach(function (e) { html += issueRow(e, 'err'); });
      html += '</div></div>';
    }
    if (res.warnings.length) {
      html += '<div class="section"><div class="sec-head"><b>Предупреждения — экспорт возможен</b></div><div class="sec-body">';
      res.warnings.forEach(function (w) { html += issueRow(w, 'warn'); });
      html += '</div></div>';
    }

    pane.innerHTML = html;
    host.innerHTML = '';
    host.appendChild(pane);

    pane.addEventListener('click', function (e) {
      const goEl = e.target.closest ? e.target.closest('[data-go]') : null;
      if (goEl) {
        const t = targets[Number(goEl.getAttribute('data-go'))];
        if (t && actions.goTo) actions.goTo(t);
        return;
      }
      const sc = e.target.getAttribute('data-scene');
      if (sc) { actions.openScene(sc); return; }
      const act = e.target.getAttribute('data-act');
      if (act === 'rerun') actions.rerender();
      if (act === 'export') SG.exporter.open(project, actions);
    });
  };

  SG.views = SG.views || {};
  SG.views.check = V;
})();

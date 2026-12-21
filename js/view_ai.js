/* StoryGame Builder — вкладка «ИИ»: подключение к провайдеру и перевод проекта */
(function () {
  const SG = window.SG, U = SG.util, M = SG.model, UI = SG.ui;
  const V = {};

  /* состояние между перерисовками: перевод идёт дольше, чем живёт панель */
  V.session = { running: false, done: 0, total: 0, lang: '', error: '', result: '', test: null, models: [] };

  V.render = function (host, project, view, actions) {
    const pane = document.createElement('div');
    pane.className = 'pane';
    const cfg = SG.ai.get();
    const sess = V.session;
    const summary = SG.translate.summary(project);
    const totalMissing = summary.reduce(function (n, x) { return n + x.count; }, 0);
    const langs = M.langList(project);
    const def = M.defaultLang(project);

    let html = '<div class="row" style="align-items:center;margin-bottom:10px">' +
      '<h2 style="margin:0;flex:1">ИИ: перевод и запросы</h2>' +
      '<span class="badge">' + (SG.ai.hasKey() ? 'ключ сохранён' : 'ключ не задан') + '</span></div>' +
      '<div class="hint" style="margin-bottom:12px">Подключение к OpenAI-совместимому API провайдера (по умолчанию chad). ' +
      'Ключ хранится только в этом браузере, в проект и в сборку игры не попадает. ' +
      'Запросы идут через локальный сервер конструктора — из браузера напрямую провайдер не отвечает.</div>' +
      (!SG.ai.persistent
        ? '<div class="hint" style="color:#d8bd77;margin-bottom:8px">Браузер запретил локальное хранилище для этой страницы: ключ запомнится только до закрытия вкладки. ' +
          'Откройте конструктор через StoryGameBuilder.exe — тогда ключ сохранится.</div>'
        : '');

    /* --- подключение --- */
    html += UI.collapsibleSection('Подключение',
      '<div class="row"><div class="field grow"><label>Ключ API</label>' +
      '<input type="password" id="aiKey" value="' + U.esc(cfg.key) + '" placeholder="вставьте ключ из личного кабинета провайдера" autocomplete="off">' +
      '</div></div>' +
      '<div class="row">' +
      '<div class="field grow"><label>Адрес API</label>' +
      '<input type="text" id="aiBase" value="' + U.esc(cfg.base) + '"></div>' +
      '<div class="field"><label>Модель</label>' +
      '<input type="text" id="aiModel" list="aiModels" value="' + U.esc(cfg.model) + '">' +
      '<datalist id="aiModels">' + (sess.models || []).map(function (m) {
        return '<option value="' + U.esc(m) + '">';
      }).join('') + '</datalist></div>' +
      '<div class="field" style="max-width:120px"><label>Температура</label>' +
      '<input type="number" id="aiTemp" step="0.1" min="0" max="2" value="' + U.esc(String(cfg.temperature)) + '"></div>' +
      '</div>' +
      '<div class="row" style="align-items:center">' +
      '<button class="btn primary" data-act="test">Проверить связь</button>' +
      '<button class="btn" data-act="models">Получить список моделей</button>' +
      '<button class="btn" data-act="forget">Забыть ключ</button>' +
      '<span class="hint" id="aiStatus">' + (sess.test ? statusText(sess.test) : 'связь ещё не проверялась') + '</span></div>');

    /* --- улучшение текста --- */
    html += UI.collapsibleSection('Улучшение и стилизация текста',
      '<div class="hint" style="margin-bottom:8px">Этот промт использует кнопка «Обработать через ИИ» в тексте сцены (вкладка «Сцена» → блок «Текст сцены»): ' +
      'написанный текст заменяется переписанным по этому промту. Если оставить поле пустым — берётся промт по умолчанию.</div>' +
      '<div class="field"><label>Промт для улучшения/стилизации текста</label>' +
      '<textarea id="aiImprovePrompt" rows="9" placeholder="Опишите, как модель должна переписать текст...">' + U.esc(cfg.improvePrompt || SG.ai.DEFAULT_IMPROVE_PROMPT) + '</textarea></div>' +
      '<div class="row" style="align-items:center"><button class="btn" data-act="improveReset">Вернуть промт по умолчанию</button>' +
      '<span class="hint" id="improveState">промт хранится в этом браузере</span></div>');

    /* --- перевод --- */
    let langRows = '';
    if (langs.length < 2) {
      langRows = '<div class="hint">В проекте один язык — переводить не на что. Добавьте языки во вкладке «Меню» → «Языки игры».</div>';
    } else if (!totalMissing) {
      langRows = '<div class="hint">Все тексты переведены на все языки проекта.</div>';
    } else {
      langRows = '<div class="row" style="flex-wrap:wrap;gap:8px">' + summary.map(function (x) {
        return '<span class="badge gold">' + U.esc(x.name) + ': без перевода ' + x.count + '</span>';
      }).join('') + '</div>' +
        '<div class="hint" style="margin-top:8px">Переводится с основного языка (' + U.esc(M.langName(project, def)) +
        ') на остальные. Уже переведённое не трогается — можно запускать повторно.</div>';
    }

    html += UI.collapsibleSection('Перевод',
      langRows +
      '<div class="row" style="align-items:center;margin-top:12px">' +
      '<button class="btn primary" data-act="trAll"' + (totalMissing && SG.ai.hasKey() ? '' : ' disabled') + '>Перевести отсутствующее</button>' +
      '<button class="btn" data-act="trScenes">Только сцены и кнопки</button>' +
      '<button class="btn" data-act="trMenu">Только меню и подписи</button>' +
      '<button class="btn" data-act="trItems">Только элементы и навыки</button>' +
      '</div>' +
      '<div id="aiProgress" style="margin-top:10px">' + progressText() + '</div>');

    /* --- свободный запрос --- */
    html += UI.collapsibleSection('Запрос к модели',
      '<div class="hint" style="margin-bottom:8px">Черновик: сюда можно бросить любой текст — придумать сцену, переписать абзац, проверить формулировку.</div>' +
      '<div class="field"><label>Что спросить</label><textarea id="aiPrompt" rows="4" placeholder="Например: придумай три варианта мрачного описания ночного порта"></textarea></div>' +
      '<div class="row" style="align-items:center"><button class="btn primary" data-act="ask">Спросить</button>' +
      '<span class="hint" id="aiAskState"></span></div>' +
      '<div class="field" style="margin-top:8px"><label>Ответ</label><textarea id="aiAnswer" rows="8" readonly placeholder="здесь появится ответ"></textarea></div>');

    pane.innerHTML = html;
    host.innerHTML = '';
    host.appendChild(pane);

    /* --- поля настроек: пишем в localStorage сразу, без истории проекта --- */
    function bind(id, key, cast) {
      const el = pane.querySelector('#' + id);
      if (!el) return;
      el.addEventListener('change', function () {
        const patch = {};
        patch[key] = cast ? cast(el.value) : el.value;
        SG.ai.set(patch);
        refreshBadge();
      });
    }
    bind('aiKey', 'key');
    bind('aiBase', 'base');
    bind('aiModel', 'model');
    bind('aiTemp', 'temperature', function (v) { return U.num(v); });
    bind('aiImprovePrompt', 'improvePrompt');

    function refreshBadge() {
      const b = pane.querySelector('.badge');
      if (b) b.textContent = SG.ai.hasKey() ? 'ключ сохранён' : 'ключ не задан';
      const btn = pane.querySelector('[data-act="trAll"]');
      if (btn && totalMissing && SG.ai.hasKey()) btn.removeAttribute('disabled');
    }

    function statusText(res) {
      if (res.ok) {
        return '✔ связь есть, ' + res.ms + ' мс' + (res.models && res.models.length ? ', моделей: ' + res.models.length : '');
      }
      return '✘ ' + (res.error || 'нет ответа');
    }

    function progressText() {
      if (sess.error) return '<div class="hint" style="color:#e0908a">✘ ' + U.esc(sess.error) + '</div>';
      if (sess.running) {
        const pct = sess.total ? Math.round(sess.done / sess.total * 100) : 0;
        return '<div class="hint">перевожу на ' + U.esc(sess.lang || '…') + ': ' + sess.done + ' из ' + sess.total + ' (' + pct + '%)</div>';
      }
      if (sess.result) return '<div class="hint" style="color:#8fbf8f">✔ ' + U.esc(sess.result) + '</div>';
      return '<div class="hint">готово к запуску</div>';
    }

    function setProgress() {
      const box = pane.querySelector('#aiProgress');
      if (box) box.innerHTML = progressText();
    }

    /* --- кнопки --- */
    pane.addEventListener('click', function (e) {
      const act = e.target.getAttribute('data-act');
      if (!act) return;

      if (act === 'test') {
        const st = pane.querySelector('#aiStatus');
        st.textContent = 'проверяю…';
        SG.ai.set({ key: pane.querySelector('#aiKey').value.trim() });
        SG.ai.test().then(function (res) {
          sess.test = res;
          if (res.ok && res.models && res.models.length) sess.models = res.models;
          st.textContent = statusText(res);
          refreshBadge();
        });
        return;
      }

      if (act === 'models') {
        const st = pane.querySelector('#aiStatus');
        st.textContent = 'запрашиваю список моделей…';
        SG.ai.models().then(function (list) {
          sess.models = list;
          st.textContent = list.length ? '✔ доступно моделей: ' + list.length + ' — список подсказывается в поле «Модель»' : 'список пуст';
          actions.rerender();
        }).catch(function (err) { st.textContent = '✘ ' + err.message; });
        return;
      }

      if (act === 'improveReset') {
        const ta = pane.querySelector('#aiImprovePrompt');
        if (ta) ta.value = SG.ai.DEFAULT_IMPROVE_PROMPT;
        SG.ai.set({ improvePrompt: SG.ai.DEFAULT_IMPROVE_PROMPT });
        const st = pane.querySelector('#improveState');
        if (st) st.textContent = '✔ восстановлен промт по умолчанию';
        return;
      }

      if (act === 'forget') {
        UI.confirm('Удалить сохранённый ключ из этого браузера?', 'Забыть ключ').then(function (ok) {
          if (!ok) return;
          SG.ai.reset();
          sess.test = null;
          sess.models = [];
          actions.rerender();
        });
        return;
      }

      if (act === 'ask') {
        const prompt = pane.querySelector('#aiPrompt').value.trim();
        const out = pane.querySelector('#aiAnswer');
        const state = pane.querySelector('#aiAskState');
        if (!prompt) { state.textContent = 'введите запрос'; return; }
        state.textContent = 'спрашиваю…';
        SG.ai.chat([{ role: 'user', content: prompt }]).then(function (r) {
          out.value = r.text;
          state.textContent = '✔ ответ получен (' + r.model + ')';
        }).catch(function (err) {
          out.value = '';
          state.textContent = '✘ ' + err.message;
        });
        return;
      }

      if (act === 'trAll' || act === 'trScenes' || act === 'trMenu' || act === 'trItems') {
        if (sess.running) return;
        if (!SG.ai.hasKey()) {
          sess.error = 'Не задан ключ API — вставьте его в «Подключение» выше.';
          setProgress();
          return;
        }
        const targets = act === 'trScenes'
          ? SG.translate.targets(project).filter(function (t) { return t.kind === 'scene' || t.kind === 'button'; })
          : act === 'trMenu'
            ? SG.translate.targets(project).filter(function (t) { return t.kind === 'menu' || t.kind === 'label'; })
            : act === 'trItems'
              ? SG.translate.targets(project).filter(function (t) { return t.kind === 'itemName' || t.kind === 'itemDesc'; })
              : null;
        sess.running = true; sess.done = 0; sess.total = 0; sess.lang = ''; sess.error = ''; sess.result = '';
        setProgress();
        e.target.setAttribute('disabled', 'disabled');
        SG.translate.run(project, {
          targets: targets,
          onProgress: function (done, total, lang) {
            sess.done = done; sess.total = total;
            if (lang) sess.lang = lang;
            setProgress();
          }
        }).then(function (res) {
          sess.running = false;
          sess.result = res.translated
            ? 'переведено строк: ' + res.translated + ' (' + res.langs.join(', ') + ')'
            : 'нечего переводить';
          setProgress();
          actions.rerender();
        }).catch(function (err) {
          sess.running = false;
          sess.error = err.message;
          setProgress();
          e.target.removeAttribute('disabled');
        });
      }
    });
  };

  V.statusText = function (res) {
    if (!res) return 'связь ещё не проверялась';
    if (res.ok) return '✔ связь есть, ' + res.ms + ' мс';
    return '✘ ' + (res.error || 'нет ответа');
  };

  SG.views = SG.views || {};
  SG.views.ai = { render: V.render, session: V.session };
})();

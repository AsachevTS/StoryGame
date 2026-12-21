/* StoryGame Builder — блок «Меню игры»: базовые настройки, языки, персонаж, панели */
(function () {
  const SG = window.SG, U = SG.util, M = SG.model, UI = SG.ui;
  const V = {};

  V.render = function (host, project, view, actions) {
    const pane = document.createElement('div');
    pane.className = 'pane';
    /* если открыт предпросмотр меню — перерисовываем его после правки строк */
    function previewIfOpen() {
      const box = document.getElementById('__menuPrev');
      if (!box) return;
      box.innerHTML = '';
      const rt2 = SG.createRuntime(project);
      SG.PlayerUI.create({ root: box, project: project, rt: rt2, mode: 'play' });
    }
    const langs = M.langList(project);
    const def = M.defaultLang(project);
    const editLang = SG.store.editLang();

    /* строка переводов поля меню: по одному полю на язык */
    function locInputs(field, placeholder) {
      return '<div class="loc-rows">' + langs.map(function (l) {
        return '<div class="loc-row"><span class="loc-code">' + U.esc(l.code) + '</span>' +
          '<input type="text" data-mfl="' + U.esc(field) + '" data-lang="' + U.esc(l.code) + '"' +
          ' value="' + U.esc(M.localizedExact(project.menu, field, l.code)) + '"' +
          ' placeholder="' + U.esc(placeholder || '') + '"></div>';
      }).join('') + '</div>';
    }
    /* строка перевода одной подписи интерфейса */
    const canTranslate = langs.length > 1;

    /* сводка «сколько строк без перевода» и кнопка перевода у переключателя языка */
    function langSummaryRow(list) {
      if (list.length < 2) return '';
      const sum = SG.translate.summary(project);
      const total = sum.reduce(function (n, x) { return n + x.count; }, 0);
      const badges = sum.map(function (x) {
        return '<span class="badge gold">' + U.esc(x.name) + ': без перевода ' + x.count + '</span>';
      }).join(' ');
      return '<div class="row" style="align-items:center;flex-wrap:wrap;gap:8px;margin-top:8px">' +
        (total
          ? badges + '<button class="btn primary small" data-act="trAllMenu">перевести на другие языки</button>'
          : '<span class="hint">все тексты переведены на все языки</span>') +
        '</div>';
    }
    /* кнопка перевода блока: меню, подписи или всё вместе */
    function trBtn(scope, label) {
      if (!canTranslate) return '';
      return '<button class="btn small" data-act="' + scope + '" title="Перевести с основного языка на остальные через модель">' + label + '</button>';
    }
    function labelRow(key) {
      const vals = project.menu.labels[key] || {};
      return '<div class="label-row" data-label="' + U.esc(key) + '">' +
        '<div class="label-name">' + U.esc(M.LABEL_DEFAULTS[key] || key) +
        '<span class="label-key">' + U.esc(key) + '</span></div>' +
        '<div class="loc-rows">' + langs.map(function (l) {
          return '<div class="loc-row"><span class="loc-code">' + U.esc(l.code) + '</span>' +
            '<input type="text" data-mlb="' + U.esc(key) + '" data-lang="' + U.esc(l.code) + '"' +
            ' value="' + U.esc(vals[l.code] == null ? '' : vals[l.code]) + '"' +
            ' placeholder="' + U.esc(M.LABEL_DEFAULTS[key] || '') + '"></div>';
        }).join('') + '</div></div>';
    }

    let html = '<div class="row" style="align-items:center;margin-bottom:10px">' +
      '<h2 style="margin:0;flex:1">Меню игры</h2>' +
      '<span class="badge gold">постоянный блок</span>' +
      '<button class="btn" data-act="preview">Предпросмотр меню</button></div>' +
      '<div class="hint" style="margin-bottom:12px">Этот блок нельзя удалить или переставить: в нём базовые настройки игры, языки и состав игрового меню.</div>';

    /* --- основное --- */
    html += UI.collapsibleSection('Основное',
      '<div class="row">' +
      '<div class="field"><label>Название игры</label><input type="text" data-mf="meta.title" value="' + U.esc(project.meta.title) + '"></div>' +
      '</div>' +
      '<div class="row" style="align-items:center">' + trBtn('trMenuFields', 'перевести на другие языки') + '</div>' +
      '<div class="row"><div class="field grow"><label>Подзаголовок в меню · перевод по языкам</label>' +
      locInputs('subtitle', 'короткое описание игры') + '</div></div>' +
      '<div class="row">' +
      '<div class="field"><label>Автор</label><input type="text" data-mf="meta.author" value="' + U.esc(project.meta.author || '') + '"></div>' +
      '<div class="field"><label>Стартовая сцена</label><select data-mf="start">' + UI.sceneOpts(project, project.start) + '</select></div>' +
      '</div>' +
      '<div class="row" style="align-items:flex-start"><div class="field grow"><label>Описание игры (показывается на экране «Начать»)</label>' +
      '<textarea rows="3" id="menuDesc" data-mf="meta.description">' + U.esc(project.meta.description || '') + '</textarea>' +
      UI.richTools('menuDesc') + '</div>' +
      '<div class="field" style="max-width:210px"><label>Картинка к описанию</label>' +
      UI.imgBox(project, project.meta.descriptionAsset, { caption: 'Картинка', cls: 'slot-img' }) +
      UI.assetField(project, project.meta.descriptionAsset, 'image', 'meta-desc', { attrs: ' data-mf-asset="meta.descriptionAsset"' }) +
      '</div></div>' +
      '<div class="row"><div class="field grow"><label>Копирайт / подпись в меню · перевод по языкам</label>' +
      locInputs('credits', 'Инструмент для ваших игровых идей (с) 2026') + '</div>' +
      '<div class="field" style="max-width:210px"><label>Кто работал над игрой</label>' +
      '<button class="btn" data-act="gotoTeam" title="Перейти к разделу «Титры»: рамка «Над игрой работали» на стартовом экране">Титры →</button></div></div>');

    /* --- языки --- */
    let langRows = '';
    langs.forEach(function (l, i) {
      langRows += '<div class="lang-row" data-lang="' + U.esc(l.code) + '">' +
        '<span class="code">' + U.esc(l.code) + '</span>' +
        '<input type="text" data-lang-field="name" data-i="' + i + '" value="' + U.esc(l.name) + '">' +
        '<label class="chk"><input type="radio" name="defLang" data-lang-default="' + U.esc(l.code) + '"' + (l.code === def ? ' checked' : '') + '> основной</label>' +
        '<button class="btn small" data-act="editLang" data-code="' + U.esc(l.code) + '"' + (l.code === editLang ? ' disabled' : '') + '>' +
        (l.code === editLang ? 'редактируется' : 'писать на нём') + '</button>' +
        (langs.length > 1 ? '<button class="btn small danger" data-act="delLang" data-i="' + i + '">×</button>' : '') +
        '</div>';
    });
    const presetOpts = M.LANG_PRESETS.filter(function (pr) {
      return !langs.some(function (l) { return l.code === pr.code; });
    }).map(function (pr) { return { id: pr.code, label: pr.name + ' (' + pr.code + ')' }; });

    html += UI.collapsibleSection('Языки игры',
      '<div class="lang-table">' + langRows + '</div>' +
      '<div class="row" style="margin-top:8px">' +
      '<div class="field" style="max-width:240px"><label>Добавить язык</label><select data-new-lang>' + UI.options(presetOpts, '') + '<option value="__custom">другой код…</option></select></div>' +
      '<div class="field" style="max-width:120px"><label>&nbsp;</label><button class="btn" data-act="addLang">+ язык</button></div>' +
      '<div class="field" style="flex:1 1 260px"><label class="chk" style="margin-top:18px"><input type="checkbox" data-mf="menu.showLangSwitch"' +
      (project.menu.showLangSwitch !== false ? ' checked' : '') + '> переключатель языка в меню игрока</label></div></div>' +
      langSummaryRow(langs) +
      '<div class="hint">Основной язык — тот, который показывается, если перевода нет. Переключатель в редакторе сцены задаёт, на каком языке вы пишете текст и кнопки.</div>');

    /* --- персонаж --- */
    const ch = project.character;
    let gallery = (ch.images || []).map(function (im, i) {
      const a = M.assetById(project, im.asset);
      return '<div class="gallery-item">' +
        UI.imgBox(project, im.asset, { caption: '', emptyCls: 'tiny' }) +
        '<div class="gallery-meta"><span>' + U.esc(a ? a.name : '—') + '</span>' +
        '<button class="btn small" data-act="galOrder" data-i="' + i + '" data-dir="-1" title="Левее">←</button>' +
        '<button class="btn small" data-act="galOrder" data-i="' + i + '" data-dir="1" title="Правее">→</button>' +
        '<button class="btn small danger" data-act="galDel" data-i="' + i + '">×</button></div></div>';
    }).join('');

    html += UI.collapsibleSection('Персонаж',
      '<div class="row">' +
      '<div class="field"><label>Имя</label><input type="text" data-cf="name" value="' + U.esc(ch.name || '') + '"></div>' +
      '<div class="field"><label>Роль / класс</label><input type="text" data-cf="role" value="' + U.esc(ch.role || '') + '"></div>' +
      '</div>' +
      /* три места под изображения: лицо, полный образ, одежда */
      '<div class="img-slots">' + [
        ['portraitAsset', 'Лицо', 'character-portrait', 'face'],
        ['fullAsset', 'Полный образ', 'character-full', 'full'],
        ['clothingAsset', 'Одежда', 'character-clothing', 'clothing']
      ].map(function (sl) {
        return '<div class="img-slot" data-slot="' + sl[0] + '">' +
          '<div class="img-slot-head"><label>' + sl[1] + '</label>' +
          (ch[sl[0]] ? '<button class="btn small danger" data-act="slotClear" data-slot="' + sl[0] + '" title="Убрать изображение">\u00d7</button>' : '') +
          '</div>' +
          UI.imgBox(project, ch[sl[0]], { caption: sl[1], cls: 'slot-img slot-' + sl[3] }) +
          UI.assetField(project, ch[sl[0]], 'image', sl[2], { attrs: ' data-cf-asset="' + sl[0] + '"' }) +
          '</div>';
      }).join('') + '</div>' +
      '<div class="hint">Эти три изображения можно менять в ходе игры действием «Изменить внешность персонажа» — смена одежды, новый образ, другое лицо.</div>' +
      /* --- детали персонажа --- */
      '<div class="det-head"><label>Детали персонажа — окно «Детали» в меню игры</label>' +
      '<label class="chk"><input type="checkbox" data-cf="detailsEnabled"' + (ch.detailsEnabled !== false ? ' checked' : '') + '> показывать кнопку «Детали»</label></div>' +
      (ch.detailsEnabled === false
        ? '<div class="hint" style="margin-top:6px">Детали скрыты: игрок не увидит ни кнопку «Детали», ни сами изображения. Включите переключатель, чтобы вернуть их.</div>'
        : '<div class="det-grid">' + (ch.details || []).map(function (d, di) {
        return '<div class="det-item" data-detail="' + U.esc(d.id) + '">' +
          '<div class="img-slot-head"><label>' + U.esc(d.label) + '</label>' +
          (d.asset ? '<button class="btn small danger" data-act="detClear" data-i="' + di + '" title="Убрать изображение">×</button>' : '') +
          '</div>' +
          UI.imgBox(project, d.asset, { caption: d.label, cls: 'slot-img' }) +
          UI.assetField(project, d.asset, 'image', 'detail-' + d.id, { attrs: ' data-det-asset="' + di + '"' }) +
          '</div>';
      }).join('') + '</div>') +
      (ch.detailsEnabled === false ? '' : '<div class="row" style="margin-top:6px">' +
      '<div class="field" style="max-width:280px"><label>Своя деталь</label>' +
      '<input type="text" data-new-detail placeholder="например, шрам на плече"></div>' +
      '<div class="field" style="max-width:120px"><label>&nbsp;</label><button class="btn" data-act="detAdd">+ деталь</button></div></div>' +
      '<div class="hint">Любую деталь можно заменить по ходу игры действием «Изменить внешность персонажа» → слот «деталь».</div>') +
      '<div class="row"><div class="field grow"><label>Описание персонажа</label>' +
      '<textarea rows="4" id="charDesc" data-cf="description">' + U.esc(ch.description || '') + '</textarea>' +
      UI.richTools('charDesc') + '</div></div>' +
      '<div><label class="hint">Медиа персонажа (портреты, арты, экипировка)</label>' +
      '<div class="gallery">' + (gallery || '<span class="hint">пока пусто</span>') + '</div>' +
      '<button class="btn small" data-act="galAdd" style="margin-top:6px">+ добавить файлы</button></div>',
      { right: '<span class="badge">' + (ch.images || []).length + '</span>' });

    /* --- стартовый экран и ссылки автора --- */
    const st = project.menu.start || {};
    const links = project.menu.links || [];
    html += UI.collapsibleSection('Стартовый экран',
      '<div class="row">' +
      '<label class="chk"><input type="checkbox" data-mf="menu.start.enabled"' + (st.enabled !== false ? ' checked' : '') + '> показывать экран с кнопкой «Начать» перед игрой</label>' +
      '<label class="chk"><input type="checkbox" data-mf="menu.start.showContinue"' + (st.showContinue !== false ? ' checked' : '') + '> «Продолжить»</label>' +
      '<label class="chk"><input type="checkbox" data-mf="menu.start.showSettings"' + (st.showSettings !== false ? ' checked' : '') + '> «Настройки»</label>' +
      '<label class="chk"><input type="checkbox" data-mf="menu.start.showCredits"' + (st.showCredits !== false ? ' checked' : '') + '> подпись автора</label>' +
      '</div>' +
      '<div class="hint">Подзаголовок и подпись автора задаются в разделе «Основное» — там же их перевод на другие языки.</div>' +
      '<div style="margin-top:12px"><label class="hint">Кнопки-ссылки на стартовом экране</label>' +
      (links.length ? links.map(function (l, li) {
        return '<div class="cond-row" data-link="' + li + '">' +
          '<input type="text" data-lf="label" value="' + U.esc(l.label || '') + '" placeholder="надпись на кнопке" style="min-width:150px">' +
          '<input type="text" data-lf="url" value="' + U.esc(l.url || '') + '" placeholder="https://..." style="flex:1 1 240px;min-width:200px">' +
          '<button class="del" data-act="linkDel" data-i="' + li + '" title="Удалить">×</button></div>';
      }).join('') : '<div class="hint">ссылок нет</div>') +
      '<div style="margin-top:6px"><button class="btn small" data-act="linkPatreon">+ Patreon автора</button> ' +
      '<button class="btn small" data-act="linkAdd">+ ссылка</button></div>' +
      '<div class="hint">Ссылки открываются в новой вкладке браузера. Адрес должен начинаться с http:// или https://.</div></div>');

    /* --- титры: «Над игрой работали» — постоянный, неснимаемый раздел --- */
    const team = project.menu.team || [];
    let teamHtml = '<div class="hint" style="margin-bottom:8px">Рамка показывается на стартовом экране игры под всеми кнопками: заголовок «Над игрой работали:» и список тех, кто работал над игрой. ' +
      'Никнейм не переводится, «чем занимался» переводится на другие языки через модель. ' +
      'Заголовок рамки — подпись «creditsTitle» в разделе «Подписи кнопок и надписей».</div>';
    if (!team.length) teamHtml += '<div class="hint">Пока никого нет — нажмите «+ добавить».</div>';
    team.forEach(function (e, i) {
      teamHtml += '<div class="card" data-team="' + i + '">' +
        '<div class="row" style="align-items:flex-end">' +
        '<div class="field" style="flex:1 1 160px"><label>Никнейм</label>' +
        '<input type="text" data-team-field="nick" data-i="' + i + '" value="' + U.esc(e.nick || '') + '" placeholder="Никнейм"></div>' +
        '<div class="field" style="flex:2 1 240px"><label>Ссылка на мастерскую (не обязательно)</label>' +
        '<input type="text" data-team-field="url" data-i="' + i + '" value="' + U.esc(e.url || '') + '" placeholder="https://..."></div>' +
        '<button class="del" data-act="teamDel" data-i="' + i + '" title="Удалить">×</button>' +
        '</div>' +
        '<div class="field"><label>Чем занимался · перевод по языкам</label><div class="loc-rows">' + langs.map(function (l) {
          return '<div class="loc-row"><span class="loc-code">' + U.esc(l.code) + '</span>' +
            '<input type="text" data-team-role="' + i + '" data-lang="' + U.esc(l.code) + '"' +
            ' value="' + U.esc(M.localizedExact(e, 'role', l.code)) + '" placeholder="например: сценарий, иллюстрации, музыка"></div>';
        }).join('') + '</div></div>' +
        '</div>';
    });
    teamHtml += '<div class="row" style="align-items:center;margin-top:6px">' +
      '<button class="btn small" data-act="teamAdd">+ добавить</button>' +
      trBtn('trMenuTeam', 'перевести «чем занимался» на другие языки') +
      '</div>';
    html += UI.collapsibleSection('Титры', teamHtml,
      { attrs: ' data-anchor="team"', right: '<span class="badge gold">постоянный раздел</span> <span class="badge">' + team.length + '</span>' });

    /* --- панели меню --- */
    const panels = project.menu.panels || {};
    html += UI.collapsibleSection('Состав меню игры',
      '<div class="row">' +
      '<label class="chk"><input type="checkbox" data-pf="character"' + (panels.character !== false ? ' checked' : '') + '> Персонаж</label>' +
      '<label class="chk"><input type="checkbox" data-pf="journal"' + (panels.journal !== false ? ' checked' : '') + '> Журнал</label>' +
      '<label class="chk"><input type="checkbox" data-pf="attributes"' + (panels.attributes !== false ? ' checked' : '') + '> Атрибуты</label>' +
      '</div>' +
      '<div class="row">' +
      '<label class="chk"><input type="checkbox" data-mf="ui.showStats"' + (project.ui.showStats !== false ? ' checked' : '') + '> характеристики в боковой панели</label>' +
      '<label class="chk"><input type="checkbox" data-mf="ui.showInventory"' + (project.ui.showInventory !== false ? ' checked' : '') + '> инвентарь в боковой панели</label>' +
      '<label class="chk"><input type="checkbox" data-mf="ui.showPortrait"' + (project.ui.showPortrait !== false ? ' checked' : '') + '> портрет в боковой панели</label>' +
      '</div>' +
      '<div class="row">' +
      '<label class="chk"><input type="checkbox" data-mf="menu.journalIncludeChoices"' + (project.menu.journalIncludeChoices !== false ? ' checked' : '') + '> в журнале показывать сделанный выбор</label>' +
      '</div>' +
      '<div class="hint">«Атрибуты» собирает навыки, достижения и изменения — элементы инвентаря с соответствующей категорией (вкладка «Предметы»).</div>');

    /* --- переход между сценами --- */
    const trId = M.transitionId(project);
    const trNow = M.TRANSITIONS.find(function (x) { return x.id === trId; }) || M.TRANSITIONS[0];
    html += UI.collapsibleSection('Переход между сценами',
      '<div class="row">' +
      '<div class="field" style="max-width:320px"><label>Как меняется сцена</label>' +
      '<select data-mf="menu.transition">' + M.TRANSITIONS.map(function (t) {
        return '<option value="' + t.id + '"' + (t.id === trId ? ' selected' : '') + '>' + t.label + '</option>';
      }).join('') + '</select></div>' +
      '<div class="field" style="max-width:220px"><label>&nbsp;</label>' +
      '<button class="btn" data-act="demoTransition">показать переход</button></div>' +
      '</div>' +
      '<div class="hint">' + U.esc(trNow.hint) + '. Переход срабатывает только когда меняется сама сцена: ' +
      'переход в ту же сцену, старт и перезапуск идут без анимации.</div>');

    /* --- подписи кнопок и надписей: перевод интерфейса игры --- */
    html += UI.collapsibleSection('Подписи кнопок и надписей',
      '<div class="hint" style="margin-bottom:8px">Здесь переводятся все подписи меню игры: стартовый экран, кнопки в шапке, окна персонажа, журнала, сохранений. ' +
      'Пустое поле — русский вариант по умолчанию. Сцены и кнопки сцен переводятся на вкладке «Сцена».</div>' +
      '<div class="row" style="align-items:center;margin-top:8px">' + trBtn('trMenuLabels', 'перевести подписи на другие языки') + '</div>' +
      UI.collapsibleSection('Все подписи — ' + M.LABEL_KEYS.length + ' шт.',
        '<div class="label-table">' + M.LABEL_KEYS.map(labelRow).join('') + '</div>',
        { collapsed: true, right: '<span class="hint">раскрыть список</span>' }));

    const folderName = SG.folder.label(project);
    html += UI.collapsibleSection('Каталог проекта',
      '<div class="row" style="align-items:center">' +
      '<div class="field grow"><label>Где хранится проект</label>' +
      '<input type="text" readonly value="' + U.esc(folderName || 'каталог не выбран') + '">' +
      '<div class="hint">' + (project.folder.savedAt
        ? 'сохранено ' + U.fmtDate(project.folder.savedAt) + ' · файлов ' + (project.folder.files || 0)
        : 'в каталог ещё не сохраняли') + '</div></div>' +
      '<div class="field" style="max-width:280px"><label>&nbsp;</label>' +
      '<button class="btn primary" data-act="folder">Настроить каталог…</button></div>' +
      '</div>' +
      '<div class="hint">Каталог хранит <b>project.json</b>, папки <b>media/</b> (все изображения и видео), <b>pages/</b> (страницы игры) и <b>game/</b> (сборка). ' +
      'Пути относительные — папку можно скопировать на другой компьютер целиком, проект не пострадает.</div>',
      { right: '<span class="badge' + (folderName ? ' green' : '') + '">' + (folderName ? U.esc(folderName) : 'нет') + '</span>' });

    html += UI.collapsibleSection('Куда дальше',
      '<div class="row">' +
      '<button class="btn" data-act="goto" data-tab="ui">Оформление интерфейса</button>' +
      '<button class="btn" data-act="goto" data-tab="items">Категории и предметы</button>' +
      '<button class="btn" data-act="goto" data-tab="media">Каталоги медиа</button>' +
      '<button class="btn" data-act="goto" data-tab="check">Проверка переводов</button>' +
      '</div>', { collapsed: true });

    /* --- постоянные события: срабатывают сами, без привязки к сцене --- */
    let perHtml = '';
    (project.persistent || []).forEach(function (g, gi) {
      perHtml += '<div class="card" data-per="' + U.esc(g.id) + '">' +
        '<div class="card-head"><span class="idx">#' + (gi + 1) + '</span>' +
        '<input type="text" class="grow" data-per-note="' + gi + '" value="' + U.esc(g.note || '') +
        '" placeholder="зачем это событие (видно только вам)">' +
        '<button class="btn small danger" data-act="delPersistent" data-i="' + gi + '">удалить</button></div>' +
        '<div data-per-actions="' + gi + '"></div></div>';
    });
    html += UI.collapsibleSection('Постоянные события',
      '<div class="hint" style="margin-bottom:8px">Действия отсюда срабатывают сами: после каждого шага игрока и при каждом переходе. ' +
      'Например «−1 к параметру Голод» — и не нужно ставить это действие в каждую сцену.</div>' +
      (perHtml || '<div class="hint">Постоянных событий нет.</div>') +
      '<div style="margin-top:6px"><button class="btn" data-act="addPersistent">+ постоянное событие</button></div>',
      { collapsed: !(project.persistent || []).length });

    /* --- триггеры: следят за условием и сами выбрасывают в сцену --- */
    let trgHtml = '';
    (project.triggers || []).forEach(function (t, ti) {
      trgHtml += '<div class="card" data-trg="' + U.esc(t.id) + '">' +
        '<div class="card-head"><span class="idx">#' + (ti + 1) + '</span>' +
        '<input type="text" class="grow" data-trg-name="' + ti + '" value="' + U.esc(t.name || '') + '" placeholder="название триггера">' +
        '<button class="btn small danger" data-act="delTrigger" data-i="' + ti + '">удалить</button></div>' +
        '<div class="row">' +
        '<div class="field grow"><label>Условие срабатывания</label><div data-trg-cond="' + ti + '"></div></div>' +
        '<div class="field" style="max-width:250px"><label>Сцена при срабатывании</label><select data-trg-scene="' + ti + '">' +
        UI.sceneOpts(project, t.sceneId) + '</select></div>' +
        '<label class="chk"><input type="checkbox" data-trg-once="' + ti + '"' + (t.once !== false ? ' checked' : '') + '> только один раз</label>' +
        '</div>' +
        '<div class="hint">Проверяется после каждого действия и перехода. Сработал — игрок попадает в указанную сцену, ' +
        'даже если шёл в другую.</div></div>';
    });
    html += UI.collapsibleSection('Триггеры',
      '<div class="hint" style="margin-bottom:8px">Пример: «Здоровье &lt; 1» → сцена «Вы проиграли». Условие проверяется само, ' +
      'ставить его в каждую карту не нужно.</div>' +
      (trgHtml || '<div class="hint">Триггеров нет.</div>') +
      '<div style="margin-top:6px"><button class="btn" data-act="addTrigger">+ триггер</button></div>',
      { collapsed: !(project.triggers || []).length });

    /* --- предупреждение при запуске: вопрос с «Да/Нет» --- */
    const warn = project.menu.warning || { enabled: false, texts: {}, yes: {}, no: {} };
    function warnLoc(field, label, placeholder) {
      return '<div class="field grow"><label>' + label + '</label><div class="loc-rows">' + langs.map(function (l) {
        const v = (warn[field] || {})[l.code] || '';
        return '<div class="loc-row"><span class="loc-code">' + U.esc(l.code) + '</span>' +
          '<input type="text" data-warn="' + U.esc(field) + '" data-lang="' + U.esc(l.code) + '" value="' + U.esc(v) + '" ' +
          'placeholder="' + U.esc(placeholder || '') + '"></div>';
      }).join('') + '</div></div>';
    }
    html += UI.collapsibleSection('Предупреждение при запуске',
      '<label class="chk"><input type="checkbox" data-warn-enabled="1"' + (warn.enabled ? ' checked' : '') + '> ' +
      'спрашивать подтверждение перед началом игры</label>' +
      '<div class="row" style="margin-top:8px">' + warnLoc('texts', 'Текст предупреждения',
        'игра только для лиц со стабильной психикой. Вы готовы продолжить?') + '</div>' +
      '<div class="row">' + warnLoc('yes', 'Надпись на кнопке «Да»', 'Да') + warnLoc('no', 'Надпись на кнопке «Нет»', 'Нет') + '</div>' +
      '<div class="hint">«Нет» закрывает игру и завершает процесс плеера. «Да» ведёт на первый экран с описанием и кнопкой «Начать».</div>',
      { collapsed: !warn.enabled });

    /* --- тема: выбирает автор, игрок только если разрешено --- */
    html += UI.collapsibleSection('Тема оформления',
      '<div class="row">' +
      '<div class="field" style="max-width:200px"><label>Тема игры</label><select data-mf="ui.theme">' +
      '<option value="dark"' + ((project.ui.theme || 'dark') !== 'light' ? ' selected' : '') + '>тёмная</option>' +
      '<option value="light"' + ((project.ui.theme || 'dark') === 'light' ? ' selected' : '') + '>светлая</option>' +
      '</select></div>' +
      '<div class="field grow"><label class="chk" style="margin-top:18px"><input type="checkbox" data-mf="ui.themeEditable"' +
      (project.ui.themeEditable ? ' checked' : '') + '> разрешить игроку переключать тему</label></div>' +
      '</div>' +
      '<div class="hint">Решение принимает конструктор. Если переключение запрещено, плеер всегда показывает выбранную здесь тему ' +
      'и не показывает переключатель в настройках.</div>', { collapsed: true });

    /* --- инвентарь: предельный объём и вес --- */
    const inv = project.ui.inventory || { maxVolume: 0, maxWeightG: 0 };
    html += UI.collapsibleSection('Инвентарь: предельный объём и вес',
      '<div class="row">' +
      '<div class="field" style="max-width:220px"><label>Предельный объём</label>' +
      '<input type="number" min="0" step="1" data-inv="maxVolume" value="' + U.num(inv.maxVolume) + '"></div>' +
      '<div class="field" style="max-width:220px"><label>Предельный вес, граммы</label>' +
      '<input type="number" min="0" step="1" data-inv="maxWeightG" value="' + U.num(inv.maxWeightG) + '"></div>' +
      '</div>' +
      '<div class="hint">0 — без ограничения. У каждого предмета есть объём (1…10) и вес в граммах — задаются в разделе «Предметы». ' +
      'Если сумма превысит предел, предмет не выдаётся и игрок видит сообщение: избавьтесь от ненужного и возьмите новый.</div>',
      { collapsed: true });

    pane.innerHTML = html;
    host.innerHTML = '';
    host.appendChild(pane);
    UI.bindRichTools(pane);

    /* постоянные события и триггеры редактируются теми же редакторами, что и сцены */
    pane.querySelectorAll('[data-per-actions]').forEach(function (h) {
      const gi = Number(h.getAttribute('data-per-actions'));
      const g = (project.persistent || [])[gi];
      if (!g) return;
      UI.actionList(h, g.actions, {
        project: project,
        onChange: function () { SG.store.touch('persistent'); }
      });
    });
    pane.querySelectorAll('[data-trg-cond]').forEach(function (h) {
      const ti = Number(h.getAttribute('data-trg-cond'));
      const t = (project.triggers || [])[ti];
      if (!t) return;
      if (!t.cond || typeof t.cond !== 'object') t.cond = SG.cond.empty();
      UI.condEditor(h, t.cond, {
        project: project,
        onChange: function (c) {
          /* редактор меняет объект условия на месте; если он вернул новый — сохраняем его */
          t.cond = (c && typeof c === 'object') ? c : t.cond;
          SG.store.touch('trigger');
        }
      });
    });

    /* --- обработчики --- */
    function setPath(obj, path, value) {
      const parts = path.split('.');
      let o = obj;
      for (let i = 0; i < parts.length - 1; i++) {
        if (o[parts[i]] == null) o[parts[i]] = {};
        o = o[parts[i]];
      }
      o[parts[parts.length - 1]] = value;
    }

    /* постоянные события, триггеры, предупреждение, инвентарь */
    pane.addEventListener('change', function (e) {
      const perNote = e.target.getAttribute('data-per-note');
      if (perNote != null) {
        const gi = Number(perNote);
        SG.store.edit(function () { project.persistent[gi].note = e.target.value; }, 'persistent-note');
        return;
      }
      const trgName = e.target.getAttribute('data-trg-name');
      if (trgName != null) {
        const ti = Number(trgName);
        SG.store.edit(function () { project.triggers[ti].name = e.target.value || 'Триггер'; }, 'trigger-name');
        actions.rerender();
        return;
      }
      const trgScene = e.target.getAttribute('data-trg-scene');
      if (trgScene != null) {
        const ti = Number(trgScene);
        SG.store.edit(function () { project.triggers[ti].sceneId = e.target.value || null; }, 'trigger-scene');
        return;
      }
      const trgOnce = e.target.getAttribute('data-trg-once');
      if (trgOnce != null) {
        const ti = Number(trgOnce);
        SG.store.edit(function () { project.triggers[ti].once = !!e.target.checked; }, 'trigger-once');
        return;
      }
      if (e.target.getAttribute('data-warn-enabled')) {
        SG.store.edit(function () { project.menu.warning.enabled = !!e.target.checked; }, 'warn-enabled');
        actions.rerender();
        return;
      }
      const warnField = e.target.getAttribute('data-warn');
      if (warnField) {
        const code = e.target.getAttribute('data-lang');
        SG.store.edit(function () {
          project.menu.warning[warnField] = project.menu.warning[warnField] || {};
          project.menu.warning[warnField][code] = e.target.value;
        }, 'warn-text');
        return;
      }
      const invField = e.target.getAttribute('data-inv');
      if (invField) {
        const v = Math.max(0, Math.round(U.num(e.target.value)));
        SG.store.edit(function () { project.ui.inventory[invField] = v; }, 'inventory-limit');
        return;
      }
    });

    pane.addEventListener('change', function (e) {
      const t = e.target;
      const mf = t.getAttribute('data-mf');
      const cf = t.getAttribute('data-cf');
      const cfa = t.getAttribute('data-cf-asset');
      const pf = t.getAttribute('data-pf');

      if (mf) {
        let v = t.type === 'checkbox' ? t.checked : t.value;
        setPath(project, mf, v);
        SG.store.touch('menu:' + mf);
        if (mf === 'meta.title') { if (SG.app) { SG.app.syncTitle(); SG.app.renderSidebar(); } }
        if (mf === 'start') { SG.app.renderSidebar(); }
        if (mf === 'meta.title' || mf === 'start' || mf === 'menu.transition') actions.rerender();
        return;
      }
      const mfl = t.getAttribute('data-mfl');
      if (mfl) {
        M.setLocalized(project.menu, mfl, t.getAttribute('data-lang'), t.value);
        SG.store.touch('menu:' + mfl);
        if (mfl === 'subtitle' || mfl === 'credits') previewIfOpen();
        return;
      }
      const mlb = t.getAttribute('data-mlb');
      if (mlb) {
        const code = t.getAttribute('data-lang');
        if (!project.menu.labels[mlb]) project.menu.labels[mlb] = {};
        M.setLocalized(project.menu.labels, mlb, code, t.value);
        SG.store.touch('menu:label:' + mlb);
        previewIfOpen();
        return;
      }
      const mfa = t.getAttribute('data-mf-asset');
      if (mfa) {
        setPath(project, mfa, t.value || null);
        SG.store.touch('menu:' + mfa);
        actions.rerender();
        return;
      }
      if (cf) {
        /* у чекбоксов значение нужно брать из checked, иначе «снято» записывается как 'on' */
        const v = t.type === 'checkbox' ? t.checked : t.value;
        project.character[cf] = v;
        SG.store.touch('character');
        if (cf === 'detailsEnabled') actions.rerender();
        return;
      }
      if (cfa) {
        project.character[cfa] = t.value;
        SG.store.touch('character');
        actions.rerender();
        return;
      }
      const da = t.getAttribute('data-det-asset');
      if (da != null) {
        const di = Number(da);
        project.character.details[di].asset = t.value || null;
        SG.store.touch('character:detail');
        actions.rerender();
        return;
      }
      const lf = t.getAttribute('data-lf');
      if (lf) {
        const row = t.closest('[data-link]');
        const li = Number(row.getAttribute('data-link'));
        project.menu.links[li][lf] = t.value;
        SG.store.touch('menu:links');
        return;
      }
      const tmf = t.getAttribute('data-team-field');
      if (tmf) {
        const ti = Number(t.getAttribute('data-i'));
        if (project.menu.team && project.menu.team[ti]) {
          project.menu.team[ti][tmf] = t.value;
          SG.store.touch('team:' + tmf);
          previewIfOpen();
        }
        return;
      }
      const tmr = t.getAttribute('data-team-role');
      if (tmr != null) {
        const ti = Number(tmr);
        if (project.menu.team && project.menu.team[ti]) {
          M.setLocalized(project.menu.team[ti], 'role', t.getAttribute('data-lang'), t.value);
          SG.store.touch('team:role');
          previewIfOpen();
        }
        return;
      }
      if (pf) {
        project.menu.panels[pf] = t.checked;
        SG.store.touch('menu:panels');
        return;
      }
      if (t.hasAttribute('data-lang-default')) {
        const code = t.getAttribute('data-lang-default');
        SG.store.edit(function (p) { p.defaultLang = code; }, 'default-lang');
        actions.rerender();
        if (SG.app) SG.app.renderSidebar();
        return;
      }
      if (t.hasAttribute('data-lang-field')) {
        const i = Number(t.getAttribute('data-i'));
        SG.store.edit(function (p) { p.languages[i].name = t.value || p.languages[i].code; }, 'lang-name');
        if (SG.app) SG.app.renderSidebar();
        return;
      }
    });

    pane.addEventListener('click', function (e) {
      const pa = e.target.getAttribute('data-act');
      if (pa === 'addPersistent') {
        SG.store.edit(function () { project.persistent.push(M.newPersistent()); }, 'persistent-add');
        actions.rerender();
        return;
      }
      if (pa === 'delPersistent') {
        const i = Number(e.target.getAttribute('data-i'));
        SG.store.edit(function () { project.persistent.splice(i, 1); }, 'persistent-del');
        actions.rerender();
        return;
      }
      if (pa === 'addTrigger') {
        SG.store.edit(function () { project.triggers.push(M.newTrigger()); }, 'trigger-add');
        actions.rerender();
        return;
      }
      if (pa === 'delTrigger') {
        const i = Number(e.target.getAttribute('data-i'));
        SG.store.edit(function () { project.triggers.splice(i, 1); }, 'trigger-del');
        actions.rerender();
        return;
      }
      if (e.target.getAttribute('data-act') === 'demoTransition') {
        UI.transitionDemo(M.transitionId(project));
        return;
      }
      const up = e.target.getAttribute('data-upload');
      if (up && up.indexOf('detail-') === 0) {
        e.preventDefault();
        const di = Number(up.slice(7));
        UI.uploadMedia(project, 'image').then(function (list) {
          if (!list.length) return;
          SG.store.edit(function () { project.character.details[di].asset = list[0].id; }, 'detail-asset');
          actions.rerender();
        });
        return;
      }
      if (up === 'meta-desc') {
        e.preventDefault();
        UI.uploadMedia(project, 'image').then(function (list) {
          if (!list.length) return;
          SG.store.edit(function () { project.meta.descriptionAsset = list[0].id; }, 'meta-desc-asset');
          actions.rerender();
        });
        return;
      }
      const slotKey = { 'character-portrait': 'portraitAsset', 'character-full': 'fullAsset', 'character-clothing': 'clothingAsset' }[up];
      if (slotKey) {
        e.preventDefault();
        UI.uploadMedia(project, 'image').then(function (list) {
          if (!list.length) return;
          SG.store.edit(function () { project.character[slotKey] = list[0].id; }, 'char-' + slotKey);
          actions.rerender();
        });
        return;
      }
      const act = e.target.getAttribute('data-act');
      if (!act) {
        if (e.target.closest('[data-sec-toggle]') && !e.target.closest('button, input, select, textarea')) {
          e.target.closest('[data-sec-toggle]').parentElement.classList.toggle('collapsed');
        }
        return;
      }
      if (act === 'trMenuFields' || act === 'trMenuLabels' || act === 'trMenuTeam') {
        if (!SG.ai.hasKey()) {
          UI.alert('Перевод через модель недоступен: не задан ключ API. Вкладка «ИИ» → «Подключение».');
          return;
        }
        const btn = e.target;
        const targets = SG.translate.targets(project).filter(function (t) {
          if (act === 'trMenuFields') return t.kind === 'menu';
          if (act === 'trMenuTeam') return t.kind === 'team';
          return t.kind === 'label';
        });
        btn.setAttribute('disabled', 'disabled');
        const old = btn.textContent;
        btn.textContent = 'перевожу…';
        SG.translate.run(project, { targets: targets }).then(function (r) {
          if (!r.translated) UI.alert('Переводить нечего: все тексты этого блока уже переведены.');
          actions.rerender();
        }).catch(function (err) {
          btn.removeAttribute('disabled');
          btn.textContent = old;
          UI.alert('Перевод не удался: ' + err.message);
        });
        return;
      }
      if (act === 'addLang') {
        const sel = pane.querySelector('[data-new-lang]');
        let code = sel.value;
        if (!code) { SG.ui.toast('Выберите язык', 'err'); return; }
        if (code === '__custom') {
          UI.prompt('Новый язык', 'Код языка (например, nl)', '').then(function (v) {
            if (!v) return;
            addLang(String(v).toLowerCase().trim());
          });
          return;
        }
        addLang(code);
      } else if (act === 'delLang') {
        const i = Number(e.target.getAttribute('data-i'));
        const l = project.languages[i];
        UI.confirm('Удалить язык «' + l.name + '»? Тексты на нём останутся в файле, но станут недоступны для редактирования.', 'Удалить')
          .then(function (ok) {
            if (!ok) return;
            SG.store.edit(function (p) {
              p.languages.splice(i, 1);
              if (!p.languages.length) return;
              if (p.defaultLang === l.code) p.defaultLang = p.languages[0].code;
            }, 'lang-del');
            if (SG.store.view.editLang === l.code) SG.store.setEditLang(null);
            actions.rerender();
            if (SG.app) SG.app.renderSidebar();
          });
      } else if (act === 'trAllMenu') {
        if (!SG.ai.hasKey()) {
          UI.alert('Перевод через модель недоступен: не задан ключ API. Вкладка «ИИ» → «Подключение».');
          return;
        }
        const tbtn = e.target;
        tbtn.setAttribute('disabled', 'disabled');
        tbtn.textContent = 'перевожу…';
        SG.translate.run(project).then(function (res) {
          UI.toast(res.translated
            ? 'Переведено строк: ' + res.translated + ' (' + res.langs.join(', ') + ')'
            : 'Переводить нечего', res.translated ? 'ok' : 'info');
          actions.rerender();
        }).catch(function (err) {
          tbtn.removeAttribute('disabled');
          tbtn.textContent = 'перевести на другие языки';
          UI.alert('Перевод не удался: ' + err.message);
        });
      } else if (act === 'editLang') {
        SG.store.setEditLang(e.target.getAttribute('data-code'));
        actions.rerender();
      } else if (act === 'galAdd') {
        UI.uploadMedia(project, 'image').then(function (list) {
          if (!list.length) return;
          SG.store.edit(function () {
            list.forEach(function (a) { project.character.images.push({ asset: a.id }); });
          }, 'char-gallery');
          actions.rerender();
        });
      } else if (act === 'galDel') {
        const i = Number(e.target.getAttribute('data-i'));
        SG.store.edit(function () { project.character.images.splice(i, 1); }, 'char-gallery-del');
        actions.rerender();
      } else if (act === 'detClear') {
        const di = Number(e.target.getAttribute('data-i'));
        SG.store.edit(function () { project.character.details[di].asset = null; }, 'detail-clear');
        actions.rerender();
      } else if (act === 'detAdd') {
        const inp = pane.querySelector('[data-new-detail]');
        const label = (inp && inp.value || '').trim();
        if (!label) { SG.ui.toast('Введите название детали', 'err'); return; }
        SG.store.edit(function () {
          project.character.details.push({ id: U.uid('det'), label: label, asset: null });
        }, 'detail-add');
        actions.rerender();
      } else if (act === 'linkAdd' || act === 'linkPatreon') {
        SG.store.edit(function () {
          project.menu.links = project.menu.links || [];
          project.menu.links.push({
            id: U.uid('link'),
            label: act === 'linkPatreon' ? 'Patreon автора' : 'Ссылка',
            url: act === 'linkPatreon' ? 'https://www.patreon.com/' : '',
            kind: act === 'linkPatreon' ? 'patreon' : 'link'
          });
        }, 'link-add');
        actions.rerender();
      } else if (act === 'linkDel') {
        const li = Number(e.target.getAttribute('data-i'));
        SG.store.edit(function () { project.menu.links.splice(li, 1); }, 'link-del');
        actions.rerender();
      } else if (act === 'teamAdd') {
        SG.store.edit(function () {
          project.menu.team = project.menu.team || [];
          project.menu.team.push({ id: U.uid('team'), nick: '', url: '', role: {} });
        }, 'team-add');
        actions.rerender();
      } else if (act === 'teamDel') {
        const ti = Number(e.target.getAttribute('data-i'));
        SG.store.edit(function () { project.menu.team.splice(ti, 1); }, 'team-del');
        actions.rerender();
      } else if (act === 'slotClear') {
        const key = e.target.getAttribute('data-slot');
        SG.store.edit(function () { project.character[key] = null; }, 'char-' + key + '-clear');
        actions.rerender();
      } else if (act === 'galOrder') {
        const i = Number(e.target.getAttribute('data-i'));
        const dir = Number(e.target.getAttribute('data-dir'));
        const j = i + dir;
        if (j < 0 || j >= project.character.images.length) return;
        SG.store.edit(function () {
          const t = project.character.images[i];
          project.character.images[i] = project.character.images[j];
          project.character.images[j] = t;
        }, 'char-gallery-order');
        actions.rerender();
      } else if (act === 'folder') {
        SG.views.folder.open(project, actions);
      } else if (act === 'gotoTeam') {
        if (SG.app && SG.app.focusAnchor) SG.app.focusAnchor('[data-anchor="team"]');
      } else if (act === 'goto') {
        actions.openTab(e.target.getAttribute('data-tab'));
      } else if (act === 'preview') {
        const rt = SG.createRuntime(project);
        const api = UI.modal({
          title: 'Предпросмотр меню — окно можно растянуть за правый нижний угол',
          body: '<div class="preview-stage" id="__menuPrev"></div>',
          footer: false, className: 'modal-preview', resizable: true
        });
        /* предпросмотр с настоящим стартовым экраном: «Начать» запускает игру */
        SG.PlayerUI.create({ root: api.body.querySelector('#__menuPrev'), project: project, rt: rt, mode: 'play' });
      }
    });

    function addLang(code) {
      if (!code) return;
      if (project.languages.some(function (l) { return l.code === code; })) {
        SG.ui.toast('Такой язык уже есть', 'err');
        return;
      }
      const preset = M.LANG_PRESETS.find(function (pr) { return pr.code === code; });
      SG.store.edit(function (p) {
        p.languages.push({ code: code, name: preset ? preset.name : code.toUpperCase() });
      }, 'lang-add');
      SG.store.setEditLang(code);
      actions.rerender();
      if (SG.app) SG.app.renderSidebar();
      SG.ui.toast('Язык добавлен: ' + (preset ? preset.name : code), 'ok');
    }
  };

  SG.views = SG.views || {};
  SG.views.menu = V;
})();

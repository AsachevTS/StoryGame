/* StoryGame Builder — проверка сценария */
(function () {
  const SG = window.SG, M = SG.model, U = SG.util;
  const V = {};

  /* Что делать автору: короткая подсказка под каждой ошибкой */
  V.FIX = {
    'missing-asset': 'Откройте блок, указанный в тексте, и выберите существующий файл.',
    'missing-portrait': 'Откройте «Интерфейс» → «Портрет игрока» и выберите существующий файл: пустая рамка не мешает экспорту.',
    'missing-scene': 'Выберите существующую сцену или создайте нужную.',
    'missing-scene-cond': 'Условие ссылается на удалённую сцену — выберите другую или уберите условие.',
    'deleted-param': 'Параметр удалён: выберите существующий или создайте заново.',
    'bad-formula': 'Проверьте формулу: числа, + − × ÷, скобки, [Имя] — существующий числовой параметр или элемент.',
    'deleted-item': 'Предмет удалён: выберите существующий или создайте заново.',
    'deleted-asset': 'Файл удалён из медиатеки: выберите другой или загрузите файл заново.',
    'unused-asset': 'Файл нигде не используется — его можно удалить из медиатеки.',
    'no-incoming': 'Добавьте переход в эту сцену или удалите её.',
    'dead-end': 'Добавьте кнопку с переходом или отметьте сцену завершающей.',
    'missing-group': 'Группа действий удалена: выберите существующую группу.',
    'empty-group': 'В группе нет действий — добавьте их на вкладке «Действия».',
    'no-target': 'Выберите сцену назначения в поле «Сцена назначения».',
    'no-item-name': 'Заполните название в блоке «Предметы и атрибуты».',
    'missing-item-name': 'Допишите перевод названия на вкладке «Предметы».',
    'missing-param-translation': 'Допишите перевод названия на вкладке «Параметры».',
    'empty-sound': 'Выберите файл или удалите действие.',
    'empty-image': 'Выберите картинку или удалите действие.',
    'bad-item-icon': 'Загрузите PNG с прозрачным фоном.',
    'missing-team-translation': 'Откройте «Меню игры» → «Титры» и допишите перевод или нажмите «перевести „чем занимался“ на другие языки».'
  };

  V.run = function (project) {
    const errors = [], warnings = [];
    const scenes = project.scenes || [];
    const sceneIds = {}, paramIds = {}, itemIds = {}, assetIds = {}, groupIds = {};
    const usedAssets = {};
    const defLang = M.defaultLang(project);
    const langs = M.langCodes(project);

    /* Куда вести автора из строки проверки и что там сделать.
       go: {tab, sceneId, buttonId, anchor} — anchor это CSS-селектор поля, которое надо править. */
    function push(list, code, msg, ref) {
      const r = ref || {};
      const go = r.go || (r.sceneId ? { tab: 'scene', sceneId: r.sceneId, buttonId: r.buttonId || null } : null);
      list.push({
        code: code, msg: msg, sceneId: r.sceneId || null, buttonId: r.buttonId || null,
        go: go, fix: r.fix || V.FIX[code] || ''
      });
    }

    scenes.forEach(function (s) {
      if (!s.id) push(errors, 'scene-no-id', 'Сцена без идентификатора: «' + s.title + '»', { sceneId: s.id });
      if (s.id && sceneIds[s.id]) push(errors, 'dup-scene', 'Дублирующийся идентификатор сцены: ' + s.id, { sceneId: s.id });
      sceneIds[s.id] = true;
    });
    (project.params || []).forEach(function (p) {
      if (paramIds[p.id]) push(errors, 'dup-param', 'Дублирующийся идентификатор параметра: ' + p.id);
      paramIds[p.id] = true;
    });
    (project.items || []).forEach(function (i) {
      if (itemIds[i.id]) push(errors, 'dup-item', 'Дублирующийся идентификатор предмета: ' + i.id);
      itemIds[i.id] = true;
    });
    (project.assets || []).forEach(function (a) {
      if (assetIds[a.id]) push(errors, 'dup-asset', 'Дублирующийся идентификатор ресурса: ' + a.id);
      assetIds[a.id] = true;
    });
    (project.mediaGroups || []).forEach(function (g) { groupIds[g.id] = true; });
    const actionGroups = project.actionGroups || [];
    const actionGroupIds = {};
    actionGroups.forEach(function (g) { actionGroupIds[g.id] = true; });

    if (!project.start) push(errors, 'no-start', 'Не выбрана начальная сцена');
    else if (!sceneIds[project.start]) push(errors, 'bad-start', 'Начальная сцена не существует: ' + project.start);

    if (!langs.length) push(errors, 'no-lang', 'Не задан ни один язык игры');
    if (project.defaultLang && langs.indexOf(project.defaultLang) < 0) {
      push(warnings, 'bad-default-lang', 'Основной язык отсутствует в списке языков: ' + project.defaultLang);
    }

    /* Ресурс удалён из медиатеки: пишем, ЧТО именно сломано и КАКОЙ файл пропал,
       чтобы автору не приходилось искать это наугад. */
    /* opts.warn — проблема не ломает игру (например, пустая рамка портрета), поэтому это
       предупреждение, а не блокирующая ошибка. opts.msg заменяет общий текст своим. */
    function checkAsset(id, where, ref, opts) {
      if (!id) return;
      if (assetIds[id]) return;
      const o = opts || {};
      const msg = o.msg || ('Ресурс не найден: ' + where + ' ссылается на удалённый файл (' + id + '). ' +
        'Выберите другой файл в этом поле или верните файл в медиатеку.');
      push(o.warn ? warnings : errors, o.code || 'missing-asset', msg, ref);
    }
    function checkGroup(id, ref) {
      if (id && !groupIds[id]) push(warnings, 'bad-group', 'Ресурс ссылается на удалённый каталог', ref);
    }
    /* Портрет игрока — оформление, а не сюжет: игра без него работает, в рамке остаётся
       пусто. Поэтому это предупреждение, и в тексте сказано, что именно произойдёт. */
    if (project.ui) checkAsset(project.ui.portraitAsset, 'портрет игрока',
      { go: { tab: 'ui', anchor: '[data-uf="ui.portraitAsset"]' } },
      { warn: true, code: 'missing-portrait',
        msg: 'Портрет игрока ссылается на удалённый файл (' + project.ui.portraitAsset + '). ' +
          'Игра запустится, но рамка портрета останется пустой. ' +
          'Откройте «Интерфейс» → «Портрет игрока» и выберите существующий файл или верните файл в медиатеку.' });
    if (project.character) {
      checkAsset(project.character.portraitAsset, 'лицо персонажа', { go: { tab: 'menu', anchor: '[data-cf-asset="portraitAsset"]' } });
      checkAsset(project.character.fullAsset, 'полный образ персонажа', { go: { tab: 'menu', anchor: '[data-cf-asset="fullAsset"]' } });
      checkAsset(project.character.clothingAsset, 'одежда персонажа', { go: { tab: 'menu', anchor: '[data-cf-asset="clothingAsset"]' } });
      ['portraitAsset', 'fullAsset', 'clothingAsset'].forEach(function (k) {
        if (project.character[k]) usedAssets[project.character[k]] = true;
      });
      (project.character.images || []).forEach(function (im) {
        checkAsset(im.asset, 'галерея персонажа', { go: { tab: 'menu', anchor: '[data-cf-asset="portraitAsset"]' } });
        if (im.asset) usedAssets[im.asset] = true;
      });
      (project.character.details || []).forEach(function (d) {
        checkAsset(d.asset, 'деталь «' + (d.label || d.id) + '»', { go: { tab: 'menu', anchor: '[data-detail="' + d.id + '"]' } });
        if (d.asset) usedAssets[d.asset] = true;
      });
    }
    if (project.ui && project.ui.portraitAsset) usedAssets[project.ui.portraitAsset] = true;
    (project.items || []).forEach(function (i) {
      if (i.icon) usedAssets[i.icon] = true;
      const u = i.use || {};
      if (u.image) usedAssets[u.image] = true;
      (u.actions || []).forEach(function (a) {
        if (a && a.asset && (a.t === 'image' || a.t === 'sound' || a.t === 'look')) usedAssets[a.asset] = true;
      });
    });
    (project.assets || []).forEach(function (a) {
      checkGroup(a.group, { go: { tab: 'media', anchor: '[data-asset="' + a.id + '"]' } });
    });

    function checkCond(cond, ref, where) {
      if (!cond || !cond.items) return;
      cond.items.forEach(function (it) {
        if (it.op) return checkCond(it, ref, where);
        if (it.t === 'param' && !paramIds[it.id]) push(errors, 'deleted-param', 'Условие ссылается на удалённый параметр (' + where + ')', ref);
        if (it.t === 'item' && !itemIds[it.id]) push(errors, 'deleted-item', 'Условие ссылается на удалённый предмет (' + where + ')', ref);
        if (it.t === 'visited' && !sceneIds[it.id]) push(errors, 'missing-scene-cond', 'Условие ссылается на несуществующую сцену (' + where + ')', ref);
      });
    }
    function checkActions(list, ref, where) {
      (list || []).forEach(function (a) {
        if (a.t === 'group' && (!a.groupId || !actionGroupIds[a.groupId])) {
          push(errors, 'missing-group', 'Действие «выполнить группу» ссылается на удалённую группу (' + where + ')', ref);
        }
        if (a.t === 'param' && !paramIds[a.id]) push(errors, 'deleted-param', 'Действие изменяет удалённый параметр (' + where + ')', ref);
        const isItemAct = (SG.act && SG.act.isItemKind) ? SG.act.isItemKind(a.t) : ['item', 'skill', 'achievement', 'status'].indexOf(a.t) >= 0;
        if (isItemAct && !itemIds[a.id]) push(errors, 'deleted-item', 'Действие ссылается на удалённый элемент (' + where + ')', ref);
        if (a.t === 'param') {
          const target = M.paramById(project, a.id);
          const checks = [['value', ''], ['elseValue', ' (ветка «иначе»)']];
          checks.forEach(function (pair) {
            const raw = a[pair[0]];
            if (!SG.act.isFormula(raw)) return;
            const err = SG.act.checkFormula(raw, project);
            if (err) push(errors, 'bad-formula', 'Действие с параметром: формула' + pair[1] + ' «' + raw + '» — ' + err + ' (' + where + ')', ref);
            else if (target && target.type !== 'number') push(warnings, 'formula-non-number', 'Действие с параметром «' + M.paramName(project, target) + '»: формула допустима только для числового параметра (' + where + ')', ref);
          });
          if (a.cond && a.cond.items && a.cond.items.length) checkCond(a.cond, ref, 'условие действия с параметром (' + where + ')');
        }
        if (a.t === 'look' && a.asset) usedAssets[a.asset] = true;
        if (a.t === 'look' && a.asset && !assetIds[a.asset]) {
          push(errors, 'deleted-asset', 'Действие меняет внешность на удалённое изображение (' + where + ')', ref);
        }
        if (a.t === 'goto' && (!a.id || !sceneIds[a.id])) push(errors, 'missing-scene', 'Действие перехода ведёт в несуществующую сцену (' + where + ')', ref);
        if (a.t === 'sound') {
          if (!a.asset) push(warnings, 'empty-sound', 'Действие «проиграть звук» без файла (' + where + ')', ref);
          else {
            usedAssets[a.asset] = true;
            if (!assetIds[a.asset]) push(errors, 'deleted-asset', 'Действие проигрывает удалённый звук (' + where + ')', ref);
            else {
              const as = M.assetById(project, a.asset);
              if (as && as.kind !== 'audio') {
                push(warnings, 'sound-not-audio', 'Действие «проиграть звук» ссылается на файл другого типа: «' + (as.name || as.id) + '» (' + where + ')', ref);
              }
            }
          }
        }
        if (a.t === 'image') {
          if (!a.asset) push(warnings, 'empty-image', 'Действие «показать картинку» без файла (' + where + ')', ref);
          else {
            usedAssets[a.asset] = true;
            if (!assetIds[a.asset]) push(errors, 'deleted-asset', 'Действие показывает удалённое изображение (' + where + ')', ref);
            else {
              const as = M.assetById(project, a.asset);
              if (as && as.kind !== 'image') {
                push(warnings, 'image-not-image', 'Действие «показать картинку» ссылается на файл другого типа: «' + (as.name || as.id) + '» (' + where + ')', ref);
              }
            }
          }
        }
        if (a.t === 'desc') {
          if (a.op !== 'clear') {
            const texts = a.texts || {};
            const anyText = Object.keys(texts).some(function (c) { return String(texts[c] == null ? '' : texts[c]).trim(); });
            if (!anyText) push(warnings, 'empty-desc', 'Действие меняет описание персонажа, но текста нет (' + where + ')', ref);
            else if (langs.length > 1) {
              const miss = langs.filter(function (c) { return c !== defLang && !String(texts[c] == null ? '' : texts[c]).trim(); });
              if (miss.length) {
                push(warnings, 'missing-desc-translation', 'Изменение описания без перевода на «' + M.langName(project, miss[0]) + '» (' + where + ')', ref);
              }
            }
          }
        }
        if (a.t === 'msg') {
          const texts = a.texts || {};
          const anyText = Object.keys(texts).some(function (c) { return String(texts[c] == null ? '' : texts[c]).trim(); });
          if (!anyText) push(warnings, 'empty-message', 'Пустое сообщение — игрок ничего не увидит (' + where + ')', ref);
          else if (langs.length > 1) {
            const miss = langs.filter(function (c) { return c !== defLang && !String(texts[c] == null ? '' : texts[c]).trim(); });
            if (miss.length) {
              push(warnings, 'missing-message-translation', 'Сообщение без перевода на «' + M.langName(project, miss[0]) + '»' +
                (miss.length > 1 ? ' и другие языки' : '') + ' (' + where + ')', ref);
            }
          }
        }
        if (a.t === 'text') {
          const texts = a.texts || {};
          const anyText = Object.keys(texts).some(function (c) { return String(texts[c] == null ? '' : texts[c]).trim(); });
          if (!anyText) push(warnings, 'empty-text', 'Пустой большой текст — игрок ничего не увидит (' + where + ')', ref);
          else if (langs.length > 1) {
            const miss = langs.filter(function (c) { return c !== defLang && !String(texts[c] == null ? '' : texts[c]).trim(); });
            if (miss.length) {
              push(warnings, 'missing-text-translation', 'Большой текст без перевода на «' + M.langName(project, miss[0]) + '»' +
                (miss.length > 1 ? ' и другие языки' : '') + ' (' + where + ')', ref);
            }
          }
        }
      });
    }

    const incoming = {}, titles = {};
    scenes.forEach(function (s) { incoming[s.id] = 0; });

    scenes.forEach(function (s) {
      const ref = { sceneId: s.id };
      const label = '«' + s.title + '»';
      if (s.title && titles[s.title]) push(warnings, 'dup-title', 'Дублирующееся название сцены: ' + label, ref);
      titles[s.title] = true;
      if (s.chapter && !(project.chapters || []).some(function (c) { return c.id === s.chapter; })) {
        push(warnings, 'bad-chapter', 'Сцена ' + label + ' ссылается на несуществующую главу', ref);
      }

      /* переводы */
      const filled = M.filledLangs(s, 'texts');
      void filled;
      const hasMedia = (s.media && s.media.bg && s.media.bg.asset) || ((s.media && s.media.videos) || []).length;
      if (!M.localized(s, 'texts', project, defLang).trim() && !hasMedia) {
        push(warnings, 'empty-scene', 'Сцена ' + label + ' пустая (нет текста на основном языке и медиа)', ref);
      }
      if (!filled.length && !hasMedia) push(warnings, 'no-text', 'У сцены ' + label + ' нет текста ни на одном языке', ref);
      langs.forEach(function (code) {
        if (filled.indexOf(code) < 0) {
          push(warnings, 'missing-translation', 'Нет текста на языке «' + M.langName(project, code) + '» в сцене ' + label, ref);
        }
      });

      if (s.media && s.media.bg && s.media.bg.asset) {
        checkAsset(s.media.bg.asset, 'фон сцены ' + label, ref);
        usedAssets[s.media.bg.asset] = true;
      }
      if (s.media && s.media.audio && s.media.audio.asset) {
        checkAsset(s.media.audio.asset, '\u0444\u043e\u043d\u043e\u0432\u044b\u0439 \u0437\u0432\u0443\u043a \u0441\u0446\u0435\u043d\u044b ' + label, ref);
        usedAssets[s.media.audio.asset] = true;
        const aa = M.assetById(project, s.media.audio.asset);
        if (aa && aa.kind !== 'audio') {
          push(warnings, 'scene-audio-not-audio', '\u0424\u043e\u043d \u0441\u0446\u0435\u043d\u044b ' + label + ' \u0441\u0441\u044b\u043b\u0430\u0435\u0442\u0441\u044f \u043d\u0430 \u0444\u0430\u0439\u043b \u0434\u0440\u0443\u0433\u043e\u0433\u043e \u0442\u0438\u043f\u0430: \u00ab' + (aa.name || aa.id) + '\u00bb', ref);
        }
      }
      ((s.media && s.media.images) || []).forEach(function (im) {
        checkAsset(im.asset, 'иллюстрация в ' + label, ref);
        usedAssets[im.asset] = true;
      });
      ((s.media && s.media.videos) || []).forEach(function (v) {
        checkAsset(v.asset, 'видео в ' + label, ref);
        usedAssets[v.asset] = true;
        if (v.fallback) { checkAsset(v.fallback, 'резервное изображение в ' + label, ref); usedAssets[v.fallback] = true; }
        if (v.onEnd === 'goto') {
          if (!v.target || !sceneIds[v.target]) push(errors, 'missing-scene', 'Видео в ' + label + ' после завершения ведёт в несуществующую сцену', ref);
          else if (v.target !== s.id) incoming[v.target] = (incoming[v.target] || 0) + 1;
        }
      });

      checkCond(s.entry && s.entry.conditions, ref, 'условия входа в ' + label);
      checkActions(s.entry && s.entry.actions, ref, 'действия при входе в ' + label);

      const btnIds = {};
      let exits = 0;
      (s.buttons || []).forEach(function (b) {
        const bref = { sceneId: s.id, buttonId: b.id };
        const btext = M.buttonText(project, b, defLang);
        const blabel = 'кнопка «' + (btext || b.id) + '» в ' + label;
        if (btnIds[b.id]) push(errors, 'dup-button', 'Дублирующийся идентификатор кнопки: ' + blabel, bref);
        btnIds[b.id] = true;
        if (!btext) push(warnings, 'empty-button', 'Пустой текст кнопки (основной язык): ' + blabel, bref);
        M.langCodes(project).forEach(function (code) {
          if (!M.localizedExact(b, 'texts', code).trim()) {
            push(warnings, 'missing-button-translation', 'Кнопка без текста на языке «' + M.langName(project, code) + '»: ' + blabel, bref);
          }
        });
        if (b.color && !/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(b.color)) {
          push(warnings, 'bad-color', 'Некорректный цвет кнопки: ' + blabel, bref);
        }
        checkCond(b.conditions, bref, 'условия ' + blabel);
        checkActions(b.actions, bref, 'действия ' + blabel);
        if (b.action === 'goto') {
          if (!b.target) push(warnings, 'no-target', 'Кнопка без сцены назначения: ' + blabel, bref);
          else if (!sceneIds[b.target]) push(errors, 'missing-scene', 'Переход в несуществующую сцену: ' + blabel, bref);
          else {
            exits++;
            if (b.target !== s.id) incoming[b.target] = (incoming[b.target] || 0) + 1;
          }
        }
        (b.actions || []).forEach(function (a) {
          if (a.t === 'goto' && a.id && sceneIds[a.id]) {
            exits++;
            if (a.id !== s.id) incoming[a.id] = (incoming[a.id] || 0) + 1;
          }
        });
        if (b.action === 'end') exits++;
      });

      if (exits === 0 && !s.isEnd) push(warnings, 'dead-end', 'Сцена ' + label + ' без выходов и не отмечена как завершение', ref);
      if (s.isEnd && (s.buttons || []).length) push(warnings, 'end-with-buttons', 'Сцена ' + label + ' отмечена завершающей, но содержит кнопки', ref);
    });

    scenes.forEach(function (s) {
      if (s.id === project.start) return;
      if (!incoming[s.id]) push(warnings, 'no-incoming', 'Сцена «' + s.title + '» недостижима: нет входящих переходов', { sceneId: s.id });
    });

    /* ресурсы из действий внутри групп действий: сами группы проверяются ниже, но предупреждение
       «нигде не используется» считается здесь — иначе файл, показанный из группы, ложно считался бы лишним */
    (project.actionGroups || []).forEach(function (g) {
      (g.actions || []).forEach(function (a) {
        if (a && a.asset && (a.t === 'image' || a.t === 'sound' || a.t === 'look')) usedAssets[a.asset] = true;
      });
    });

    (project.assets || []).forEach(function (a) {
      if (!usedAssets[a.id]) push(warnings, 'unused-asset', 'Ресурс не используется: ' + (a.name || a.id),
        { go: { tab: 'media', anchor: '[data-asset="' + a.id + '"]' } });
    });

    (project.items || []).forEach(function (i) {
      const nm = M.itemName(project, i, defLang) || i.id;
      const what = '«' + nm + '» (' + M.categoryLabel(i.category).toLowerCase() + ')';
      const anyName = M.filledLangs(i, 'names');
      const anyDesc = M.filledLangs(i, 'descriptions');
      const goItem = { go: { tab: 'items', anchor: '[data-item="' + i.id + '"]' } };
      if (!anyName.length) push(warnings, 'no-item-name', 'У элемента ' + what + ' нет названия ни на одном языке', goItem);
      if (i.category !== 'item' && !anyDesc.length) {
        push(warnings, 'no-desc', 'У элемента ' + what + ' нет описания', goItem);
      }
      /* переводы названия и описания: проверяем каждый язык проекта */
      langs.forEach(function (code) {
        if (code === defLang) return;
        const langName = '«' + M.langName(project, code) + '»';
        if (!M.localizedExact(i, 'names', code).trim()) {
          push(warnings, 'missing-item-name', 'Название элемента без перевода на язык ' + langName + ': ' + what, goItem);
        }
        if (anyDesc.length && !M.localizedExact(i, 'descriptions', code).trim()) {
          push(warnings, 'missing-item-desc', 'Описание элемента без перевода на язык ' + langName + ': ' + what, goItem);
        }
      });
    });

    /* переводы меню и подписей интерфейса: проверяем только то, что автор уже заполнял */
    const menu = project.menu || {};
    function filledCodes(node, field) {
      const map = (node && node[field]) || {};
      if (typeof map !== 'object') return [];
      return Object.keys(map).filter(function (code) { return String(map[code] == null ? '' : map[code]).trim(); });
    }
    langs.forEach(function (code) {
      if (code === defLang) return;
      const langName = '«' + M.langName(project, code) + '»';
      [['subtitle', 'Подзаголовок'], ['credits', 'Подпись автора']].forEach(function (pair) {
        if (!filledCodes(menu, pair[0]).length) return;
        if (!String(M.localizedExact(menu, pair[0], code) || '').trim()) {
          push(warnings, 'missing-menu-translation',
            pair[1] + ' в меню без перевода на язык ' + langName + ' — покажется основной язык');
        }
      });
      const labels = menu.labels || {};
      const miss = M.LABEL_KEYS.filter(function (key) {
        if (!filledCodes(labels, key).length) return false;
        return !String(M.localizedExact(labels, key, code) || '').trim();
      });
      if (miss.length) {
        const shown = miss.slice(0, 4).map(function (k) { return '«' + (M.LABEL_DEFAULTS[k] || k) + '»'; }).join(', ');
        push(warnings, 'missing-label-translation',
          'Подписи интерфейса без перевода на язык ' + langName + ': ' + miss.length +
          ' — ' + shown + (miss.length > 4 ? ' и другие' : ''));
      }
      /* титры: «чем занимался» без перевода (никнейм не переводится) */
      const teamMiss = (menu.team || []).filter(function (e) {
        if (!e || !filledCodes(e, 'role').length) return false;
        return !String(M.localizedExact(e, 'role', code) || '').trim();
      });
      if (teamMiss.length) {
        push(warnings, 'missing-team-translation',
          'В титрах «чем занимался» без перевода на язык ' + langName + ': ' + teamMiss.length +
          ' — ' + teamMiss.slice(0, 3).map(function (e) { return '«' + (e.nick || 'без никнейма') + '»'; }).join(', ') +
          (teamMiss.length > 3 ? ' и другие' : ''));
      }
    });

    /* --- новые возможности 1.5.4 --- */
    /* названия параметров без перевода */
    (project.params || []).forEach(function (pm) {
      const label = '«' + M.paramName(project, pm, defLang) + '»';
      if (langs.length > 1) {
        const miss = langs.filter(function (c) { return c !== defLang && !String((pm.names || {})[c] || '').trim(); });
        if (miss.length) push(warnings, 'missing-param-translation',
          'Параметр ' + label + ' без перевода на «' + M.langName(project, miss[0]) + '»',
          { go: { tab: 'params', anchor: '[data-param="' + pm.id + '"]' } });
      }
      if (pm.color && !M.paramColor(pm.color)) push(warnings, 'bad-param-color', 'Неизвестный цвет маркера у параметра ' + label,
        { go: { tab: 'params', anchor: '[data-param="' + pm.id + '"]' } });
    });

    /* постоянные события и триггеры */
    (project.persistent || []).forEach(function (g, i) {
      if (!(g.actions || []).length) push(warnings, 'empty-persistent', 'Постоянное событие #' + (i + 1) + ' без действий', null);
      const hasEnd = (g.actions || []).some(function (a) { return a && a.t === 'end'; });
      if (hasEnd) push(warnings, 'persistent-end', 'Постоянное событие #' + (i + 1) + ' завершает игру — сработает после первого же шага', null);
      checkActions(g.actions, null, 'постоянное событие #' + (i + 1));
    });

    (project.triggers || []).forEach(function (t, i) {
      const label = '«' + (t.name || ('триггер #' + (i + 1))) + '»';
      if (!t.sceneId) push(warnings, 'trigger-no-scene', 'Триггер ' + label + ' без сцены — сработает впустую', null);
      else if (!sceneIds[t.sceneId]) push(errors, 'trigger-bad-scene', 'Триггер ' + label + ' ведёт в несуществующую сцену', null);
      if (!t.cond || !t.cond.items || !t.cond.items.length) {
        push(warnings, 'trigger-no-cond', 'Триггер ' + label + ' без условия — сработает сразу', null);
      } else {
        checkCond(t.cond, null, 'условие триггера ' + label);
      }
    });

    /* группы действий: пустая группа ничего не делает, а группа, вложенная сама в себя,
       зациклила бы игру */
    function groupRefsOf(actions) {
      const out = [];
      (actions || []).forEach(function (a) {
        if (a && a.t === 'group' && a.groupId) out.push(a.groupId);
      });
      return out;
    }
    function reachesGroup(fromId, targetId, seen) {
      const mark = seen || {};
      if (mark[fromId]) return false;
      mark[fromId] = true;
      const g = actionGroups.find(function (x) { return x.id === fromId; });
      if (!g) return false;
      return groupRefsOf(g.actions).some(function (id) {
        return id === targetId || reachesGroup(id, targetId, mark);
      });
    }
    actionGroups.forEach(function (g) {
      const gLabel = 'группа «' + M.actionGroupName(g) + '»';
      const go = { go: { tab: 'groups', anchor: '[data-group="' + g.id + '"]' } };
      if (!(g.actions || []).length) {
        push(warnings, 'empty-group', 'Группа действий ' + gLabel + ' пуста — при вставке ничего не произойдёт', go);
      }
      if (reachesGroup(g.id, g.id, {})) {
        push(errors, 'group-recursion', 'Группа действий ' + gLabel + ' вызывает сама себя — игра зациклится', go);
      }
      checkActions(g.actions, g.id ? { go: { tab: 'groups', anchor: '[data-group="' + g.id + '"]' } } : null, gLabel);
    });

    /* инвентарь: пределы и иконки */
    const invLim = (project.ui && project.ui.inventory) || {};
    (project.items || []).forEach(function (it) {
      const nm = '«' + M.itemName(project, it, defLang) + '»';
      const goIt = { go: { tab: 'items', anchor: '[data-item="' + it.id + '"]' } };
      if (M.itemVolume(it) !== U.num(it.volume)) {
        push(warnings, 'item-volume', 'Объём предмета ' + nm + ' приведён к диапазону 1…10', goIt);
      }
      if (U.num(it.weight) < 0) push(warnings, 'item-weight', 'Отрицательный вес у предмета ' + nm, goIt);
      const issue = M.iconIssue(project, it);
      if (issue) push(warnings, 'bad-item-icon', 'Иконка предмета ' + nm + ': ' + issue + ' — нужен PNG с прозрачным фоном', goIt);
      if (it.category === 'item' && U.num(invLim.maxVolume) > 0 && M.itemVolume(it) > U.num(invLim.maxVolume)) {
        push(warnings, 'item-bigger-than-inventory', 'Предмет ' + nm + ' больше предельного объёма инвентаря — его нельзя будет взять', goIt);
      }
      /* использование предмета из инвентаря в любой момент */
      const useCfg = M.itemUseCfg(it);
      if (useCfg) {
        if (useCfg.mode === 'replace' && (!useCfg.replaceId || useCfg.replaceId === it.id || !M.itemById(project, useCfg.replaceId))) {
          push(warnings, 'item-use-replace', 'Предмет ' + nm + ': включено использование «заменяется на другой предмет», но замена не выбрана — предмет будет расходоваться', goIt);
        }
        if (useCfg.image) {
          usedAssets[useCfg.image] = true;
          if (!assetIds[useCfg.image]) push(errors, 'deleted-asset', 'Картинка действия при использовании ' + nm + ' ссылается на удалённый файл', goIt);
        }
        checkActions(useCfg.actions, goIt, 'использование предмета ' + nm);
      }
    });

    if (M.langCodes(project).length > 1) {
      (project.params || []).forEach(function () { /* уже проверено выше */ });
    }

    return {
      errors: errors, warnings: warnings, ok: errors.length === 0,
      stats: {
        scenes: scenes.length,
        buttons: scenes.reduce(function (n, s) { return n + (s.buttons || []).length; }, 0),
        params: (project.params || []).length,
        items: (project.items || []).length,
        assets: (project.assets || []).length,
        langs: langs.length,
        groups: (project.mediaGroups || []).length,
        actionGroups: actionGroups.length,
        translated: scenes.reduce(function (n, s) { return n + M.filledLangs(s, 'texts').length; }, 0)
      }
    };
  };

  SG.validate = V;
})();

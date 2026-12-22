/* StoryGame Builder — схема проекта */
(function () {
  const SG = window.SG, U = SG.util;
  const M = {};

  M.FORMAT = 'storygame';
  M.FORMAT_VERSION = 2;
  M.APP = 'StoryGame Builder 1.1';

  /* Категории «Предметов и атрибутов». Категории «Изменения» здесь больше нет:
     внешность и прочие изменения персонажа живут во вкладке «Изменения» (project.changes).
     Старые элементы с категорией status остаются читаемыми (LEGACY_ITEM_CATEGORIES), но в UI
     для новых элементов не предлагаются. */
  M.ITEM_CATEGORIES = [
    { id: 'item', label: 'Предметы', plural: 'предметы' },
    { id: 'skill', label: 'Навыки', plural: 'навыки' },
    { id: 'achievement', label: 'Достижения', plural: 'достижения' }
  ];
  M.LEGACY_ITEM_CATEGORIES = [
    { id: 'status', label: 'Изменения (устаревшее)', plural: 'устаревшие изменения' }
  ];
  M.allItemCategories = function () { return M.ITEM_CATEGORIES.concat(M.LEGACY_ITEM_CATEGORIES); };

  M.COLORS = [
    { hex: '', label: 'по умолчанию' },
    { hex: '#c8a24a', label: 'золото' },
    { hex: '#6aa96b', label: 'зелёный' },
    { hex: '#6b93c4', label: 'синий' },
    { hex: '#a97bc4', label: 'сиреневый' },
    { hex: '#d4655a', label: 'красный' },
    { hex: '#d08a4a', label: 'оранжевый' },
    { hex: '#8d97a5', label: 'серый' }
  ];

  /* Маркеры параметров: семь цветов плюс белый и чёрный. Набор фиксированный —
     настраивать нечего, поэтому цвет хранится идентификатором, а не значением. */
  M.PARAM_COLORS = [
    { id: 'red', hex: '#d4655a', label: 'красный' },
    { id: 'orange', hex: '#d08a4a', label: 'оранжевый' },
    { id: 'gold', hex: '#c8a24a', label: 'жёлтый' },
    { id: 'green', hex: '#6aa96b', label: 'зелёный' },
    { id: 'blue', hex: '#6b93c4', label: 'синий' },
    { id: 'purple', hex: '#a97bc4', label: 'сиреневый' },
    { id: 'gray', hex: '#8d97a5', label: 'серый' },
    { id: 'white', hex: '#f4f2ef', label: 'белый' },
    { id: 'black', hex: '#1b1e24', label: 'чёрный' }
  ];

  M.paramColor = function (id) {
    if (!id) return null;
    return M.PARAM_COLORS.find(function (c) { return c.id === id; }) || null;
  };
  M.paramColorHex = function (id) {
    const c = M.paramColor(id);
    return c ? c.hex : '';
  };

  /* Любое сохранённое значение -> строка. Названия по языкам, числа, вложенные объекты:
     наружу всегда текст, поэтому в интерфейсе не появляется «[object Object]». */
  M.textOf = function (v, lang, def) {
    if (v == null) return '';
    if (typeof v === 'string') return v === '[object Object]' ? '' : v;
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    if (typeof v !== 'object') return '';
    const keys = Object.keys(v);
    if (!keys.length) return '';
    const order = [lang, def].concat(keys);
    for (let i = 0; i < order.length; i++) {
      const c = order[i];
      if (!c) continue;
      const t = M.textOf(v[c]);
      if (String(t).trim() !== '') return t;
    }
    return '';
  };

  /* Название параметра по языкам. Старое одиночное name остаётся запасным
     вариантом, чтобы проекты прежних версий не потеряли подписи. */
  M.paramName = function (p, param, lang) {
    if (!param) return '';
    const names = (param.names && typeof param.names === 'object') ? param.names : {};
    const order = [lang, M.defaultLang(p)].concat(Object.keys(names));
    for (let i = 0; i < order.length; i++) {
      const c = order[i];
      if (!c) continue;
      const t = M.textOf(names[c]);
      if (String(t).trim() !== '') return t;
    }
    return M.textOf(param.name) || param.id || '';
  };
  /* Направление полосы параметра: «акцент» — как было, «greenRed» — зелёный на минимуме и красный
     на максимуме (голод, усталость, опасность), «redGreen» — наоборот (здоровье, силы, репутация). */
  M.PARAM_BARS = [
    { id: 'accent', label: 'акцент проекта', hint: 'одна полоса цвета акцента' },
    { id: 'greenRed', label: 'зелёный → красный', hint: 'плохо, когда значение большое' },
    { id: 'redGreen', label: 'красный → зелёный', hint: 'плохо, когда значение маленькое' }
  ];
  M.paramBar = function (param) {
    const id = param && param.bar;
    return M.PARAM_BARS.some(function (b) { return b.id === id; }) ? id : 'accent';
  };
  M.paramBarLabel = function (param) {
    const id = M.paramBar(param);
    const found = M.PARAM_BARS.find(function (b) { return b.id === id; });
    return found ? found.label : id;
  };
  /* Цвет заливки полосы для текущего значения. Пустая строка — цвет акцента по CSS. */
  M.barColor = function (param, value, min, max) {
    const dir = M.paramBar(param);
    if (dir === 'accent') return '';
    const lo = min == null ? 0 : U.num(min);
    const hi = max == null ? Math.max(10, lo + 10) : U.num(max);
    let t = hi > lo ? (U.num(value) - lo) / (hi - lo) : 0;
    t = Math.max(0, Math.min(1, t));
    /* 0 — красный, 1 — зелёный; для greenRed инвертируем */
    const good = dir === 'greenRed' ? 1 - t : t;
    const hue = Math.round(good * 118);          /* 0° красный … 118° зелёный */
    return 'hsl(' + hue + ', 62%, 46%)';
  };

  M.setParamName = function (p, param, lang, value) {
    if (!param) return;
    if (!param.names || typeof param.names !== 'object') param.names = {};
    const v = value == null ? '' : String(value);
    if (v.trim()) param.names[lang] = v; else delete param.names[lang];
    if (lang === M.defaultLang(p)) param.name = v;   /* зеркало для старого кода */
  };

  /* Объём и вес предмета: объём 1…10 условных единиц, вес в граммах.
     Инвентарь ограничивается суммой по обоим показателям. */
  M.ITEM_VOLUME_MAX = 10;
  M.itemVolume = function (item) {
    const v = U.num(item && item.volume);
    return Math.max(1, Math.min(M.ITEM_VOLUME_MAX, v || 1));
  };
  M.itemWeight = function (item) {
    const w = U.num(item && item.weight);
    return Math.max(0, Math.round(w));
  };
  /* Выбросить из инвентаря можно только предмет (категория «item»), у которого не снята
     галочка «можно выбросить». Навыки, достижения и изменения не выбрасываются никогда:
     они или есть, или их нет. Старые проекты без поля droppable считаются разрешёнными. */
  M.itemDroppable = function (item) {
    return !!item && item.category === 'item' && item.droppable !== false;
  };

  /* Использование предмета из инвентаря в любой момент. Настройка живёт в item.use:
     enabled — показывать у предмета кнопку «Использовать»;
     mode: consume — расходуется (минус одна штука), keep — остаётся (многоразовое),
           replace — заменяется на предмет replaceId (например, вода → пустая бутылка);
     image — картинка действия (ассет); actions — обычные действия автора (параметры,
     сообщения, звук, картинка) — те же, что у кнопок. */
  M.normItemUse = function (u) {
    if (!u || typeof u !== 'object' || Array.isArray(u)) return null;
    return {
      enabled: u.enabled === true,
      mode: (u.mode === 'keep' || u.mode === 'replace') ? u.mode : 'consume',
      replaceId: u.replaceId || null,
      image: u.image || null,
      actions: M.normActions(Array.isArray(u.actions) ? u.actions : [])
    };
  };
  /* Готовая настройка использования; null — предмет из инвентаря использовать нельзя. */
  M.itemUseCfg = function (item) {
    if (!item || item.category !== 'item') return null;
    const u = M.normItemUse(item.use);
    return (u && u.enabled) ? u : null;
  };
  M.itemUsable = function (item) { return !!M.itemUseCfg(item); };

  /* Иконки инвентаря: только PNG с прозрачным фоном. Проверяем тип файла и
     альфа-канал, который проставляется при загрузке (imaging.js). */
  M.iconIssue = function (project, item) {
    if (!item || !item.icon) return null;
    const a = M.assetById(project, item.icon);
    if (!a || !a.data) return 'файл иконки не найден';
    const mime = String(a.mime || '');
    const isPng = mime === 'image/png' || String(a.data).indexOf('data:image/png') === 0;
    if (!isPng) return 'иконка должна быть PNG';
    if (a.hasAlpha === false) return 'у иконки нет прозрачного фона';
    return null;
  };

  M.LANG_PRESETS = [
    { code: 'ru', name: 'Русский' }, { code: 'en', name: 'English' },
    { code: 'de', name: 'Deutsch' }, { code: 'fr', name: 'Français' },
    { code: 'es', name: 'Español' }, { code: 'it', name: 'Italiano' },
    { code: 'pl', name: 'Polski' }, { code: 'uk', name: 'Українська' },
    { code: 'ja', name: '日本語' }, { code: 'zh', name: '中文' },
    { code: 'tr', name: 'Türkçe' }, { code: 'pt', name: 'Português' }
  ];

  M.defaultUI = function () {
    return {
      theme: 'dark', accent: '#c8a24a', fontFamily: 'serif', fontSize: 17, layout: 'side',
      showTitle: true, showStats: true, showInventory: true, showPortrait: true,
      portraitAsset: null, textAlign: 'left',
      menu: { save: true, load: true, settings: true, restart: true },
      slots: 3, buttonsStyle: 'blocks',
      /* Высота картинки локации (блока медиа сцены) в пикселях; 0 — автоматически, по размеру окна.
         Игрок может переопределить её в настройках игры. */
      mediaHeight: 0,
      /* Тему выбирает автор в конструкторе. Игрок может переключать её, только
         если это разрешено здесь; иначе берётся themeDefault. */
      themeEditable: false, themeDefault: 'dark',
      /* Ограничения инвентаря: 0 — без ограничения */
      inventory: { maxVolume: 0, maxWeightG: 0 }
    };
  };

  M.defaultMenu = function () {
    return {
      subtitle: {},          /* локализовано: { ru: '…', en: '…' } */
      credits: {},           /* локализовано */
      showLangSwitch: true,
      panels: { character: true, journal: true, attributes: true },
      journalIncludeChoices: true,
      /* стартовый экран: заголовок, «Начать», «Продолжить», «Настройки», ссылки */
      start: { enabled: true, showContinue: true, showSettings: true, showCredits: true },
      transition: 'none',    /* переход между разными сценами: none | torch | page | doors */
      /* Предупреждение на входе: вопрос с «Да/Нет». «Нет» закрывает игру. */
      warning: { enabled: false, texts: {}, yes: {}, no: {} },
      links: [],
      /* титры «Над игрой работали»: [{ id, nick, url, role: { ru: '…', en: '…' } }].
         Никнейм не переводится, «чем занимался» (role) переводится по языкам проекта. */
      team: [],
      labels: {}             /* перевод подписей кнопок меню: key -> { ru: '…', en: '…' } */
    };
  };

  /* ---------- подписи интерфейса игры ---------- */
  /* Значения по умолчанию — русские. Автор может перевести любую подпись
     в разделе «Меню» → «Подписи кнопок». */
  M.LABEL_DEFAULTS = {
    start: 'Начать',
    continue: 'Продолжить',
    settings: 'Настройки',
    character: 'Персонаж',
    journal: 'Журнал',
    attributes: 'Атрибуты',
    details: 'Детали',
    save: 'Сохранить',
    load: 'Загрузить',
    restart: 'Заново',
    close: 'Закрыть',
    backToMenu: 'В меню',
    startOver: 'Начать заново',
    creditsTitle: 'Над игрой работали:',
    noActions: 'Нет доступных действий.',
    endTitle: 'Конец',
    endNote: 'Это финальная сцена.',
    statsTitle: 'Характеристики',
    invTitle: 'Инвентарь',
    itemUse: 'Использовать',
    itemDrop: 'Выбросить',
    itemDropAll: 'Выбросить всё',
    charFace: 'Лицо',
    charFull: 'Полный образ',
    charClothing: 'Одежда',
    detailsTitle: 'Детали персонажа',
    detailsEmpty: 'Детали не заданы.',
    journalTitle: 'Журнал',
    attrsTitle: 'Атрибуты',
    settingsTitle: 'Настройки',
    fontSize: 'Размер текста',
    mediaHeight: 'Высота картинки локации',
    mediaHeightAuto: 'подгонять автоматически',
    theme: 'Тема',
    themeDark: 'тёмная',
    themeLight: 'светлая',
    language: 'Язык',
    done: 'Готово',
    ok: 'ОК',
    saveTitle: 'Сохранить игру',
    loadTitle: 'Загрузить игру',
    slotEmpty: 'пусто'
  };
  M.LABEL_KEYS = Object.keys(M.LABEL_DEFAULTS);

  /* ---------- переходы между сценами ---------- */
  M.TRANSITIONS = [
    { id: 'none', label: 'без перехода', hint: 'сцена сменяется сразу' },
    { id: 'torch', label: 'свет фонарика', hint: 'свет плавно гаснет, всё уходит во тьму и снова появляется — уже новая сцена' },
    { id: 'page', label: 'перелистывание страницы', hint: 'старая сцена уезжает влево, как перевёрнутая страница' },
    { id: 'doors', label: 'двери', hint: 'экран сходится и разъезжается, открывая новую сцену' }
  ];
  M.transitionId = function (p) {
    const id = p && p.menu && p.menu.transition;
    return M.TRANSITIONS.some(function (t) { return t.id === id; }) ? id : 'none';
  };
  M.transitionLabel = function (id) {
    const t = M.TRANSITIONS.find(function (x) { return x.id === id; });
    return t ? t.label : id;
  };

  /* ---------- детали персонажа ---------- */
  M.DETAIL_SLOTS = [
    { id: 'face', label: 'Лицо' },
    { id: 'chest', label: 'Грудь' },
    { id: 'belly', label: 'Живот' },
    { id: 'groin', label: 'Пах' },
    { id: 'butt', label: 'Зад' },
    { id: 'arms', label: 'Руки' },
    { id: 'legs', label: 'Ноги' }
  ];

  M.defaultDetails = function () {
    return M.DETAIL_SLOTS.map(function (d) { return { id: d.id, label: d.label, asset: null }; });
  };

  M.defaultCharacter = function () {
    return {
      name: 'Герой', role: '', description: '',
      portraitAsset: null,   /* лицо / аватар */
      fullAsset: null,       /* полный образ */
      clothingAsset: null,   /* одежда */
      detailsEnabled: true,  /* кнопка «Детали» в меню игры */
      details: M.defaultDetails(),  /* лицо, грудь, живот, пах, зад, руки, ноги */
      images: []
    };
  };

  M.newScene = function (title) {
    return {
      id: U.uid('scene'), title: title || 'Новая сцена', chapter: null, tags: [], notes: '',
      texts: {}, pos: { x: 80, y: 80 }, isEnd: false,
      media: { bg: { asset: null, fit: 'cover', opacity: 1 }, audio: { asset: null, volume: 1, loop: true }, images: [], videos: [] },
      entry: { conditions: null, actions: [] }, buttons: [],
      display: { textAlign: 'inherit', hideText: false }
    };
  };

  M.newButton = function (text) {
    return {
      id: U.uid('btn'), texts: text ? { ru: text } : {}, action: 'goto', target: null,
      visibility: 'always', conditions: { op: 'and', items: [] }, actions: [], reason: '',
      color: '', style: 'default', mapSide: 'auto'
    };
  };

  M.newParam = function () {
    return {
      id: U.uid('p'), name: 'Новый параметр', names: {}, type: 'number', initial: 0,
      min: null, max: null, options: [], visible: true, widget: 'bar', color: null,
      bar: 'accent'
    };
  };

  M.newItem = function (category) {
    return {
      id: U.uid('it'), names: {}, descriptions: {}, icon: null,
      category: category == null ? '' : category, stackable: true, initial: 0, max: null, visible: true,
      droppable: true, volume: 1, weight: 0,
      use: M.normItemUse({ enabled: false })
    };
  };

  /* Постоянное событие: действия, которые рантайм выполняет сам после каждого
     шага игрока и при каждом переходе — без привязки к сцене. */
  M.newPersistent = function () {
    return { id: U.uid('per'), note: '', actions: [] };
  };

  /* Триггер: условие, за которым следит рантайм. Сработал — игрок попадает
     в указанную сцену, независимо от того, куда шёл. */
  M.newTrigger = function () {
    return { id: U.uid('trg'), name: 'Новый триггер', cond: { op: 'and', items: [] }, sceneId: null, once: true };
  };

  M.newChapter = function (name) { return { id: U.uid('ch'), name: name || 'Новая глава' }; };
  M.newGroup = function (name) { return { id: U.uid('grp'), name: name || 'Новый каталог' }; };

  /* ---------- изменения персонажа (вкладка «Изменения») ----------
     Правило: при выполненных условиях (cond; пусто — всегда) указанные поля меняются на заданные.
     Чего нет в fields — не меняется вовсе: берётся исходное значение персонажа (или результат
     действий «изменить внешность», если они использовались). Хранятся по порядку: позднее правило
     перекрывает раннее. */
  M.CHANGE_IMAGE_FIELDS = [
    { id: 'portrait', label: 'Лицо' },
    { id: 'avatar', label: 'Аватар' },
    { id: 'full', label: 'Полный образ' },
    { id: 'clothing', label: 'Одежда' }
  ];
  M.CHANGE_TEXT_FIELDS = [
    { id: 'name', label: 'Имя' },
    { id: 'role', label: 'Роль' }
  ];
  M.newChange = function (name) {
    return { id: U.uid('chg'), name: name || 'Новое изменение', enabled: true, cond: { op: 'and', items: [] }, fields: {} };
  };
  M.changeFieldLabel = function (id) {
    const f = M.CHANGE_IMAGE_FIELDS.concat(M.CHANGE_TEXT_FIELDS).find(function (x) { return x.id === id; });
    if (f) return f.label;
    if (id === 'description') return 'Описание';
    if (id === 'details') return 'Детали';
    return id;
  };
  M.changeSpecified = function (field) {
    const f = field && field.fields && typeof field.fields === 'object' ? field.fields : {};
    return Object.keys(f).filter(function (k) {
      if (k === 'details') return !!(f.details && Object.keys(f.details).length);
      if (k === 'description') return !!(f.description && Object.keys(f.description).some(function (c) { return String(f.description[c] == null ? '' : f.description[c]).trim(); }));
      return true;
    });
  };

  /* Группа действий: один раз собранный набор действий, который потом вставляется в любую кнопку,
     постоянное событие или другую группу. В действии хранится ссылка {t:'group', groupId},
     поэтому правка группы сразу меняет поведение во всех местах. */
  M.newActionGroup = function (name) {
    return { id: U.uid('ag'), name: name || 'Новая группа действий', note: '', actions: [] };
  };
  M.actionGroupById = function (p, id) {
    if (!p || !id) return null;
    return (p.actionGroups || []).find(function (g) { return g.id === id; }) || null;
  };
  M.actionGroupName = function (g) { return (g && g.name) || (g && g.id) || '—'; };

  M.newProject = function (title) {
    const p = {
      format: M.FORMAT, formatVersion: M.FORMAT_VERSION, projectVersion: 2, app: M.APP,
      meta: { id: U.uid('game'), title: title || 'Новая игра', description: '', author: '', created: U.nowIso(), modified: U.nowIso(), lastScene: null, descriptionAsset: null },
      start: null,
      languages: [{ code: 'ru', name: 'Русский' }], defaultLang: 'ru',
      chapters: [], params: [], items: [], assets: [], mediaGroups: [],
      persistent: [], triggers: [], actionGroups: [], changes: [],
      menu: M.defaultMenu(), character: M.defaultCharacter(),
      folder: { name: '', autosave: true, savedAt: null, files: 0 },
      ui: M.defaultUI(), scenes: []
    };
    const s = M.newScene('Начальная сцена');
    s.texts = { ru: 'Текст первой сцены.' };
    s.pos = { x: 120, y: 100 };
    p.scenes.push(s);
    p.start = s.id;
    return p;
  };

  /* ---------- языки ---------- */
  M.langList = function (p) {
    const list = (p && Array.isArray(p.languages)) ? p.languages.filter(function (l) { return l && l.code; }) : [];
    return list.length ? list : [{ code: 'ru', name: 'Русский' }];
  };
  M.langCodes = function (p) { return M.langList(p).map(function (l) { return l.code; }); };
  M.langName = function (p, code) {
    const l = M.langList(p).find(function (x) { return x.code === code; });
    return l ? l.name : code;
  };
  M.defaultLang = function (p) {
    const codes = M.langCodes(p);
    if (p && p.defaultLang && codes.indexOf(p.defaultLang) >= 0) return p.defaultLang;
    return codes[0];
  };

  /* Текст узла (сцены или кнопки) на нужном языке с откатом на основной и первый непустой. */
  M.localized = function (node, field, p, lang) {
    if (!node) return '';
    const texts = node[field];
    if (texts == null) return '';
    /* поле может прийти строкой из старых файлов — тоже читаем */
    if (typeof texts !== 'object') return M.textOf(texts);
    const order = [lang, M.defaultLang(p)].concat(Object.keys(texts));
    for (let i = 0; i < order.length; i++) {
      const c = order[i];
      if (!c) continue;
      const t = M.textOf(texts[c]);
      if (String(t).trim() !== '') return t;
    }
    return '';
  };
  /* точное значение без отката на другие языки (для проверки переводов) */
  M.localizedExact = function (node, field, code) {
    const texts = (node && node[field]) || {};
    if (typeof texts !== 'object') return '';
    return M.textOf(texts[code]);
  };
  M.sceneText = function (p, scene, lang) { return M.localized(scene, 'texts', p, lang); };
  M.buttonText = function (p, button, lang) { return M.localized(button, 'texts', p, lang); };
  /* название и описание элемента (предмет, навык, достижение, изменение) */
  M.itemName = function (p, item, lang) {
    return M.localized(item, 'names', p, lang) || (item && item.id) || '';
  };
  M.itemDesc = function (p, item, lang) { return M.localized(item, 'descriptions', p, lang); };
  M.setLocalized = function (node, field, lang, value) {
    if (!node[field] || typeof node[field] !== 'object') node[field] = {};
    node[field][lang] = value == null ? '' : String(value);
  };
  M.filledLangs = function (node, field) {
    const out = [];
    const texts = (node && node[field]) || {};
    Object.keys(texts).forEach(function (c) {
      if (texts[c] != null && String(texts[c]).trim() !== '') out.push(c);
    });
    return out;
  };

  /* ---------- поиск ---------- */
  M.assetById = function (p, id) { return (!p || !id) ? null : (p.assets || []).find(function (a) { return a.id === id; }) || null; };
  /* Поиск уже загруженного файла по имени (без учёта регистра и пробелов по краям) и типу.
     Нужен, чтобы повторная загрузка того же файла не плодила дубликаты в медиатеке. */
  M.findAssetByName = function (p, name, kind) {
    const want = String(name == null ? '' : name).trim().toLowerCase();
    if (!want) return null;
    return (p && p.assets || []).find(function (a) {
      return (!kind || a.kind === kind) && String(a.name == null ? '' : a.name).trim().toLowerCase() === want;
    }) || null;
  };
  M.assetExt = function (name) {
    const m = String(name == null ? '' : name).match(/(\.[A-Za-z0-9]{1,8})$/);
    return m ? m[1] : '';
  };
  M.withAssetExt = function (base, oldName) {
    const b = String(base == null ? '' : base).trim() || 'Файл';
    return b + M.assetExt(oldName);
  };
  /* Читаемое имя файла локации: фон — просто название сцены, иллюстрации/видео — с уточнением. */
  M.sceneAssetBase = function (scene, role, index) {
    const title = String((scene && scene.title) || '').trim() || 'Локация';
    if (role === 'bg') return title;
    if (role === 'image') return title + ' — иллюстрация' + (index ? ' ' + index : '');
    if (role === 'video') return title + ' — видео';
    if (role === 'fallback') return title + ' — постер';
    return title;
  };
  /* Где файл используется в сценах: фон, иллюстрация, видео, постер. Возвращает объекты с самой сценой. */
  M.assetSceneUsages = function (p, assetId) {
    const out = [];
    (p && p.scenes || []).forEach(function (sc) {
      const m = sc.media || {};
      if (m.bg && m.bg.asset === assetId) out.push({ scene: sc, role: 'bg', where: 'фон' });
      const ims = m.images || [];
      ims.forEach(function (im, idx) {
        if (im && im.asset === assetId) out.push({ scene: sc, role: 'image', where: 'иллюстрация', index: ims.length > 1 ? idx + 1 : 0 });
      });
      (m.videos || []).forEach(function (v) {
        if (!v) return;
        if (v.asset === assetId) out.push({ scene: sc, role: 'video', where: 'видео' });
        if (v.fallback === assetId) out.push({ scene: sc, role: 'fallback', where: 'постер' });
      });
    });
    return out;
  };
  /* Переименовать файлы по локациям: файл, занятый в сцене, получает её название (фон — без уточнения,
     иллюстрации/видео — с уточнением; для нескольких сцен — с перечислением). Расширение сохраняется.
     Возвращает количество переименованных файлов. */
  M.renameAssetsByLocations = function (p) {
    let renamed = 0;
    const used = {};
    (p.assets || []).forEach(function (a) { used[String(a.name || '').trim().toLowerCase()] = a.id; });
    function uniqueName(base, ext, assetId, oldName) {
      let candidate = base + ext;
      let n = 2;
      while (used[candidate.toLowerCase()] && used[candidate.toLowerCase()] !== assetId) {
        candidate = base + ' (' + n + ')' + ext;
        n++;
      }
      used[candidate.toLowerCase()] = assetId;
      return candidate;
    }
    (p.assets || []).forEach(function (a) {
      const us = M.assetSceneUsages(p, a.id);
      if (!us.length) return;
      const primary = us.find(function (u) { return u.role === 'bg'; }) || us[0];
      const titles = [];
      us.forEach(function (u) {
        const t = String((u.scene && u.scene.title) || '').trim();
        if (t && titles.indexOf(t) < 0) titles.push(t);
      });
      let base;
      if (titles.length <= 1) base = M.sceneAssetBase(primary.scene, primary.role, primary.index || 0);
      else if (primary.role === 'bg') base = titles.join(', ');
      else base = M.sceneAssetBase(primary.scene, primary.role, primary.index || 0) + ' (+' + (titles.length - 1) + ')';
      const ext = M.assetExt(a.name) || (a.kind === 'image' ? '.png' : (a.kind === 'video' ? '.mp4' : (a.kind === 'audio' ? '.mp3' : '')));
      const nn = uniqueName(base, ext, a.id, a.name);
      if (nn !== a.name) { a.name = nn; renamed++; }
    });
    return renamed;
  };
  M.sceneById = function (p, id) { return (!p || !id) ? null : (p.scenes || []).find(function (s) { return s.id === id; }) || null; };
  M.paramById = function (p, id) { return (!p || !id) ? null : (p.params || []).find(function (x) { return x.id === id; }) || null; };
  M.itemById = function (p, id) { return (!p || !id) ? null : (p.items || []).find(function (x) { return x.id === id; }) || null; };
  M.groupById = function (p, id) { return (!p || !id) ? null : (p.mediaGroups || []).find(function (g) { return g.id === id; }) || null; };

  M.categoryLabel = function (id) {
    const c = M.allItemCategories().find(function (x) { return x.id === id; });
    return c ? c.label : 'Предметы';
  };

  /* ---------- нормализация ---------- */
  /* Действия из старых и «чужих» файлов: идентификаторы могут прийти объектами.
     Приводим к строке, иначе в интерфейсе появляется «[object Object]». */
  M.normActions = function (list) {
    if (!Array.isArray(list)) return [];
    return list.map(function (a) {
      if (!a || typeof a !== 'object' || Array.isArray(a)) return null;
      const o = Object.assign({}, a);
      ['id', 'asset', 'detail', 'groupId'].forEach(function (k) {
        const v = o[k];
        if (v != null && typeof v === 'object') {
          o[k] = M.textOf(v) || (v.id != null ? String(v.id) : null);
          if (o[k] === '') o[k] = null;
        }
      });
      if (typeof o.t !== 'string') o.t = o.t ? M.textOf(o.t) : '';
      if (Array.isArray(o.texts)) o.texts = {};
      return o.t ? o : null;
    }).filter(Boolean);
  };

  M.normalize = function (raw) {
    const p = U.clone(raw || {});
    p.format = p.format || M.FORMAT;
    p.formatVersion = p.formatVersion || M.FORMAT_VERSION;
    p.app = p.app || M.APP;
    p.projectVersion = p.projectVersion || 2;
    p.meta = Object.assign({
      id: U.uid('game'), title: 'Без названия', description: '', author: '',
      created: U.nowIso(), modified: U.nowIso(), lastScene: null, descriptionAsset: null
    }, p.meta || {});
    if (p.meta.descriptionAsset == null) p.meta.descriptionAsset = null;
    ['languages', 'chapters', 'params', 'items', 'assets', 'mediaGroups', 'scenes', 'persistent', 'triggers', 'actionGroups'].forEach(function (k) {
      if (!Array.isArray(p[k])) p[k] = [];
    });

    /* языки */
    p.languages = p.languages.filter(function (l) { return l && l.code; }).map(function (l) {
      return { code: String(l.code).toLowerCase(), name: l.name || String(l.code) };
    });
    if (!p.languages.length) p.languages = [{ code: 'ru', name: 'Русский' }];
    p.defaultLang = (p.defaultLang || p.languages[0].code).toLowerCase();
    if (!p.languages.some(function (l) { return l.code === p.defaultLang; })) {
      p.languages.unshift({ code: p.defaultLang, name: p.defaultLang.toUpperCase() });
    }

    p.menu = Object.assign(M.defaultMenu(), p.menu || {});
    p.menu.panels = Object.assign({ character: true, journal: true, attributes: true }, p.menu.panels || {});
    p.menu.start = Object.assign({ enabled: true, showContinue: true, showSettings: true, showCredits: true }, p.menu.start || {});
    p.menu.transition = M.transitionId(p);
    p.menu.warning = Object.assign({ enabled: false, texts: {}, yes: {}, no: {} }, p.menu.warning || {});
    p.menu.warning.enabled = p.menu.warning.enabled === true;
    ['texts', 'yes', 'no'].forEach(function (f) {
      const v = p.menu.warning[f];
      if (!v || typeof v !== 'object' || Array.isArray(v)) p.menu.warning[f] = {};
    });
    /* локализованные строки меню: старое одиночное значение переезжает в основной язык */
    ['subtitle', 'credits'].forEach(function (f) {
      const v = p.menu[f];
      if (typeof v === 'string') {
        const o = {};
        if (v.trim()) o[p.defaultLang] = v;
        p.menu[f] = o;
      } else if (!v || typeof v !== 'object' || Array.isArray(v)) {
        p.menu[f] = {};
      }
    });
    const labelsIn = (p.menu.labels && typeof p.menu.labels === 'object') ? p.menu.labels : {};
    const labelsOut = {};
    Object.keys(labelsIn).forEach(function (k) {
      const v = labelsIn[k];
      if (typeof v === 'string') {
        const o = {};
        if (v.trim()) o[p.defaultLang] = v;
        labelsOut[k] = o;
      } else if (v && typeof v === 'object' && !Array.isArray(v)) {
        labelsOut[k] = v;
      }
    });
    p.menu.labels = labelsOut;
    p.menu.links = (Array.isArray(p.menu.links) ? p.menu.links : []).map(function (l) {
      return { id: l.id || U.uid('link'), label: l.label || '', url: l.url || '', kind: l.kind || 'link' };
    });
    /* титры: никнейм и ссылка — строки, «чем занимался» — по языкам */
    p.menu.team = (Array.isArray(p.menu.team) ? p.menu.team : []).filter(function (e) {
      return e && typeof e === 'object' && !Array.isArray(e);
    }).map(function (e) {
      let role = e.role;
      if (typeof role === 'string') {
        const o = {};
        if (role.trim()) o[p.defaultLang] = role;
        role = o;
      } else if (!role || typeof role !== 'object' || Array.isArray(role)) {
        role = {};
      }
      return {
        id: e.id || U.uid('team'),
        nick: String(e.nick == null ? '' : e.nick).trim(),
        url: String(e.url == null ? '' : e.url).trim(),
        role: role
      };
    });
    p.folder = Object.assign({ name: '', autosave: true, savedAt: null, files: 0 }, p.folder || {});
    if (p.folder.autosave == null) p.folder.autosave = true;
    p.character = Object.assign(M.defaultCharacter(), p.character || {});
    ['portraitAsset', 'fullAsset', 'clothingAsset'].forEach(function (k) {
      if (p.character[k] == null) p.character[k] = null;
    });
    if (!Array.isArray(p.character.images)) p.character.images = [];
    if (p.character.detailsEnabled == null) p.character.detailsEnabled = true;
    /* детали: недостающие слоты добавляем, порядок и подписи пользователя сохраняем */
    const detIn = Array.isArray(p.character.details) ? p.character.details : [];
    const seen = {};
    const det = detIn.filter(function (d) {
      if (!d || !d.id || seen[d.id]) return false;
      seen[d.id] = true;
      return true;
    }).map(function (d) {
      return { id: d.id, label: d.label || d.id, asset: d.asset || null };
    });
    M.DETAIL_SLOTS.forEach(function (d) {
      if (!seen[d.id]) det.push({ id: d.id, label: d.label, asset: null });
    });
    p.character.details = det;
    p.ui = Object.assign(M.defaultUI(), p.ui || {});
    p.ui.menu = Object.assign({ save: true, load: true, settings: true, restart: true }, p.ui.menu || {});
    p.ui.inventory = Object.assign({ maxVolume: 0, maxWeightG: 0 }, p.ui.inventory || {});
    p.ui.inventory.maxVolume = Math.max(0, U.num(p.ui.inventory.maxVolume));
    p.ui.inventory.maxWeightG = Math.max(0, Math.round(U.num(p.ui.inventory.maxWeightG)));
    if (p.ui.themeDefault !== 'light') p.ui.themeDefault = 'dark';
    if (p.ui.theme !== 'light' && p.ui.theme !== 'dark') p.ui.theme = p.ui.themeDefault;
    p.ui.themeEditable = p.ui.themeEditable === true;
    p.ui.mediaHeight = Math.max(0, Math.round(U.num(p.ui.mediaHeight)));

    p.mediaGroups.forEach(function (g) {
      g.id = g.id || U.uid('grp');
      g.name = g.name || 'Каталог';
    });

    p.assets.forEach(function (a) {
      a.id = a.id || U.uid('media');
      a.kind = (a.kind === 'video' || a.kind === 'audio') ? a.kind : 'image';
      if (a.duration != null) a.duration = U.num(a.duration) || 0;
      a.group = a.group || null;
      a.name = a.name || a.id;
      a.path = a.path || null;
    });

    p.params.forEach(function (x) {
      x.id = x.id || U.uid('p');
      x.name = x.name || x.id;
      x.type = x.type || 'number';
      if (!Array.isArray(x.options)) x.options = [];
      if (x.initial === undefined) x.initial = x.type === 'boolean' ? false : (x.type === 'number' ? 0 : '');
      x.visible = x.visible !== false;
      x.widget = x.widget || (x.type === 'number' ? 'bar' : 'value');
      /* названия по языкам: старое одиночное name переезжает в основной язык */
      if (!x.names || typeof x.names !== 'object' || Array.isArray(x.names)) x.names = {};
      Object.keys(x.names).forEach(function (c) {
        if (x.names[c] == null || String(x.names[c]).trim() === '') delete x.names[c];
        else x.names[c] = String(x.names[c]);
      });
      if (!x.names[p.defaultLang]) x.names[p.defaultLang] = x.name;
      x.name = x.names[p.defaultLang] || x.name;
      x.color = M.paramColor(x.color) ? x.color : null;
      x.bar = M.PARAM_BARS.some(function (b) { return b.id === x.bar; }) ? x.bar : 'accent';
    });

    /* Постоянные события: действия, которые рантайм выполняет сам */
    p.persistent = p.persistent.filter(function (g) { return g && typeof g === 'object'; }).map(function (g) {
      return {
        id: g.id || U.uid('per'),
        note: g.note == null ? '' : String(g.note),
        actions: M.normActions(g.actions)
      };
    });

    /* Триггеры: условие + сцена. Без сцены триггер бесполезен, но не удаляем —
       автор мог просто не дозаполнить. */
    p.triggers = p.triggers.filter(function (t) { return t && typeof t === 'object'; }).map(function (t) {
      return {
        id: t.id || U.uid('trg'),
        name: t.name == null ? 'Триггер' : String(t.name),
        cond: t.cond || null,
        sceneId: t.sceneId || null,
        once: t.once !== false
      };
    });

    p.actionGroups = p.actionGroups.filter(function (g) { return g && typeof g === 'object'; }).map(function (g) {
      g.id = g.id || U.uid('ag');
      g.name = M.textOf(g.name) || 'Группа действий';
      g.note = g.note == null ? '' : M.textOf(g.note);
      g.actions = M.normActions(g.actions);
      return g;
    });

    p.changes = (Array.isArray(p.changes) ? p.changes : []).filter(function (c) { return c && typeof c === 'object'; }).map(function (c) {
      c.id = c.id || U.uid('chg');
      c.name = M.textOf(c.name) || 'Изменение';
      c.enabled = c.enabled !== false;
      if (!c.cond || typeof c.cond !== 'object' || Array.isArray(c.cond)) c.cond = { op: 'and', items: [] };
      const src = (c.fields && typeof c.fields === 'object' && !Array.isArray(c.fields)) ? c.fields : {};
      const out = {};
      M.CHANGE_IMAGE_FIELDS.forEach(function (f) {
        if (Object.prototype.hasOwnProperty.call(src, f.id)) {
          out[f.id] = (src[f.id] == null || src[f.id] === '') ? null : String(src[f.id]);
        }
      });
      M.CHANGE_TEXT_FIELDS.forEach(function (f) {
        if (Object.prototype.hasOwnProperty.call(src, f.id)) out[f.id] = src[f.id] == null ? '' : String(src[f.id]);
      });
      if (Object.prototype.hasOwnProperty.call(src, 'description')) {
        const d = src.description;
        const obj = {};
        if (typeof d === 'string') { if (d.trim()) obj[p.defaultLang] = d; }
        else if (d && typeof d === 'object' && !Array.isArray(d)) {
          Object.keys(d).forEach(function (code) {
            const v = M.textOf(d[code]);
            if (v && String(v).trim()) obj[code] = String(v);
          });
        }
        out.description = obj;
      }
      if (src.details && typeof src.details === 'object' && !Array.isArray(src.details)) {
        const det = {};
        Object.keys(src.details).forEach(function (k) {
          if (src.details[k] === undefined) return;
          det[k] = (src.details[k] == null || src.details[k] === '') ? null : String(src.details[k]);
        });
        if (Object.keys(det).length) out.details = det;
      }
      c.fields = out;
      return c;
    });

    p.items.forEach(function (x) {
      x.id = x.id || U.uid('it');
      /* старое одиночное название/описание переезжает в основной язык, как у сцен */
      [['names', 'name'], ['descriptions', 'description']].forEach(function (pair) {
        const field = pair[0], legacy = pair[1];
        const old = x[legacy];
        delete x[legacy];
        if (!x[field] || typeof x[field] !== 'object' || Array.isArray(x[field])) x[field] = {};
        if (typeof old === 'string' && old.trim() !== '' && !x[field][p.defaultLang]) {
          x[field][p.defaultLang] = old;
        }
        Object.keys(x[field]).forEach(function (c) {
          x[field][c] = M.textOf(x[field][c]);
          if (x[field][c] == null) delete x[field][c];
          else x[field][c] = String(x[field][c]);
        });
      });
      if (x.category !== '') x.category = M.allItemCategories().some(function (c) { return c.id === x.category; }) ? x.category : 'item';
      if (x.stackable === undefined) x.stackable = x.category === 'item';
      x.droppable = x.droppable !== false;
      x.initial = U.num(x.initial);
      x.visible = x.visible !== false;
      x.volume = M.itemVolume(x);
      x.weight = M.itemWeight(x);
      if (x.use) x.use = M.normItemUse(x.use) || null;
      if (!x.use) delete x.use;
    });

    const legacyLangs = {};
    p.scenes.forEach(function (s) {
      s.id = s.id || U.uid('scene');
      s.title = s.title || 'Сцена';
      s.tags = Array.isArray(s.tags) ? s.tags : [];
      s.notes = s.notes || '';

      /* миграция текста в карту языков */
      if (!s.texts || typeof s.texts !== 'object') s.texts = {};
      if (typeof s.text === 'string' && s.text.trim() !== '') {
        if (!s.texts[p.defaultLang]) s.texts[p.defaultLang] = s.text;
        legacyLangs[p.defaultLang] = true;
      }
      delete s.text;
      Object.keys(s.texts).forEach(function (c) {
        if (s.texts[c] == null) delete s.texts[c];
        else s.texts[c] = String(s.texts[c]);
      });

      s.isEnd = !!s.isEnd;
      s.pos = Object.assign({ x: 80, y: 80 }, s.pos || {});
      s.display = Object.assign({ textAlign: 'inherit', hideText: false }, s.display || {});
      s.media = Object.assign({ bg: {}, audio: {}, images: [], videos: [] }, s.media || {});
      s.media.bg = Object.assign({ asset: null, fit: 'cover', opacity: 1 }, s.media.bg || {});
      s.media.audio = Object.assign({ asset: null, volume: 1, loop: true }, s.media.audio || {});
      s.media.audio.volume = Math.max(0, Math.min(1, U.num(s.media.audio.volume)));
      if (s.media.audio.asset === '') s.media.audio.asset = null;
      s.media.images = (s.media.images || []).map(function (im) {
        return Object.assign({ asset: null, x: 50, y: 50, w: 40, fit: 'contain' }, im);
      });
      s.media.videos = (s.media.videos || []).map(function (v) {
        return Object.assign({ asset: null, x: 50, y: 50, w: 80, loop: false, muted: true, autoplay: true, onEnd: 'stop', target: null, fallback: null }, v);
      });
      s.entry = Object.assign({ conditions: null, actions: [] }, s.entry || {});
      s.entry.actions = M.normActions(s.entry.actions);

      s.buttons.forEach(function (b) {
        b.id = b.id || U.uid('btn');
        if (!b.texts || typeof b.texts !== 'object') b.texts = {};
        if (typeof b.text === 'string' && b.text.trim() !== '' && !b.texts[p.defaultLang]) {
          b.texts[p.defaultLang] = b.text;
        }
        delete b.text;
        Object.keys(b.texts).forEach(function (c) {
          if (b.texts[c] == null) delete b.texts[c];
          else b.texts[c] = String(b.texts[c]);
        });
        b.action = b.action || 'goto';
        b.visibility = b.visibility || 'always';
        b.conditions = b.conditions || { op: 'and', items: [] };
        b.actions = M.normActions(b.actions);
        b.target = b.target || null;
        b.reason = b.reason || '';
        b.color = typeof b.color === 'string' ? b.color : '';
        b.mapSide = ['auto', 'right', 'left', 'top', 'bottom'].indexOf(b.mapSide) >= 0 ? b.mapSide : 'auto';
      });
    });

    /* Действия «изменить предмет» из старых проектов: если элемент — навык, достижение или
       изменение, действие получает собственный тип. Иначе оно остаётся «предметом». */
    const itemCats = {};
    p.items.forEach(function (x) { itemCats[x.id] = x.category; });
    function migrateActionKinds(list) {
      (list || []).forEach(function (a) {
        if (a && a.t === 'item' && a.id && itemCats[a.id] && itemCats[a.id] !== 'item') a.t = itemCats[a.id];
      });
    }
    p.scenes.forEach(function (s) {
      migrateActionKinds(s.entry.actions);
      s.buttons.forEach(function (b) { migrateActionKinds(b.actions); });
    });
    p.persistent.forEach(function (x) { migrateActionKinds(x.actions); });
    p.actionGroups.forEach(function (g) { migrateActionKinds(g.actions); });

    if (!p.start && p.scenes.length) p.start = p.scenes[0].id;
    if (p.meta.lastScene && !p.scenes.some(function (s) { return s.id === p.meta.lastScene; })) p.meta.lastScene = null;
    return p;
  };

  /* Сборка версии для игрока: только то, что нужно игре.
     Убирает данные карты, позиции сцен, заметки, каталог проекта и служебные поля. */
  M.toRelease = function (project, opts) {
    opts = opts || {};
    const g = M.toGame(project, { authorData: false });
    (g.scenes || []).forEach(function (s) {
      delete s.pos;
      delete s.notes;
      delete s.style;
      (s.buttons || []).forEach(function (b) { delete b.style; delete b.mapSide; });
      (s.media && s.media.images || []).forEach(function (im) { delete im.x; delete im.y; delete im.w; });
    });
    delete g.folder;
    delete g.view;
    delete g.app;
    delete g.mediaGroups;
    delete g.meta.lastScene;
    delete g.meta.modified;
    g.mode = 'player';
    g.runtimeOnly = true;
    if (opts.password) g.protected = true;
    return g;
  };

  M.toGame = function (project, opts) {
    opts = opts || {};
    const g = U.clone(project);
    g.format = M.FORMAT;
    g.formatVersion = M.FORMAT_VERSION;
    g.exportedAt = U.nowIso();
    if (!opts.authorData) {
      (g.scenes || []).forEach(function (s) {
        delete s.notes;
        delete s.pos;
        (s.buttons || []).forEach(function (b) { delete b.style; delete b.mapSide; });
      });
      delete g.app;
      delete g.meta.lastScene;
    }
    return g;
  };

  SG.model = M;
})();

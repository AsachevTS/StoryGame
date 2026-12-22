/* Демонстрационный проект: «Тени над Порто-Веккьо» (два языка, цвета, атрибуты) */
module.exports = function (SG) {
  const M = SG.model, U = SG.util;

  function btn(ru, target, extra, en) {
    const b = {
      id: U.uid('btn'), texts: { ru: ru }, action: 'goto', target: target,
      visibility: 'always', conditions: { op: 'and', items: [] }, actions: [], reason: '',
      color: '', style: 'default'
    };
    if (en) b.texts.en = en;
    return Object.assign(b, extra || {});
  }
  function scene(id, title, ru, en, pos, extra) {
    return Object.assign({
      id: id, title: title, chapter: null, tags: [], notes: '', texts: { ru: ru, en: en || '' },
      pos: pos, isEnd: false,
      media: { bg: { asset: null, fit: 'cover', opacity: 1 }, images: [], videos: [] },
      entry: { conditions: null, actions: [] }, buttons: [],
      display: { textAlign: 'inherit', hideText: false }
    }, extra || {});
  }

  const p = M.newProject('Тени над Порто-Веккьо');
  p.meta.description = 'Демонстрация возможностей конструктора: ветвление, параметры, **разметка** и два языка.';
  p.meta.author = 'StoryGame Builder';
  p.languages = [{ code: 'ru', name: 'Русский' }, { code: 'en', name: 'English' }];
  p.defaultLang = 'ru';
  p.chapters = [{ id: 'ch_port', name: 'Порт' }, { id: 'ch_night', name: 'Ночь' }];
  p.menu.subtitle = { ru: 'Интерактивная история в трёх сценах', en: 'An interactive story in three scenes' };
  p.menu.credits = { ru: 'Инструмент для ваших игровых идей (с) 2026', en: 'A tool for your game ideas (c) 2026' };
  p.menu.team = [
    { id: 'team_author', nick: 'Автор', url: 'https://example.com/workshop', role: { ru: 'сценарий, тексты', en: 'story, writing' } },
    { id: 'team_artist', nick: 'Художник', role: { ru: 'иллюстрации', en: 'illustrations' } }
  ];
  p.menu.labels = {
    start: { en: 'Start' },
    character: { en: 'Character' },
    journal: { en: 'Journal' },
    attributes: { en: 'Attributes' },
    details: { en: 'Details' },
    backToMenu: { en: 'Back to menu' },
    startOver: { en: 'Start over' },
    creditsTitle: { en: 'Made by:' },
    noActions: { en: 'No available actions.' }
  };
  p.menu.panels = { character: true, journal: true, attributes: true };
  /* переход между разными сценами — тот же, что в демо-сборке */
  p.menu.transition = 'torch';

  p.character = {
    name: 'Безымянный', role: 'Искатель',
    description: 'Вы приехали в Порто-Веккьо за старым кораблём.\n\n**Цель:** найти то, что спрятано в трюме.\nНочью причал выглядит *совсем иначе*.',
    portraitAsset: null,
    images: []
  };

  p.params = [
    { id: 'p_hp', name: 'Здоровье', names: { ru: 'Здоровье', en: 'Health' }, type: 'number', initial: 10, min: 0, max: 20, options: [], visible: true, widget: 'bar', bar: 'redGreen' },
    { id: 'p_gold', name: 'Золото', names: { ru: 'Золото', en: 'Gold' }, type: 'number', initial: 5, min: 0, max: 99, options: [], visible: true, widget: 'value' },
    { id: 'p_brave', name: 'Решимость', names: { ru: 'Решимость', en: 'Resolve' }, type: 'boolean', initial: false, options: [], visible: true, widget: 'value' }
  ];
  /* название и описание элемента хранятся по языкам: { ru: '…', en: '…' } */
  function item(id, ru, en, ruDesc, enDesc, category, stackable) {
    return {
      id: id, names: { ru: ru, en: en }, descriptions: { ru: ruDesc || '', en: enDesc || '' },
      icon: null, category: category, stackable: !!stackable, initial: 0, max: null, visible: true
    };
  }
  p.items = [
    item('i_lamp', 'Фонарь', 'Lantern', 'Старый портовый фонарь', 'An old harbour lantern', 'item', false),
    item('i_map', 'Карта', 'Map', 'План трюма', 'A plan of the hold', 'item', false),
    item('i_coin', 'Монета', 'Coin', '', '', 'item', true),
    item('i_stealth', 'Скрытность', 'Stealth', 'Двигаться тихо и незаметно', 'Move quietly and unseen', 'skill', true),
    item('i_achieve', 'Тайник найден', 'Cache found', 'Открыть ящик в дальнем трюме', 'Open the crate in the far hold', 'achievement', false),
    item('i_status', 'Уверенность', 'Confidence', 'Вы готовы идти до конца', 'You are ready to see it through', 'status', false)
  ];

  /* Группа действий: один раз собрали — вставляем ссылкой в кнопку ниже.
     Правка группы меняет поведение сразу во всех местах. */
  p.actionGroups = [
    {
      id: 'ag_gear', name: 'Сборы на ночь', note: 'фонарь, решимость и отметка «готов идти до конца»',
      actions: [
        { t: 'item', id: 'i_lamp', op: 'give', value: 1 },
        { t: 'param', id: 'p_brave', op: 'set', value: true },
        { t: 'item', id: 'i_status', op: 'give', value: 1 }
      ]
    }
  ];

  p.mediaGroups = [
    { id: 'grp_port', name: 'Порт' },
    { id: 'grp_hold', name: 'Трюм' },
    { id: 'grp_common', name: 'Общие' }
  ];

  /* короткий звук (0,3 с, 8 кГц) — собирается кодом, чтобы демо не тянуло бинарник из репозитория */
  function shortChime() {
    const rate = 8000, secs = 0.3, n = Math.floor(rate * secs);
    const bytes = Buffer.alloc(44 + n * 2);
    bytes.write('RIFF', 0); bytes.writeUInt32LE(36 + n * 2, 4); bytes.write('WAVE', 8);
    bytes.write('fmt ', 12); bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20);
    bytes.writeUInt16LE(1, 22); bytes.writeUInt32LE(rate, 24); bytes.writeUInt32LE(rate * 2, 28);
    bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34);
    bytes.write('data', 36); bytes.writeUInt32LE(n * 2, 40);
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      const env = Math.min(1, t * 60) * Math.exp(-4.5 * t);
      const s = Math.sin(2 * Math.PI * 660 * t) * 0.5 + Math.sin(2 * Math.PI * 990 * t) * 0.22;
      const v = Math.max(-32768, Math.min(32767, Math.round(s * env * 32767)));
      bytes.writeInt16LE(v, 44 + i * 2);
    }
    return {
      data: 'data:audio/wav;base64,' + bytes.toString('base64'),
      size: bytes.length, duration: secs
    };
  }
  const chime = shortChime();
  p.assets = [{
    id: 'm_chime', name: 'chime.wav', kind: 'audio', mime: 'audio/wav',
    size: chime.size, data: chime.data, duration: chime.duration,
    group: 'grp_common', addedAt: new Date().toISOString()
  }];

  const sHarbor = scene('s_harbor', 'Порт на рассвете',
    'Порто-Веккьо просыпается. Чайки кричат над водой, торговцы раскладывают товар.\n\nВы пришли сюда за одним: **старый корабль** в гавани хранит то, что вы ищете.',
    'Porto Vecchio is waking up. Gulls cry over the water, merchants lay out their goods.\n\nYou came for one thing: the **old ship** in the harbour holds what you seek.',
    { x: 80, y: 120 }, { chapter: 'ch_port', tags: ['начало', 'порт'], notes: 'Демо: цвета кнопок, два языка, группы медиа.' });
  const sPier = scene('s_pier', 'У причала',
    'У причала пахнет солью и смолой. На свае висит старый фонарь — такие здесь берут в трюм, где темно.',
    'The pier smells of salt and tar. An old lamp hangs on a pile — the kind people take into dark holds.',
    { x: 360, y: 60 }, { chapter: 'ch_port', tags: ['порт'] });
  const sNight = scene('s_pier_night', 'У причала с фонарём',
    'С фонарём причал выглядит иначе: тени отступают, и вы замечаете люк в палубе.',
    'With a lamp the pier looks different: shadows retreat, and you notice a hatch in the deck.',
    { x: 640, y: 60 }, { chapter: 'ch_night', tags: ['порт', 'ночь'] });
  const sMerchant = scene('s_merchant', 'Торговец',
    'Торговец разворачивает карту: «План трюма. Три золотых — и она ваша».\n\nОн смотрит на вас внимательно.',
    'The merchant unrolls a map: "A plan of the hold. Three gold and it is yours."\n\nHe watches you closely.',
    { x: 360, y: 260 }, { chapter: 'ch_port', tags: ['торговля'] });
  const sMerchantOk = scene('s_merchant_ok', 'Карта у вас',
    'Вы отсчитываете три монеты. Торговец кивает и отдаёт карту, свёрнутую в трубку.',
    'You count out three coins. The merchant nods and hands you the rolled-up map.',
    { x: 640, y: 260 }, { chapter: 'ch_port', tags: ['торговля'] });
  const sHold = scene('s_hold', 'Трюм',
    'В трюме холодно. Балки скрипят. Без плана здесь легко заблудиться.',
    'The hold is cold. Beams creak. Without a plan it is easy to get lost here.',
    { x: 900, y: 60 }, { chapter: 'ch_night', tags: ['корабль', 'опасность'] });
  const sTreasure = scene('s_treasure', 'Ящик в дальней части трюма',
    'За полусгнившей переборкой — тяжёлый ящик. Вы нашли его.',
    'Behind a half-rotted bulkhead stands a heavy crate. You found it.',
    { x: 1160, y: 0 }, { chapter: 'ch_night', tags: ['финал'], isEnd: true });
  const sLeave = scene('s_leave', 'Уйти из города',
    'Вы разворачиваетесь и уходите по набережной. Гавань остаётся позади — возможно, навсегда.',
    'You turn and walk away along the embankment. The harbour stays behind — perhaps forever.',
    { x: 80, y: 320 }, { chapter: 'ch_port', tags: ['финал'], isEnd: true });

  sHarbor.buttons = [
    btn('Спуститься к причалу', 's_pier', { color: '#6b93c4' }, 'Go down to the pier'),
    btn('Поговорить с торговцем', 's_merchant', { color: '#c8a24a' }, 'Talk to the merchant'),
    btn('Уйти из города', 's_leave', {
      color: '#8d97a5', actions: [{ t: 'param', id: 'p_brave', op: 'set', value: false }]
    }, 'Leave the town')
  ];
  sPier.buttons = [
    btn('Взять фонарь', 's_pier_night', {
      color: '#6aa96b',
      actions: [
        { t: 'group', groupId: 'ag_gear' },
        { t: 'sound', asset: 'm_chime', volume: 0.45 },
        {
          t: 'msg',
          texts: {
            ru: 'Фонарь в руке — тёплый и тяжёлый.',
            en: 'The lamp is in your hand — warm and heavy.'
          }
        }
      ]
    }, 'Take the lamp'),
    btn('Вернуться', 's_harbor', {}, 'Go back')
  ];
  sNight.buttons = [
    btn('Спуститься в трюм', 's_hold', {
      visibility: 'disabled',
      conditions: { op: 'and', items: [{ t: 'item', id: 'i_lamp', cmp: '>=', value: 1 }] },
      reason: 'Нужен фонарь',
      color: '#a97bc4',
      actions: [{ t: 'param', id: 'p_hp', op: 'sub', value: 1 }]
    }, 'Climb into the hold'),
    btn('Вернуться', 's_harbor', {}, 'Go back')
  ];
  sMerchant.buttons = [
    btn('Купить карту за 3 золотых', 's_merchant_ok', {
      visibility: 'conditional',
      conditions: { op: 'and', items: [{ t: 'param', id: 'p_gold', cmp: '>=', value: 3 }] },
      reason: 'Не хватает золота',
      color: '#c8a24a',
      actions: [{ t: 'param', id: 'p_gold', op: 'sub', value: 3 }, { t: 'item', id: 'i_map', op: 'give', value: 1 }]
    }, 'Buy the map for 3 gold'),
    btn('Отказаться', 's_harbor', { color: '#8d97a5' }, 'Refuse')
  ];
  sMerchantOk.buttons = [btn('Вернуться в порт', 's_harbor', {}, 'Back to the port')];
  sHold.buttons = [
    btn('Найти выход по карте', 's_treasure', {
      visibility: 'conditional',
      conditions: { op: 'and', items: [{ t: 'item', id: 'i_map', cmp: '>=', value: 1 }] },
      reason: 'Без карты вы заблудитесь',
      color: '#6aa96b',
      actions: [
        { t: 'item', id: 'i_coin', op: 'give', value: 2 },
        { t: 'item', id: 'i_achieve', op: 'give', value: 1 },
        { t: 'item', id: 'i_stealth', op: 'give', value: 1 }
      ]
    }, 'Find the way with the map'),
    btn('Наверх, на воздух', 's_harbor', {
      color: '#d4655a', actions: [{ t: 'param', id: 'p_hp', op: 'sub', value: 2 }]
    }, 'Up to the fresh air')
  ];

  p.scenes = [sHarbor, sPier, sNight, sMerchant, sMerchantOk, sHold, sTreasure, sLeave];
  p.start = 's_harbor';
  p.ui.menu = { save: true, load: true, settings: true, restart: true };
  return M.normalize(p);
};

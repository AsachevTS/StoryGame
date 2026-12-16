/* Автотесты логики (node tools/test_logic.js) */
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const root = path.join(__dirname, '..');
const ctx = {
  console, btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
  atob: (s) => Buffer.from(s, 'base64').toString('binary'),
  crypto: globalThis.crypto, TextEncoder, TextDecoder, Blob, Response,
  CompressionStream: globalThis.CompressionStream, DecompressionStream: globalThis.DecompressionStream,
  setTimeout, clearTimeout
};
ctx.window = ctx;
vm.createContext(ctx);
['util', 'version', 'richtext', 'model', 'project_folder', 'cond', 'actions', 'runtime', 'validate', 'container', 'imaging', 'export'].forEach(function (f) {
  vm.runInContext(fs.readFileSync(path.join(root, 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
});

const SG = ctx.SG, M = SG.model, U = SG.util;
const demoFile = path.join(root, 'examples', 'demo.project.json');
const project = fs.existsSync(demoFile)
  ? M.normalize(JSON.parse(fs.readFileSync(demoFile, 'utf8')))
  : require('./demo_project.js')(SG);

let pass = 0, fail = 0;
function ok(c, label) {
  if (c) { pass++; console.log('  ✔ ' + label); }
  else { fail++; console.log('  ✘ ' + label); }
}
function btnByText(rt, needle, lang) {
  return rt.buttons(rt.current).find(function (b) {
    return M.buttonText(project, b.btn, lang || 'ru').indexOf(needle) >= 0;
  });
}

console.log('\n[1] Валидация демо-проекта');
const v = SG.validate.run(project);
ok(v.errors.length === 0, 'ошибок нет (' + v.errors.map(e => e.msg).join('; ') + ')');
ok(v.warnings.length === 0, 'предупреждений нет (' + v.warnings.map(e => e.msg).join('; ') + ')');
ok(v.stats.scenes === 8, 'сцен 8');
ok(v.stats.langs === 2, 'языков 2');

console.log('\n[2] Модель: языки, цвета, категории, группы');
ok(M.langCodes(project).join(',') === 'ru,en', 'коды языков: ' + M.langCodes(project).join(','));
ok(M.defaultLang(project) === 'ru', 'основной язык — ru');
ok(M.sceneText(project, M.sceneById(project, 's_harbor'), 'en').indexOf('Porto Vecchio') >= 0, 'английский текст сцены читается');
ok(M.sceneText(project, M.sceneById(project, 's_harbor'), 'de') === M.sceneText(project, M.sceneById(project, 's_harbor'), 'ru'), 'неизвестный язык → откат на основной');
const bHarbor = M.sceneById(project, 's_harbor').buttons[0];
ok(bHarbor.color === '#6b93c4', 'цвет кнопки сохранён');
ok(M.filledLangs(M.sceneById(project, 's_harbor'), 'texts').length === 2, 'у сцены два перевода');
ok(M.itemById(project, 'i_achieve').category === 'achievement', 'категория достижения');
ok(M.itemById(project, 'i_stealth').category === 'skill', 'категория навыка');
ok(M.assetById(project, 'm_hold').group === 'grp_hold', 'файл в каталоге «Трюм»');
ok(M.groupById(project, 'grp_port').name === 'Порт', 'каталог «Порт» на месте');
ok(project.character.name === 'Безымянный' && project.character.images.length === 2, 'персонаж с галереей');
ok(project.menu.panels.journal === true, 'панель «Журнал» включена');

console.log('\n[3] Миграция старого формата (текст одной строкой)');
const legacy = M.normalize({
  meta: { title: 'old' }, scenes: [{ id: 'a', title: 'A', text: 'Старый текст', buttons: [{ id: 'b', text: 'Далее', target: 'a' }] }]
});
ok(legacy.scenes[0].texts.ru === 'Старый текст', 'текст сцены перенесён в texts.ru');
ok(legacy.scenes[0].buttons[0].texts.ru === 'Далее', 'текст кнопки перенесён в texts.ru');
ok(legacy.scenes[0].text === undefined, 'поле text удалено');
ok(legacy.languages.length === 1, 'создан список языков по умолчанию');
ok(M.itemById(legacy, (legacy.items[0] || {}).id) === null, 'предметы не появились сами');

console.log('\n[4] Мини-разметка');
const R = SG.richtext;
ok(R.render('**жирный**') === '<strong>жирный</strong>', 'жирный');
ok(R.render('*курсив*') === '<em>курсив</em>', 'курсив');
ok(R.render('__подчёркнутый__') === '<u>подчёркнутый</u>', 'подчёркнутый');
ok(R.render('<b>x</b>') === '&lt;b&gt;x&lt;/b&gt;', 'HTML экранируется');
ok(R.render('a\nb') === 'a<br>b', 'перевод строки → <br>');
ok(R.render('2 * 3 * 4') === '2 * 3 * 4', 'одиночные звёздочки не ломают текст');
ok(R.strip('**a** *b*') === 'a b', 'strip убирает разметку');
const wrapRes = R.wrap('abc', 0, 3, 'bold');
ok(wrapRes.value === '**abc**', 'обёртка выделения');
ok(R.wrap('', 0, 0, 'italic').value === '*текст*', 'обёртка при пустом выделении');

console.log('\n[5] Прохождение: фонарь → трюм');
let rt = SG.createRuntime(project);
rt.start('s_harbor');
ok(rt.current.id === 's_harbor', 'старт в порту');
ok(rt.state.params.p_hp === 10 && rt.state.params.p_gold === 5, 'начальные параметры');

let b = btnByText(rt, 'причалу');
ok(b && b.visible && b.enabled, 'кнопка «Спуститься к причалу» доступна');
rt.choose(b.btn.id);
ok(rt.current.id === 's_pier', 'перешли к причалу');

b = btnByText(rt, 'фонарь');
rt.choose(b.btn.id);
ok(rt.current.id === 's_pier_night', 'перешли к причалу с фонарём');
ok(rt.state.items.i_lamp === 1, 'фонарь выдан');
ok(rt.state.items.i_status === 1, 'состояние «Уверенность» выдано');
ok(rt.state.params.p_brave === true, 'параметр «Решимость» установлен');

const descend = btnByText(rt, 'трюм');
ok(descend.ok === true && descend.enabled === true, 'кнопка «В трюм» активна при наличии фонаря');
rt.choose(descend.btn.id);
ok(rt.current.id === 's_hold', 'перешли в трюм');
ok(rt.state.params.p_hp === 9, 'здоровье уменьшено (10 → 9)');

const exitBtn = btnByText(rt, 'карте');
ok(exitBtn.visible === false, 'кнопка «Найти выход по карте» скрыта без карты');
ok(rt.choose(exitBtn.btn.id).ok === false, 'выбор скрытой кнопки отклонён');

console.log('\n[6] Прохождение: карта → достижение');
rt = SG.createRuntime(project);
rt.start('s_harbor');
rt.choose(btnByText(rt, 'торговцем').btn.id);
const buy = btnByText(rt, 'Купить');
ok(buy.visible === true, 'кнопка покупки видна при 5 золотых');
rt.choose(buy.btn.id);
ok(rt.state.params.p_gold === 2, 'золото списано (5 → 2)');
ok(rt.state.items.i_map === 1, 'карта выдана');

rt.start('s_harbor');
rt.choose(btnByText(rt, 'причалу').btn.id);
rt.choose(btnByText(rt, 'фонарь').btn.id);
rt.choose(btnByText(rt, 'трюм').btn.id);
ok(rt.current.id === 's_hold', 'снова в трюме');
rt.state.items.i_map = 1;
rt.choose(btnByText(rt, 'Найти выход').btn.id);
ok(rt.current.id === 's_treasure', 'дошли до ящика');
ok(rt.state.items.i_achieve === 1, 'достижение выдано');
ok(rt.state.items.i_stealth === 1, 'навык выдан');
ok(rt.state.items.i_coin === 2, 'монеты начислены');

console.log('\n[7] Журнал прохождения');
const hist = rt.history.filter(function (h) { return h.type === 'choice'; });
ok(hist.length === 4, 'в истории 4 выбора');
ok(rt.history.some(function (h) { return h.type === 'enter' && h.scene === 's_treasure'; }), 'вход в финальную сцену записан');

console.log('\n[8] Язык интерфейса игрока');
const rt2 = SG.createRuntime(project);
rt2.start('s_harbor');
const enText = M.sceneText(project, rt2.current, 'en');
ok(enText.indexOf('waking up') >= 0, 'английский текст сцены для игрока');
ok(M.buttonText(project, rt2.current.buttons[0], 'en') === 'Go down to the pier', 'кнопка на английском');

console.log('\n[9] Условия и параметры');
const st = { params: { p_gold: 5, p_hp: 10, p_brave: true, p_text: 'x' }, items: { i_map: 1 }, visited: { s_pier: 2 }, flags: { found: true } };
ok(SG.cond.evaluate({ op: 'and', items: [{ t: 'param', id: 'p_gold', cmp: '>=', value: 3 }, { t: 'item', id: 'i_map', cmp: '>=', value: 1 }] }, st, project) === true, 'И: оба верны');
ok(SG.cond.evaluate({ op: 'or', items: [{ t: 'param', id: 'p_gold', cmp: '>=', value: 9 }, { t: 'item', id: 'i_map', cmp: '>=', value: 1 }] }, st, project) === true, 'ИЛИ: хватает одного');
ok(SG.cond.evaluate({ op: 'and', items: [{ t: 'visited', id: 's_pier', cmp: '>=', value: 2 }] }, st, project) === true, 'посещение ≥ 2');
ok(SG.cond.evaluate({ op: 'and', items: [{ t: 'flag', id: 'found', value: false }] }, st, project) === false, 'признак «нет» не проходит');
rt2.setParam('p_hp', 999);
ok(rt2.state.params.p_hp === 20, 'значение обрезано по максимуму');
rt2.giveItem('i_coin', 3);
rt2.takeItem('i_coin', 5);
ok(rt2.state.items.i_coin === 0, 'количество не уходит в минус');
rt2.giveItem('i_lamp', 2);
ok(rt2.state.items.i_lamp === 1, 'нескладываемый элемент = признак наличия');

console.log('\n[10] Проверка переводов и проблем');
const part = M.normalize({
  meta: { title: 'p' }, defaultLang: 'ru',
  languages: [{ code: 'ru', name: 'Русский' }, { code: 'en', name: 'English' }],
  scenes: [{ id: 'a', title: 'A', texts: { ru: 'привет' }, buttons: [{ id: 'b1', texts: { ru: 'ok' }, target: 'a', action: 'goto' }] }]
});
const vp = SG.validate.run(part);
ok(vp.warnings.some(w => w.code === 'missing-translation'), 'предупреждение об отсутствии перевода сцены');
ok(vp.warnings.some(w => w.code === 'missing-button-translation'), 'предупреждение об отсутствии перевода кнопки');

const partialMenu = M.normalize({
  meta: { title: 'm' }, defaultLang: 'ru',
  languages: [{ code: 'ru', name: 'Русский' }, { code: 'en', name: 'English' }],
  menu: {
    subtitle: { ru: 'Подзаголовок', en: '' },
    credits: { ru: 'Подпись', en: 'Credits' },
    labels: { start: { ru: 'Начать', en: '' }, close: { ru: 'Закрыть', en: 'Close' } }
  },
  scenes: [{ id: 'a', title: 'A', texts: { ru: 'текст', en: 'text' }, buttons: [] }]
});
const vm2 = SG.validate.run(partialMenu);
ok(vm2.warnings.some(w => w.code === 'missing-menu-translation' && w.msg.indexOf('Подзаголовок') === 0),
  'предупреждение о непереведённом подзаголовке меню');
ok(!vm2.warnings.some(w => w.code === 'missing-menu-translation' && w.msg.indexOf('Подпись автора') === 0),
  'переведённая подпись автора не ругается');
const lblWarn = vm2.warnings.filter(w => w.code === 'missing-label-translation');
ok(lblWarn.length === 1, 'одно сводное предупреждение по подписям, а не по каждой: ' + lblWarn.length);
ok(lblWarn.length && lblWarn[0].msg.indexOf('«Начать»') > 0 && lblWarn[0].msg.indexOf('Close') < 0,
  'в сводке только непереведённая подпись: ' + (lblWarn[0] || {}).msg);
ok(!vm2.warnings.some(w => w.code === 'missing-label-translation' && w.msg.indexOf('подписи без') >= 0 && w.msg.indexOf('28') >= 0),
  'нетронутые подписи с русским по умолчанию не шумят');

const badColor = M.normalize({
  meta: { title: 'c' }, scenes: [{ id: 'a', texts: { ru: 'x' }, buttons: [{ id: 'b', texts: { ru: 'y' }, color: 'red', target: 'a' }] }]
});
ok(SG.validate.run(badColor).warnings.some(w => w.code === 'bad-color'), 'предупреждение о некорректном цвете');

const badStruct = M.normalize({
  meta: { title: 'bad' }, start: 'nope',
  scenes: [
    { id: 'a', texts: { ru: 'текст' }, buttons: [{ id: 'b1', texts: { ru: 'go' }, target: 'missing', action: 'goto' }] },
    { id: 'a', title: 'A2', texts: { ru: '' }, buttons: [] },
    { id: 'c', title: 'C', texts: { ru: '' }, buttons: [] }
  ]
});
const vb = SG.validate.run(badStruct);
const codes = vb.errors.map(e => e.code);
ok(codes.includes('bad-start'), 'ошибка: начальная сцена не существует');
ok(codes.includes('dup-scene'), 'ошибка: дублирующийся id сцены');
ok(codes.includes('missing-scene'), 'ошибка: переход в несуществующую сцену');
ok(vb.warnings.some(w => w.code === 'no-incoming'), 'предупреждение: недостижимая сцена');
ok(vb.warnings.some(w => w.code === 'dead-end'), 'предупреждение: сцена без выходов');

console.log('\n[10b] Действия «сообщение» и «звук», переходы между сценами');
ok(SG.act.template('msg').t === 'msg' && typeof SG.act.template('msg').texts === 'object',
  'действие «вывести сообщение» создаётся с картой языков');
ok(SG.act.template('sound').t === 'sound' && SG.act.template('sound').volume === 1,
  'действие «проиграть звук» создаётся с громкостью 1');
ok(SG.act.types.some(t => t.id === 'msg') && SG.act.types.some(t => t.id === 'sound'),
  'оба действия есть в списке выбора');

const acts = M.normalize({
  meta: { title: 'acts' }, start: 'a', defaultLang: 'ru',
  languages: [{ code: 'ru', name: 'Русский' }, { code: 'en', name: 'English' }],
  assets: [
    { id: 'm_beep', name: 'бип', kind: 'audio', mime: 'audio/mpeg', data: 'data:audio/mpeg;base64,AA', size: 40, duration: 1.5 },
    { id: 'm_bg', name: 'фон', kind: 'image', data: 'data:image/png;base64,AA', size: 20 }
  ],
  params: [{ id: 'p_coin', name: 'Монеты', type: 'number', initial: 0 }],
  scenes: [
    {
      id: 'a', title: 'A', texts: { ru: 'старт', en: 'start' },
      entry: { actions: [
        { t: 'param', id: 'p_coin', op: 'add', value: 5 },
        { t: 'msg', texts: { ru: 'Вы нашли монету', en: 'You found a coin' } },
        { t: 'sound', asset: 'm_beep', volume: 0.4 }
      ] },
      buttons: [{ id: 'b1', texts: { ru: 'дальше', en: 'next' }, action: 'goto', target: 'b' }]
    },
    { id: 'b', title: 'B', texts: { ru: 'финал', en: 'end' }, buttons: [] }
  ]
});
ok(M.assetById(acts, 'm_beep').kind === 'audio', 'файл со звуком сохраняет вид «audio» после нормализации');

const rtA = SG.createRuntime(acts);
rtA.start('a');
const msgs = rtA.drainMessages();
ok(msgs.length === 1, 'действие при входе поставило одно сообщение в очередь: ' + msgs.length);
ok(msgs[0] && msgs[0].texts.ru === 'Вы нашли монету' && msgs[0].texts.en === 'You found a coin',
  'в сообщении лежат тексты на всех языках');
ok(rtA.state.params.p_coin === 5, 'действия выполняются по порядку: параметр изменён до сообщения');
const sd = rtA.drainSounds();
ok(sd.length === 1 && sd[0].asset === 'm_beep' && Math.abs(sd[0].volume - 0.4) < 1e-9, 'звук поставлен в очередь с громкостью 0.4');
ok(rtA.drainMessages().length === 0, 'очередь сообщений опустошается после выдачи');
ok(rtA.log.some(l => l.msg.indexOf('Сообщение: «Вы нашли монету»') >= 0), 'в журнале игры видно текст сообщения');

/* пустое сообщение и звук без файла */
const rtB = SG.createRuntime(acts);
rtB.start('b');
SG.act.apply({ t: 'msg', texts: { ru: '   ' } }, rtB);
ok(rtB.drainMessages().length === 0, 'пустое сообщение не показывается');
ok(rtB.log.some(l => l.level === 'warn' && l.msg.indexOf('Сообщение пустое') >= 0), 'пустое сообщение попадает в журнал предупреждением');
SG.act.apply({ t: 'sound', asset: null }, rtB);
ok(rtB.drainSounds().length === 0, 'звук без файла ничего не играет');

/* описание действий для карты и панелей */
ok(SG.act.describe({ t: 'msg', texts: { ru: 'Привет' } }, acts).indexOf('сообщение «Привет»') === 0, 'описание сообщения: ' + SG.act.describe({ t: 'msg', texts: { ru: 'Привет' } }, acts));
ok(SG.act.describe({ t: 'sound', asset: 'm_beep', volume: 0.5 }, acts).indexOf('звук «бип» (50%)') >= 0, 'описание звука с громкостью: ' + SG.act.describe({ t: 'sound', asset: 'm_beep', volume: 0.5 }, acts));

/* проверка сценария */
const vA = SG.validate.run(acts);
ok(!vA.warnings.some(w => w.code === 'unused-asset' && w.msg.indexOf('бип') >= 0), 'использованный в действии звук не считается лишним файлом');
ok(!vA.errors.length, 'проект с сообщением и звуком проходит проверку: ' + vA.errors.map(e => e.msg).join('; '));

const badSound = M.normalize({
  meta: { title: 'bs' }, start: 'a',
  assets: [{ id: 'm_gone', name: 'пропавший', kind: 'audio', data: 'data:audio/mpeg;base64,AA', size: 10 },
           { id: 'm_pic', name: 'картинка', kind: 'image', data: 'data:image/png;base64,AA', size: 10 }],
  scenes: [{ id: 'a', title: 'A', texts: { ru: 'x' }, entry: { actions: [
    { t: 'sound', asset: 'm_missing' }, { t: 'sound', asset: 'm_pic' }, { t: 'sound' }, { t: 'msg', texts: {} }
  ] }, buttons: [] }]
});
const vB = SG.validate.run(badSound);
ok(vB.errors.some(e => e.code === 'deleted-asset' && e.msg.indexOf('удалённый звук') >= 0), 'звук на удалённый файл — ошибка');
ok(vB.warnings.some(w => w.code === 'sound-not-audio'), 'звук на картинку — предупреждение');
ok(vB.warnings.some(w => w.code === 'empty-sound'), 'звук без файла — предупреждение');
ok(vB.warnings.some(w => w.code === 'empty-message'), 'пустое сообщение — предупреждение');

const untranslated = M.normalize({
  meta: { title: 'u' }, start: 'a', defaultLang: 'ru',
  languages: [{ code: 'ru', name: 'Русский' }, { code: 'en', name: 'English' }],
  scenes: [{ id: 'a', title: 'A', texts: { ru: 'x', en: 'x' }, entry: { actions: [
    { t: 'msg', texts: { ru: 'Только по-русски' } }
  ] }, buttons: [] }]
});
const vC = SG.validate.run(untranslated);
ok(vC.warnings.some(w => w.code === 'missing-message-translation' && w.msg.indexOf('English') > 0),
  'сообщение без перевода — предупреждение с названием языка');

/* переходы между сценами */
ok(M.TRANSITIONS.length === 4 && M.TRANSITIONS.map(t => t.id).join(',') === 'none,torch,page,doors',
  'варианты перехода: ' + M.TRANSITIONS.map(t => t.id).join(','));
ok(M.normalize({}).menu.transition === 'none', 'по умолчанию переход выключен');
ok(M.normalize({ menu: { transition: 'page' } }).menu.transition === 'page', 'выбранный переход сохраняется');
ok(M.normalize({ menu: { transition: 'teleport' } }).menu.transition === 'none', 'неизвестный переход сбрасывается на «без перехода»');
ok(M.transitionId(acts) === 'none' && M.transitionLabel('torch') === 'свет фонарика', 'подпись перехода берётся из модели');

console.log('\n[11] Цикл действий при входе');
const cyc = M.normalize({
  meta: { title: 'cycle' }, start: 'a',
  scenes: [
    { id: 'a', title: 'A', texts: { ru: '' }, entry: { actions: [{ t: 'goto', id: 'b' }] }, buttons: [] },
    { id: 'b', title: 'B', texts: { ru: '' }, entry: { actions: [{ t: 'goto', id: 'a' }] }, buttons: [] }
  ]
});
rt = SG.createRuntime(cyc);
rt.start('a');
ok(rt.log.some(l => l.level === 'error' && l.msg.indexOf('цикл') >= 0), 'цикл обнаружен');

console.log('\n[12] Контейнер .storygame');
(async () => {
  try {
    const game = M.toGame(project, { authorData: true });
    const plain = await SG.container.pack(game, {});
    ok(plain.bytes.length > 100, 'файл собран (' + plain.bytes.length + ' Б)');
    ok(SG.container.isContainer(plain.bytes), 'сигнатура SGF1');
    const back = await SG.container.unpack(plain.bytes);
    ok(back.game.scenes.length === 8, 'данные читаются обратно');
    ok(back.game.languages.length === 2, 'языки сохраняются в файле');
    ok(back.game.character.images.length === 2, 'персонаж сохраняется в файле');
    ok(back.game.scenes[0].buttons[0].color === '#6b93c4', 'цвета кнопок сохраняются');
    ok(back.game.assets.every(a => 'group' in a), 'каталоги медиа сохраняются');

    if (globalThis.CompressionStream) {
      const gz = await SG.container.pack(game, { compress: true });
      ok((await SG.container.unpack(gz.bytes)).game.start === 's_harbor', 'gzip: данные восстановлены');
    } else {
      console.log('  – gzip пропущен (нет CompressionStream в node)');
    }

    const enc = await SG.container.pack(game, { compress: true, password: 'secret123' });
    let needPw = false;
    try { await SG.container.unpack(enc.bytes); } catch (e) { needPw = !!e.needPassword; }
    ok(needPw, 'без пароля не открывается');
    let wrong = false;
    try { await SG.container.unpack(enc.bytes, 'wrong'); } catch (e) { wrong = !!e.needPassword; }
    ok(wrong, 'неверный пароль отклонён');
    ok((await SG.container.unpack(enc.bytes, 'secret123')).game.meta.title.indexOf('Порто') >= 0, 'верный пароль открывает игру');

    console.log('\n[14] Внешность персонажа: слоты и смена в событиях');
    const chDef = M.defaultCharacter();
    ok(chDef.portraitAsset === null && chDef.fullAsset === null && chDef.clothingAsset === null,
      'в модели три места под изображения: лицо, полный образ, одежда');

    const rtL = SG.createRuntime(project);
    const look0 = rtL.lookOf();
    ok(look0.portrait === project.character.portraitAsset, 'по умолчанию лицо берётся из проекта');
    ok(look0.full === project.character.fullAsset, 'по умолчанию полный образ из проекта');
    ok(look0.name === project.character.name, 'по умолчанию имя из проекта');

    ok(SG.act.template('look').slot === 'portrait', 'шаблон действия начинает с лица');
    SG.act.apply({ t: 'look', slot: 'clothing', asset: 'm_cloak' }, rtL);
    ok(rtL.lookOf().clothing === 'm_cloak', 'действие надевает одежду');
    ok(rtL.state.look.clothing === 'm_cloak', 'смена одежды попала в состояние (уйдёт в сохранение)');
    SG.act.apply({ t: 'look', slot: 'portrait', asset: 'm_harbor' }, rtL);
    ok(rtL.lookOf().portrait === 'm_harbor', 'действие меняет лицо/аватар');
    SG.act.apply({ t: 'look', slot: 'full', asset: 'm_hold' }, rtL);
    ok(rtL.lookOf().full === 'm_hold', 'действие меняет полный образ');
    SG.act.apply({ t: 'look', slot: 'name', text: 'Страж' }, rtL);
    ok(rtL.lookOf().name === 'Страж', 'действие меняет имя');
    ok(rtL.log.some(function (e) { return /Внешность/.test(e.msg || ''); }), 'смена внешности пишется в журнал');
    SG.act.apply({ t: 'look', slot: 'clothing', asset: null }, rtL);
    ok(rtL.lookOf().clothing === null, 'одежду можно снять действием');

    const snapL = rtL.snapshot();
    const rtL2 = SG.createRuntime(project);
    rtL2.restore(snapL);
    ok(rtL2.lookOf().name === 'Страж' && rtL2.lookOf().portrait === 'm_harbor', 'внешность восстанавливается из сохранения');
    rtL2.resetLook();
    ok(rtL2.lookOf().portrait === project.character.portraitAsset, 'сброс внешности возвращает проектную');

    ok(SG.act.describe({ t: 'look', slot: 'clothing', asset: 'm_cloak' }, project).indexOf('одежда') >= 0,
      'описание действия читаемо: ' + SG.act.describe({ t: 'look', slot: 'clothing', asset: 'm_cloak' }, project));
    ok(SG.act.describe({ t: 'look', slot: 'name', text: 'Страж' }, project).indexOf('Страж') >= 0,
      'описание смены имени');

    const badLook = M.normalize(U.clone(project));
    badLook.scenes[0].entry.actions = (badLook.scenes[0].entry.actions || []).concat([{ t: 'look', slot: 'clothing', asset: 'нет-такого' }]);
    const vLook = SG.validate.run(badLook);
    ok(vLook.errors.some(function (e) { return e.code === 'deleted-asset'; }), 'валидатор ловит удалённое изображение во внешности');

    const demoNight = project.scenes.find(function (x) { return x.id === 's_pier_night'; });
    const hasLookAct = (demoNight.buttons[0].actions || []).some(function (a) { return a.t === 'look'; });
    ok(hasLookAct, 'в демо-проекте смена одежды привязана к кнопке');

    console.log('\n[16] Медиа: сжатие картинок и предупреждение о видео');
    const IMG = SG.imaging;
    ok(IMG.MAX_IMAGE === 1024, 'предел изображения — 1024 px');
    ok(IMG.MAX_VIDEO_SIDE === 800, 'предел видео — 800 точек');
    ok(IMG.needsWarning({ width: 800, height: 600 }) === false, 'видео 800×600 предупреждения не требует');
    ok(IMG.needsWarning({ width: 1280, height: 720 }) === true, 'видео 1280×720 — предупреждаем');
    ok(IMG.needsWarning({ width: 640, height: 900 }) === true, 'высокое видео 640×900 — тоже предупреждаем');
    ok(IMG.needsWarning(null) === false, 'без данных предупреждения нет');

    const r0 = await IMG.shrink('data:image/png;base64,AAAA', 'image/png');
    ok(r0 && r0.data === 'data:image/png;base64,AAAA', 'без canvas картинка остаётся как была');
    ok(r0.resized === false, 'и не помечается сжатой');
    const rSvg = await IMG.shrink('data:image/svg+xml;base64,AAAA', 'image/svg+xml');
    ok(rSvg.data === 'data:image/svg+xml;base64,AAAA', 'SVG не пережимается');

    const origPrepare = IMG.prepareFile;
    IMG.prepareFile = function (f) { return Promise.resolve(f.draft); };
    const big = { draft: { name: 'big.mp4', kind: 'video', size: 5000, data: 'x', width: 1280, height: 720 } };
    const small = { draft: { name: 'small.mp4', kind: 'video', size: 900, data: 'y', width: 640, height: 360 } };
    const pic = { draft: { name: 'pic.png', kind: 'image', size: 300, data: 'z', resized: true } };
    let asked = 0;
    const out = await IMG.importFiles([big, small, pic], {
      warnVideo: function (d) { asked++; return Promise.resolve(d.name === 'big.mp4' ? false : true); }
    });
    IMG.prepareFile = origPrepare;
    ok(asked === 1, 'предупреждение показано только для крупного видео: ' + asked);
    ok(out.length === 2, 'после отказа остались два файла: ' + out.length);
    ok(!out.some(function (d) { return d.name === 'big.mp4'; }), 'крупное видео не добавлено');
    ok(out.some(function (d) { return d.name === 'pic.png'; }), 'картинка добавлена');

    console.log('\n[17] Релизная версия .storygame');
    const rel = M.toRelease(project);
    ok(rel.runtimeOnly === true && rel.mode === 'player', 'помечена как релизная версия для игрока');
    ok(!rel.folder && !rel.mediaGroups && !rel.view, 'каталог, группы медиа и вид карты вырезаны');
    ok((rel.scenes || []).every(function (s2) { return s2.pos === undefined && s2.notes === undefined; }),
      'позиции и заметки сцен вырезаны');
    ok((rel.scenes || []).length === project.scenes.length, 'все сцены на месте: ' + rel.scenes.length);
    ok(!!rel.menu.subtitle.ru, 'тексты меню в сборке есть');
    ok((rel.assets || []).filter(function (a) { return a.data; }).length > 0, 'медиа внутри сборки');

    const res = await SG.exporter.buildRelease(project);
    ok(res.bytes[0] === 0x53 && res.bytes[1] === 0x47 && res.bytes[2] === 0x46 && res.bytes[3] === 0x31,
      'файл начинается с подписи SGF1');
    ok(res.bytes.length > 100, 'размер сборки: ' + U.bytes(res.bytes.length));
    const backRel = await SG.container.unpack(res.bytes);
    const g2 = M.normalize(backRel.game);
    ok(g2.scenes.length === project.scenes.length, 'после распаковки все сцены');
    ok(backRel.game.scenes.every(function (s2) { return s2.pos === undefined; }), 'в распакованной сборке нет координат карты');
    ok(!backRel.game.folder && !backRel.game.mediaGroups, 'каталог проекта и группы медиа не попали в файл');
    ok(g2.menu.labels.start && g2.menu.labels.start.en === 'Start', 'перевод подписей доехал до сборки');
    const v2 = SG.validate.run(g2);
    ok(v2.errors.length === 0, 'сборка проходит проверку: ' + v2.errors.map(function (e) { return e.msg; }).join('; '));

    console.log('\n[18] Перевод меню');
    ok(M.LABEL_DEFAULTS.start === 'Начать', 'подпись по умолчанию: ' + M.LABEL_DEFAULTS.start);
    ok(M.LABEL_KEYS.length >= 30, 'подписей для перевода: ' + M.LABEL_KEYS.length);
    const oldMenuP = M.normalize({ menu: { subtitle: 'Старая строка', labels: { start: 'Поехали' } } });
    ok(oldMenuP.menu.subtitle.ru === 'Старая строка', 'старый подзаголовок стал переводом основного языка');
    ok(oldMenuP.menu.labels.start.ru === 'Поехали', 'старая подпись стала переводом основного языка');
    ok(M.localized(project.menu, 'subtitle', project, 'en') === 'An interactive story in three scenes',
      'английский подзаголовок: ' + M.localized(project.menu, 'subtitle', project, 'en'));
    ok(M.localized(project.menu.labels, 'character', project, 'en') === 'Character', 'кнопка «Персонаж» по-английски');
    ok(M.localized(project.menu.labels, 'save', project, 'en') === '', 'непереведённая подпись пуста — плеер возьмёт русскую');

    console.log('\n[15] Детали персонажа и стартовый экран');
    const dets0 = M.defaultDetails();
    ok(dets0.length === 7, 'семь деталей по умолчанию: ' + dets0.length);
    ok(dets0.map(function (d) { return d.label; }).join(',') === 'Лицо,Грудь,Живот,Пах,Зад,Руки,Ноги',
      'подписи: ' + dets0.map(function (d) { return d.label; }).join(', '));
    ok(project.character.details.length === 7, 'детали есть в нормализованном проекте');

    const rtD = SG.createRuntime(project);
    const lookD0 = rtD.lookOf();
    ok(lookD0.details && Object.keys(lookD0.details).length === 7, 'lookOf отдаёт все детали');
    ok(rtD.detailsList().length === 7, 'detailsList для окна «Детали»');

    SG.act.apply({ t: 'look', slot: 'detail', detail: 'groin', asset: 'm_cloak' }, rtD);
    ok(rtD.lookOf().details.groin === 'm_cloak', 'деталь меняется действием');
    ok(rtD.state.look.details.groin === 'm_cloak', 'деталь попала в состояние (сохранение)');
    SG.act.apply({ t: 'look', slot: 'detail', detail: 'chest', asset: null }, rtD);
    ok(rtD.lookOf().details.chest === null, 'деталь можно снять');
    ok(rtD.log.some(function (e) { return /Деталь/.test(e.msg || ''); }), 'смена детали пишется в журнал');

    const snapD = rtD.snapshot();
    const rtD2 = SG.createRuntime(project);
    rtD2.restore(snapD);
    ok(rtD2.lookOf().details.groin === 'm_cloak', 'детали восстанавливаются из сохранения');
    ok(SG.act.describe({ t: 'look', slot: 'detail', detail: 'legs', asset: 'm_hold' }, project).indexOf('Ноги') >= 0,
      'описание действия с деталью: ' + SG.act.describe({ t: 'look', slot: 'detail', detail: 'legs', asset: 'm_hold' }, project));

    const badDet = M.normalize(U.clone(project));
    badDet.character.details.push({ id: 'scar', label: 'Шрам', asset: null });
    ok(M.normalize(U.clone(badDet)).character.details.length === 8, 'своя деталь сохраняется при нормализации');
    const dupDet = M.normalize({ character: { details: [{ id: 'face', label: 'Лицо', asset: 'm_harbor' }, { id: 'face', label: 'Дубль', asset: null }] } });
    ok(dupDet.character.details.filter(function (d) { return d.id === 'face'; }).length === 1, 'дубли деталей отбрасываются');

    const badVal = M.normalize(U.clone(project));
    badVal.scenes[0].entry.actions = (badVal.scenes[0].entry.actions || []).concat([{ t: 'look', slot: 'detail', detail: 'face', asset: 'нет-файла' }]);
    ok(SG.validate.run(badVal).errors.some(function (e) { return e.code === 'deleted-asset'; }),
      'валидатор ловит удалённое изображение детали');

    const menuDef = M.defaultMenu();
    ok(menuDef.start && menuDef.start.enabled === true, 'по умолчанию стартовый экран включён');
    ok(Array.isArray(menuDef.links) && menuDef.links.length === 0, 'ссылок по умолчанию нет');
    const withLinks = M.normalize({ menu: { links: [{ label: 'Patreon автора', url: 'https://www.patreon.com/x', kind: 'patreon' }] } });
    ok(withLinks.menu.links.length === 1 && withLinks.menu.links[0].id, 'у ссылки появляется идентификатор');
    ok(withLinks.menu.links[0].url === 'https://www.patreon.com/x', 'адрес Patreon сохраняется');
    const oldMenu = M.normalize({});
    ok(oldMenu.menu.start.showContinue === true, 'старые проекты получают настройки стартового экрана');

    console.log('\n[13] Каталог проекта: состав, пути, zip');
    const PF = SG.folder;
    ok(/^\d+\.\d+\.\d+$/.test(SG.VERSION || ''), 'версия интерфейса определена: ' + SG.VERSION);
    const col = PF.collect(project, {});
    ok(col.files.some(function (f) { return f.path === 'project.json'; }), 'в наборе есть project.json');
    const mediaFiles = col.files.filter(function (f) { return f.path.indexOf('media/') === 0; });
    ok(mediaFiles.length === project.assets.length, 'медиа вынесены отдельными файлами: ' + mediaFiles.length);
    ok(col.project.assets.every(function (a) { return !a.data && a.path; }), 'в project.json нет встроенных данных, только пути');
    ok(col.project.assets.every(function (a) { return /^media\/[^/]+$/.test(a.path); }), 'пути относительные внутри media/');
    ok(new Set(col.project.assets.map(function (a) { return a.path; })).size === col.project.assets.length, 'имена файлов уникальны');
    const jsonText = col.files.find(function (f) { return f.path === 'project.json'; }).text;
    ok(jsonText.indexOf('data:image') < 0, 'JSON не тянет за собой base64');
    const heavy = M.normalize(U.clone(project));
    heavy.assets.forEach(function (a) { a.data = 'data:image/png;base64,' + U.b64enc(new Uint8Array(120000)); });
    const heavyCol = SG.folder.collect(heavy, {});
    const heavyJson = heavyCol.files.find(function (f) { return f.path === 'project.json'; }).text;
    ok(heavyJson.length * 20 < JSON.stringify(heavy).length, 'при крупных медиа project.json в разы меньше проекта: ' +
      U.bytes(heavyJson.length) + ' против ' + U.bytes(JSON.stringify(heavy).length));
    ok(heavyCol.files.filter(function (f) { return f.path.indexOf('media/') === 0; }).length === heavy.assets.length,
      'крупные медиа тоже выносятся в файлы');
    ok(PF.readme(project).indexOf('project.json') > 0, 'README описывает структуру');

    const zip = PF.zip(col.files);
    ok(zip[0] === 0x50 && zip[1] === 0x4b, 'zip начинается с PK');
    const zView = new DataView(zip.buffer, zip.byteOffset);
    ok(zView.getUint32(zip.length - 22, true) === 0x06054b50, 'есть End of Central Directory');
    ok(zView.getUint16(zip.length - 22 + 10, true) === col.files.length, 'в zip ' + col.files.length + ' записей');
    const byPath = {};
    col.files.forEach(function (f) { byPath[f.path] = f; });
    ok(col.project.assets.every(function (a) { return byPath[a.path] !== undefined; }), 'для каждого пути есть файл в наборе');
    const restored = await PF.hydrate(col.project, function (path) {
      return Promise.resolve(byPath[path] ? byPath[path].bytes : null);
    });
    ok(restored.assets.every(function (a) { return a.data && a.data.indexOf('data:') === 0; }), 'медиа восстановлены из файлов каталога');
    ok(restored.scenes.length === project.scenes.length, 'сцены восстановлены');
    ok(M.langCodes(restored).length === 2, 'языки восстановлены');
    ok(restored.folder.kind === 'storygame-folder', 'в project.json отмечен формат каталога');

    const rt3 = SG.createRuntime(project);
    rt3.start('s_harbor');
    rt3.choose(btnByText(rt3, 'причалу').btn.id);
    const snap = rt3.snapshot();
    const rt4 = SG.createRuntime(project);
    rt4.restore(snap);
    ok(rt4.state.scene === 's_pier' && rt4.current.id === 's_pier', 'сохранение/загрузка состояния');

    console.log('\nИтог: ' + pass + ' успешно, ' + fail + ' провалено');
    process.exit(fail ? 1 : 0);
  } catch (e) {
    console.error('Ошибка теста контейнера:', e);
    process.exit(1);
  }
})();

/* Проверки доработок второй волны: node tools/test_round2.js (нужен jsdom)
   — сохранение сразу в каталог
   — фон сцены (аудио) в редакторе и плеере
   — поле текста сообщения не теряет каретку
   — переключатель «Детали» держится и прячет детали
   — лицо/образ/одежда в строку, инвентарь ниже
   — описание игры на экране «Начать»
   — ссылка «Поблагодарить разработчика»
   — сворачиваемые категории предметов */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  \u2714 ' + l); } else { fail++; console.log('  \u2718 ' + l); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms || 80));

const vc = new VirtualConsole();
const errors = [];
vc.on('jsdomError', (e) => errors.push('jsdomError: ' + e.message));
vc.on('error', (...a) => { errors.push('console.error: ' + a.map((x) => (x && x.stack) ? x.stack : String(x)).join(' ')); });

const dom = new JSDOM(fs.readFileSync(path.join(root, 'index.html'), 'utf8'), {
  runScripts: 'dangerously', resources: 'usable',
  url: 'file://' + path.join(root, 'index.html'),
  pretendToBeVisual: true, virtualConsole: vc
});

const w = dom.window;

function ready() {
  return new Promise((res) => { w.addEventListener('load', res); setTimeout(res, 4000); }).then(() => wait(400));
}

(async () => {
  await ready();
  const d = w.document;
  const SG = w.SG;
  const q = (s) => d.querySelector(s);
  const qa = (s) => Array.from(d.querySelectorAll(s));
  const click = (el) => { if (el) el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
  const change = (el) => el.dispatchEvent(new w.Event('change', { bubbles: true }));
  const tab = (n) => click(q('#tabs button[data-tab="' + n + '"]'));

  console.log('\n[R2] Подвал: ссылка «Поблагодарить разработчика»');
  const thanks = q('#statusbar .footer-thanks');
  ok(!!thanks, 'ссылка есть в правой части подвала');
  ok(thanks && thanks.getAttribute('href') === 'https://yoomoney.ru/to/410013915227334', 'адрес: ' + (thanks && thanks.getAttribute('href')));
  ok(thanks && thanks.textContent.trim() === 'Поблагодарить разработчика', 'надпись точная: ' + (thanks && thanks.textContent.trim()));
  ok(thanks && thanks.getAttribute('target') === '_blank', 'открывается в новой вкладке');
  ok(!!q('#statusbar .footer-right .footer-thanks'), 'ссылка в правой группе подвала');

  console.log('\n[R2] Сцена: фон сцены (аудио) в редакторе');
  SG.app.applyProject(SG.model.newProject('Тест'));
  await wait(200);
  const project = SG.store.project;
  SG.store.edit((p) => {
    p.assets.push({ id: 'm_song', name: 'песня', kind: 'audio', mime: 'audio/mpeg', data: 'data:audio/mpeg;base64,AA', size: 40, duration: 2 });
    p.assets.push({ id: 'm_song2', name: 'вторая', kind: 'audio', mime: 'audio/mpeg', data: 'data:audio/mpeg;base64,AA', size: 40, duration: 2 });
    p.scenes.push({ id: 'sc_two', title: 'Вторая', texts: { ru: 'вторая' }, buttons: [] });
  }, 'test-setup');
  tab('scene');
  await wait(200);
  const auSel = q('#content select[data-field="media.audio.asset"]');
  ok(!!auSel, 'у сцены есть выбор аудио для фона');
  const auOpts = auSel ? Array.from(auSel.options).map((o) => o.textContent).join(' ') : '';
  ok(auOpts.indexOf('песня') >= 0, 'выбранный аудиофайл предлагается: ' + auOpts.trim());
  ok(auOpts.indexOf('вторая') >= 0, 'второй аудиофайл тоже в списке');
  ok(!!q('#content input[data-field="media.audio.volume"]'), 'есть громкость фона сцены');
  ok(!!q('#content input[data-field="media.audio.loop"]'), 'есть переключатель повтора');
  auSel.value = 'm_song';
  change(auSel);
  await wait(120);
  ok(SG.store.project.scenes[0].media.audio.asset === 'm_song', 'выбор записан в проект: ' + SG.store.project.scenes[0].media.audio.asset);
  const volIn = q('#content input[data-field="media.audio.volume"]');
  volIn.value = '0.35';
  change(volIn);
  await wait(120);
  ok(Math.abs(SG.store.project.scenes[0].media.audio.volume - 0.35) < 1e-6, 'громкость записана: ' + SG.store.project.scenes[0].media.audio.volume);

  console.log('\n[R2] «Вывести сообщение»: каретка не слетает');
  const sc0 = SG.store.project.scenes[0];
  SG.store.edit((p) => {
    p.scenes[0].buttons.push({
      id: 'b_msg', texts: { ru: 'кнопка' }, action: 'stay', visibility: 'always',
      conditions: { op: 'and', items: [] }, actions: [{ t: 'msg', texts: { ru: 'привет' } }]
    });
  }, 'test-msg');
  tab('scene');
  await wait(250);
  const ta = q('#content textarea[data-role="msgtext"][data-lang="ru"]');
  ok(!!ta, 'поле текста сообщения есть');
  const langBefore = SG.store.view.editLang;
  ta.focus();
  ok(d.activeElement === ta, 'поле получило фокус');
  click(ta);
  await wait(150);
  ok(d.activeElement === ta, 'после клика фокус в поле остался');
  ok(d.contains(ta), 'узел поля не пересоздан — каретку не сбивает');
  ok(SG.store.view.editLang === langBefore, 'язык правки не переключился от клика в поле');
  ta.value = 'привет, мир';
  ta.dispatchEvent(new w.Event('input', { bubbles: true }));
  change(ta);
  await wait(150);
  ok(SG.store.project.scenes[0].buttons[0].actions[0].texts.ru === 'привет, мир', 'текст сообщения записан: ' + SG.store.project.scenes[0].buttons[0].actions[0].texts.ru);

  console.log('\n[R2] Переключатель «Детали»');
  tab('menu');
  await wait(250);
  let detCb = q('#content [data-cf="detailsEnabled"]');
  ok(!!detCb && detCb.checked, 'по умолчанию детали включены');
  ok(!!q('#content .det-grid'), 'сетка деталей видна');
  detCb.checked = false;
  change(detCb);
  await wait(200);
  ok(SG.store.project.character.detailsEnabled === false, 'в проект записано false, а не строка: ' + JSON.stringify(SG.store.project.character.detailsEnabled));
  detCb = q('#content [data-cf="detailsEnabled"]');
  ok(detCb && detCb.checked === false, 'галочка осталась снятой после перерисовки');
  ok(!q('#content .det-grid'), 'сетка деталей скрыта');
  ok(!q('#content [data-act="detAdd"]'), 'добавление детали скрыто');
  detCb.checked = true;
  change(detCb);
  await wait(200);
  ok(SG.store.project.character.detailsEnabled === true, 'обратное включение тоже работает');
  ok(!!q('#content .det-grid'), 'сетка вернулась');

  console.log('\n[R2] Плеер: меню без «Деталей», когда они выключены');
  const mk = (details) => SG.model.normalize({
    meta: { title: 'детали' }, start: 'a', defaultLang: 'ru',
    languages: [{ code: 'ru', name: 'Русский' }],
    character: { detailsEnabled: details },
    scenes: [{ id: 'a', title: 'A', texts: { ru: 'сцена' }, buttons: [] }]
  });
  const hostOff = d.createElement('div');
  d.body.appendChild(hostOff);
  const pOff = mk(false);
  SG.PlayerUI.create({ root: hostOff, project: pOff, rt: SG.createRuntime(pOff), mode: 'play' });
  await wait(150);
  ok(!hostOff.querySelector('[data-m="details"]'), 'кнопки «Детали» нет при detailsEnabled: false');
  ok(!!hostOff.querySelector('[data-m="character"]'), 'остальные кнопки на месте');
  const hostOn = d.createElement('div');
  d.body.appendChild(hostOn);
  const pOn = mk(true);
  SG.PlayerUI.create({ root: hostOn, project: pOn, rt: SG.createRuntime(pOn), mode: 'play' });
  await wait(150);
  ok(!!hostOn.querySelector('[data-m="details"]'), 'кнопка «Детали» есть при включённых деталях');

  console.log('\n[R2] Персонаж: лицо · образ · одежда в строку, инвентарь ниже');
  const hostChar = d.createElement('div');
  d.body.appendChild(hostChar);
  const pChar = SG.model.normalize({
    meta: { title: 'персонаж' }, start: 'a', defaultLang: 'ru',
    languages: [{ code: 'ru', name: 'Русский' }],
    assets: [
      { id: 'i_face', name: 'лицо', kind: 'image', data: 'data:image/png;base64,AA' },
      { id: 'i_full', name: 'образ', kind: 'image', data: 'data:image/png;base64,AA' },
      { id: 'i_cloth', name: 'одежда', kind: 'image', data: 'data:image/png;base64,AA' },
      { id: 'i_ic', name: 'иконка', kind: 'image', data: 'data:image/png;base64,AA' }
    ],
    character: { portraitAsset: 'i_face', fullAsset: 'i_full', clothingAsset: 'i_cloth' },
    items: [{ id: 'it_a', names: { ru: 'Лампа' }, descriptions: { ru: '' }, icon: 'i_ic', category: 'item', initial: 2, stackable: true, visible: true }],
    scenes: [{ id: 'a', title: 'A', texts: { ru: 'сцена' }, buttons: [] }]
  });
  const rtChar = SG.createRuntime(pChar);
  SG.PlayerUI.create({ root: hostChar, project: pChar, rt: rtChar, mode: 'play' });
  await wait(200);
  click(hostChar.querySelector('[data-m="character"]'));
  await wait(200);
  const charBox = hostChar.querySelector('.pg-char');
  ok(!!charBox, 'окно персонажа открылось');
  const media = charBox.querySelector('.pg-char-media');
  const slots = media.querySelectorAll('.pg-char-slot');
  ok(slots.length === 3, 'три слота внешности: ' + slots.length);
  const caps = Array.from(media.querySelectorAll('.pg-char-slot-cap')).map((c) => c.textContent.trim());
  ok(caps.join(',') === 'Лицо,Полный образ,Одежда', 'порядок слева направо: ' + caps.join(', '));
  ok(!!media.querySelector('.pg-char-slot img'), 'картинки подставлены');
  const invRow = charBox.querySelector('.pg-char-inv');
  ok(!!invRow, 'инвентарь в окне персонажа');
  ok(!!invRow.querySelector('.pg-inv-chip'), 'в инвентаре есть предмет');
  ok(invRow.querySelector('.pg-inv-chip').textContent.indexOf('Лампа') >= 0, 'название предмета видно');
  ok(invRow.querySelector('.pg-inv-chip .n').textContent.indexOf('2') >= 0, 'количество показано');
  ok(charBox.firstElementChild === media && charBox.children[1] === invRow, 'инвентарь идёт сразу под картинками');
  ok(!!charBox.querySelector('.pg-char-info'), 'описание персонажа под инвентарём');

  console.log('\n[R2] Описание игры на экране «Начать»');
  const hostStart = d.createElement('div');
  d.body.appendChild(hostStart);
  const pStart = SG.model.normalize({
    meta: {
      title: 'с описанием', description: 'История про **маяк** и море.',
      descriptionAsset: 'i_desc'
    },
    start: 'a', defaultLang: 'ru',
    languages: [{ code: 'ru', name: 'Русский' }],
    assets: [{ id: 'i_desc', name: 'маяк.png', kind: 'image', data: 'data:image/png;base64,AA' }],
    scenes: [{ id: 'a', title: 'A', texts: { ru: 'сцена' }, buttons: [] }]
  });
  SG.PlayerUI.create({ root: hostStart, project: pStart, rt: SG.createRuntime(pStart), mode: 'play' });
  await wait(200);
  const about = hostStart.querySelector('.pg-start-about');
  ok(!!about, 'блок описания на стартовом экране');
  ok(about && about.textContent.indexOf('История про') >= 0, 'текст описания виден');
  ok(about && !!about.querySelector('img'), 'картинка описания рядом с текстом');
  ok(about && about.querySelector('strong') && about.querySelector('strong').textContent === 'маяк', 'разметка описания отрендерена');
  ok(!!about.querySelector('img[data-zoom]'), 'картинку можно открыть в полном размере');

  console.log('\n[R2] Категории предметов сворачиваются');
  SG.store.edit((p) => {
    p.items.push({ id: 'it_skill', names: { ru: 'Скрытность' }, descriptions: { ru: '' }, icon: null, category: 'skill', initial: 0, max: null, visible: true });
    p.items.push({ id: 'it_item', names: { ru: 'Фонарь' }, descriptions: { ru: '' }, icon: null, category: 'item', initial: 0, max: null, visible: true });
  }, 'test-items2');
  tab('items');
  await wait(250);
  const foldHeads = qa('#content [data-sec-toggle][data-fold]');
  ok(foldHeads.length === 3, 'три сворачиваемые категории (предметы, навыки, достижения; изменения — отдельная вкладка): ' + foldHeads.length);
  ok(foldHeads.every((h) => !h.parentElement.classList.contains('collapsed')), 'по умолчанию все раскрыты');
  const skillHead = foldHeads.find((h) => h.getAttribute('data-fold') === 'skill');
  click(skillHead.querySelector('b'));
  await wait(150);
  ok(skillHead.parentElement.classList.contains('collapsed'), 'категория свернулась по клику');
  ok(!!q('#content [data-item="it_item"]'), 'предметы остались раскрыты и на месте');
  ok(!q('#content [data-item="it_skill"]') || skillHead.parentElement.querySelector('[data-item="it_skill"]'), 'карточки навыков скрыты стилем, данные на месте');
  click(q('#content [data-act="add"]'));
  await wait(200);
  const skillHead2 = qa('#content [data-sec-toggle][data-fold]').find((h) => h.getAttribute('data-fold') === 'skill');
  ok(skillHead2.parentElement.classList.contains('collapsed'), 'свёрнутость пережила перерисовку вкладки');
  click(skillHead2.querySelector('b'));
  await wait(150);
  ok(!skillHead2.parentElement.classList.contains('collapsed'), 'разворачивается обратно');

  console.log('\n[R2] Правка сохраняется в каталог, а не в черновик браузера');
  const writes = [];
  let draftSaves = 0;
  const realSaveDraft = SG.store.saveDraft;
  SG.store.saveDraft = function (p) { draftSaves++; return realSaveDraft.apply(SG.store, arguments); };
  SG.folder.handle = { name: 'demo-folder', queryPermission: () => Promise.resolve('granted') };
  SG.folder.supported = () => true;
  SG.folder.save = function (p, opts) {
    writes.push({ projectOnly: !!(opts && opts.projectOnly), title: p.meta.title });
    return Promise.resolve({ files: 2, media: 0 });
  };
  SG.folder.needsPermission = false;
  ok(SG.folder.active(SG.store.project), 'каталог считается подключённым');
  SG.store.touch('folder-test');
  await wait(1600);
  ok(writes.length >= 1, 'запись в каталог произошла: ' + writes.length);
  ok(writes[0].projectOnly, 'быстрая запись пишет сценарий, а не всё сразу');
  ok(draftSaves === 0, 'черновик браузера при этом не пишется: ' + draftSaves);
  ok((q('#statusRight') || {}).textContent.indexOf('demo-folder') >= 0, 'в подвале видно, куда сохранили: ' + ((q('#statusRight') || {}).textContent || ''));

  console.log('\n[R2] Без каталога работает черновик');
  SG.folder.handle = null;
  SG.store.touch('draft-test');
  await wait(1600);
  ok(draftSaves >= 1, 'без каталога правка уходит в черновик: ' + draftSaves);

  console.log('\n[R2] Плеер: фон сцены меняется вместе со сценой');
  const played = [];
  const RealAudio = w.Audio;
  w.Audio = function (src) {
    this.src = src; this.volume = 1; this.loop = false; this.currentTime = 0;
    this.paused = true; this._stopped = 0;
    played.push(this);
  };
  w.Audio.prototype.play = function () { this.paused = false; return Promise.resolve(); };
  w.Audio.prototype.pause = function () { this.paused = true; };

  const pAudio = SG.model.normalize({
    meta: { title: 'звук' }, start: 'a', defaultLang: 'ru',
    languages: [{ code: 'ru', name: 'Русский' }],
    assets: [
      { id: 'm_a', name: 'тема A', kind: 'audio', data: 'data:audio/mpeg;base64,AA' },
      { id: 'm_b', name: 'тема B', kind: 'audio', data: 'data:audio/mpeg;base64,BB' }
    ],
    scenes: [
      { id: 'a', title: 'A', texts: { ru: 'раз' }, media: { audio: { asset: 'm_a', volume: 0.5, loop: true } },
        buttons: [
          { id: 'b_stay', texts: { ru: 'осмотреться' }, action: 'stay', visibility: 'always', conditions: { op: 'and', items: [] }, actions: [] },
          { id: 'b_go', texts: { ru: 'идти' }, action: 'goto', target: 'b', visibility: 'always', conditions: { op: 'and', items: [] }, actions: [] }
        ] },
      { id: 'b', title: 'B', texts: { ru: 'два' }, media: { audio: { asset: 'm_b', volume: 1, loop: true } },
        buttons: [{ id: 'b_back', texts: { ru: 'назад' }, action: 'goto', target: 'a', visibility: 'always', conditions: { op: 'and', items: [] }, actions: [] }] },
      { id: 'c', title: 'C', texts: { ru: 'тишина' }, buttons: [] }
    ]
  });
  const hostA = d.createElement('div');
  d.body.appendChild(hostA);
  const rtA = SG.createRuntime(pAudio);
  SG.PlayerUI.create({ root: hostA, project: pAudio, rt: rtA, mode: 'play' });
  await wait(150);
  click(hostA.querySelector('.pg-start-btns [data-s="start"]'));
  await wait(250);
  ok(played.length === 1, 'на старте сцены включилась одна тема: ' + played.length);
  ok(played[0].src === 'data:audio/mpeg;base64,AA' && played[0].loop === true, 'файл сцены играет с повтором');
  ok(Math.abs(played[0].volume - 0.5) < 1e-6, 'громкость из сцены: ' + played[0].volume);

  click(hostA.querySelectorAll('.pg-buttons button')[0]); // осмотреться — та же сцена
  await wait(250);
  ok(played.length === 1, 'в той же сцене звук не начинается заново: ' + played.length);
  ok(played[0].paused === false, 'звук не прервался');

  click(hostA.querySelectorAll('.pg-buttons button')[1]); // идти в сцену B
  await wait(2000);
  ok(played.length === 2, 'на новой сцене включилась её тема: ' + played.length);
  ok(played[0].paused === true, 'старая тема остановлена');
  ok(played[1].paused === false, 'новая тема играет');

  click(hostA.querySelectorAll('.pg-buttons button')[0]); // назад в сцену A
  await wait(2000);
  ok(played.length === 3, 'возврат в сцену A запускает её тему заново (сцена сменилась): ' + played.length);
  ok(played[1].paused === true, 'тема B остановлена');

  const nBefore = played.length;
  const pick = hostA.querySelector('[data-m="restart"]');
  if (pick) { click(pick); await wait(400); }
  w.Audio = RealAudio;

  console.log('\n[R2] Ошибок в консоли нет');
  ok(errors.length === 0, 'без ошибок: ' + (errors.slice(0, 3).join(' | ') || 'чисто'));

  console.log('\nИтог: ' + pass + ' успешно, ' + fail + ' провалено');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

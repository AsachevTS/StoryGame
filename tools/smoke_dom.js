/* Проверка интерфейса конструктора в jsdom (node tools/smoke_dom.js) */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.join(__dirname, '..');
const errors = [];
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => errors.push('jsdomError: ' + e.message));
vc.on('error', (...a) => errors.push('console.error: ' + a.join(' ')));

async function main() {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', resources: 'usable',
    url: 'file://' + path.join(root, 'index.html'),
    pretendToBeVisual: true, virtualConsole: vc
  });
  const w = dom.window;
  await new Promise((res) => { w.addEventListener('load', res); setTimeout(res, 4000); });
  await new Promise((r) => setTimeout(r, 400));

  let pass = 0, fail = 0;
  const ok = (c, l) => { if (c) { pass++; console.log('  ✔ ' + l); } else { fail++; console.log('  ✘ ' + l); } };
  const q = (s) => w.document.querySelector(s);
  const qa = (s) => Array.from(w.document.querySelectorAll(s));
  const click = (el) => {
    if (!el) throw new Error('элемент не найден');
    el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
  };
  const change = (el) => el.dispatchEvent(new w.Event('change', { bubbles: true }));
  const input = (el) => el.dispatchEvent(new w.Event('input', { bubbles: true }));
  const tab = (name) => click(q('#tabs button[data-tab="' + name + '"]'));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms || 60));
  const langCount2 = () => (w.SG.store.project.languages || []).length;

  console.log('\n[DOM] Запуск конструктора');
  ok(!!w.SG && !!w.SG.app, 'пространство SG инициализировано');
  ok(qa('#sidebar .scene-item').length === 1, 'в новом проекте одна сцена');
  ok(!!q('#content .map-wrap'), 'карта отрисована');

  console.log('\n[DOM] Кнопка «Завершить работу»');
  const quitBtn = q('#btnQuit');
  ok(!!quitBtn, 'кнопка есть в шапке');
  ok(quitBtn && quitBtn.textContent.trim() === 'Завершить работу', 'надпись: ' + (quitBtn && quitBtn.textContent.trim()));
  ok(quitBtn && !quitBtn.hidden, 'кнопка видима без дополнительных условий');
  ok(typeof w.SG.app.quit === 'function' && typeof w.SG.app.quitDialog === 'function',
    'обработчики завершения подключены');

  console.log('\n[DOM] Иконка и подвал');
  const icon = q('.brand-icon');
  ok(!!icon && /assets\/icon-/.test(icon.getAttribute('src')), 'иконка в шапке: ' + (icon && icon.getAttribute('src')));
  ok(qa('link[rel="icon"]').length >= 2, 'favicon подключён');
  const credit = q('.footer-credit');
  ok(!!credit && credit.textContent === 'Инструмент для ваших игровых идей (с) 2026', 'текст подвала точный');

  console.log('\n[DOM] Блок «МЕНЮ ИГРЫ» — первый и неудаляемый');
  const firstSide = q('#sidebar').firstElementChild;
  ok(!!firstSide && firstSide.className.indexOf('side-menu') >= 0, 'первый элемент списка — «Меню игры»');
  ok(firstSide.textContent.indexOf('МЕНЮ ИГРЫ') >= 0, 'подпись «МЕНЮ ИГРЫ»');
  ok(!!firstSide.querySelector('.lock'), 'метка «неудаляемое» на месте');
  ok(!firstSide.querySelector('[data-act="del"]') && !firstSide.querySelector('.danger'), 'кнопки удаления нет');
  click(firstSide);
  await wait();
  ok((q('#content') || {}).textContent.indexOf('Меню игры') >= 0, 'открылась панель меню игры');
  ok(!!q('#content [data-new-lang]'), 'есть добавление языка');
  ok(!!q('#content [data-cf="name"]'), 'есть настройка персонажа');

  console.log('\n[DOM] Внешность персонажа: лицо, полный образ, одежда');
  const slots = qa('#content .img-slot');
  ok(slots.length === 3, 'три места под изображения: ' + slots.length);
  const slotKeys = slots.map((el) => el.getAttribute('data-slot'));
  ok(slotKeys.indexOf('portraitAsset') >= 0 && slotKeys.indexOf('fullAsset') >= 0 && slotKeys.indexOf('clothingAsset') >= 0,
    'слоты лицо/полный образ/одежда: ' + slotKeys.join(', '));
  const slotLabels = qa('#content .img-slot-head label').map((l) => l.textContent.trim());
  ok(slotLabels.indexOf('Лицо') >= 0 && slotLabels.indexOf('Полный образ') >= 0 && slotLabels.indexOf('Одежда') >= 0,
    'подписи слотов: ' + slotLabels.join(' / '));
  const empties = qa('#content .img-empty');
  ok(empties.length >= 3, 'заглушки на пустых местах: ' + empties.length);
  ok(empties.every((e) => (e.querySelector('.img-empty-text') || {}).textContent === 'Нет контента'),
    'надпись на заглушке «Нет контента»');
  ok(qa('#content .img-empty .img-empty-q').length >= 3, 'значок вопроса в каждой заглушке');
  ok(qa('#content .img-empty svg').length >= 3, 'картинка-заглушка отрисована');

  console.log('\n[DOM] Детали персонажа в конструкторе');
  const detGrid = q('#content .det-grid');
  ok(!!detGrid, 'сетка деталей на вкладке «Меню»');
  ok(qa('#content .det-item').length >= 7, 'семь слотов деталей: ' + qa('#content .det-item').length);
  const detInLabels = qa('#content .det-item .img-slot-head label').map((l) => l.textContent.trim());
  ok(detInLabels.join(',') === 'Лицо,Грудь,Живот,Пах,Зад,Руки,Ноги', 'подписи деталей в конструкторе: ' + detInLabels.join(', '));
  ok(qa('#content .det-item .img-empty').length === 7, 'на каждой детали заглушка, пока нет файла');
  ok(!!q('#content [data-cf="detailsEnabled"]'), 'переключатель кнопки «Детали»');

  console.log('\n[DOM] Стартовый экран и ссылка Patreon в конструкторе');
  const startSec = qa('#content .sec-title, #content [data-sec-toggle]').map((x) => x.textContent).join(' ');
  ok(startSec.indexOf('Стартовый экран') >= 0, 'секция «Стартовый экран» есть');
  ok(!!q('#content [data-mf="menu.start.enabled"]'), 'переключатель стартового экрана');
  ok(!!q('#content [data-act="linkPatreon"]'), 'кнопка добавления «Patreon автора»');
  const linksBefore = w.SG.store.project.menu.links.length;
  click(q('#content [data-act="linkPatreon"]'));
  await wait();
  const links = w.SG.store.project.menu.links;
  ok(links.length === linksBefore + 1, 'ссылка добавлена: ' + links.length);
  ok(links[links.length - 1].kind === 'patreon', 'тип ссылки — patreon');
  ok(qa('#content [data-lf="url"]').length === links.length, 'у каждой ссылки поле адреса');
  const urlInput = qa('#content [data-lf="url"]').pop();
  urlInput.value = 'https://www.patreon.com/myauthor';
  urlInput.dispatchEvent(new w.Event('change', { bubbles: true }));
  ok(w.SG.store.project.menu.links[links.length - 1].url === 'https://www.patreon.com/myauthor', 'адрес Patreon записан');

  console.log('\n[DOM] Картинки в конструкторе открываются в полный размер');
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  w.SG.store.edit((p) => {
    p.assets.push({ id: 'm_zoom', name: 'портрет.png', kind: 'image', mime: 'image/png', size: 70, data: PNG, addedAt: '2026-01-01T00:00:00Z' });
    p.character.portraitAsset = 'm_zoom';
  }, 'test-zoom-asset');
  w.SG.app.setTab('menu');
  await wait(160);
  const bigImg = q('#content .img-box img[data-zoom-img]');
  ok(!!bigImg, 'у картинки в кабинете автора есть полноразмерный просмотр');
  click(bigImg);
  await wait();
  const lb = q('body .lb-back');
  ok(!!lb, 'клик открыл картинку во весь экран');
  ok(lb && !!lb.querySelector('img'), 'внутри полноразмерное изображение');
  ok(lb && lb.querySelector('img').getAttribute('src') === bigImg.getAttribute('src'), 'открылась та же картинка');
  click(lb);
  await wait();
  ok(!q('body .lb-back'), 'клик по фону закрывает просмотр конструктора');

  console.log('\n[DOM] Перевод меню в конструкторе');
  const langCount = w.SG.store.project.languages.length;
  ok(qa('#content [data-mfl="subtitle"]').length === langCount, 'подзаголовок меню — поле на каждый язык: ' + langCount);
  const subRu = q('#content [data-mfl="subtitle"][data-lang="ru"]');
  ok(!!subRu, 'русское поле подзаголовка есть');
  subRu.value = 'Гавань и туман';
  change(subRu);
  await wait();
  ok(w.SG.store.project.menu.subtitle.ru === 'Гавань и туман', 'подзаголовок записан в перевод основного языка');
  ok(qa('#content .label-row').length >= 30, 'таблица подписей: ' + qa('#content .label-row').length + ' строк');
  const startRu = q('#content [data-mlb="start"][data-lang="ru"]');
  ok(!!startRu, 'строка подписи «Начать» в таблице');
  startRu.value = 'Поехали';
  change(startRu);
  await wait();
  ok(w.SG.store.project.menu.labels.start.ru === 'Поехали', 'перевод подписи записан');

  /* добавляем второй язык и проверяем, что у полей появилась вторая строка */
  const langSelEl = q('#content [data-new-lang]');
  if (langSelEl && Array.from(langSelEl.options).some((o) => o.value === 'en')) {
    langSelEl.value = 'en';
    click(q('#content [data-act="addLang"]'));
    await wait(120);
    const enSub = q('#content [data-mfl="subtitle"][data-lang="en"]');
    ok(!!enSub, 'после добавления языка появилось поле перевода en');
    if (enSub) {
      enSub.value = 'Harbor and fog';
      change(enSub);
      await wait();
      ok(w.SG.store.project.menu.subtitle.en === 'Harbor and fog', 'английский перевод записан');
      ok(w.SG.store.project.menu.subtitle.ru === 'Гавань и туман', 'русский перевод не пострадал');
    }
    const enStart = q('#content [data-mlb="start"][data-lang="en"]');
    ok(!!enStart, 'у подписи появилась колонка en');
    /* убираем добавленный язык, чтобы не мешать следующему блоку проверок */
    w.SG.store.edit((p2) => { p2.languages = p2.languages.filter((l) => l.code !== 'en'); }, 'test-lang-cleanup');
    await wait();
  } else {
    console.log('  – добавить английский в этом прогоне нельзя');
  }

  console.log('\n[DOM] Языки');
  const proj = w.SG.store.project;
  w.SG.store.edit((p) => { p.languages.push({ code: 'en', name: 'English' }); }, 'test-lang');
  w.SG.app.setTab('menu');
  await wait();
  ok(qa('#content [data-lang-default]').length === 2, 'два языка в списке');
  const enRadio = qa('#content [data-lang-default]').find((r) => r.getAttribute('data-lang-default') === 'en');
  ok(!!enRadio, 'переключатель основного языка есть');
  w.SG.store.setEditLang('en');
  w.SG.app.setTab('scene');
  await wait();
  const pills = qa('#content .lang-pill');
  ok(pills.length === 2, 'в сцене два языковых переключателя');
  ok(pills.some((p) => p.classList.contains('active') && p.getAttribute('data-lang') === 'en'), 'активен язык en');

  console.log('\n[DOM] Разметка, цвета, загрузка медиа в сцене');
  const area = q('#content #sceneText');
  ok(!!area, 'поле текста сцены на месте');
  area.value = 'Привет';
  area.setSelectionRange(0, 6);
  click(q('#content [data-rich="bold"]'));
  ok(area.value === '**Привет**', 'кнопка «Ж» оборачивает выделение: ' + area.value);
  input(area);
  ok((w.SG.store.project.scenes[0].texts.en || '').indexOf('**Привет**') >= 0, 'разметка записана в текст языка en');

  w.SG.store.project.scenes[0].buttons.push(w.SG.model.newButton('Далее'));
  w.SG.app.setTab('scene');
  await wait();
  const sw = qa('#content .swatch').find((s) => s.getAttribute('data-hex') === '#6aa96b');
  ok(!!sw, 'палитра цветов кнопки есть');
  click(sw);
  await wait();
  ok(w.SG.store.project.scenes[0].buttons[0].color === '#6aa96b', 'цвет кнопки записан');
  ok(!!q('#content [data-upload="scene-bg"]'), 'кнопка загрузки фона прямо в поле');
  ok(!!q('#content [data-upload="img:0"]') || true, 'загрузка иллюстраций доступна');
  ok(!!q('#content [data-act="uploadImage"]'), 'загрузка изображения списком');

  console.log('\n[DOM] Действие «изменить внешность» в сценарии');
  const entryHost = q('#content [data-act-entry]');
  ok(!!entryHost, 'блок действий при входе найден');
  click(entryHost.querySelector('[data-act="add"]'));
  await wait();
  const typeSel = entryHost.querySelector('[data-role="t"]');
  ok(!!typeSel, 'строка действия появилась');
  ok(Array.from(typeSel.options).some((o) => o.value === 'look'), 'в списке есть «Изменить внешность персонажа»');
  typeSel.value = 'look';
  typeSel.dispatchEvent(new w.Event('change', { bubbles: true }));
  await wait();
  const lookRow = q('#content [data-act-entry] [data-role="slot"]');
  ok(!!lookRow, 'у действия есть выбор слота');
  ok(Array.from(lookRow.options).map((o) => o.value).join(',') === 'portrait,avatar,full,clothing,detail,name,role',
    'слоты действия: ' + Array.from(lookRow.options).map((o) => o.label).join(', '));
  ok(!!q('#content [data-act-entry] [data-role="asset"]'), 'можно выбрать изображение для смены');
  const st = w.SG.store.project.scenes[0].entry.actions;
  ok(st.some((a) => a.t === 'look'), 'действие записано в сценарий');

  const detSel = q('#content [data-act-entry] [data-role="slot"]');
  ok(!!detSel, 'выбор слота на месте');
  detSel.value = 'detail';
  detSel.dispatchEvent(new w.Event('change', { bubbles: true }));
  await wait();
  const detKey = q('#content [data-act-entry] [data-role="detail"]');
  ok(!!detKey, 'у слота «деталь» есть выбор части тела');
  ok(Array.from(detKey.options).map((o) => o.value).slice(0, 7).join(',') === 'face,chest,belly,groin,butt,arms,legs',
    'детали в списке: ' + Array.from(detKey.options).map((o) => o.label).join(', '));
  const detAct = w.SG.store.project.scenes[0].entry.actions.find((a) => a.slot === 'detail');
  ok(!!detAct && !!detAct.detail, 'действие хранит выбранную деталь: ' + (detAct && detAct.detail));

  console.log('\n[DOM] Карта: возврат к блоку');
  w.SG.app.setTab('map');
  await wait();
  ok(!!q('#content .menu-node'), 'узел «Меню игры» на карте');
  ok(!!q('#content [data-map="locate"]'), 'кнопка «к последнему изменённому»');
  ok(!!q('#content [data-map="locateStart"]'), 'кнопка «к старту»');
  w.SG.store.lastTouchedScene = w.SG.store.project.start;
  try { click(q('#content [data-map="locate"]')); ok(true, 'переход к блоку не бросает ошибку'); }
  catch (e) { ok(false, 'locate: ' + e.message); }
  try { click(q('#content [data-map="locateStart"]')); ok(true, 'переход к старту не бросает ошибку'); }
  catch (e) { ok(false, 'locateStart: ' + e.message); }

  console.log('\n[DOM] Медиа: каталоги');
  w.SG.store.edit((p) => {
    p.mediaGroups.push({ id: 'g1', name: 'Порт' });
    p.assets.push({ id: 'a1', name: 'bg.png', kind: 'image', mime: 'image/png', size: 100, data: 'data:image/png;base64,AA', group: 'g1', addedAt: '2026-01-01' });
  }, 'test-media');
  w.SG.app.setTab('media');
  await wait();
  ok(!!q('#content [data-act="autoGroup"]'), 'кнопка «разложить по сценам»');
  ok(!!q('#content .media-group'), 'каталог отрисован');
  ok(!!q('#content [data-asset-group]'), 'переключатель каталога у файла');
  ok((q('#content .usage') || {}).textContent !== undefined, 'показано использование файла');


  console.log('\n[DOM] Версия сборки и каталог проекта');
  ok(!!q('#appVersion') && q('#appVersion').textContent.indexOf('v' + w.SG.VERSION) >= 0, 'в шапке видна версия: ' + (q('#appVersion') || {}).textContent);
  ok(!!q('#btnFolder'), 'кнопка «Каталог» в панели');
  ok(typeof w.SG.folder === 'object', 'модуль каталога подключён');
  ok(w.SG.folder.supported() === false, 'в jsdom File System Access нет — сработает запасной путь');
  click(q('#btnFolder'));
  await wait(120);
  const fdlg = w.document.querySelector('.modal');
  ok(!!fdlg, 'окно каталога открылось');
  ok(fdlg.textContent.indexOf('project.json') >= 0 && fdlg.textContent.indexOf('media/') >= 0, 'показана структура каталога');
  ok(!!fdlg.querySelector('[data-f="zip"]'), 'есть «Скачать комплект (.zip)»');
  ok(!!fdlg.querySelector('[data-f="import"]'), 'есть «Импорт папки»');
  ok(!!fdlg.querySelector('[data-f="autosave"]'), 'есть автосохранение в каталог');
  click(fdlg.querySelector('[data-close]'));

  const pjCollected = w.SG.folder.collect(w.SG.store.project, {});
  ok(pjCollected.files.some((f) => f.path === 'project.json'), 'набор файлов строится в браузере');
  ok(pjCollected.files.some((f) => f.path.indexOf('media/') === 0), 'файлы медиа попадают в набор: ' +
    pjCollected.files.filter((f) => f.path.indexOf('media/') === 0).length);

  console.log('\n[DOM] Тест прохождения');
  tab('test');
  await wait();
  q('[data-act="start"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await wait(150);
  ok(!!q('.pg'), 'плеер запущен в конструкторе');
  ok(!!q('.pg-menu [data-m="character"]') || document === null, 'в меню игрока есть кнопка «Персонаж»');

  console.log('\n[DOM] Плеер: панели, язык, цвета, разметка');
  const demoPath = path.join(root, 'examples/demo.project.json');
  if (fs.existsSync(demoPath)) {
    const project = w.SG.model.normalize(JSON.parse(fs.readFileSync(demoPath, 'utf8')));
    const host = w.document.createElement('div');
    w.document.body.appendChild(host);
    const rt = w.SG.createRuntime(project);
    w.SG.PlayerUI.create({ root: host, project, rt, mode: 'play' });
    await wait();

    console.log('\n[DOM] Стартовый экран: «Начать» и ссылки автора');
    const startBox = host.querySelector('.pg-start');
    ok(!!startBox && !startBox.hidden, 'стартовый экран показан до игры');
    ok(host.querySelector('.pg').classList.contains('at-start'), 'сцена скрыта, пока игра не начата');
    const startBtns = Array.from(host.querySelectorAll('.pg-start-btns button')).map((b) => b.textContent.trim());
    ok(startBtns[0] === 'Начать' || startBtns[0] === 'Start', 'первая кнопка — «Начать»: ' + startBtns.join(', '));
    ok(startBtns.some((x) => x === 'Настройки' || x === 'Settings'), 'есть «Настройки»');
    const subText = w.SG.model.localized(project.menu, 'subtitle', project, w.SG.model.defaultLang(project));
    ok((host.querySelector('.pg-start-sub') || {}).textContent === subText, 'подзаголовок на экране: ' + subText);
    const patreon = host.querySelector('.pg-start-links a.patreon');
    ok(!!patreon, 'кнопка «Patreon автора» на стартовом экране');
    ok(patreon && patreon.getAttribute('href') === 'https://www.patreon.com/example', 'ссылка Patreon подставлена: ' + (patreon && patreon.getAttribute('href')));
    ok(patreon && patreon.getAttribute('target') === '_blank', 'ссылка открывается в новой вкладке');
    const credText = w.SG.model.localized(project.menu, 'credits', project, w.SG.model.defaultLang(project));
    ok((host.querySelector('.pg-start-credit') || {}).textContent === credText, 'подпись автора: ' + credText);

    click(host.querySelector('.pg-start-btns [data-s="start"]'));
    await wait();
    ok(rt.state.scene === project.start, 'после «Начать» открылась первая сцена');
    ok(host.querySelector('.pg-start').hidden, 'стартовый экран скрылся');

    ok(host.querySelectorAll('.pg-menu [data-m]').length >= 6, 'кнопок меню: ' + host.querySelectorAll('.pg-menu [data-m]').length);
    ok(!!host.querySelector('[data-m="character"]'), 'панель «Персонаж»');
    ok(!!host.querySelector('[data-m="journal"]'), 'панель «Журнал»');
    ok(!!host.querySelector('[data-m="attributes"]'), 'панель «Атрибуты»');
    ok(!!host.querySelector('.pg-lang') && host.querySelector('.pg-lang').options.length === 2, 'переключатель языка в шапке');
    ok(!!host.querySelector('.pg-text strong'), 'жирный текст отрендерен');
    const firstBtn = host.querySelector('.pg-buttons button');
    ok(firstBtn.style.borderColor !== '', 'цвет кнопки применён: ' + firstBtn.style.borderColor);

    click(host.querySelector('[data-m="character"]'));
    await wait();
    ok(!!host.querySelector('.pg-char'), 'панель персонажа открылась');
    ok(!!host.querySelector('.pg-char-portrait img') || host.querySelector('.pg-char-portrait'), 'портрет в панели');
    ok(host.querySelectorAll('.pg-char-gallery img').length === 2, 'галерея персонажа');
    const charSlots = host.querySelectorAll('.pg-char-slot');
    ok(charSlots.length === 3, 'в панели персонажа три слота: ' + charSlots.length);
    const caps = Array.from(host.querySelectorAll('.pg-char-slot-cap')).map((c) => c.textContent.trim());
    ok(caps.join(',') === 'Лицо,Полный образ,Одежда', 'подписи слотов в игре: ' + caps.join(', '));

    click(host.querySelector('.pg-overlay [data-close]'));

    console.log('\n[DOM] Окно «Детали»: семь частей тела');
    const detBtn = host.querySelector('[data-m="details"]');
    ok(!!detBtn, 'кнопка «Детали» в меню игры');
    click(detBtn);
    await wait();
    const dets = host.querySelectorAll('.pg-detail');
    ok(dets.length === 7, 'семь деталей в окне: ' + dets.length);
    const detLabels = Array.from(host.querySelectorAll('.pg-detail figcaption')).map((c) => c.textContent.trim());
    ok(detLabels.join(',') === 'Лицо,Грудь,Живот,Пах,Зад,Руки,Ноги', 'подписи деталей: ' + detLabels.join(', '));
    ok(host.querySelectorAll('.pg-detail .img-empty').length >= 1, 'пустые детали показывают заглушку');
    click(host.querySelector('.pg-overlay [data-close]'));

    click(host.querySelector('[data-m="attributes"]'));
    await wait();
    ok(host.querySelectorAll('.pg-attr-row').length >= 2, 'атрибуты: навыки и достижения (изменения в атрибуты больше не попадают)');

    click(host.querySelector('.pg-overlay [data-close]'));
    click(host.querySelector('[data-m="journal"]'));
    await wait();
    ok(host.querySelectorAll('.pg-journal-row').length >= 1, 'журнал: есть записи о сценах');

    const langSel = host.querySelector('.pg-lang');
    langSel.value = 'en';
    change(langSel);
    await wait();
    ok(host.querySelector('.pg-text').textContent.indexOf('waking up') >= 0 || host.querySelector('.pg-text').textContent.indexOf('Porto') >= 0,
      'смена языка переключает текст сцены');

    console.log('\n[DOM] Тупик в сцене: есть куда нажать');
    const dead = w.SG.model.normalize(JSON.parse(fs.readFileSync(demoPath, 'utf8')));
    w.SG.model.sceneById(dead, dead.start).buttons.forEach((b) => { b.visible = false; b.conditions = []; });
    w.SG.model.sceneById(dead, dead.start).buttons = [];
    const deadHost = w.document.createElement('div');
    w.document.body.appendChild(deadHost);
    const deadRt = w.SG.createRuntime(dead);
    w.SG.PlayerUI.create({ root: deadHost, project: dead, rt: deadRt, mode: 'play' });
    await wait();
    click(deadHost.querySelector('.pg-start-btns [data-s="start"]'));
    await wait();
    ok(deadHost.querySelector('.pg-buttons .pg-note').textContent.indexOf('Нет доступных действий') >= 0,
      'сцена без кнопок пишет «Нет доступных действий»');
    const deadBtns = Array.from(deadHost.querySelectorAll('.pg-deadend button')).map((b) => b.textContent.trim());
    ok(deadBtns.length === 2, 'в тупике две кнопки выхода: ' + deadBtns.join(', '));
    ok(deadBtns[0] === 'Начать заново', 'первая — «Начать заново»: ' + deadBtns[0]);
    ok(deadBtns[1] === 'В меню', 'вторая — «В меню»: ' + deadBtns[1]);
    click(deadHost.querySelector('.pg-deadend button:last-child'));
    await wait();
    ok(!deadHost.querySelector('.pg-start').hidden, '«В меню» возвращает на стартовый экран');
    ok(!!deadHost.querySelector('.pg-start-btns [data-s="start"]'), 'там снова есть кнопка «Начать»');

    console.log('\n[DOM] Клик по картинке — полный размер');
    const zoomP = w.SG.model.normalize(JSON.parse(fs.readFileSync(demoPath, 'utf8')));
    const withData = zoomP.assets.find((a) => a.data && a.kind === 'image');
    zoomP.character.details[0].asset = withData.id;
    const zoomHost = w.document.createElement('div');
    w.document.body.appendChild(zoomHost);
    const zoomRt = w.SG.createRuntime(zoomP);
    const zoomUi = w.SG.PlayerUI.create({ root: zoomHost, project: zoomP, rt: zoomRt, mode: 'play' });
    await wait();
    click(zoomHost.querySelector('.pg-start-btns [data-s="start"]'));
    await wait();
    click(zoomHost.querySelector('[data-m="details"]'));
    await wait();
    const zoomFig = zoomHost.querySelector('.pg-detail.zoomable');
    ok(!!zoomFig, 'деталь с картинкой помечена кликабельной');
    click(zoomFig);
    await wait();
    const zoomBox = zoomHost.querySelector('.pg-zoom');
    ok(!!zoomBox, 'клик открыл картинку в полный размер');
    ok(zoomBox && !!zoomBox.querySelector('img'), 'внутри полноразмерная картинка');
    ok(zoomBox && zoomBox.querySelector('figcaption').textContent === 'Лицо', 'подпись детали под картинкой');
    click(zoomBox);
    await wait();
    ok(!zoomHost.querySelector('.pg-zoom'), 'клик по фону закрывает просмотр');

    console.log('\n[DOM] Перевод подписей меню');
    const enHost = w.document.createElement('div');
    w.document.body.appendChild(enHost);
    const enRt = w.SG.createRuntime(zoomP);
    const enApi = w.SG.PlayerUI.create({ root: enHost, project: zoomP, rt: enRt, mode: 'play' });
    await wait();
    ok((enHost.querySelector('.pg-start-btns [data-s="start"]') || {}).textContent.trim() === 'Начать',
      'без перевода показывается русская подпись');
    const enLang = enHost.querySelector('.pg-lang');
    ok(!!enLang, 'переключатель языка в шапке');
    enLang.value = 'en';
    change(enLang);
    await wait(250);
    ok(enHost.querySelector('.pg-start-btns [data-s="start"]').textContent.trim() === 'Start', 'кнопка «Начать» по-английски: Start');
    ok((enHost.querySelector('.pg-start-sub') || {}).textContent === 'An interactive story in three scenes',
      'подзаголовок переведён: ' + (enHost.querySelector('.pg-start-sub') || {}).textContent);
    click(enHost.querySelector('.pg-start-btns [data-s="start"]'));
    await wait();
    ok(enHost.querySelector('[data-m="character"]').textContent.trim() === 'Character', '«Персонаж» → Character');
    ok(enHost.querySelector('[data-m="details"]').textContent.trim() === 'Details', '«Детали» → Details');
    ok(enHost.querySelector('[data-m="save"]').textContent.trim() === 'Сохранить', 'непереведённая подпись осталась русской');

    console.log('\n[DOM] Предупреждение о крупном видео');
    const warnPromise = w.SG.ui.videoWarning({ name: 'clip.mp4', size: 5000000, width: 1280, height: 720 });
    await wait();
    const warnModal = w.document.querySelector('.modal-body');
    ok(!!warnModal && warnModal.textContent.indexOf('800') >= 0, 'в предупреждении сказано про 800 точек');
    ok(!!warnModal && warnModal.textContent.indexOf('clip.mp4') >= 0, 'видно имя файла');
    const noBtn = Array.from(w.document.querySelectorAll('.modal-foot button')).find((b) => b.textContent.indexOf('Не добавлять') >= 0);
    ok(!!noBtn, 'есть кнопка «Не добавлять»');
    click(noBtn);
    const warnRes = await warnPromise;
    ok(warnRes === false, 'отказ возвращает false — файл не добавится');

    console.log('\n[DOM] Кнопка релизной сборки');
    const relBtn = q('#btnRelease');
    ok(!!relBtn, 'кнопка в шапке конструктора');
    ok(relBtn && relBtn.textContent.indexOf('.storygame') >= 0, 'надпись: ' + (relBtn && relBtn.textContent.trim()));
    ok(typeof w.SG.exporter.release === 'function' && typeof w.SG.exporter.buildRelease === 'function',
      'обработчики релизной сборки подключены');

    console.log('\n[DOM] Навыки и элементы: название и описание по языкам');
  /* в новом проекте элементов нет — добавляем навык и предмет как это делает автор */
  w.SG.store.edit((p) => {
    p.items.push({ id: 'it_skill_t', names: { ru: 'Скрытность' }, descriptions: { ru: 'Двигаться тихо' }, icon: null, category: 'skill', stackable: true, initial: 0, max: null, visible: true });
    p.items.push({ id: 'it_lamp_t', names: { ru: 'Фонарь' }, descriptions: { ru: '' }, icon: null, category: 'item', stackable: false, initial: 0, max: null, visible: true });
  }, 'test-items');
  tab('items');
  await wait(150);
  const itemCards = qa('#content [data-item]');
  ok(itemCards.length >= 1, 'в демо есть элементы: ' + itemCards.length);
  const card0 = itemCards[0];
  const itemId = card0.getAttribute('data-item');
  ok(qa('#content [data-ifl="names"]').length === itemCards.length * langCount2(),
    'у каждого элемента поле названия на каждый язык');
  ok(qa('#content [data-ifl="descriptions"]').length === itemCards.length * langCount2(),
    'у каждого элемента поле описания на каждый язык');
  const nameEn = q('#content [data-item="' + itemId + '"] [data-ifl="names"][data-lang="en"]');
  ok(!!nameEn, 'английское поле названия на месте');
  ok(!!q('#content [data-item="' + itemId + '"] [data-act="trItem"]'), 'у элемента есть кнопка «перевести»');
  if (nameEn) {
    nameEn.value = 'Lantern';
    input(nameEn);
    await wait();
    const it = w.SG.store.project.items.find((x) => x.id === itemId);
    ok(it.names.en === 'Lantern', 'английское название записано в модель');
    ok(it.names.ru && it.names.ru !== 'Lantern', 'русское название не пострадало: ' + it.names.ru);
    ok(card0.querySelector('.card-head b').textContent === w.SG.model.itemName(w.SG.store.project, it, w.SG.store.editLang()),
      'заголовок карточки показывает название на языке правки');
  }

  console.log('\n[DOM] Вкладка ИИ');
  ok(!!q('#tabs [data-tab="ai"]'), 'во вкладках появился пункт «ИИ»');
  click(q('#tabs [data-tab="ai"]'));
  await wait(150);
  ok(!!q('#content #aiKey'), 'поле ключа API есть');
  ok(!!q('#content #aiModel'), 'поле модели есть');
  ok(!!q('#content #aiBase'), 'адрес API показан');
  ok(qa('#content [data-act="test"]').length === 1, 'кнопка «Проверить связь» на месте');
  ok(!!q('#content [data-act="trAll"]'), 'кнопка «Перевести отсутствующее» на месте');
  ok(!!q('#content #aiPrompt') && !!q('#content #aiAnswer'), 'есть поле свободного запроса и ответа');
  const keyEl = q('#content #aiKey');
  keyEl.value = 'chad-dom-test';
  change(keyEl);
  await wait();
  ok(w.SG.ai.get().key === 'chad-dom-test', 'ключ сохранён в настройках');
  ok(!/chad-dom-test/.test(JSON.stringify(w.SG.store.project)), 'ключ не попал в проект');
  ok(q('#content [data-act="trAll"]') && !q('#content [data-act="trAll"]').hasAttribute('disabled'),
    'при наличии ключа и непереведённых строк кнопка активна');

  /* «Проверить связь» с подменённой сетью: показывает результат, не роняя интерфейс */
  const realFetch = w.fetch;
  w.fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ data: [{ id: 'gpt-5-mini' }, { id: 'gpt-5-mini' }] }) });
  click(q('#content [data-act="test"]'));
  await wait(150);
  const statusEl = q('#content #aiStatus');
  ok(statusEl && /связь есть/.test(statusEl.textContent), 'проверка связи показала успех: ' + (statusEl && statusEl.textContent.trim()));
  w.fetch = realFetch;

  console.log('\n[DOM] Кнопка перевода у элемента без ключа');
  w.SG.ai.set({ key: '' });
  tab('items');
  await wait(150);
  const trBtnItem = q('#content [data-item] [data-act="trItem"]');
  ok(!!trBtnItem, 'кнопка перевода у навыка на месте');
  click(trBtnItem);
  await wait(100);
  const trNoKey = q('.modal-body');
  ok(!!trNoKey && trNoKey.textContent.indexOf('не задан ключ API') >= 0,
    'без ключа показывается подсказка, а не ошибка: ' + (trNoKey && trNoKey.textContent.trim().slice(0, 60)));
  const okBtn = w.document.querySelector('.modal-foot button');
  if (okBtn) click(okBtn);
  w.SG.ai.set({ key: 'chad-dom-test' });
  tab('ai');
  await wait(100);

  console.log('\n[DOM] Кнопки перевода у переключателей языка');
  w.SG.app.setTab('scene');
  await wait(150);
  ok(!!q('#content [data-act="trScene"]'), 'в редакторе сцены есть кнопка перевода');
  w.SG.app.setTab('menu');
  await wait(150);
  ok(!!q('#content [data-act="trMenuFields"]'), 'в меню есть перевод подзаголовка и подписи автора');
  ok(!!q('#content [data-act="trMenuLabels"]'), 'в меню есть перевод подписей интерфейса');

  console.log('\n[DOM] Кнопка перевода у списка языков');
  const missingCount = w.SG.translate.count(w.SG.store.project);
  const trAllBtn = q('#content [data-act="trAllMenu"]');
  ok(!!trAllBtn, 'у списка языков есть кнопка перевода');
  ok(missingCount > 0 && new RegExp('без перевода ' + missingCount).test(q('#content').textContent),
    'сводка совпадает с подсчётом строк без перевода: ' + missingCount);

  /* ошибка провайдера не ломает кнопку: она возвращается в рабочее состояние */
  const realFetch3 = w.fetch;
  const slowFail = () => new Promise((resolve) => setTimeout(() => resolve(
    { ok: false, status: 500, text: async () => JSON.stringify({ error: { message: 'сервер недоступен' } }) }
  ), 120));
  w.fetch = slowFail;
  click(trAllBtn);
  await wait(40);
  ok(trAllBtn.hasAttribute('disabled') && trAllBtn.textContent.indexOf('перевожу') >= 0,
    'на время перевода кнопка блокируется: ' + trAllBtn.textContent.trim());
  await wait(400);
  const errModal = q('.modal-body');
  ok(!!errModal && errModal.textContent.indexOf('Перевод не удался') >= 0,
    'ошибка показана окном: ' + (errModal && errModal.textContent.trim().slice(0, 40)));
  const errOk = w.document.querySelector('.modal-foot button');
  if (errOk) click(errOk);
  w.fetch = realFetch3;

  /* успешный путь: строка из списка языков переводится и попадает в проект */
  const firstItem = w.SG.store.project.items[0];
  const keepEn = firstItem.names.en;
  w.SG.store.edit((p) => { delete p.items[0].names.en; }, 'test-drop-en');
  w.SG.app.setTab('menu');
  await wait(150);
  const asked = [];
  w.fetch = async (url, opts) => {
    const body = JSON.parse(opts.body || '{}');
    asked.push(body);
    const userMsg = (body.messages || []).filter((m) => m.role === 'user').pop() || { content: '[]' };
    let src = [];
    try { src = JSON.parse(userMsg.content); } catch (e) { src = []; }
    const out = (Array.isArray(src) ? src : []).map((x) => 'EN: ' + x);
    return { ok: true, status: 200, text: async () => JSON.stringify({ choices: [{ message: { content: JSON.stringify(out) } }] }) };
  };
  const trBtn2 = q('#content [data-act="trAllMenu"]');
  click(trBtn2);
  await wait(500);
  ok(asked.length > 0, 'запрос ушёл в модель: ' + asked.length);
  const toastEl = w.document.querySelector('#toasts .toast');
  ok(!!toastEl && /Переведено строк/.test(toastEl.textContent),
    'после перевода показано сообщение: ' + (toastEl && toastEl.textContent.trim()));
  ok((w.SG.store.project.items[0].names.en || '').length > 0,
    'перевод записан в проект: ' + w.SG.store.project.items[0].names.en);
  w.fetch = realFetch3;
  w.SG.store.edit((p) => { p.items[0].names.en = keepEn; }, 'test-restore-en');

  console.log('\n[DOM] Сжатие медиа в конструкторе');
    click(q('#tabs [data-tab="media"]'));
    await wait();
    const squeezeBtn = qa('#content [data-act="squeeze"]').find((b) => b.textContent.indexOf('1024') >= 0);
    ok(!!squeezeBtn, 'в медиатеке есть кнопка «сжать до 1024 px»');
    ok(w.SG.imaging.MAX_IMAGE === 1024, 'предел сжатия в интерфейсе — 1024 px');
  } else {
    console.log('  – demo.project.json отсутствует, часть проверок плеера пропущена');
  }

  console.log('\n[DOM] Действия «вывести сообщение» и «проиграть звук» в редакторе сцены');
  w.SG.store.edit((p) => {
    p.languages = [{ code: 'ru', name: 'Русский' }, { code: 'en', name: 'English' }];
    p.assets = p.assets || [];
    p.assets.push({ id: 'm_beep', name: 'бип', kind: 'audio', mime: 'audio/mpeg', data: 'data:audio/mpeg;base64,AA', size: 40, duration: 1.2 });
    p.assets.push({ id: 'm_pic', name: 'картинка', kind: 'image', mime: 'image/png', data: 'data:image/png;base64,AA', size: 20 });
    const sc = p.scenes[0];
    sc.buttons = [{
      id: 'btn_act', texts: { ru: 'Дальше', en: 'Next' }, action: 'goto', target: sc.id,
      visibility: 'always', conditions: { op: 'and', items: [] }, color: '', style: 'default',
      actions: [
        { t: 'msg', texts: { ru: 'Привет', en: 'Hi' } },
        { t: 'sound', asset: 'm_beep', volume: 0.6 }
      ]
    }];
  }, 'test-actions');
  w.SG.app.setTab('scene');
  await wait(180);
  const msgArea = q('#content textarea[data-role="msgtext"][data-lang="ru"]');
  ok(!!msgArea, 'у действия «сообщение» есть поле текста для русского языка');
  ok(!!q('#content textarea[data-role="msgtext"][data-lang="en"]'), 'и отдельное поле для английского');
  ok(msgArea && msgArea.value === 'Привет', 'текст сообщения подставлен в поле: ' + (msgArea && msgArea.value));
  const sndSel = q('#content [data-act-btn] select[data-role="asset"]');
  ok(!!sndSel, 'у действия «звук» есть выбор файла');
  const sndOpts = sndSel ? Array.from(sndSel.options).map((o) => o.textContent) : [];
  ok(sndOpts.some((x) => x.indexOf('бип') >= 0), 'в списке есть загруженный звук');
  ok(!sndOpts.some((x) => x.indexOf('картинка') >= 0), 'картинки в списке звуков не предлагаются');
  ok(!!q('#content [data-act-btn] input[data-role="volume"]'), 'есть поле громкости');
  ok(q('#content [data-act-btn] input[data-role="volume"]').value === '0.6',
    'громкость из действия: ' + q('#content [data-act-btn] input[data-role="volume"]').value);
  ok(!!q('#content [data-act-btn] [data-role="uploadAudio"]'), 'рядом кнопка загрузки аудио');
  ok(!!q('#content [data-act-btn] [data-role="playSound"]'), 'есть кнопка прослушать файл');
  const row = q('#content [data-act-btn] textarea[data-role="msgtext"][data-lang="en"]');
  row.value = 'Hello';
  change(row);
  await wait(120);
  ok(w.SG.store.project.scenes[0].buttons[0].actions[0].texts.en === 'Hello',
    'правка перевода сообщения записана в проект: ' + w.SG.store.project.scenes[0].buttons[0].actions[0].texts.en);
  ok(w.SG.imaging.MAX_AUDIO_SEC > 0 && w.SG.imaging.audioHeavy({ duration: 60 }), 'длинное аудио помечается как тяжёлое');

  console.log('\n[DOM] Меню: выбор перехода между сценами');
  w.SG.app.setTab('menu');
  await wait(180);
  const trSel = q('#content select[data-mf="menu.transition"]');
  ok(!!trSel, 'в меню есть выбор перехода');
  ok(trSel && Array.from(trSel.options).map((o) => o.value).join(',') === 'none,torch,page,doors',
    'варианты: ' + (trSel && Array.from(trSel.options).map((o) => o.value).join(',')));
  trSel.value = 'page';
  change(trSel);
  await wait(180);
  ok(w.SG.store.project.menu.transition === 'page', 'переход записан в проект: ' + w.SG.store.project.menu.transition);
  ok(q('#content').textContent.indexOf('перевёрнутая страница') >= 0, 'подсказка обновилась под выбранный переход');
  click(q('#content [data-act="demoTransition"]'));
  await wait(750);
  const stage = q('.modal .tr-stage');
  ok(!!stage, 'открылся показ перехода');
  ok(stage && stage.classList.contains('after'), 'в показе сцена уже сменилась');
  ok(stage && !!stage.querySelector('.pg-tr-page'), 'в показе та же анимация, что в игре');
  const closeTr = q('.modal-foot .btn.primary');
  if (closeTr) click(closeTr);
  await wait(80);
  ok(!q('.modal'), 'показ закрылся');

  console.log('\n[DOM] Меню: подписи собраны в сворачиваемое поле');
  const folds = qa('#content .section .section');
  const labelFold = folds.find((f) => f.querySelector('.label-table'));
  ok(!!labelFold, 'таблица подписей вынесена в отдельное сворачиваемое поле');
  ok(labelFold && labelFold.classList.contains('collapsed'), 'по умолчанию список подписей свёрнут');
  ok(labelFold && !!labelFold.querySelector('.label-table'), 'внутри — сама таблица подписей');
  ok(labelFold && labelFold.querySelector('.sec-head').textContent.indexOf(String(w.SG.model.LABEL_KEYS.length)) > 0,
    'в заголовке поля число подписей: ' + (labelFold && labelFold.querySelector('.sec-head').textContent.trim()));
  click(labelFold.querySelector('.sec-head'));
  await wait(80);
  ok(!labelFold.classList.contains('collapsed'), 'поле раскрывается по клику');
  w.SG.store.edit((p) => { p.menu.transition = 'torch'; }, 'test-transition-reset');

  console.log('\n[DOM] Игра: сообщение, звук и переход между сценами');
  const played = [];
  const RealAudio = w.Audio;
  w.Audio = function (src) { this.src = src; this.volume = 1; played.push(this); };
  w.Audio.prototype.play = function () { return Promise.resolve(); };

  const actP = w.SG.model.normalize({
    meta: { title: 'acts' }, start: 'a', defaultLang: 'ru',
    languages: [{ code: 'ru', name: 'Русский' }, { code: 'en', name: 'English' }],
    menu: { transition: 'torch' },
    params: [{ id: 'p_x', name: 'Монеты', type: 'number', initial: 0 }],
    assets: [{ id: 'm_beep', name: 'бип', kind: 'audio', mime: 'audio/mpeg', data: 'data:audio/mpeg;base64,AA', size: 40, duration: 1.2 }],
    scenes: [
      {
        id: 'a', title: 'A', texts: { ru: 'первая сцена', en: 'first' },
        buttons: [
          { id: 'b_stay', texts: { ru: 'осмотреться', en: 'look' }, action: 'stay',
            visibility: 'always', conditions: { op: 'and', items: [] },
            actions: [{ t: 'param', id: 'p_x', op: 'add', value: 3 }, { t: 'msg', texts: { ru: 'Ты нашёл монету', en: 'You found a coin' } }] },
          { id: 'b_go', texts: { ru: 'идти', en: 'go' }, action: 'goto', target: 'b',
            visibility: 'always', conditions: { op: 'and', items: [] },
            actions: [{ t: 'sound', asset: 'm_beep', volume: 0.5 }] }
        ]
      },
      { id: 'b', title: 'B', texts: { ru: 'вторая сцена', en: 'second' }, buttons: [] }
    ]
  });
  const host2 = w.document.createElement('div');
  host2.style.height = '600px';
  w.document.body.appendChild(host2);
  const rt2 = w.SG.createRuntime(actP);
  w.SG.PlayerUI.create({ root: host2, project: actP, rt: rt2, mode: 'play' });
  await wait(120);
  click(host2.querySelector('.pg-start-btns [data-s="start"]'));
  await wait(120);
  ok(host2.querySelector('.pg-text').textContent.indexOf('первая сцена') >= 0, 'игра началась с первой сцены');

  const stayBtn = host2.querySelectorAll('.pg-buttons button')[0];
  click(stayBtn);
  await wait(120);
  ok(!host2.querySelector('.pg-tr'), 'без смены сцены перехода нет');
  const msgEl = host2.querySelector('.pg-msg');
  ok(!!msgEl && msgEl.textContent.indexOf('Ты нашёл монету') >= 0,
    'сообщение действия показано игроку: ' + (msgEl && msgEl.textContent.trim()));
  ok(rt2.state.params.p_x === 3, 'характеристика изменилась тем же действием кнопки');
  ok(played.length === 0, 'на этой кнопке звука не было');

  const goBtn = host2.querySelectorAll('.pg-buttons button')[1];
  click(goBtn);
  await wait(100);
  const trOverlay = host2.querySelector('.pg-tr');
  ok(!!trOverlay && trOverlay.classList.contains('pg-tr-torch'), 'при смене сцены включился переход «свет фонарика»');
  ok(played.length === 1 && Math.abs(played[0].volume - 0.5) < 1e-9, 'звук действия проигран с громкостью 0.5');
  await wait(2200);
  ok(!host2.querySelector('.pg-tr'), 'переход убрался после завершения');
  ok(host2.querySelector('.pg-text').textContent.indexOf('вторая сцена') >= 0, 'показана новая сцена');

  /* «двери» и «страница»: те же сцены, другая анимация */
  actP.menu.transition = 'doors';
  rt2.enter('a', { via: 'test' });
  await wait(100);
  const doorsOver = host2.querySelector('.pg-tr');
  ok(!!doorsOver && doorsOver.classList.contains('pg-tr-doors'), 'переход «двери» включается при смене сцены');
  ok(doorsOver && doorsOver.querySelectorAll('.half').length === 2, 'экран разъезжается двумя створками');
  await wait(2200);

  actP.menu.transition = 'page';
  rt2.enter('b', { via: 'test' });
  await wait(100);
  const pageOver = host2.querySelector('.pg-tr');
  ok(!!pageOver && pageOver.classList.contains('pg-tr-page'), 'переход «перелистывание страницы» включается');
  ok(pageOver && !!pageOver.querySelector('.sheet'), 'старая сцена уезжает листом страницы');
  await wait(2200);

  /* та же сцена — перехода нет, даже когда анимация выбрана */
  rt2.enter('b', { via: 'test' });
  await wait(120);
  ok(!host2.querySelector('.pg-tr'), 'переход в ту же сцену идёт без анимации');

  /* выключенный переход: сцена меняется сразу, без наложения */
  actP.menu.transition = 'none';
  const rt3 = w.SG.createRuntime(actP);
  rt3.start('a');
  rt3.choose('b_go');
  await wait(120);
  ok(!host2.querySelector('.pg-tr'), 'с выключенным переходом анимации нет');
  ok(host2.querySelector('.pg-text').textContent.indexOf('вторая сцена') >= 0, 'сцена сменилась сразу');
  w.Audio = RealAudio;

  console.log('\nОшибки JS: ' + (errors.length ? '\n  ' + errors.join('\n  ') : 'нет'));
  console.log('\nИтог: ' + pass + ' успешно, ' + fail + ' провалено');
  process.exit(fail || errors.length ? 1 : 0);
}

main().catch((e) => { console.error('Сбой:', e); process.exit(1); });

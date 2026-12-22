/* Доработки конструктора 1.5.11 (11 пунктов):
   1) поиск по предметам в действии;
   2) читаемые имена файлов по локациям + кнопка «переименовать по локациям»;
   3) «Изменения» — отдельная вкладка вместо изменений-предметов;
   4) новая сцена появляется в центре видимой области карты;
   5) сцены и главы переставляются перетаскиванием в списке слева;
   6) инвентарь плеера: пустая иконка больше не раздувает строку;
   7) группы действий сворачиваются;
   8) проверка «ресурс нигде не используется» не касается предметов;
   9) повторная загрузка файла с тем же именем использует существующий ресурс;
   10) действие «показать картинку» считается использованием файла;
   11) кнопка «Обработать через ИИ» в тексте сцены + промт во вкладке «ИИ».
   node tools/test_features23.js */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  ✔ ' + l); } else { fail++; console.log('  ✘ ' + l); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms || 70));
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function memStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(String(k)) ? map.get(String(k)) : null),
    setItem: (k, v) => { map.set(String(k), String(v)); },
    removeItem: (k) => { map.delete(String(k)); },
    clear: () => map.clear(),
    key: (i) => Array.from(map.keys())[i] ?? null,
    get length() { return map.size; }
  };
}

(async function () {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push('jsdomError: ' + e.message));
  vc.on('console', (...a) => { if (a[0] === 'error' || a[0] === 'jsdomError') errors.push(a.join(' ')); });
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', resources: 'usable',
    url: 'file://' + path.join(root, 'index.html'),
    pretendToBeVisual: true, virtualConsole: vc,
    beforeParse: (w0) => {
      Object.defineProperty(w0, 'localStorage', { value: memStorage(), configurable: true });
      Object.defineProperty(w0, 'sessionStorage', { value: memStorage(), configurable: true });
      w0.alert = () => { };
      w0.confirm = () => true;
    }
  });
  const w = dom.window;
  await new Promise((res) => { w.addEventListener('load', res); setTimeout(res, 5000); });
  await wait(350);

  const SG = w.SG, M = SG.model, UI = SG.ui;
  const doc = w.document;
  const q = (s) => doc.querySelector(s);
  const qa = (s) => Array.from(doc.querySelectorAll(s));
  const click = (el) => { if (!el) throw new Error('элемент не найден для клика'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); };
  const change = (el, value, opts) => {
    if (!el) throw new Error('поле не найдено для change');
    if (value !== undefined) el.value = value;
    if (opts && opts.checked !== undefined) el.checked = opts.checked;
    el.dispatchEvent(new w.Event('change', { bubbles: true }));
  };
  const input = (el, value) => {
    if (!el) throw new Error('поле не найдено для input');
    el.value = value;
    el.dispatchEvent(new w.Event('input', { bubbles: true }));
  };
  const tab = async (name) => { click(q('#tabs button[data-tab="' + name + '"]')); await wait(140); };
  const host = () => doc.getElementById('content');

  function fresh(mut) {
    const p = M.newProject('Проверка 1.5.11');
    if (mut) mut(p);
    SG.app.applyProject(M.normalize(p));
    return SG.store.project;
  }
  const img = (id, name, extra) => Object.assign({ id: id, name: name, kind: 'image', mime: 'image/png', data: PNG, size: 70, hasAlpha: true }, extra || {});

  /* ================= 1. Поиск предмета в действии ================= */
  console.log('\n[1] Выбор предмета в действии: фильтр по фрагменту названия/id');
  fresh((p) => {
    for (let i = 1; i <= 24; i++) p.items.push({ id: 'it_grass_' + i, names: { ru: 'Трава №' + i }, category: 'item', initial: 0 });
    p.items.push({ id: 'it_key_gold', names: { ru: 'Золотой ключ' }, category: 'item', initial: 0 });
    p.items.push({ id: 'it_key_silver', names: { ru: 'Серебряный ключ' }, category: 'item', initial: 1 });
    p.items.push({ id: 'it_rope', names: { ru: 'Верёвка' }, category: 'item', initial: 0 });
  });
  const project = SG.store.project;
  const actHost = doc.createElement('div');
  doc.body.appendChild(actHost);
  const actList = [{ t: 'item', id: 'it_key_silver', op: 'give', value: 1, texts: {} }];
  UI.actionList(actHost, actList, { project: project, onChange: () => { } });
  let filter = actHost.querySelector('[data-role="idFilter"]');
  let sel = actHost.querySelector('select[data-role="id"]');
  const refresh = () => { filter = actHost.querySelector('[data-role="idFilter"]'); sel = actHost.querySelector('select[data-role="id"]'); };
  const found = () => Array.from(sel.options).filter((o) => o.value).map((o) => o.textContent);
  ok(!!filter && filter.className.indexOf('act-item-search') >= 0, 'у выбора предмета в действии есть поле поиска');
  ok(!!sel && sel.getAttribute('data-filterable') === '1', 'выпадающий список предмета помечен как фильтруемый');
  const allOpts = Array.from(sel.options).map((o) => o.textContent);
  ok(allOpts.length === 28, 'в списке все 28 предметов до фильтрации: ' + allOpts.length);
  input(filter, 'ключ');
  let opts = Array.from(sel.options).map((o) => o.textContent);
  ok(opts.length === 2 && opts.every((t) => /ключ/i.test(t)), 'по фрагменту «ключ» остались только 2 ключа: ' + opts.join(', '));
  ok(sel.value === 'it_key_silver', 'выбранный предмет сохранился, если он подходит под фильтр');
  ok((actHost.querySelector('[data-role="idCount"]') || {}).textContent.indexOf('2') >= 0, 'показан счётчик найденных: 2');
  input(filter, 'верёв');
  opts = found();
  ok(opts.length === 1 && opts[0] === 'Верёвка', 'по фрагменту «верёв» найдена только «Верёвка»');
  ok(sel.value === '', 'если выбранный предмет не подходит, показывается подсказка «выберите»');
  change(sel, 'it_rope');
  ok(actList[0].id === 'it_rope', 'после выбора из отфильтрованного списка действие получило нужный предмет');
  refresh();
  ok(filter.value === '' && sel.value === 'it_rope', 'после выбора строка действия показывает выбранный предмет, поиск очищен');
  input(filter, 'it_key_gold');
  opts = found();
  ok(opts.length === 1 && opts[0] === 'Золотой ключ', 'поиск работает и по id предмета: ' + opts.join(', '));
  input(filter, 'нет-такого');
  ok(Array.from(sel.options).map((o) => o.textContent).some((t) => /не найдено/.test(t)), 'при отсутствии совпадений показывается «не найдено»');
  ok(found().length === 0, 'при отсутствии совпадений в списке нет предметов');
  input(filter, '');
  ok(sel.options.length === 28, 'очистка поиска возвращает весь список');
  ok(filter.placeholder.indexOf('поиск') >= 0, 'подсказка в поле поиска объясняет назначение');

  /* ================= 2. Имена файлов по локациям ================= */
  console.log('\n[2] Имена файлов по локациям и кнопка «переименовать по локациям»');
  let p2 = fresh((p) => {
    p.chapters = [];
    p.assets = [
      img('a_bg1', 'sora_edit_1797529220_325abde1.png'),
      img('a_img1', 'sora_edit_1797529221_aa11bb22.png'),
      img('a_unused', 'unused_art.png'),
      img('a_shared', 'shared_bg.png'),
      img('a_icon', 'sora_icon.png'),
      { id: 'a_video', name: 'clip_17975.mp4', kind: 'video', mime: 'video/mp4', data: 'data:video/mp4;base64,AA', size: 10 }
    ];
    p.scenes = [
      { id: 's1', title: 'Портовый склад', texts: { ru: 'Склад' }, chapter: null,
        media: { bg: { asset: 'a_bg1', fit: 'cover', opacity: 1 }, audio: { asset: null },
          images: [{ asset: 'a_img1', x: 50, y: 50, w: 40, fit: 'contain' }],
          videos: [{ asset: 'a_video', fallback: null }] }, buttons: [] },
      { id: 's2', title: 'Порт', texts: { ru: 'Порт' }, chapter: null,
        media: { bg: { asset: 'a_shared', fit: 'cover', opacity: 1 }, audio: { asset: null }, images: [], videos: [] }, buttons: [] },
      { id: 's3', title: 'Рынок', texts: { ru: 'Рынок' }, chapter: null,
        media: { bg: { asset: 'a_shared', fit: 'cover', opacity: 1 }, audio: { asset: null }, images: [], videos: [] }, buttons: [] }
    ];
    p.start = 's1';
    p.items = [{ id: 'it_lamp', names: { ru: 'Лампа' }, category: 'item', icon: 'a_icon', initial: 0 }];
  });
  let n = M.renameAssetsByLocations(p2);
  const byId = (id) => p2.assets.find((a) => a.id === id);
  ok(n === 4, 'переименовано 4 файла, занятых в сценах: ' + n);
  ok(byId('a_bg1').name === 'Портовый склад.png', 'фон получил имя локации с расширением: ' + byId('a_bg1').name);
  ok(byId('a_img1').name === 'Портовый склад — иллюстрация.png', 'иллюстрация получила имя локации с уточнением: ' + byId('a_img1').name);
  ok(byId('a_video').name === 'Портовый склад — видео.mp4', 'видео получило имя локации, расширение сохранено: ' + byId('a_video').name);
  ok(byId('a_shared').name === 'Порт, Рынок.png', 'общий файл двух сцен назван по обеим локациям: ' + byId('a_shared').name);
  ok(byId('a_unused').name === 'unused_art.png', 'файл, не занятый в сценах, не тронут');
  ok(byId('a_icon').name === 'sora_icon.png', 'иконка предмета не переименовывается в имя локации');
  ok(p2.scenes[0].media.bg.asset === 'a_bg1' && p2.scenes[0].media.images[0].asset === 'a_img1', 'ссылки сцен на файлы не изменились');
  ok(M.renameAssetsByLocations(p2) === 0, 'повторный запуск ничего не переименовывает');
  /* коллизия имён: файл с таким именем уже есть и не в сцене */
  let p2c = fresh((p) => {
    p.assets = [img('b_bg', 'x.png'), img('b_other', 'Склад.png')];
    p.scenes = [{ id: 'sb', title: 'Склад', texts: { ru: 'т' }, media: { bg: { asset: 'b_bg', fit: 'cover', opacity: 1 }, audio: {}, images: [], videos: [] }, buttons: [] }];
    p.start = 'sb';
  });
  M.renameAssetsByLocations(p2c);
  ok(p2c.assets[0].name === 'Склад (2).png', 'при совпадении имён добавляется (2): ' + p2c.assets[0].name);
  ok(p2c.assets[1].name === 'Склад.png', 'уже существующий файл с таким именем не пострадал');
  /* кнопка в медиатеке */
  await tab('media');
  const renBtn = q('#content [data-act="renameByScenes"]');
  ok(!!renBtn, 'в медиатеке есть кнопка переименования по локациям');
  ok(renBtn && /переименовать по локациям/i.test(renBtn.textContent), 'подпись кнопки: ' + (renBtn && renBtn.textContent.trim()));
  fresh((p) => {
    p.assets = [img('m_bg', 'sora_edit_123.png')];
    p.scenes = [{ id: 'sm', title: 'Старый маяк', texts: { ru: 'т' }, media: { bg: { asset: 'm_bg', fit: 'cover', opacity: 1 }, audio: {}, images: [], videos: [] }, buttons: [] }];
    p.start = 'sm';
  });
  await tab('media');
  click(q('#content [data-act="renameByScenes"]'));
  await wait(140);
  ok(SG.store.project.assets[0].name === 'Старый маяк.png', 'клик по кнопке переименовал файл по локации: ' + SG.store.project.assets[0].name);
  ok((q('#content [data-asset="m_bg"] .nm') || {}).textContent === 'Старый маяк.png', 'карточка файла в медиатеке сразу показывает новое имя');
  /* загрузка нового файла прямо в сцену — имя по названию локации */
  fresh((p) => {
    p.assets = [];
    p.scenes = [{ id: 'su', title: 'Новая локация', texts: { ru: 'т' }, media: { bg: { asset: null, fit: 'cover', opacity: 1 }, audio: {}, images: [], videos: [] }, buttons: [] }];
    p.start = 'su';
  });
  await tab('scene');
  const fakeAsset = img('m_fresh', 'sora_edit_999.png');
  const list = [fakeAsset]; list.created = [fakeAsset]; list.reused = [];
  const origUpload = SG.ui.uploadMedia;
  SG.store.edit((p) => { p.assets.push(fakeAsset); }, 'test-asset');
  SG.ui.uploadMedia = () => Promise.resolve(list);
  click(q('#content [data-upload="scene-bg"]'));
  await wait(140);
  SG.ui.uploadMedia = origUpload;
  const scU = SG.store.project.scenes[0];
  ok(scU.media.bg.asset === 'm_fresh', 'загруженный файл выбран фоном сцены');
  ok(SG.store.project.assets.find((a) => a.id === 'm_fresh').name === 'Новая локация.png', 'новый файл сцены назван по локации: ' + SG.store.project.assets.find((a) => a.id === 'm_fresh').name);

  /* ================= 3. Изменения — отдельная вкладка ================= */
  console.log('\n[3] «Изменения» — отдельная вкладка, правила меняют персонажа по условию');
  fresh((p) => {
    p.assets = [img('c_face', 'Новое лицо.png'), img('c_full', 'Новый образ.png'), img('c_cloth', 'Новая одежда.png'), img('c_detail', 'Шрам.png')];
    p.items = [{ id: 'it_torch', names: { ru: 'Факел' }, category: 'item', initial: 0 }];
    p.params = [{ id: 'p_hp', name: 'Здоровье', names: {}, type: 'number', initial: 3, min: 0, max: 10 }];
    p.character = Object.assign(M.defaultCharacter(), {
      name: 'Герой', role: 'Странник', description: 'Исходное описание.',
      portraitAsset: 'c_face0', fullAsset: null, clothingAsset: null,
      details: [{ id: 'face', label: 'Лицо', asset: null }, { id: 'chest', label: 'Грудь', asset: null }]
    });
    p.character.portraitAsset = null;
    p.changes = [];
    p.scenes = [{ id: 'cs1', title: 'Сцена', texts: { ru: 'т' }, buttons: [] }];
    p.start = 'cs1';
  });
  ok(!!q('#tabs button[data-tab="changes"]') && /Изменения/.test(q('#tabs button[data-tab="changes"]').textContent), 'во вкладках появился пункт «Изменения»');
  ok(M.ITEM_CATEGORIES.every((c) => c.id !== 'status'), 'категории «Изменения» среди предметов больше нет');
  ok(SG.act.types.every((t) => t.id !== 'status'), 'действия «Изменить изменение» в редакторе действий больше нет');
  await tab('items');
  const catSel = q('#content [data-if="category"]');
  ok(catSel && !Array.from(catSel.options).some((o) => o.value === 'status'), 'в карточке предмета нельзя выбрать устаревшую категорию «Изменения»');
  await tab('changes');
  ok(/Изменения персонажа/.test(q('#content h2').textContent), 'вкладка открывает раздел «Изменения персонажа»');
  ok(!!q('#content [data-act="addChange"]'), 'есть кнопка «+ изменение»');
  click(q('#content [data-act="addChange"]'));
  await wait(140);
  const p3 = SG.store.project;
  ok(p3.changes.length === 1, 'кнопка добавляет правило изменения');
  let card = q('#content [data-change="' + p3.changes[0].id + '"]');
  ok(!!card, 'карточка правила отрисована');
  ok(!!card.querySelector('[data-ch-rule="name"]') && !!card.querySelector('[data-ch-rule="enabled"]'), 'у правила есть название и переключатель «действует»');
  ok(!!card.querySelector('[data-ch-cond]') && !!card.querySelector('[data-ch-cond] .cond-editor, [data-ch-cond][data-cond-host]'), 'у правила есть редактор условия');
  ok(!!card.querySelector('select[data-ch-field="portrait"]') && !!card.querySelector('select[data-ch-field="full"]') && !!card.querySelector('select[data-ch-field="clothing"]'), 'есть поля лица, полного образа и одежды');
  ok(!!card.querySelector('[data-ch-detail="face"]') && !!card.querySelector('[data-ch-detail="chest"]'), 'есть поля деталей персонажа');
  ok(!!card.querySelector('[data-ch-field="name"]') && !!card.querySelector('[data-ch-field="role"]'), 'есть поля имени и роли');
  ok(!!card.querySelector('[data-ch-desc="ru"]'), 'есть поле описания персонажа');
  const ch0 = p3.changes[0];
  change(card.querySelector('[data-ch-rule="name"]'), 'Оборотень');
  ok(ch0.name === 'Оборотень' && /Оборотень/.test(q('#content [data-change="' + ch0.id + '"] [data-ch-rule="name"]').value), 'название правила сохраняется');
  change(card.querySelector('select[data-ch-field="portrait"]'), 'c_face');
  ok(ch0.fields.portrait === 'c_face', 'выбранное лицо записано в правило');
  change(card.querySelector('select[data-ch-field="clothing"]'), 'c_cloth');
  ok(ch0.fields.clothing === 'c_cloth', 'выбранная одежда записана в правило');
  ok(!('full' in ch0.fields), 'невыбранное поле «полный образ» в правило не попадает — не меняется');
  change(card.querySelector('[data-ch-field="name"]'), 'Тень');
  ok(ch0.fields.name === 'Тень', 'новое имя персонажа записано');
  change(card.querySelector('[data-ch-detail="face"]'), 'c_detail');
  ok(ch0.fields.details && ch0.fields.details.face === 'c_detail', 'новая деталь «Лицо» записана');
  change(card.querySelector('[data-ch-desc="ru"]'), 'Он стал тенью.');
  ok(ch0.fields.description && ch0.fields.description.ru === 'Он стал тенью.', 'новое описание персонажа записано');
  change(card.querySelector('[data-ch-field="name"]'), '');
  ok(!('name' in ch0.fields), 'очищенное поле убирается из правила (значит, не меняется)');
  change(card.querySelector('[data-ch-field="name"]'), 'Тень');
  /* условие: добавляем строку через редактор условия */
  const addCondBtn = card.querySelector('[data-ch-cond] [data-act="addCond"]');
  ok(!!addCondBtn, 'в условии правила есть кнопка добавления условия');
  click(addCondBtn);
  await wait(80);
  ok(p3.changes[0].cond.items.length === 1, 'условие добавлено в правило: ' + p3.changes[0].cond.items.length);
  SG.store.edit(() => { p3.changes[0].cond = { op: 'and', items: [{ t: 'param', id: 'p_hp', cmp: '<=', value: 2 }] }; }, 'test-cond');
  /* второе правило: порядок и выключение */
  click(q('#content [data-act="addChange"]'));
  await wait(140);
  ok(SG.store.project.changes.length === 2, 'добавлено второе правило');
  SG.store.edit((p) => {
    p.changes[0].name = 'Первое';
    p.changes[1].name = 'Второе';
    p.changes[1].enabled = false;
    p.changes[1].fields = { full: 'c_full' };
    p.changes[0].fields.full = undefined;
    delete p.changes[0].fields.full;
  }, 'test-two');
  click(q('#content [data-act="addChange"]'));
  await wait(120);
  SG.store.edit((p) => { SG.store.project.changes.pop(); p.changes = p.changes.slice(0, 2); p.changes[0].name = 'Первое'; p.changes[1].name = 'Второе'; }, 'test-two-back');
  await tab('changes');
  card = q('#content [data-change="' + SG.store.project.changes[0].id + '"]');
  click(card.querySelector('[data-act="chDown"]'));
  await wait(120);
  ok(SG.store.project.changes[0].name === 'Второе' && SG.store.project.changes[1].name === 'Первое', 'кнопка «Ниже» меняет порядок правил');
  click(q('#content [data-change="' + SG.store.project.changes[1].id + '"] [data-act="chUp"]'));
  await wait(120);
  ok(SG.store.project.changes[0].name === 'Первое' && SG.store.project.changes[1].name === 'Второе', 'кнопка «Выше» возвращает правило на место');
  /* удаление правила */
  const cardsBefore = SG.store.project.changes.length;
  click(q('#content [data-change="' + SG.store.project.changes[1].id + '"] [data-act="delChange"]'));
  await wait(60);
  const confBtn = q('.modal-foot button.primary');
  ok(!!confBtn, 'удаление правила спрашивает подтверждение');
  click(confBtn);
  await wait(120);
  ok(SG.store.project.changes.length === cardsBefore - 1, 'после подтверждения правило удалено');
  /* движок: применяются только указанные поля и только при выполненном условии */
  const p3e = fresh((p) => {
    p.assets = [img('e_face', 'f.png'), img('e_full', 'fl.png'), img('e_cloth', 'cl.png'), img('e_det', 'd.png')];
    p.params = [{ id: 'p_hp', name: 'Здоровье', type: 'number', initial: 3, min: 0, max: 10 }];
    p.character = Object.assign(M.defaultCharacter(), {
      name: 'Герой', role: 'Странник', description: 'Исходное описание.',
      portraitAsset: null, fullAsset: null, clothingAsset: null,
      details: [{ id: 'face', label: 'Лицо', asset: null }, { id: 'chest', label: 'Грудь', asset: 'e_det' }]
    });
    p.changes = [
      { id: 'ch_always', name: 'Всегда', enabled: true, cond: { op: 'and', items: [] },
        fields: { portrait: 'e_face', clothing: 'e_cloth', details: { face: 'e_det' }, description: { ru: 'Описание правила.' } } },
      { id: 'ch_off', name: 'Выключено', enabled: false, cond: { op: 'and', items: [] }, fields: { full: 'e_full' } },
      { id: 'ch_hurt', name: 'Ранен', enabled: true, cond: { op: 'and', items: [{ t: 'param', id: 'p_hp', cmp: '<=', value: 2 }] },
        fields: { full: 'e_full', name: 'Раненый' } }
    ];
    p.scenes = [{ id: 's1', title: 'Сцена', texts: { ru: 'т' }, buttons: [] }];
    p.start = 's1';
  });
  const rt = SG.createRuntime(p3e);
  rt.start('s1');
  let look = rt.lookOf();
  ok(look.portrait === 'e_face', 'активное правило подменило лицо');
  ok(look.clothing === 'e_cloth', 'активное правило подменило одежду');
  ok(look.full === null, 'поле «полный образ», не указанное в активных правилах, остаётся исходным');
  ok(look.name === 'Герой' && look.role === 'Странник', 'имя и роль, не указанные в активных правилах, остаются исходными');
  ok(look.details.face === 'e_det' && look.details.chest === 'e_det', 'деталь «Лицо» подменена, «Грудь» осталась своей');
  ok(rt.description('ru') === 'Описание правила.', 'описание персонажа берётся из активного правила');
  ok(rt.activeChanges().list.join(',') === 'ch_always', 'выключенное правило и правило с невыполненным условием не активны');
  rt.setParam('p_hp', 1);
  look = rt.lookOf();
  ok(look.full === 'e_full' && look.name === 'Раненый', 'при выполнении условия подключилось второе правило (образ и имя)');
  ok(look.portrait === 'e_face' && look.clothing === 'e_cloth', 'поля первого правила сохранились — второе их не указывает');
  ok(rt.activeChanges().list.join(',') === 'ch_always,ch_hurt', 'активны оба правила: ' + rt.activeChanges().list.join(','));
  ok(rt.activeChanges().fields.description && rt.activeChanges().fields.description.ru === 'Описание правила.', 'описание не затёрто правилом без описания');
  rt.setParam('p_hp', 5);
  look = rt.lookOf();
  ok(look.name === 'Герой' && look.full === null, 'когда условие перестало выполняться, имя и образ вернулись к исходным');
  /* снимок/загрузка сохраняют правила проекта */
  const round = M.normalize(JSON.parse(JSON.stringify(p3e)));
  ok(round.changes.length === 3 && round.changes[2].cond.items.length === 1 && round.changes[2].fields.full === 'e_full', 'правила изменений сохраняются при нормализации/загрузке');

  /* ================= 4. Новая сцена — в центре экрана карты ================= */
  console.log('\n[4] Новая сцена появляется в центре видимой области карты');
  fresh((p) => {
    p.chapters = [{ id: 'ch1', name: 'Глава 1' }, { id: 'ch2', name: 'Глава 2' }];
    p.scenes = [
      { id: 's_a', title: 'Сцена A', texts: { ru: 'a' }, chapter: 'ch1', pos: { x: 100, y: 100 }, buttons: [] },
      { id: 's_b', title: 'Сцена B', texts: { ru: 'b' }, chapter: 'ch1', pos: { x: 500, y: 300 }, buttons: [] },
      { id: 's_c', title: 'Сцена C', texts: { ru: 'c' }, chapter: 'ch2', pos: { x: 900, y: 500 }, buttons: [] }
    ];
    p.start = 's_a';
  });
  await tab('map');
  const V = SG.views.map;
  ok(typeof V.centerSpot === 'function', 'у карты есть расчёт центра видимой области');
  const mapWrap = q('#content .map-wrap');
  ok(!!mapWrap, 'карта отрисована');
  const c0 = V.centerSpot();
  click(q('#sidebar [data-act="addScene"]'));
  await wait(150);
  let added = SG.store.project.scenes[SG.store.project.scenes.length - 1];
  ok(added.pos.x === c0.x && added.pos.y === c0.y, 'новый блок создан в центре видимой области: (' + added.pos.x + ',' + added.pos.y + ') против центра (' + c0.x + ',' + c0.y + ')');
  const node = q('#content .node[data-id="' + added.id + '"]');
  ok(!!node && parseFloat(node.style.left) === c0.x && parseFloat(node.style.top) === c0.y, 'карточка на карте стоит в этой же точке');
  /* панорамируем карту и добавляем ещё одну — должна встать в новый центр */
  mapWrap.dispatchEvent(new w.MouseEvent('mousedown', { bubbles: true, clientX: 300, clientY: 200 }));
  doc.dispatchEvent(new w.MouseEvent('mousemove', { bubbles: true, clientX: 420, clientY: 270 }));
  doc.dispatchEvent(new w.MouseEvent('mouseup', { bubbles: true, clientX: 420, clientY: 270 }));
  await wait(40);
  const c1 = V.centerSpot();
  ok(c1.x < c0.x && c1.y < c0.y, 'после панорамы центр видимой области сместился: (' + c1.x + ',' + c1.y + ')');
  const HUDadd = q('#content .map-hud [data-map="add"]');
  ok(!!HUDadd, 'кнопка «+ Сцена» есть и на самой карте');
  click(HUDadd);
  await wait(150);
  added = SG.store.project.scenes[SG.store.project.scenes.length - 1];
  ok(added.pos.x === c1.x && added.pos.y === c1.y, 'новая сцена с кнопки на карте тоже встаёт в центр: (' + added.pos.x + ',' + added.pos.y + ')');
  ok(SG.store.view.sceneId === added.id, 'новая сцена сразу выбрана');

  /* ================= 5. Перестановка сцен и глав слева ================= */
  console.log('\n[5] Сцены и главы переставляются перетаскиванием в списке слева');
  fresh((p) => {
    p.chapters = [{ id: 'ch1', name: 'Глава 1' }, { id: 'ch2', name: 'Глава 2' }];
    p.scenes = [
      { id: 'r_end', title: 'Конец игры', texts: { ru: 'к' }, chapter: 'ch1', pos: { x: 100, y: 100 }, buttons: [] },
      { id: 'r_mid', title: 'Середина', texts: { ru: 'с' }, chapter: 'ch1', pos: { x: 400, y: 100 }, buttons: [] },
      { id: 'r_two', title: 'Вторая глава сцена', texts: { ru: 'в' }, chapter: 'ch2', pos: { x: 700, y: 100 }, buttons: [] }
    ];
    p.start = 'r_end';
  });
  await tab('map');
  const itemIds = () => qa('#sidebar .scene-item').map((e) => e.getAttribute('data-id'));
  const chapterIds = () => qa('#sidebar [data-chapter-block]').map((e) => e.getAttribute('data-chapter-block'));
  ok(itemIds().join(',') === 'r_end,r_mid,r_two', 'в списке слева сцены в исходном порядке');
  ok(chapterIds().join(',') === 'ch1,ch2', 'главы в исходном порядке');
  ok(qa('#sidebar .scene-item[draggable="true"]').length === 3, 'все сцены в списке можно перетаскивать');
  ok(qa('#sidebar .chapter-head[draggable="true"]').length === 2, 'главы можно перетаскивать');
  ok(qa('#sidebar .scene-item .drag-grip').length === 3, 'у сцен есть видимый маркер перетаскивания');
  const drag = (el, type, extra) => el.dispatchEvent(new w.MouseEvent(type, Object.assign({ bubbles: true, cancelable: true }, extra || {})));
  const stubRect = (el, top, height) => { el.getBoundingClientRect = () => ({ top: top, height: height, bottom: top + height, left: 0, right: 100, width: 100, x: 0, y: top }); };
  /* сцена r_mid — перед r_end */
  let itEnd = q('#sidebar .scene-item[data-id="r_end"]');
  let itMid = q('#sidebar .scene-item[data-id="r_mid"]');
  drag(itMid, 'dragstart');
  drag(itEnd, 'dragover', { clientY: 0 });
  drag(itEnd, 'drop', { clientY: 0 });
  drag(itMid, 'dragend');
  await wait(120);
  ok(SG.store.project.scenes.map((s) => s.id).join(',') === 'r_mid,r_end,r_two', 'перетаскивание сцены выше меняет порядок в проекте');
  ok(itemIds().join(',') === 'r_mid,r_end,r_two', 'список слева сразу показывает новый порядок');
  /* сцена после цели (нижняя половина карточки) */
  let itTwo = q('#sidebar .scene-item[data-id="r_two"]');
  let itEnd2 = q('#sidebar .scene-item[data-id="r_end"]');
  stubRect(itEnd2, 0, 40);
  drag(itTwo, 'dragstart');
  drag(itEnd2, 'dragover', { clientY: 35 });
  drag(itEnd2, 'drop', { clientY: 35 });
  await wait(120);
  ok(SG.store.project.scenes.map((s) => s.id).join(',') === 'r_mid,r_end,r_two', 'сцена, брошенная на нижнюю половину, встаёт после цели (но выше своей главы)');
  ok(SG.store.project.scenes.find((s) => s.id === 'r_two').chapter === 'ch1', 'сцена перенесена в главу цели');
  /* пустая глава видна и принимает сцену */
  fresh((p) => {
    p.chapters = [{ id: 'g1', name: 'Глава 1' }, { id: 'g2', name: 'Глава 2 (пустая)' }];
    p.scenes = [{ id: 'x1', title: 'Единственная', texts: { ru: 'т' }, chapter: 'g1', pos: { x: 100, y: 100 }, buttons: [] }];
    p.start = 'x1';
  });
  await tab('map');
  ok(chapterIds().join(',') === 'g1,g2', 'пустая глава тоже видна в списке — её можно переставлять и наполнять');
  ok(!!q('#sidebar [data-chapter-block="g2"] .chapter-empty'), 'в пустой главе написано, что сюда можно перетащить сцену');
  drag(q('#sidebar .scene-item[data-id="x1"]'), 'dragstart');
  const targetCh = q('#sidebar [data-chapter-block="g2"] .chapter-empty');
  drag(targetCh, 'dragover', {});
  drag(targetCh, 'drop', {});
  await wait(120);
  ok(SG.store.project.scenes[0].chapter === 'g2', 'сцена, брошенная на главу, переносится в неё');
  ok(itemIds().indexOf('x1') >= 0 && qa('#sidebar [data-chapter-block="g2"] .scene-item').length === 1, 'сцена отрисована в новой главе');
  /* перестановка глав */
  let chHead2 = q('#sidebar [data-chapter-block="g2"] .chapter-head');
  let chBlock1 = q('#sidebar [data-chapter-block="g1"]');
  drag(chHead2, 'dragstart');
  drag(chBlock1, 'dragover', { clientY: 0 });
  drag(chBlock1, 'drop', { clientY: 0 });
  await wait(120);
  ok(SG.store.project.chapters.map((c) => c.id).join(',') === 'g2,g1', 'перетаскивание главы меняет порядок глав в проекте');
  ok(chapterIds().join(',') === 'g2,g1', 'список слева показывает главы в новом порядке');
  ok(SG.store.project.chapters[0].name === 'Глава 2 (пустая)' && SG.store.project.chapters[1].name === 'Глава 1', 'названия глав не перепутались');

  /* ================= 6. Инвентарь плеера: высота строки ================= */
  console.log('\n[6] Инвентарь плеера: пустая иконка не раздувает строку на всю панель');
  const pcss = fs.readFileSync(path.join(root, 'css/player.css'), 'utf8');
  const pui = fs.readFileSync(path.join(root, 'js/player_ui.js'), 'utf8');
  ok(!/\.pg-inv-icon\.empty\b/.test(pcss), 'в player.css больше нет правила .pg-inv-icon.empty');
  ok(/\.pg-inv-icon\.pg-inv-empty\s*\{/.test(pcss), 'пустая иконка инвентаря использует свой класс .pg-inv-empty');
  ok(/pg-inv-icon pg-inv-empty/.test(pui) && !/pg-inv-icon empty/.test(pui), 'разметка инвентаря в плеере использует pg-inv-empty, а не общий класс empty');
  ok(/\.pg-inv-icon\s*\{[^}]*width:\s*24px[^}]*height:\s*24px[^}]*padding:\s*0/.test(pcss), 'у иконки инвентаря фиксированные 24×24 и нулевой padding');
  const acss = fs.readFileSync(path.join(root, 'css/app.css'), 'utf8');
  ok(/\.empty\s*\{[^}]*padding\s*:\s*40px/.test(acss), 'в app.css общий класс .empty действительно задаёт padding 40px (источник прошлой поломки)');
  ok(!/\.pg-inv-icon[^,{]*\.empty\b/.test(pcss + pui), 'класс .empty не попадает на иконку инвентаря');
  /* реальный плеер в предпросмотре конструктора (где подключены оба css) */
  fresh((p) => {
    p.menu.start = { enabled: false };
    p.items = [
      { id: 'inv_a', names: { ru: 'Факел' }, category: 'item', initial: 1 },
      { id: 'inv_b', names: { ru: 'Верёвка' }, category: 'item', initial: 2 },
      { id: 'inv_c', names: { ru: 'Карта' }, category: 'item', initial: 1 }
    ];
    p.scenes = [{ id: 'ps1', title: 'Пещера', texts: { ru: 'Темно.' }, buttons: [] }];
    p.start = 'ps1';
  });
  const phost = doc.createElement('div');
  phost.style.width = '900px';
  phost.style.height = '600px';
  doc.body.appendChild(phost);
  const prt = SG.createRuntime(SG.store.project);
  prt.start('ps1');
  SG.PlayerUI.create({ root: phost, project: SG.store.project, rt: prt, mode: 'test' });
  await wait(120);
  const invSpans = phost.querySelectorAll('.pg-inv-icon');
  ok(invSpans.length >= 3, 'инвентарь в предпросмотре отрисован: ' + invSpans.length + ' иконок');
  ok(Array.from(invSpans).every((s) => !s.classList.contains('empty')), 'ни на одной иконке инвентаря нет общего класса .empty');
  ok(Array.from(invSpans).every((s) => s.classList.contains('pg-inv-empty')), 'все пустые иконки помечены pg-inv-empty');
  const invCss = w.getComputedStyle(invSpans[0]);
  ok(invCss.paddingTop === '0px' || invCss.paddingTop === '0' || invCss.paddingTop === '', 'padding пустой иконки инвентаря не 40px (получено: ' + (invCss.paddingTop || '0') + ')');

  /* ================= 7. Группы действий сворачиваются ================= */
  console.log('\n[7] Группы действий сворачиваются и помнят состояние');
  fresh((p) => {
    p.actionGroups = [
      { id: 'ag_hit', name: 'Удар', note: 'бьёт по здоровью', actions: [{ t: 'param', id: 'p_hp', op: 'sub', value: 1 }] },
      { id: 'ag_gold', name: 'Награда', note: '', actions: [{ t: 'param', id: 'p_hp', op: 'add', value: 1 }] }
    ];
    p.params = [{ id: 'p_hp', name: 'Здоровье', type: 'number', initial: 5, min: 0, max: 10 }];
    p.scenes = [{ id: 'gs1', title: 'Сцена', texts: { ru: 'т' }, buttons: [] }];
    p.start = 'gs1';
  });
  await tab('groups');
  ok(qa('#content .grp-card').length === 2, 'обе группы действий отрисованы');
  let cardG = q('#content [data-group="ag_hit"]');
  const tg = cardG.querySelector('[data-act="toggleGroup"]');
  ok(!!tg && tg.getAttribute('aria-expanded') === 'true', 'у группы есть кнопка сворачивания, по умолчанию развёрнута');
  ok(!cardG.classList.contains('collapsed'), 'по умолчанию группа не свёрнута');
  ok(!!cardG.querySelector('[data-ag-actions]') && !!cardG.querySelector('[data-agf="name"]'), 'внутри группы видны название, заметка и действия');
  click(tg);
  await wait(120);
  cardG = q('#content [data-group="ag_hit"]');
  ok(cardG.classList.contains('collapsed'), 'после клика группа свернулась');
  ok(cardG.querySelector('[data-act="toggleGroup"]').getAttribute('aria-expanded') === 'false', 'кнопка сообщает, что группа свёрнута');
  ok(cardG.querySelector('[data-act="toggleGroup"]').textContent.trim() === '▸', 'стрелка сменилась на «▸»');
  const otherG = q('#content [data-group="ag_gold"]');
  ok(!otherG.classList.contains('collapsed'), 'соседняя группа осталась развёрнутой');
  /* состояние переживает перерисовку */
  click(q('#content [data-group="ag_gold"] [data-act="toggleGroup"]'));
  await wait(120);
  ok(q('#content [data-group="ag_hit"]').classList.contains('collapsed'), 'после перерисовки свёрнутость первой группы сохранилась');
  ok(q('#content [data-group="ag_gold"]').classList.contains('collapsed'), 'вторая группа тоже свернулась');
  click(q('#content [data-group="ag_hit"] [data-act="toggleGroup"]'));
  await wait(120);
  ok(!q('#content [data-group="ag_hit"]').classList.contains('collapsed'), 'повторный клик разворачивает группу');
  ok(q('#content [data-group="ag_hit"] [data-act="toggleGroup"]').textContent.trim() === '▾', 'стрелка вернулась на «▾»');
  ok(/\.card\.collapsed\s+\.grp-body\s*\{\s*display:\s*none/.test(acss), 'CSS скрывает тело свёрнутой группы');
  ok(/^\s*\.grp-toggle\s*\{/m.test(acss), 'у кнопки сворачивания есть стиль');

  /* ================= 8-10. Проверка, импорт без дублей, «показать картинку» ================= */
  console.log('\n[8-10] Проверка ресурсов, повторная загрузка и картинка в действии');
  const p8 = fresh((p) => {
    p.assets = [
      img('ic_only', 'icon_item.png'),
      img('img_action', 'shown_in_action.png'),
      img('img_entry', 'shown_at_entry.png'),
      img('img_group', 'shown_in_group.png'),
      img('truly_unused', 'nobody_uses.png')
    ];
    p.items = [{ id: 'it_lantern', names: { ru: 'Фонарь' }, category: 'item', icon: 'ic_only', initial: 1 }];
    p.actionGroups = [{ id: 'ag_show', name: 'Показать', actions: [{ t: 'image', asset: 'img_group', mode: 'with' }] }];
    p.scenes = [{
      id: 'v1', title: 'Зал', texts: { ru: 'Зал.' }, media: { bg: { asset: null }, audio: {}, images: [], videos: [] },
      entry: { conditions: null, actions: [{ t: 'image', asset: 'img_entry', mode: 'with' }] },
      buttons: [{ id: 'b1', texts: { ru: 'Осмотреться' }, action: 'goto', target: 'v1',
        conditions: { op: 'and', items: [] }, actions: [{ t: 'image', asset: 'img_action', mode: 'with' }, { t: 'group', groupId: 'ag_show' }] }]
    }];
    p.start = 'v1';
  });
  const usage = (id) => SG.views.assetUsage(p8, id);
  ok(usage('ic_only').length === 1 && /иконка/.test(usage('ic_only')[0].where), 'иконка предмета считается использованием ресурса');
  const ua = usage('img_action');
  ok(ua.length === 1 && ua[0].sceneId === 'v1' && /картинка в действии/.test(ua[0].where), 'ресурс из действия «показать картинку» найден: ' + JSON.stringify(ua));
  ok(usage('img_entry').some((u) => u.sceneId === 'v1' && /картинка/.test(u.where)), 'ресурс из действия при входе в сцену тоже найден');
  ok(usage('img_group').some((u) => /группа действий/.test(u.where) && /картинка/.test(u.where)), 'ресурс из действия внутри группы действий найден');
  ok(usage('truly_unused').length === 0, 'по-настоящему неиспользуемый файл не находится нигде');
  const val = SG.validate.run(p8);
  const unusedMsgs = val.warnings.filter((x) => x.code === 'unused-asset').map((x) => x.msg).join(' | ');
  ok(unusedMsgs.indexOf('nobody_uses.png') >= 0, 'предупреждение «ресурс не используется» осталось для реально неиспользуемого файла');
  ok(unusedMsgs.indexOf('icon_item.png') < 0, 'проверка не ругается на ресурс-иконку предмета (это не «нигде не используется»)');
  ok(unusedMsgs.indexOf('shown_in_action.png') < 0, 'проверка не ругается на ресурс, показанный действием «показать картинку»');
  ok(unusedMsgs.indexOf('shown_at_entry.png') < 0, 'проверка не ругается на ресурс из действия при входе');
  ok(unusedMsgs.indexOf('shown_in_group.png') < 0, 'проверка не ругается на ресурс из действия в группе');
  ok(!val.errors.some((e) => /показан|картинк|удалённое изображение/.test(e.msg)), 'ошибок по действию «показать картинку» нет: ' + val.errors.map((e) => e.msg).join('; '));
  await tab('media');
  const cardAction = q('#content [data-asset="img_action"]');
  ok(!!cardAction && !/нигде не используется/.test(cardAction.textContent), 'в медиатеке картинка действия не помечена как «нигде не используется»');
  ok(!!cardAction && !!cardAction.querySelector('.usage-link[data-scene="v1"]'), 'в медиатеке указана сцена, где картинка показывается');
  const cardIcon = q('#content [data-asset="ic_only"]');
  ok(!!cardIcon && !/нигде не используется/.test(cardIcon.textContent), 'иконка предмета в медиатеке не помечена как «нигде не используется»');
  const cardUnused = q('#content [data-asset="truly_unused"]');
  ok(!!cardUnused && /нигде не используется/.test(cardUnused.textContent), 'реально неиспользуемый файл в медиатеке помечен как «нигде не используется»');
  /* 9. повторная загрузка файла с тем же именем */
  const beforeCount = SG.store.project.assets.length;
  const origData = SG.store.project.assets[0].data;
  const reused = UI.ingestDrafts(SG.store.project, [
    { name: 'icon_item.png', kind: 'image', mime: 'image/png', data: 'data:image/png;base64,OTHER', size: 999 }
  ], { silent: true });
  ok(reused.length === 1 && reused[0].id === 'ic_only', 'файл с существующим именем вернул существующий ресурс');
  ok(SG.store.project.assets.length === beforeCount, 'новый ресурс-дубликат не создан');
  ok(SG.store.project.assets[0].data === origData, 'данные существующего ресурса не перезаписаны');
  ok(reused.created.length === 0 && reused.reused.length === 1 && reused.reused[0].id === 'ic_only', 'повторно загруженный файл попал в список reused, а не created');
  const reused2 = UI.ingestDrafts(SG.store.project, [
    { name: '  ICON_ITEM.PNG ', kind: 'image', mime: 'image/png', data: PNG }
  ], { silent: true });
  ok(reused2[0].id === 'ic_only', 'имя сравнивается без учёта регистра и пробелов по краям');
  const otherKind = UI.ingestDrafts(SG.store.project, [
    { name: 'icon_item.png', kind: 'audio', mime: 'audio/mpeg', data: 'data:audio/mpeg;base64,AA', size: 20 }
  ], { silent: true });
  ok(otherKind[0].id !== 'ic_only' && otherKind.created.length === 1, 'файл с тем же именем, но другим типом — это другой ресурс');
  const cntBefore = SG.store.project.assets.length;
  const batch = UI.ingestDrafts(SG.store.project, [
    { name: 'fresh_pic.png', kind: 'image', mime: 'image/png', data: PNG },
    { name: 'fresh_pic.png', kind: 'image', mime: 'image/png', data: PNG }
  ], { silent: true });
  ok(batch.length === 2 && batch[0].id === batch[1].id && SG.store.project.assets.length === cntBefore + 1, 'два одинаковых файла в одной загрузке дают один ресурс');
  /* через реальный UI.uploadMedia: импорт вернул уже существующее имя — дубликат не создаётся */
  fresh((p) => {
    p.assets = [img('dup_a', 'same_name.png')];
    p.scenes = [{ id: 'd1', title: 'Сцена', texts: { ru: 'т' }, buttons: [] }];
    p.start = 'd1';
  });
  const origImport = SG.imaging.importFiles;
  SG.imaging.importFiles = () => Promise.resolve([{ name: 'same_name.png', kind: 'image', mime: 'image/png', data: 'data:image/png;base64,ZZZ', size: 5 }]);
  const upPromise = UI.uploadMedia(SG.store.project, 'image');
  const fileInp = doc.body.lastElementChild;
  ok(!!fileInp && fileInp.tagName === 'INPUT' && fileInp.type === 'file', 'UI.uploadMedia открывает выбор файла');
  Object.defineProperty(fileInp, 'files', { value: [{ name: 'same_name.png', type: 'image/png' }], configurable: true });
  fileInp.dispatchEvent(new w.Event('change', { bubbles: true }));
  const upRes = await upPromise;
  SG.imaging.importFiles = origImport;
  ok(upRes.length === 1 && upRes[0].id === 'dup_a' && SG.store.project.assets.length === 1, 'UI.uploadMedia при совпадении имени возвращает существующий ресурс и не плодит дубликат');
  ok(upRes.reused && upRes.reused.length === 1 && upRes.created.length === 0, 'UI.uploadMedia сообщает, что ресурс взят из медиатеки');

  /* ================= 11. ИИ: кнопка в тексте сцены и промт ================= */
  console.log('\n[11] «Обработать через ИИ» в тексте сцены и промт во вкладке «ИИ»');
  fresh((p) => {
    p.assets = [];
    p.scenes = [{ id: 'ai_s1', title: 'Ночная пристань', texts: { ru: 'Тут было темно и сыро. Ветер дул с моря.' }, media: { bg: { asset: null }, audio: {}, images: [], videos: [] }, buttons: [] }];
    p.start = 'ai_s1';
  });
  ok(typeof SG.ai.improveText === 'function', 'в клиенте ИИ есть функция улучшения текста');
  ok(typeof SG.ai.DEFAULT_IMPROVE_PROMPT === 'string' && SG.ai.DEFAULT_IMPROVE_PROMPT.length > 50, 'есть промт по умолчанию для улучшения/стилизации текста');
  ok(SG.ai.get().improvePrompt === SG.ai.DEFAULT_IMPROVE_PROMPT, 'промт по умолчанию подставляется в настройки ИИ');
  /* вкладка ИИ: редактор промта */
  await tab('ai');
  const promptBox = q('#content #aiImprovePrompt');
  ok(!!promptBox, 'во вкладке «ИИ» есть поле промта для улучшения/стилизации текста');
  ok(promptBox && promptBox.value === SG.ai.DEFAULT_IMPROVE_PROMPT, 'в поле показан действующий промт');
  ok(/Улучшение и стилизация текста/.test(q('#content').textContent), 'раздел подписан «Улучшение и стилизация текста»');
  change(promptBox, 'Пиши мрачно и коротко.');
  ok(SG.ai.get().improvePrompt === 'Пиши мрачно и коротко.', 'изменённый промт сохраняется в настройках ИИ');
  const resetBtn = q('#content [data-act="improveReset"]');
  ok(!!resetBtn, 'есть кнопка возврата промта по умолчанию');
  click(resetBtn);
  await wait(60);
  ok(q('#content #aiImprovePrompt').value === SG.ai.DEFAULT_IMPROVE_PROMPT && SG.ai.get().improvePrompt === SG.ai.DEFAULT_IMPROVE_PROMPT, 'кнопка возвращает промт по умолчанию');
  change(q('#content #aiImprovePrompt'), 'Мой стиль: сухо и по делу.');
  ok(SG.ai.get().improvePrompt === 'Мой стиль: сухо и по делу.', 'свой промт снова сохранён для проверки в сцене');
  /* вызов improveText: в модель уходит именно сохранённый промт */
  SG.ai.set({ key: 'test-key-123' });
  const calls = [];
  let fetchMode = 'ok';
  w.fetch = async (url, init) => {
    calls.push({ url: url, init: init, body: init && init.body ? JSON.parse(init.body) : null });
    if (fetchMode === 'err') return { ok: false, status: 500, text: async () => JSON.stringify({ error: { message: 'сервер лёг' } }) };
    return { ok: true, status: 200, text: async () => JSON.stringify({ model: 'gpt-test', choices: [{ message: { content: '```\nТёмная пристань. Ветер с моря.\n```' } }] }) };
  };
  let res = await SG.ai.improveText('Тут было темно и сыро. Ветер дул с моря.', { lang: 'ru' });
  ok(res.text === 'Тёмная пристань. Ветер с моря.', 'improveText снимает обёртку ``` и возвращает новый текст: ' + res.text);
  ok(calls.length === 1 && calls[0].body.messages[0].role === 'system' && calls[0].body.messages[0].content === 'Мой стиль: сухо и по делу.', 'в модель ушёл сохранённый промт');
  ok(calls[0].body.messages[1].content === 'Тут было темно и сыро. Ветер дул с моря.', 'в модель ушёл исходный текст');
  /* сцена: кнопка и замена текста */
  await tab('scene');
  const impBtn = q('#content [data-act="improveText"]');
  ok(!!impBtn && /Обработать через ИИ/.test(impBtn.textContent), 'в блоке текста сцены есть кнопка «Обработать через ИИ»');
  const ta = q('#content #sceneText');
  ok(!!ta, 'поле текста сцены на месте');
  input(ta, 'черновик текста сцены');
  calls.length = 0;
  click(impBtn);
  await wait(140);
  const scAi = SG.store.project.scenes.find((s) => s.id === 'ai_s1');
  ok(scAi.texts.ru === 'Тёмная пристань. Ветер с моря.', 'нажатие кнопки заменило текст сцены новым: ' + scAi.texts.ru);
  ok(q('#content #sceneText').value === 'Тёмная пристань. Ветер с моря.', 'поле ввода показывает новый текст');
  ok(/Тёмная пристань/.test(q('#content .rich-preview').innerHTML), 'предпросмотр для игрока обновлён');
  ok(/✔/.test((q('#content [data-improve-state]') || {}).textContent || ''), 'под кнопкой показано, что текст заменён');
  ok(calls.length === 1 && calls[0].body.messages[0].content === 'Мой стиль: сухо и по делу.' && calls[0].body.messages[1].content === 'черновик текста сцены', 'кнопка отправила в модель текущий текст и промт из настроек ИИ');
  ok(!q('#content [data-act="improveText"]').hasAttribute('disabled'), 'после ответа кнопка снова доступна');
  /* ошибка модели: текст не портится */
  fetchMode = 'err';
  input(q('#content #sceneText'), 'текст, который не должен пропасть');
  click(q('#content [data-act="improveText"]'));
  await wait(160);
  ok(SG.store.project.scenes.find((s) => s.id === 'ai_s1').texts.ru === 'текст, который не должен пропасть', 'при ошибке модели исходный текст сцены остаётся прежним');
  ok(/✘/.test((q('#content [data-improve-state]') || {}).textContent || ''), 'ошибка показана рядом с кнопкой');
  fetchMode = 'ok';
  SG.ai.set({ improvePrompt: '' });
  calls.length = 0;
  input(q('#content #sceneText'), 'ещё один черновик');
  click(q('#content [data-act="improveText"]'));
  await wait(140);
  ok(calls.length === 1 && calls[0].body.messages[0].content === SG.ai.DEFAULT_IMPROVE_PROMPT, 'с пустым полем промта используется промт по умолчанию');
  /* без ключа ИИ кнопка не отправляет запрос и объясняет, что делать */
  SG.ai.reset();
  calls.length = 0;
  input(q('#content #sceneText'), 'без ключа');
  click(q('#content [data-act="improveText"]'));
  await wait(100);
  ok(calls.length === 0, 'без ключа API запрос к модели не отправляется');
  ok(/ключ API/i.test((q('.modal') || {}).textContent || ''), 'без ключа показывается понятное сообщение со ссылкой на вкладку «ИИ»');
  const closeX = q('.modal [data-close]');
  if (closeX) click(closeX);

  console.log('\nИтог: ' + pass + ' успешно, ' + fail + ' провалено');
  if (errors.length) console.log('Ошибки консоли: ' + errors.slice(0, 5).join(' | '));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

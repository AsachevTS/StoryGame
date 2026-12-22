/* Тесты перевода и клиента модели: node tools/test_ai.js
   Сеть не нужна: провайдер подменяется заглушкой fetch. */
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const root = path.join(__dirname, '..');

let pass = 0, fail = 0;
function ok(cond, label) {
  if (cond) { pass++; console.log('  ✔ ' + label); }
  else { fail++; console.log('  ✘ ' + label); }
}

/* --- окружение браузера, которого не хватает в node --- */
const store = {};
const LS = {
  getItem: (k) => (store[k] === undefined ? null : store[k]),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: (k) => { delete store[k]; }
};

const calls = [];
let responder = () => ({ status: 200, body: { data: [] } });

const ctx = {
  console, TextEncoder, TextDecoder, Blob, Response,
  setTimeout, clearTimeout, AbortController,
  CompressionStream: globalThis.CompressionStream,
  DecompressionStream: globalThis.DecompressionStream,
  crypto: globalThis.crypto,
  localStorage: LS,
  location: { protocol: 'http:', href: 'http://127.0.0.1:47121/' },
  fetch: async function (url, opts) {
    calls.push({ url: url, opts: opts || {} });
    const r = responder(url, opts || {});
    return {
      ok: (r.status || 200) < 400,
      status: r.status || 200,
      text: async () => JSON.stringify(r.body)
    };
  }
};
ctx.window = ctx;
vm.createContext(ctx);
['util', 'richtext', 'model', 'actions', 'validate', 'ai', 'translate'].forEach(function (f) {
  vm.runInContext(fs.readFileSync(path.join(root, 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
});

const SG = ctx.SG, M = SG.model, AI = SG.ai, T = SG.translate;
/* в тестах вместо хранилища проекта — прямой вызов правки */
SG.store = { edit: (fn) => fn() };

function chatReply(text) {
  return { status: 200, body: { model: 'test-model', choices: [{ message: { role: 'assistant', content: text } }] } };
}

(async function () {
  console.log('\n[1] Названия и описания элементов — по языкам');
  const legacy = M.normalize({
    languages: [{ code: 'ru', name: 'Русский' }, { code: 'en', name: 'English' }],
    defaultLang: 'ru',
    items: [{ id: 'i1', name: 'Скрытность', description: 'Двигаться тихо', category: 'skill' }]
  });
  const it1 = legacy.items[0];
  ok(it1.names && it1.names.ru === 'Скрытность', 'старое название навыка переехало в основной язык');
  ok(it1.descriptions && it1.descriptions.ru === 'Двигаться тихо', 'старое описание навыка переехало в основной язык');
  ok(it1.name === undefined && it1.description === undefined, 'строковых полей в модели больше нет');
  ok(M.itemName(legacy, it1, 'ru') === 'Скрытность', 'название читается на русском');
  ok(M.itemName(legacy, it1, 'en') === 'Скрытность', 'без перевода — откат на основной язык');
  ok(M.itemDesc(legacy, it1, 'en') === 'Двигаться тихо', 'описание тоже откатывается на основной');

  const fresh = M.normalize({ items: [{ id: 'i2', category: 'skill' }] });
  ok(fresh.items[0].names && typeof fresh.items[0].names === 'object', 'новый элемент получает языковые карты');
  ok(M.itemName(fresh, fresh.items[0], 'ru') === 'i2', 'совсем без названия показывается идентификатор');

  console.log('\n[2] Проверка сценария видит непереведённые навыки');
  const proj = M.normalize(JSON.parse(fs.readFileSync(path.join(root, 'examples', 'demo.project.json'), 'utf8')));
  const clean = SG.validate.run(proj);
  ok(!clean.warnings.some((w) => w.code === 'missing-item-name'), 'в демо все названия переведены');
  ok(!clean.warnings.some((w) => w.code === 'missing-item-desc'), 'в демо все описания переведены');

  const broken = M.normalize(JSON.parse(JSON.stringify(proj)));
  const skill = broken.items.find((x) => x.category === 'skill');
  delete skill.names.en;
  delete skill.descriptions.en;
  const res = SG.validate.run(broken);
  const wName = res.warnings.filter((w) => w.code === 'missing-item-name');
  const wDesc = res.warnings.filter((w) => w.code === 'missing-item-desc');
  ok(wName.length === 1, 'одно предупреждение о названии без перевода');
  ok(wDesc.length === 1, 'одно предупреждение об описании без перевода');
  ok(wName[0].msg.indexOf('English') >= 0 && wName[0].msg.indexOf('Скрытность') >= 0,
    'в предупреждении есть язык и название: ' + wName[0].msg);
  ok(res.errors.length === 0, 'это предупреждения, а не ошибки — экспорт не блокируется');

  const noName = M.normalize({ languages: [{ code: 'ru', name: 'Русский' }], defaultLang: 'ru', items: [{ id: 'i3', category: 'skill' }] });
  ok(SG.validate.run(noName).warnings.some((w) => w.code === 'no-item-name'), 'элемент без названия вообще тоже замечен');

  console.log('\n[3] Сбор целей перевода');
  const targets = T.targets(proj);
  ok(targets.some((t) => t.kind === 'scene'), 'сцены в списке');
  ok(targets.some((t) => t.kind === 'button'), 'кнопки в списке');
  ok(targets.some((t) => t.kind === 'menu'), 'строки меню в списке');
  ok(targets.some((t) => t.kind === 'label'), 'подписи интерфейса в списке');
  ok(targets.filter((t) => t.kind === 'itemName').length === proj.items.length, 'названия всех элементов в списке');
  ok(targets.filter((t) => t.kind === 'itemDesc').length === proj.items.length, 'описания всех элементов в списке');
  ok(T.count(proj) === 0, 'в демо переводить нечего');
  ok(T.summary(proj).length === 0, 'сводка по языкам пуста');

  /* сообщения из действий — тоже цели перевода */
  const withMsg = M.normalize(JSON.parse(JSON.stringify(proj)));
  /* в демо уже есть сообщения из действий — в копии убираем их, чтобы счёт был точным */
  withMsg.scenes.forEach(function (s) {
    s.entry.actions = (s.entry.actions || []).filter(function (a) { return !a || a.t !== 'msg'; });
    (s.buttons || []).forEach(function (b) {
      b.actions = (b.actions || []).filter(function (a) { return !a || a.t !== 'msg'; });
    });
  });
  withMsg.scenes[0].entry.actions = [{ t: 'msg', texts: { ru: 'Привет из сцены', en: 'Hi from the scene' } }];
  withMsg.scenes[0].buttons[0].actions = [{ t: 'msg', texts: { ru: 'Привет из кнопки', en: 'Hi from the button' } }];
  const msgTargets = T.targets(withMsg).filter((t) => t.kind === 'message');
  ok(msgTargets.length === 2, 'сообщения сцены и кнопки в списке целей: ' + msgTargets.length);
  ok(msgTargets.every((t) => t.has('en')), 'перевод сообщений виден целям');
  delete withMsg.scenes[0].entry.actions[0].texts.en;
  ok(T.count(withMsg) === 1, 'непереведённое сообщение попадает в счёт: ' + T.count(withMsg));

  const partial = M.normalize(JSON.parse(JSON.stringify(proj)));
  delete partial.items[0].names.en;
  delete partial.scenes[0].texts.en;
  ok(T.count(partial) === 2, 'незакрытых переводов: ' + T.count(partial));
  const sum = T.summary(partial);
  ok(sum.length === 1 && sum[0].code === 'en' && sum[0].count === 2, 'сводка: English — 2');

  console.log('\n[4] Клиент модели: ключ, адрес, заголовки');
  AI.reset();
  let err = null;
  try { await AI.chat([{ role: 'user', content: 'привет' }]); } catch (e) { err = e; }
  ok(err && /ключ/i.test(err.message), 'без ключа запрос не уходит: ' + (err && err.message));

  AI.set({ key: 'chad-test-key', model: 'test-model' });
  calls.length = 0;
  responder = () => chatReply('Привет!');
  const answer = await AI.chat([{ role: 'user', content: 'привет' }]);
  ok(answer.text === 'Привет!', 'ответ модели прочитан');
  ok(calls.length === 1 && calls[0].url === '/api/ai/chat', 'запрос идёт через локальный сервер: ' + (calls[0] && calls[0].url));
  ok(calls[0].opts.headers['X-AI-Key'] === 'chad-test-key', 'ключ уходит в заголовке X-AI-Key');
  ok(!calls[0].opts.headers.Authorization, 'ключ не дублируется в Authorization при работе через сервер');
  const sent = JSON.parse(calls[0].opts.body);
  ok(sent.model === 'test-model' && Array.isArray(sent.messages), 'тело запроса в формате chat/completions');

  console.log('\n[5] Проверка связи');
  responder = () => ({ status: 200, body: { data: [{ id: 'gpt-5-mini' }, { id: 'gpt-6-luna' }] } });
  const t1 = await AI.test();
  ok(t1.ok === true && t1.models.length === 2, 'связь есть, моделей: ' + (t1.models || []).length);
  ok(t1.ms >= 0, 'время ответа измерено');

  responder = () => ({ status: 401, body: { error: { message: 'Invalid API key provided' } } });
  const t2 = await AI.test();
  ok(t2.ok === false, 'неверный ключ — связь не установлена');
  ok(/Ключ не принят \(401\)/.test(t2.error), 'понятный текст ошибки: ' + t2.error);

  responder = () => ({ status: 200, body: { data: [] } });
  const t3 = await AI.test();
  ok(t3.ok === true, 'пустой список моделей не считается сбоем');

  console.log('\n[6] Перевод строк');
  calls.length = 0;
  responder = () => chatReply('["Shadow","Lantern"]');
  const tr = await AI.translateLines(['Скрытность', 'Фонарь'], 'Русский', 'English');
  ok(tr.join(',') === 'Shadow,Lantern', 'JSON-массив разобран: ' + tr.join(','));
  const sys = JSON.parse(calls[0].opts.body).messages[0].content;
  ok(sys.indexOf('«Русский»') >= 0 && sys.indexOf('«English»') >= 0, 'в запросе есть оба языка');
  ok(/JSON-массивом строк/.test(sys), 'модели задан формат ответа');
  ok(/Не переводи/.test(sys), 'модели запрещено трогать разметку и подстановки');

  responder = () => chatReply('1. Shadow\n2. Lantern');
  const tr2 = await AI.translateLines(['Скрытность', 'Фонарь'], 'Русский', 'English');
  ok(tr2.join(',') === 'Shadow,Lantern', 'нумерованный список тоже принимается');

  responder = () => chatReply('Извините, не могу перевести');
  let bad = null;
  try { await AI.translateLines(['Скрытность', 'Фонарь'], 'Русский', 'English'); } catch (e) { bad = e; }
  ok(bad && /не по формат/.test(bad.message), 'ответ не по формату отвергается: ' + (bad && bad.message));

  console.log('\n[7] Перевод проекта целиком');
  const work = M.normalize(JSON.parse(JSON.stringify(proj)));
  const skillW = work.items.find((x) => x.category === 'skill');
  delete skillW.names.en;
  delete skillW.descriptions.en;
  delete work.scenes[0].texts.en;
  /* в демо подписи заданы только по-английски, остальное берётся из умолчаний:
     пишем русскую строку руками и стираем английскую — как это делает автор */
  const labelKey = Object.keys(work.menu.labels)[0];
  work.menu.labels[labelKey].ru = 'Начать';
  delete work.menu.labels[labelKey].en;

  responder = (url, opts) => {
    const body = JSON.parse(opts.body);
    const lines = JSON.parse(body.messages[1].content);
    return chatReply(JSON.stringify(lines.map((s) => 'EN·' + s)));
  };
  const progress = [];
  const run = await T.run(work, { onProgress: (d, total, lang) => progress.push([d, total, lang]) });
  ok(run.translated === 4, 'переведено строк: ' + run.translated);
  ok(run.langs.join(',') === 'en', 'затронутые языки: ' + run.langs.join(','));
  ok(skillW.names.en === 'EN·' + skillW.names.ru, 'название навыка переведено: ' + skillW.names.en);
  ok(skillW.descriptions.en === 'EN·' + skillW.descriptions.ru, 'описание навыка переведено');
  ok(work.scenes[0].texts.en.indexOf('EN·') === 0, 'текст сцены переведён');
  ok(work.menu.labels[labelKey].en === 'EN·' + work.menu.labels[labelKey].ru,
    'подпись меню «' + labelKey + '» переведена: ' + work.menu.labels[labelKey].en);
  ok(progress.length >= 2, 'прогресс сообщался: ' + JSON.stringify(progress.slice(0, 2)));
  ok(T.count(work) === 0, 'после прогона непереведённых строк нет');
  ok(SG.validate.run(work).warnings.length === 0, 'проверка сценария больше не ругается');

  /* повторный запуск ничего не портит и не удваивает перевод */
  const before = JSON.stringify(work.items);
  const again = await T.run(work, {});
  ok(again.translated === 0, 'повторный запуск переводит 0 строк');
  ok(JSON.stringify(work.items) === before, 'тексты не перезаписываются');

  console.log('\n[8] Частичный перевод и отказы');
  const scoped = M.normalize(JSON.parse(JSON.stringify(proj)));
  delete scoped.items[0].names.en;
  delete scoped.scenes[0].texts.en;
  const onlyItems = T.run(scoped, { targets: T.targets(scoped).filter((t) => t.kind === 'itemName' || t.kind === 'itemDesc') });
  const r8 = await onlyItems;
  ok(r8.translated === 1, 'переведено только название элемента: ' + r8.translated);
  ok(!scoped.scenes[0].texts.en, 'сцена не тронута частичным запуском');

  AI.reset();
  let noKey = null;
  try { await T.run(proj, {}); } catch (e) { noKey = e; }
  ok(noKey && /ключ/i.test(noKey.message), 'без ключа перевод отказывает с понятным текстом');

  console.log('\nИтог: ' + pass + ' успешно, ' + fail + ' провалено');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('Сбой:', e); process.exit(1); });

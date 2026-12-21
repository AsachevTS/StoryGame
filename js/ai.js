/* StoryGame Builder — клиент текстовой модели (OpenAI-совместимый API chad).
   Ключ хранится только в localStorage этого браузера и уходит либо на локальный
   сервер-обёртку (/api/ai/...), либо напрямую провайдеру, если страница открыта не с сервера. */
(function () {
  const SG = window.SG, U = SG.util;
  const AI = {};
  const LS_KEY = 'sg.ai.settings';

  /* Промт по умолчанию для кнопки «Обработать через ИИ» в описании/тексте локации.
     Автор может изменить его во вкладке «ИИ» → «Улучшение и стилизация текста». */
  AI.DEFAULT_IMPROVE_PROMPT =
    'Ты — литературный редактор и стилист текстов для интерактивных игр.\n' +
    'Перепиши текст пользователя: улучши стиль, грамматику, ритм и образность, убери повторы и канцеляризмы, ' +
    'сделай язык живым и выразительным. Сохрани смысл, факты, имена, реплики и язык оригинала. ' +
    'Не сокращай и не добавляй новых событий.\n' +
    'Обязательно сохрани HTML-теги (<b>, <i>, <br>), переносы строк и подстановки вроде {name}, {gold}.\n' +
    'Верни только переписанный текст — без пояснений, без заголовков и без обёртки в кавычки или ```.';

  AI.DEFAULTS = {
    key: '',
    model: 'gpt-5-mini',
    base: 'https://ask.chadgpt.ru/api/v1',
    temperature: 0.2,
    timeout: 90000,
    improvePrompt: AI.DEFAULT_IMPROVE_PROMPT
  };

  /* localStorage может быть недоступен (приватный режим, страница открыта как файл):
     тогда держим настройки в памяти до закрытия вкладки и честно об этом говорим */
  const mem = {};
  AI.persistent = true;

  function readRaw() {
    try {
      const v = localStorage.getItem(LS_KEY);
      if (v !== null) return v;
    } catch (e) { AI.persistent = false; }
    return mem[LS_KEY] === undefined ? null : mem[LS_KEY];
  }
  function writeRaw(v) {
    try { localStorage.setItem(LS_KEY, v); return true; }
    catch (e) { mem[LS_KEY] = v; AI.persistent = false; return false; }
  }

  AI.get = function () {
    let saved = {};
    try { saved = JSON.parse(readRaw() || '{}') || {}; } catch (e) { saved = {}; }
    return Object.assign({}, AI.DEFAULTS, saved);
  };
  AI.set = function (patch) {
    const s = Object.assign(AI.get(), patch || {});
    writeRaw(JSON.stringify(s));
    return s;
  };
  AI.hasKey = function () { return !!String(AI.get().key || '').trim(); };
  AI.reset = function () {
    delete mem[LS_KEY];
    try { localStorage.removeItem(LS_KEY); } catch (e) { /* уже недоступен */ }
  };

  /* Работаем через локальный сервер, когда страница открыта им: провайдер
     не отдаёт CORS-заголовок, поэтому из браузера напрямую запрос не пройдёт. */
  AI.viaServer = function () {
    return location.protocol === 'http:' || location.protocol === 'https:';
  };

  function endpoint(kind) {
    const s = AI.get();
    if (AI.viaServer()) return '/api/ai/' + kind;
    const base = String(s.base || AI.DEFAULTS.base).replace(/\/+$/, '');
    return base + (kind === 'chat' ? '/chat/completions' : '/models');
  }

  function errorText(status, data) {
    const msg = data && data.error && (data.error.message || data.error);
    if (status === 401 || status === 403) return 'Ключ не принят (' + status + '). ' + (msg || 'Проверьте ключ в настройках.');
    if (status === 402) return 'На счету закончились средства (402). ' + (msg || '');
    if (status === 429) return 'Слишком много запросов (429). Подождите немного. ' + (msg || '');
    if (status >= 500) return 'Провайдер ответил ошибкой ' + status + '. ' + (msg || 'Попробуйте позже.');
    return 'Ошибка ' + status + (msg ? ': ' + msg : '');
  }

  async function call(kind, body) {
    const s = AI.get();
    const key = String(s.key || '').trim();
    if (!key) throw new Error('Не задан ключ API. Откройте «ИИ» → «Подключение» и вставьте ключ.');
    const ctrl = new AbortController();
    const timer = setTimeout(function () { ctrl.abort(); }, s.timeout || AI.DEFAULTS.timeout);
    const headers = { 'Content-Type': 'application/json' };
    if (AI.viaServer()) headers['X-AI-Key'] = key;
    else headers['Authorization'] = 'Bearer ' + key;
    let resp, text;
    try {
      resp = await fetch(endpoint(kind), {
        method: kind === 'chat' ? 'POST' : 'GET',
        headers: headers,
        body: kind === 'chat' ? JSON.stringify(body || {}) : undefined,
        signal: ctrl.signal
      });
      text = await resp.text();
    } catch (e) {
      if (e && e.name === 'AbortError') throw new Error('Провайдер не ответил за ' + Math.round((s.timeout || 90000) / 1000) + ' с.');
      if (!AI.viaServer()) {
        throw new Error('Браузер не пустил запрос к провайдеру (CORS). Откройте конструктор через StoryGameBuilder.exe — он работает через свой сервер.');
      }
      throw new Error('Нет связи с провайдером: ' + e.message);
    } finally {
      clearTimeout(timer);
    }
    let data = null;
    try { data = JSON.parse(text); } catch (e) { data = null; }
    if (!resp.ok) throw new Error(errorText(resp.status, data));
    if (!data) throw new Error('Провайдер вернул не JSON: ' + text.slice(0, 120));
    return data;
  }

  /* Один запрос к модели: messages как в OpenAI, возвращает текст ответа */
  AI.chat = async function (messages, opts) {
    opts = opts || {};
    const s = AI.get();
    const body = {
      model: opts.model || s.model || AI.DEFAULTS.model,
      messages: messages,
      temperature: opts.temperature == null ? s.temperature : opts.temperature
    };
    if (opts.maxTokens) body.max_completion_tokens = opts.maxTokens;
    const data = await call('chat', body);
    const msg = data && data.choices && data.choices[0] && data.choices[0].message;
    const content = msg ? (msg.content || '') : '';
    if (!content) throw new Error('Провайдер вернул пустой ответ');
    return { text: content, model: data.model || body.model, usage: data.usage || null };
  };

  /* Улучшение/стилизация текста по промту из настроек ИИ. Возвращает { text, model }. */
  AI.improveText = async function (text, opts) {
    opts = opts || {};
    const src = String(text == null ? '' : text).trim();
    if (!src) throw new Error('Текст пуст — сначала напишите, что улучшать.');
    const saved = AI.get();
    const prompt = String(opts.prompt != null ? opts.prompt : (saved.improvePrompt || '')).trim() || AI.DEFAULT_IMPROVE_PROMPT;
    const r = await AI.chat([
      { role: 'system', content: prompt },
      { role: 'user', content: src }
    ], opts);
    let out = String(r.text || '').trim();
    /* модель иногда всё же заворачивает ответ в ``` или кавычки — снимаем обёртку */
    out = out.replace(/^```[a-zA-Z0-9_-]*\s*\n?/, '').replace(/\n?```\s*$/, '').trim();
    if (out.length >= 2 && /^(["«»“”']).*\1$/s.test(out) && out.slice(1, -1).indexOf(out[0]) < 0) {
      out = out.slice(1, -1).trim();
    }
    if (!out) throw new Error('Модель вернула пустой текст');
    return { text: out, model: r.model };
  };

  AI.models = async function () {
    const data = await call('models');
    return ((data && data.data) || []).map(function (m) { return m.id; }).filter(Boolean);
  };

  /* Проверка связи: сначала список моделей (дешёвый запрос), при отказе — короткий ответ */
  AI.test = async function () {
    const t0 = Date.now();
    try {
      const list = await AI.models();
      return { ok: true, ms: Date.now() - t0, models: list, how: 'models' };
    } catch (e) {
      if (/Ключ не принят|средства|запросов/.test(e.message)) {
        return { ok: false, error: e.message, ms: Date.now() - t0 };
      }
      try {
        const r = await AI.chat([{ role: 'user', content: 'Ответь одним словом: связь' }], { maxTokens: 16 });
        return { ok: true, ms: Date.now() - t0, models: [], reply: r.text.trim(), how: 'chat' };
      } catch (e2) {
        return { ok: false, error: e2.message, ms: Date.now() - t0 };
      }
    }
  };

  /* ---------- перевод пачкой строк ---------- */
  /* Возвращает массив той же длины. Порядок и количество строк сохраняются;
     разметка, {переменные} и HTML-теги не переводятся. */
  AI.translateLines = async function (lines, fromName, toName, opts) {
    opts = opts || {};
    const src = (lines || []).map(function (s) { return String(s == null ? '' : s); });
    if (!src.length) return [];
    const system =
      'Ты профессиональный переводчик текстов для интерактивных игр. ' +
      'Переводишь с языка «' + fromName + '» на язык «' + toName + '». ' +
      'Сохраняй смысл, стиль и тон оригинала, не сокращай и не дополняй. ' +
      'Не переводи: HTML-теги (<b>, <i>, <br>), подстановки вроде {name}, {gold}, имена файлов, URL. ' +
      'Отвечай строго JSON-массивом строк — ровно столько же элементов, сколько пришло, в том же порядке. ' +
      'Никаких пояснений до или после массива.';
    const user = JSON.stringify(src, null, 1);

    const res = await AI.chat(
      [{ role: 'system', content: system }, { role: 'user', content: user }],
      { temperature: 0, maxTokens: Math.min(8000, 400 + src.length * 220), model: opts.model }
    );

    let out = parseArray(res.text);
    if (!out || out.length !== src.length) {
      const byLines = splitLines(res.text, src.length);
      if (byLines) out = byLines;
    }
    if (!out || out.length !== src.length) {
      throw new Error('Модель вернула ответ не по формату — переводу не доверяю. Попробуйте другую модель.');
    }
    return out.map(function (s, i) {
      const v = String(s == null ? '' : s).trim();
      return v || src[i];
    });
  };

  function parseArray(text) {
    const s = String(text || '');
    const a = s.indexOf('['), b = s.lastIndexOf(']');
    if (a < 0 || b <= a) return null;
    try {
      const arr = JSON.parse(s.slice(a, b + 1));
      if (Array.isArray(arr) && arr.every(function (x) { return typeof x === 'string'; })) return arr;
    } catch (e) { /* ниже попробуем построчно */ }
    return null;
  }

  /* запасной разбор: нумерованный или простой список строк */
  function splitLines(text, n) {
    const rows = String(text || '').split(/\r?\n/)
      .map(function (l) { return l.replace(/^\s*\d+[.)]\s*/, '').trim(); })
      .filter(function (l) { return l !== ''; });
    return rows.length === n ? rows : null;
  }

  SG.ai = AI;
})();

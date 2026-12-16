/* StoryGame Builder — контейнер .storygame */
(function () {
  const SG = window.SG, U = SG.util;
  const C = {};
  const MAGIC = [0x53, 0x47, 0x46, 0x31];

  C.EXT = '.storygame';
  C.MIME = 'application/x-storygame';
  /* максимальная версия формата, которую понимает эта сборка; конструктор пишет 1 */
  C.MAX_FORMAT = 2;

  function hasCompression() {
    return typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';
  }
  async function gzip(u8) {
    const st = new Blob([u8]).stream().pipeThrough(new CompressionStream('gzip'));
    return new Uint8Array(await new Response(st).arrayBuffer());
  }
  async function gunzip(u8) {
    const st = new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(st).arrayBuffer());
  }
  async function deriveKey(password, salt, iterations) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: salt, iterations: iterations, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
    );
  }

  C.pack = async function (game, opts) {
    opts = opts || {};
    const header = {
      format: 'storygame', formatVersion: 1, app: 'StoryGame Builder 1.0',
      createdAt: U.nowIso(), encoding: 'json', encryption: null,
      title: (game.meta && game.meta.title) || 'game'
    };
    let payload = new TextEncoder().encode(JSON.stringify(game));
    if (opts.compress) {
      if (!hasCompression()) throw new Error('Браузер не поддерживает сжатие (CompressionStream)');
      payload = await gzip(payload);
      header.encoding = 'gzip';
    }
    if (opts.password) {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const iterations = 200000;
      const key = await deriveKey(opts.password, salt, iterations);
      const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, payload));
      header.encryption = { alg: 'AES-GCM', kdf: 'PBKDF2-SHA256', iterations: iterations, salt: U.b64enc(salt), iv: U.b64enc(iv) };
      payload = ct;
    }
    const hb = new TextEncoder().encode(JSON.stringify(header));
    const out = new Uint8Array(4 + 4 + hb.length + payload.length);
    out.set(MAGIC, 0);
    new DataView(out.buffer).setUint32(4, hb.length, true);
    out.set(hb, 8);
    out.set(payload, 8 + hb.length);
    return { bytes: out, header: header, blob: new Blob([out], { type: C.MIME }) };
  };

  C.unpack = async function (buffer, password) {
    const u8 = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    if (u8.length < 12) throw new Error('Файл слишком мал или повреждён');
    if (!(u8[0] === MAGIC[0] && u8[1] === MAGIC[1] && u8[2] === MAGIC[2] && u8[3] === MAGIC[3])) {
      throw new Error('Это не файл .storygame (неверная сигнатура)');
    }
    const headerLen = new DataView(u8.buffer, u8.byteOffset).getUint32(4, true);
    if (headerLen <= 0 || 8 + headerLen > u8.length) throw new Error('Повреждён заголовок контейнера');
    let header;
    try {
      header = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + headerLen)));
    } catch (e) {
      throw new Error('Повреждён заголовок контейнера: не читается JSON');
    }
    if (!header || header.format !== 'storygame') throw new Error('Заголовок не от формата storygame');
    if (header.formatVersion && Number(header.formatVersion) > C.MAX_FORMAT) {
      const err = new Error('Формат файла версии ' + header.formatVersion + ', эта версия плеера поддерживает до ' + C.MAX_FORMAT);
      err.code = 'format-newer';
      throw err;
    }
    let payload = u8.subarray(8 + headerLen);

    if (header.encryption) {
      if (!password) {
        const err = new Error('Файл зашифрован, требуется пароль');
        err.needPassword = true;
        throw err;
      }
      const e = header.encryption;
      const key = await deriveKey(password, U.b64dec(e.salt), e.iterations || 200000);
      try {
        payload = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: U.b64dec(e.iv) }, key, payload));
      } catch (ex) {
        const err = new Error('Неверный пароль или повреждённый файл');
        err.needPassword = true;
        err.wrongPassword = true;
        throw err;
      }
    }
    if (header.encoding === 'gzip') {
      if (!hasCompression()) throw new Error('Браузер не поддерживает распаковку (DecompressionStream)');
      payload = await gunzip(payload);
    }
    return { game: JSON.parse(new TextDecoder().decode(payload)), header: header };
  };

  /* заголовок без распаковки: имя игры и версия формата для предпросмотра */
  C.headerOf = function (buffer) {
    const u8 = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    if (!C.isContainer(u8)) return null;
    const headerLen = new DataView(u8.buffer, u8.byteOffset).getUint32(4, true);
    if (headerLen <= 0 || 8 + headerLen > u8.length) return null;
    try { return JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + headerLen))); } catch (e) { return null; }
  };

  C.isContainer = function (u8) {
    return !!u8 && u8.length > 9 && u8[0] === MAGIC[0] && u8[1] === MAGIC[1] && u8[2] === MAGIC[2] && u8[3] === MAGIC[3];
  };

  SG.container = C;
})();

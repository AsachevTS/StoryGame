/* StoryGame Builder — утилиты */
(function () {
  const SG = (window.SG = window.SG || {});
  const U = {};
  let counter = 0;

  U.uid = function (p) {
    counter += 1;
    return (p || 'id') + '_' + Date.now().toString(36) + counter.toString(36) + Math.random().toString(36).slice(2, 6);
  };
  U.clone = function (o) { return o == null ? o : JSON.parse(JSON.stringify(o)); };
  U.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  U.bytes = function (n) {
    if (n == null || isNaN(n)) return '—';
    if (n < 1024) return n + ' Б';
    if (n < 1048576) return (n / 1024).toFixed(1) + ' КБ';
    if (n < 1073741824) return (n / 1048576).toFixed(2) + ' МБ';
    return (n / 1073741824).toFixed(2) + ' ГБ';
  };
  U.download = function (name, blob) {
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
  };
  U.readFile = function (file, as) {
    return new Promise(function (res, rej) {
      const fr = new FileReader();
      fr.onload = function () { res(fr.result); };
      fr.onerror = function () { rej(fr.error); };
      if (as === 'arraybuffer') fr.readAsArrayBuffer(file);
      else if (as === 'text') fr.readAsText(file);
      else fr.readAsDataURL(file);
    });
  };
  U.nowIso = function () { return new Date().toISOString(); };
  U.fmtDate = function (iso) {
    if (!iso) return '—';
    try { return new Date(iso).toLocaleString('ru-RU'); } catch (e) { return iso; }
  };
  U.slug = function (s) {
    return String(s || 'game').toLowerCase().replace(/[^a-z0-9а-яё]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'game';
  };
  U.debounce = function (fn, ms) {
    let t = null;
    return function () {
      const args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms || 300);
    };
  };
  U.b64enc = function (u8) {
    let s = '';
    const chunk = 0x8000;
    for (let i = 0; i < u8.length; i += chunk) s += String.fromCharCode.apply(null, u8.subarray(i, i + chunk));
    return btoa(s);
  };
  U.b64dec = function (str) {
    const bin = atob(str);
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  };
  U.bytesOfDataUrl = function (d) {
    if (!d) return 0;
    const i = d.indexOf(',');
    return i < 0 ? d.length : Math.floor((d.length - i - 1) * 3 / 4);
  };

  U.rgba = function (hex, a) {
    const h = String(hex || '').replace('#', '');
    if (!/^[0-9a-f]{6}$/i.test(h)) return 'rgba(200,162,74,' + (a == null ? 1 : a) + ')';
    const n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + (a == null ? 1 : a) + ')';
  };


  /* data-URL -> байты (для записи файлов в каталог и упаковки в архив) */
  U.dataUrlBytes = function (d) {
    if (!d) return null;
    const comma = String(d).indexOf(',');
    if (comma < 0) return null;
    const head = d.slice(0, comma);
    const body = d.slice(comma + 1);
    try {
      if (/;base64/i.test(head)) return U.b64dec(body);
      return U.utf8(decodeURIComponent(body));
    } catch (e) {
      return null;
    }
  };
  /* Заглушка для мест, где должно быть изображение. Одна на конструктор и плеер. */
  U.NO_CONTENT = 'Нет контента';
  U.imgPlaceholder = function (caption, cls) {
    return '<div class="img-empty' + (cls ? ' ' + cls : '') + '" role="img" title="' + U.esc(U.NO_CONTENT) +
      '" aria-label="' + U.esc(U.NO_CONTENT) + '">' +
      '<svg class="img-empty-art" viewBox="0 0 64 64" aria-hidden="true">' +
      '<rect x="7" y="12" width="50" height="40" rx="6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-dasharray="5 4"/>' +
      '<circle cx="20" cy="25" r="3" fill="currentColor" opacity="0.4"/>' +
      '<path d="M11 46l12-12 8 8 6-6 14 14" fill="none" stroke="currentColor" stroke-width="2.2" opacity="0.4"/>' +
      '<circle class="img-empty-qbg" cx="45" cy="40" r="12"/>' +
      '<text class="img-empty-q" x="45" y="45.5" text-anchor="middle">?</text>' +
      '</svg>' +
      '<div class="img-empty-text">' + U.esc(U.NO_CONTENT) + '</div>' +
      (caption ? '<div class="img-empty-cap">' + U.esc(caption) + '</div>' : '') +
      '</div>';
  };

  U.bytesToDataUrl = function (bytes, mime) {
    return 'data:' + (mime || 'application/octet-stream') + ';base64,' + U.b64enc(bytes);
  };
  U.utf8 = function (str) { return new TextEncoder().encode(String(str)); };
  U.text = function (bytes) { return new TextDecoder().decode(bytes); };
  U.safeName = function (name) {
    let n = String(name == null ? 'file' : name).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').trim();
    if (!n) n = 'file';
    if (n === '.' || n === '..') n = 'file';
    if (n.length > 110) {
      const dot = n.lastIndexOf('.');
      n = dot > 0 ? n.slice(0, 100) + n.slice(dot) : n.slice(0, 110);
    }
    return n;
  };
  U.uniqueName = function (name, used) {
    const base = U.safeName(name);
    if (!used[base]) { used[base] = 1; return base; }
    used[base]++;
    const dot = base.lastIndexOf('.');
    return dot > 0 ? base.slice(0, dot) + '-' + used[base] + base.slice(dot) : base + '-' + used[base];
  };
  U.crc32 = (function () {
    let table = null;
    return function (u8) {
      if (!table) {
        table = new Uint32Array(256);
        for (let i = 0; i < 256; i++) {
          let c = i;
          for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
          table[i] = c >>> 0;
        }
      }
      let crc = 0xFFFFFFFF;
      for (let i = 0; i < u8.length; i++) crc = table[(crc ^ u8[i]) & 0xFF] ^ (crc >>> 8);
      return (crc ^ 0xFFFFFFFF) >>> 0;
    };
  })();
  U.num = function (v) { const n = Number(v); return isFinite(n) ? n : 0; };

  SG.util = U;
})();

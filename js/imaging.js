/* StoryGame Builder — подготовка медиа: сжатие изображений до 1024 px и проверка видео */
(function () {
  const SG = window.SG, U = SG.util;
  const I = {};

  I.MAX_IMAGE = 1024;        /* самая большая сторона картинки после загрузки */
  I.MAX_VIDEO_SIDE = 800;    /* больше этого — предупреждаем автора */
  I.JPEG_QUALITY = 0.86;
  I.MAX_AUDIO_SEC = 20;                     /* длинная фраза — всё ещё нормально, выше — предупреждаем */
  I.MAX_AUDIO_BYTES = 3 * 1024 * 1024;      /* больше — файл тяжелый для сборки */

  function hasCanvas() {
    try { return !!document.createElement('canvas').getContext('2d'); } catch (e) { return false; }
  }

  /* ---------- изображения ---------- */

  /* Уменьшает картинку до I.MAX_IMAGE по большей стороне и пережимает её.
     Возвращает { data, mime, width, height, resized, size, before }.
     SVG и GIF не трогаем: у первого нет растра, у второго потеряется анимация. */
  I.shrink = function (dataUrl, mime) {
    return new Promise(function (resolve) {
      const type = String(mime || '');
      const out = { data: dataUrl, mime: type, resized: false, width: null, height: null };
      if (!dataUrl || /^image\/(svg|gif)/i.test(type) || !hasCanvas() || typeof Image === 'undefined') {
        resolve(out);
        return;
      }
      const im = new Image();
      im.onload = function () {
        try {
          const w = im.naturalWidth || im.width;
          const h = im.naturalHeight || im.height;
          if (!w || !h) { resolve(out); return; }
          const scale = Math.min(1, I.MAX_IMAGE / Math.max(w, h));
          const cw = Math.max(1, Math.round(w * scale));
          const ch = Math.max(1, Math.round(h * scale));
          const cv = document.createElement('canvas');
          cv.width = cw;
          cv.height = ch;
          const ctx = cv.getContext('2d');
          if (!ctx) { resolve(out); return; }
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(im, 0, 0, cw, ch);

          let alpha = false;
          try {
            const px = ctx.getImageData(0, 0, cw, ch).data;
            for (let i = 3; i < px.length; i += 4) {
              if (px[i] < 250) { alpha = true; break; }
            }
          } catch (e) { /* картинка с чужого домена — считаем без прозрачности */ }

          const enc = alpha ? 'image/png' : 'image/jpeg';
          const data = cv.toDataURL(enc, I.JPEG_QUALITY);
          const before = U.dataUrlBytes(dataUrl).length;
          const after = U.dataUrlBytes(data).length;
          /* не увеличиваем вес: если размер не изменился, а файл потяжелел — оставляем как было */
          if (scale === 1 && after >= before) { resolve(out); return; }
          resolve({
            data: data, mime: enc, resized: scale < 1,
            width: cw, height: ch, size: after, before: before
          });
        } catch (e) {
          resolve(out);
        }
      };
      im.onerror = function () { resolve(out); };
      im.src = dataUrl;
    });
  };

  /* ---------- видео ---------- */

  I.videoMeta = function (dataUrl) {
    return new Promise(function (resolve) {
      if (typeof document === 'undefined' || !dataUrl) { resolve(null); return; }
      const v = document.createElement('video');
      let done = false;
      const fin = function (info) {
        if (done) return;
        done = true;
        try { v.removeAttribute('src'); v.load(); } catch (e) { }
        resolve(info);
      };
      v.preload = 'metadata';
      v.muted = true;
      v.onloadedmetadata = function () {
        fin({ width: v.videoWidth || 0, height: v.videoHeight || 0, duration: v.duration || null });
      };
      v.onerror = function () { fin(null); };
      setTimeout(function () { fin(null); }, 5000);
      try { v.src = dataUrl; } catch (e) { fin(null); }
    });
  };

  I.needsWarning = function (meta) {
    return !!(meta && (meta.width > I.MAX_VIDEO_SIDE || meta.height > I.MAX_VIDEO_SIDE));
  };

  /* ---------- аудио ---------- */

  /* Длительность короткого аудио: проигрыватель не трогает файл, только читает meta */
  I.audioMeta = function (dataUrl) {
    return new Promise(function (resolve) {
      if (typeof document === 'undefined' || !dataUrl || typeof Audio === 'undefined') { resolve(null); return; }
      const a = new Audio();
      let done = false;
      const finish = function (v) { if (done) return; done = true; a.onloadedmetadata = null; a.onerror = null; resolve(v); };
      a.onloadedmetadata = function () {
        const d = a.duration;
        finish({ duration: isFinite(d) ? d : null });
      };
      a.onerror = function () { finish(null); };
      setTimeout(function () { finish(null); }, 4000);
      try { a.src = dataUrl; } catch (e) { finish(null); }
    });
  };

  I.audioHeavy = function (draft) {
    return !!(draft && ((draft.duration && draft.duration > I.MAX_AUDIO_SEC) || (draft.size || 0) > I.MAX_AUDIO_BYTES));
  };

  /* ---------- импорт ---------- */

  I.prepareFile = function (file) {
    const mime = String(file.type || '');
    const kind = mime.indexOf('video') === 0 ? 'video' : (mime.indexOf('audio') === 0 ? 'audio' : 'image');
    if (kind === 'audio') {
      return U.readFile(file, 'dataurl').then(function (dataUrl) {
        return I.audioMeta(dataUrl).then(function (m) {
          return {
            name: file.name, kind: 'audio', mime: mime || 'audio/mpeg',
            size: file.size, data: dataUrl, duration: m && m.duration
          };
        });
      });
    }
    return U.readFile(file, 'dataurl').then(function (dataUrl) {
      if (kind === 'video') {
        return I.videoMeta(dataUrl).then(function (m) {
          return {
            name: file.name, kind: 'video', mime: file.type || 'video/mp4',
            size: file.size, data: dataUrl,
            width: m && m.width, height: m && m.height, duration: m && m.duration
          };
        });
      }
      return I.shrink(dataUrl, file.type || '').then(function (r) {
        return {
          name: file.name, kind: 'image',
          mime: r.mime || file.type || 'image/png',
          size: r.size || file.size, data: r.data,
          width: r.width, height: r.height,
          originalSize: file.size, resized: !!r.resized
        };
      });
    });
  };

  /* Импорт нескольких файлов: сжатие картинок и предупреждение о крупном видео.
     opts.warnVideo(draft) -> Promise<bool> (false — файл не добавляем) */
  I.importFiles = function (files, opts) {
    opts = opts || {};
    const out = [];
    let chain = Promise.resolve();
    Array.from(files || []).forEach(function (file) {
      chain = chain.then(function () {
        return I.prepareFile(file).then(function (draft) {
          if (draft.kind === 'video' && I.needsWarning(draft) && opts.warnVideo) {
            return opts.warnVideo(draft).then(function (go) {
              if (go) out.push(draft);
            });
          }
          if (draft.kind === 'audio' && I.audioHeavy(draft) && opts.warnAudio) {
            return opts.warnAudio(draft).then(function (go) {
              if (go) out.push(draft);
            });
          }
          out.push(draft);
        }).catch(function (err) {
          if (opts.onError) opts.onError(err, file);
        });
      });
    });
    return chain.then(function () { return out; });
  };

  /* Пережимает уже загруженные изображения проекта до 1024 px. */
  I.recompressAll = function (project) {
    const list = (project.assets || []).filter(function (a) { return a.kind === 'image' && a.data; });
    let chain = Promise.resolve();
    let changed = 0;
    let saved = 0;
    list.forEach(function (a) {
      chain = chain.then(function () {
        return I.shrink(a.data, a.mime).then(function (r) {
          if (!r || r.data === a.data) return;
          const before = U.dataUrlBytes(a.data).length;
          const after = U.dataUrlBytes(r.data).length;
          if (after >= before) return;
          a.data = r.data;
          a.mime = r.mime;
          a.size = after;
          if (r.width) { a.width = r.width; a.height = r.height; }
          changed++;
          saved += before - after;
        });
      });
    });
    return chain.then(function () {
      if (changed) SG.store.touch('assets');
      return { changed: changed, saved: saved, total: list.length };
    });
  };

  SG.imaging = I;
})();

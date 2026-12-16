/* StoryGame Builder — мини-разметка текста сцен */
(function () {
  const SG = window.SG, U = SG.util;
  const R = {};

  R.HINTS = '**жирный** · *курсив* · __подчёркнутый__';

  /* Экранирование выполняется до подстановки тегов, поэтому HTML из текста не исполняется. */
  R.render = function (str) {
    let s = U.esc(str == null ? '' : String(str));
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^\s*](?:[^*\n]*[^\s*])?)\*(?!\*)/g, '$1<em>$2</em>');
    s = s.replace(/__([^_]+)__/g, '<u>$1</u>');
    s = s.replace(/\n/g, '<br>');
    return s;
  };

  R.strip = function (str) {
    return String(str == null ? '' : str)
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^\s*](?:[^*\n]*[^\s*])?)\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1');
  };

  R.hasMarkup = function (str) {
    return /\*\*|__|(^|[^*])\*[^*\n]+\*/.test(String(str || ''));
  };

  /* Обёртка выделенного фрагмента маркерами (для панели инструментов редактора). */
  R.wrap = function (text, start, end, kind) {
    const markers = { bold: '**', italic: '*', underline: '__' };
    const m = markers[kind] || '**';
    const value = String(text || '');
    const sel = value.slice(start, end) || 'текст';
    const next = value.slice(0, start) + m + sel + m + value.slice(end);
    return { value: next, caretStart: start + m.length, caretEnd: start + m.length + sel.length };
  };

  SG.richtext = R;
})();

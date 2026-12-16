/* Достаёт из файла строки, которые видит автор: тексты между тегами, значения
   title/placeholder/alt/aria-label и обычные строковые литералы без разметки.
   Общий модуль для tools/i18n_extract.js и tools/_lits.js. */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');

const CODE = /function|=>|querySelector|innerHTML|classList|addEventListener|http|U\.|M\.|SG\.|\{\}|<\/?[a-z]/i;

function literals(src) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch !== "'" && ch !== '"' && ch !== '`') { i++; continue; }
    const q = ch;
    let j = i + 1;
    let buf = '';
    while (j < src.length) {
      const c = src[j];
      if (c === '\\') { buf += src[j + 1] === 'n' ? '\n' : src[j + 1]; j += 2; continue; }
      if (c === q) break;
      buf += c;
      j++;
    }
    out.push(buf);
    i = j + 1;
  }
  return out;
}

function valuesInHtml(chunk) {
  const out = [];
  const re = />([^<>]+)</g;
  let m;
  while ((m = re.exec(chunk))) out.push(m[1]);
  const re2 = /(?:title|placeholder|aria-label|alt)="([^"]*)"/g;
  while ((m = re2.exec(chunk))) out.push(m[1]);
  return out;
}

function clean(v) {
  v = String(v).replace(/&laquo;/g, '«').replace(/&raquo;/g, '»').replace(/&mdash;/g, '—')
    .replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  return v;
}

function stringsOf(file) {
  const src = fs.readFileSync(path.join(root, file), 'utf8');
  const chunks = file.endsWith('.html') ? [src] : literals(src);
  const seen = new Set();
  chunks.forEach((chunk) => {
    const parts = /[<>]/.test(chunk) ? valuesInHtml(chunk) : [chunk];
    parts.forEach((raw) => {
      const v = clean(raw);
      if (!v || !/[А-Яа-яЁё]/.test(v)) return;
      if (v.length > 240 || v.length < 2) return;
      if (CODE.test(v)) return;
      seen.add(v);
    });
  });
  return Array.from(seen).sort();
}

module.exports = { stringsOf, literals };

if (require.main === module) {
  const args = process.argv.slice(2);
  const budget = Number(args[args.length - 1]) > 100 ? Number(args.pop()) : 4200;
  let used = 0;
  (args.length ? args : ['index.html']).forEach((f) => {
    const list = stringsOf(f);
    console.log('### ' + f + ' (' + list.length + ')');
    list.forEach((s, i) => {
      if (used + s.length > budget) return;
      used += s.length + 6;
      console.log((i + 1) + '\t' + s);
    });
  });
}

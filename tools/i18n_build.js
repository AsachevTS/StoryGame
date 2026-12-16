/* Собирает js/i18n_dict.js из tools/i18n_src.json и переводов tools/i18n_en/<файл>.txt.
   В переводе одна строка на исходную, порядок тот же. Строка "=" означает «оставить как есть».
   Если число строк не совпало — сборка падает: значит перевод сдвинулся.
   node tools/i18n_build.js [--list <файл>] */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const srcFile = path.join(__dirname, 'i18n_src.json');
const enDir = path.join(__dirname, 'i18n_en');

const src = JSON.parse(fs.readFileSync(srcFile, 'utf8'));
const argv = process.argv.slice(2);
const listArg = argv[0] === '--list' ? argv[1] : null;

if (listArg) {
  const list = src[listArg] || [];
  list.forEach((s, i) => console.log((i + 1) + '\t' + s));
  console.log('? всего ' + list.length);
  process.exit(0);
}

const dict = new Map();
const problems = [];
let translated = 0;
let kept = 0;

Object.keys(src).forEach((file) => {
  const ruList = src[file];
  const enPath = path.join(enDir, file.replace(/[\/\\]/g, '_') + '.txt');
  if (!fs.existsSync(enPath)) { problems.push(file + ': нет перевода (' + ruList.length + ' строк)'); return; }
  const raw = fs.readFileSync(enPath, 'utf8').split('\n');
  while (raw.length && raw[raw.length - 1].trim() === '') raw.pop();
  if (raw.length !== ruList.length) {
    problems.push(file + ': строк ' + ruList.length + ', переводов ' + raw.length);
    return;
  }
  ruList.forEach((ru, i) => {
    const en = raw[i].trim();
    if (!en || en === '=') { kept++; return; }
    if (dict.has(ru) && dict.get(ru) !== en) {
      problems.push('разный перевод одной строки: «' + ru + '» -> «' + dict.get(ru) + '» / «' + en + '»');
      return;
    }
    dict.set(ru, en);
    translated++;
  });
});

if (problems.length) {
  console.log('не собрано:');
  problems.forEach((p) => console.log('  ✘ ' + p));
  process.exit(1);
}

const body = Array.from(dict.keys()).sort().map((k) => '    ' + JSON.stringify(k) + ': ' + JSON.stringify(dict.get(k))).join(',\n');
const out = '/* Словарь интерфейса RU->EN. Собирается tools/i18n_build.js из tools/i18n_en/*.txt,\n' +
  '   руками этот файл не правят. Исходные строки — русские подписи в js/ и index.html. */\n' +
  '(function () {\n  const SG = (window.SG = window.SG || {});\n  SG.i18nDict = Object.assign(SG.i18nDict || {}, {\n' +
  body + '\n  });\n})();\n';
fs.writeFileSync(path.join(root, 'js', 'i18n_dict.js'), out);
console.log('готово: переведено ' + translated + ', оставлено как есть ' + kept + ', всего ключей ' + dict.size);

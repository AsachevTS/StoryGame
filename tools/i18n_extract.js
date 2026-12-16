/* Собирает русские строки интерфейса конструктора по файлам в tools/i18n_src.json.
   Ручной труд здесь один — английские строки в tools/i18n_en/<файл>.txt, по одной на
   строку и в том же порядке. node tools/i18n_extract.js */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');

const FILES = [
  'index.html', 'js/app.js', 'js/ui_common.js', 'js/view_map.js', 'js/view_scene.js',
  'js/view_data.js', 'js/view_menu.js', 'js/view_check.js', 'js/view_test.js',
  'js/view_groups.js', 'js/view_folder.js', 'js/view_ai.js', 'js/project_folder.js',
  'js/actions.js', 'js/cond.js', 'js/validate.js'
];

const { stringsOf } = require('./i18n_scan');

const src = {};
FILES.forEach((f) => {
  const list = stringsOf(f);
  if (list.length) src[f] = list;
});
fs.writeFileSync(path.join(__dirname, 'i18n_src.json'), JSON.stringify(src, null, 1) + '\n');
let total = 0;
Object.keys(src).forEach((f) => { total += src[f].length; });
console.log('файлов: ' + Object.keys(src).length + ', строк: ' + total);
Object.keys(src).forEach((f) => console.log('  ' + f + ': ' + src[f].length));

// Копирует файлы приложения в desktop/web для Electron-сборки.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const dest = path.join(__dirname, 'web');

fs.rmSync(dest, { recursive: true, force: true });
fs.mkdirSync(dest, { recursive: true });

for (const f of ['index.html', 'player.html']) {
  fs.copyFileSync(path.join(root, f), path.join(dest, f));
}
for (const d of ['css', 'js', 'assets', 'docs', 'examples']) {
  fs.cpSync(path.join(root, d), path.join(dest, d), { recursive: true });
}
console.log('desktop/web обновлён');

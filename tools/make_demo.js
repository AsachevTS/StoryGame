/* Сборка демо-файлов: node tools/make_demo.js */
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const root = path.join(__dirname, '..');
const ctx = {
  console, btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
  atob: (s) => Buffer.from(s, 'base64').toString('binary'),
  crypto: globalThis.crypto, TextEncoder, TextDecoder, Blob, Response,
  CompressionStream: globalThis.CompressionStream, DecompressionStream: globalThis.DecompressionStream,
  setTimeout, clearTimeout
};
ctx.window = ctx;
vm.createContext(ctx);
['util', 'version', 'richtext', 'model', 'project_folder', 'cond', 'actions', 'runtime', 'validate', 'container'].forEach(function (f) {
  vm.runInContext(fs.readFileSync(path.join(root, 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
});
const SG = ctx.SG;
const project = require('./demo_project.js')(SG);

function svgData(svg) {
  return 'data:image/svg+xml;base64,' + Buffer.from(svg, 'utf8').toString('base64');
}

const harbor = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="700" viewBox="0 0 1200 700">
<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#1d2b3a"/><stop offset="0.55" stop-color="#4a5b63"/><stop offset="0.56" stop-color="#2a3a44"/><stop offset="1" stop-color="#16202a"/>
</linearGradient></defs>
<rect width="1200" height="700" fill="url(#sky)"/>
<circle cx="950" cy="130" r="46" fill="#d9c48a" opacity="0.85"/>
<path d="M0 390 Q 200 372 400 388 T 800 384 T 1200 392 L1200 700 L0 700 Z" fill="#1b2731"/>
<path d="M120 400 L 220 400 L 210 470 L 130 470 Z" fill="#0f171d"/>
<path d="M240 400 L 250 250 L 258 400 Z" fill="#0f171d"/>
<path d="M330 396 Q 420 330 520 396 Z" fill="#0e151b"/>
<rect x="640" y="330" width="240" height="66" rx="6" fill="#101820"/>
<rect x="700" y="290" width="30" height="40" fill="#101820"/>
<path d="M0 470 Q 300 452 600 468 T 1200 462 L1200 700 L0 700 Z" fill="#0d151b"/>
<g opacity="0.5"><path d="M0 520 Q 300 508 600 518 T 1200 512" stroke="#2b3b47" stroke-width="2" fill="none"/>
<path d="M0 570 Q 300 560 600 568 T 1200 562" stroke="#22303a" stroke-width="2" fill="none"/></g>
</svg>`;

const hold = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="700" viewBox="0 0 1200 700">
<defs><radialGradient id="lamp" cx="0.5" cy="0.35" r="0.7">
<stop offset="0" stop-color="#4a3d24"/><stop offset="0.5" stop-color="#1d1a14"/><stop offset="1" stop-color="#0a0a0c"/>
</radialGradient></defs>
<rect width="1200" height="700" fill="url(#lamp)"/>
<g stroke="#2b2418" stroke-width="10" opacity="0.85">
<path d="M0 120 L1200 90"/><path d="M120 0 L150 700"/><path d="M420 0 L400 700"/><path d="M760 0 L790 700"/><path d="M1040 0 L1010 700"/>
</g>
<rect x="520" y="430" width="220" height="140" fill="#211a12" stroke="#3a2f1e" stroke-width="4"/>
<circle cx="600" cy="330" r="52" fill="#d8b465" opacity="0.25"/>
</svg>`;

const portrait = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 300 300">
<rect width="300" height="300" fill="#1a1d22"/>
<circle cx="150" cy="115" r="52" fill="#3f4650"/>
<path d="M60 280 Q 150 170 240 280 Z" fill="#3f4650"/>
<circle cx="150" cy="115" r="52" fill="none" stroke="#c8a24a" stroke-width="2" opacity="0.6"/>
</svg>`;


const fullBody = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400" viewBox="0 0 300 400">
<rect width="300" height="400" fill="#191c21"/>
<circle cx="150" cy="86" r="40" fill="#3f4650"/>
<path d="M150 132 L104 320 L196 320 Z" fill="#414854"/>
<path d="M104 320 L92 372 L208 372 L196 320 Z" fill="#333a44"/>
<circle cx="150" cy="86" r="40" fill="none" stroke="#c8a24a" stroke-width="2" opacity="0.55"/>
</svg>`;

const cloak = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400" viewBox="0 0 300 400">
<rect width="300" height="400" fill="#161a1f"/>
<path d="M150 60 L86 150 L60 380 L240 380 L214 150 Z" fill="#2f3a4a"/>
<path d="M150 60 L120 150 L180 150 Z" fill="#3b4859"/>
<path d="M60 380 L240 380" stroke="#c8a24a" stroke-width="2" opacity="0.5"/>
<circle cx="150" cy="42" r="26" fill="#3f4650"/>
</svg>`;

const now = new Date().toISOString();
/* звук из demo_project.js сохраняем, картинки добавляем к нему */
project.assets = (project.assets || []).concat([
  { id: 'm_harbor', name: 'harbor.svg', kind: 'image', mime: 'image/svg+xml', size: harbor.length, data: svgData(harbor), group: 'grp_port', addedAt: now },
  { id: 'm_hold', name: 'hold.svg', kind: 'image', mime: 'image/svg+xml', size: hold.length, data: svgData(hold), group: 'grp_hold', addedAt: now },
  { id: 'm_portrait', name: 'portrait.svg', kind: 'image', mime: 'image/svg+xml', size: portrait.length, data: svgData(portrait), group: 'grp_common', addedAt: now },
  { id: 'm_full', name: 'full-body.svg', kind: 'image', mime: 'image/svg+xml', size: fullBody.length, data: svgData(fullBody), group: 'grp_common', addedAt: now },
  { id: 'm_cloak', name: 'cloak.svg', kind: 'image', mime: 'image/svg+xml', size: cloak.length, data: svgData(cloak), group: 'grp_common', addedAt: now }
]);

function byId(id) { return project.scenes.find((s) => s.id === id); }
byId('s_harbor').media.bg = { asset: 'm_harbor', fit: 'cover', opacity: 1 };
byId('s_pier').media.bg = { asset: 'm_harbor', fit: 'cover', opacity: 0.9 };
byId('s_hold').media.bg = { asset: 'm_hold', fit: 'cover', opacity: 1 };
byId('s_treasure').media.bg = { asset: 'm_hold', fit: 'cover', opacity: 1 };
byId('s_harbor').notes = 'Демо-проект: параметры, предметы, условия и карта сценария.';
project.menu.subtitle = { ru: 'Интерактивная история в трёх сценах', en: 'An interactive story in three scenes' };
project.menu.credits = { ru: 'Инструмент для ваших игровых идей (с) 2026', en: 'A tool for your game ideas (c) 2026' };
project.menu.team = [
  { id: 'team_author', nick: 'Автор', url: 'https://example.com/workshop', role: { ru: 'сценарий, тексты', en: 'story, writing' } },
  { id: 'team_artist', nick: 'Художник', role: { ru: 'иллюстрации', en: 'illustrations' } }
];
project.menu.labels = {
  start: { en: 'Start' },
  character: { en: 'Character' },
  journal: { en: 'Journal' },
  attributes: { en: 'Attributes' },
  details: { en: 'Details' },
  backToMenu: { en: 'Back to menu' },
  startOver: { en: 'Start over' },
  creditsTitle: { en: 'Made by:' },
  noActions: { en: 'No available actions.' }
};
project.menu.start = { enabled: true, showContinue: true, showSettings: true, showCredits: true };
project.menu.links = [
  { id: 'lnk_patreon', label: 'Patreon автора', url: 'https://www.patreon.com/example', kind: 'patreon' },
  { id: 'lnk_site', label: 'Сайт автора', url: 'https://example.com', kind: 'link' }
];
/* пример: деталь меняется по ходу игры */
project.character.details = project.character.details || [];
project.ui.portraitAsset = 'm_portrait';
project.character.portraitAsset = 'm_portrait';
project.character.fullAsset = 'm_full';
project.character.clothingAsset = null;   /* одежда появится по ходу игры */
project.character.images = [{ asset: 'm_harbor' }, { asset: 'm_hold' }];

/* смена внешности в событии: в трюме герой накидывает плащ */
const nightBtn = project.scenes.find((s) => s.id === 's_pier_night').buttons[0];
nightBtn.actions = (nightBtn.actions || []).concat([{ t: 'look', slot: 'clothing', asset: 'm_cloak' }]);

const outDir = path.join(root, 'examples');
if (!fs.existsSync(outDir)) fs.mkdirSync(outDir);

fs.writeFileSync(path.join(outDir, 'demo.project.json'), JSON.stringify(project, null, 1));
console.log('demo.project.json — ' + fs.statSync(path.join(outDir, 'demo.project.json')).size + ' Б');

(async () => {
  const game = SG.model.toGame(project, { authorData: true });
  const gz = await SG.container.pack(game, { compress: true });
  fs.writeFileSync(path.join(outDir, 'demo.storygame'), Buffer.from(gz.bytes));
  console.log('demo.storygame — ' + gz.bytes.length + ' Б (gzip)');

  const locked = await SG.container.pack(game, { compress: true, password: 'demo123' });
  fs.writeFileSync(path.join(outDir, 'demo_locked.storygame'), Buffer.from(locked.bytes));
  console.log('demo_locked.storygame — ' + locked.bytes.length + ' Б (пароль: demo123)');

  const plain = await SG.container.pack(SG.model.toGame(project, { authorData: false }), { compress: false });
  fs.writeFileSync(path.join(outDir, 'demo_plain.storygame'), Buffer.from(plain.bytes));
  console.log('demo_plain.storygame — ' + plain.bytes.length + ' Б');
})();

/* --- пример каталога проекта: project.json + media/ + README.txt --- */
Object.defineProperty(globalThis, '__SG_WRITE_FOLDER__', { value: true });
(function writeFolderDemo() {
  if (!SG || !SG.folder) return;
  const dir = path.join(__dirname, '..', 'examples', 'demo_folder');
  const media = path.join(dir, 'media');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(media, { recursive: true });
  const col = SG.folder.collect(project, {});
  col.files.forEach(function (f) {
    const target = path.join(dir, f.path);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, f.bytes ? Buffer.from(f.bytes) : f.text);
  });
  fs.writeFileSync(path.join(dir, 'README.txt'), SG.folder.readme(project), 'utf8');
  fs.mkdirSync(path.join(dir, 'pages'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'game'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'game', '.keep'), '', 'utf8');
  console.log('Готово: examples/demo_folder (' + col.files.length + ' файлов + README)');
})();

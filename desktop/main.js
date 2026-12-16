// StoryGame Builder — настольная версия (запуск веб-приложения в отдельном окне)
// Сборка exe: см. docs/EXE.md и tools/build_exe.ps1 / tools/build_exe.sh
const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const path = require('path');

const APP_DIR = path.join(__dirname, 'web');
let win = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: '#14161a',
    title: 'StoryGame Builder',
    icon: path.join(__dirname, 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false
    }
  });

  win.loadFile(path.join(APP_DIR, 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
  win.on('closed', () => { win = null; });
}

function buildMenu() {
  const template = [
    {
      label: 'Файл',
      submenu: [
        { label: 'Открыть проект…', accelerator: 'CmdOrCtrl+O', click: () => win && win.webContents.executeJavaScript("document.getElementById('btnOpen').click()") },
        { label: 'Сохранить', accelerator: 'CmdOrCtrl+S', click: () => win && win.webContents.executeJavaScript("document.getElementById('btnSave').click()") },
        { label: 'Экспорт игры…', accelerator: 'CmdOrCtrl+E', click: () => win && win.webContents.executeJavaScript("document.getElementById('btnExport').click()") },
        { type: 'separator' },
        { label: 'Выход', role: 'quit' }
      ]
    },
    {
      label: 'Правка',
      submenu: [
        { label: 'Отменить', accelerator: 'CmdOrCtrl+Z', click: () => win && win.webContents.executeJavaScript("document.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true}))") },
        { label: 'Повторить', accelerator: 'CmdOrCtrl+Shift+Z', click: () => win && win.webContents.executeJavaScript("document.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,shiftKey:true,bubbles:true}))") },
        { type: 'separator' },
        { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }
      ]
    },
    {
      label: 'Вид',
      submenu: [
        { role: 'reload' }, { role: 'toggleDevTools' }, { type: 'separator' },
        { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: 'Справка',
      submenu: [
        { label: 'Формат файла игры', click: () => shell.openPath(path.join(APP_DIR, 'docs', 'FORMAT.md')) },
        { label: 'Руководство', click: () => shell.openPath(path.join(APP_DIR, 'docs', 'README.md')) },
        {
          label: 'О программе',
          click: () => dialog.showMessageBox(win, {
            type: 'info',
            icon: path.join(__dirname, 'build', 'icon.png'),
            title: 'О программе',
            message: 'StoryGame Builder',
            detail: 'Инструмент для ваших игровых идей (с) 2026\n\nВерсия 1.1 · формат .storygame v2'
          })
        }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.whenReady().then(() => {
  createWindow();
  buildMenu();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

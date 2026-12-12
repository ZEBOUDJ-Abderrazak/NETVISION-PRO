const { app, BrowserWindow, shell, dialog } = require('electron');
const path = require('node:path');

let mainWindow = null;
let serverHandle = null;

async function startBackend() {
  process.env.NETVISION_NO_AUTO_START = '1';
  process.env.NODE_ENV = 'production';
  process.env.NETVISION_DATA_DIR = app.isPackaged ? app.getPath('userData') : process.cwd();

  const serverModulePath = path.resolve(__dirname, '../dist-server/server.cjs');
  const distDir = path.resolve(__dirname, '../dist');

  const { createServer } = require(serverModulePath);
  serverHandle = await createServer({
    port: 0,
    host: '127.0.0.1',
    staticDir: distDir,
  });

  return `http://127.0.0.1:${serverHandle.port}`;
}

async function createWindow() {
  const url = await startBackend();

  mainWindow = new BrowserWindow({
    width: 1420,
    height: 920,
    minWidth: 1024,
    minHeight: 700,
    title: 'NETVISION PRO — Enterprise PC Diagnostics & Network Discovery Suite',
    backgroundColor: '#0B1120',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  // Open external links (such as https://nmap.org/download.html) in the user's system browser
  mainWindow.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
    if (/^https?:\/\//i.test(targetUrl) && !targetUrl.startsWith(url)) {
      shell.openExternal(targetUrl);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (!targetUrl.startsWith(url)) {
      event.preventDefault();
      if (/^https?:\/\//i.test(targetUrl)) {
        shell.openExternal(targetUrl);
      }
    }
  });

  await mainWindow.loadURL(url);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  try {
    await createWindow();
  } catch (err) {
    dialog.showErrorBox('NETVISION PRO Startup Error', err instanceof Error ? err.stack || err.message : String(err));
    app.quit();
  }

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      await createWindow();
    }
  });
});

app.on('window-all-closed', async () => {
  if (serverHandle) {
    try {
      await serverHandle.close();
    } catch {
      // ignore close errors
    }
    serverHandle = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

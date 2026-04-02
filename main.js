const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');

let mainWindow;
let serialPort = null;
let parser = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 860,
    minWidth: 1100,
    minHeight: 700,
    // Normal native window — no custom frame
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    }
  });

  mainWindow.loadFile('src/index.html');

  mainWindow.on('closed', () => {
    if (serialPort && serialPort.isOpen) serialPort.close();
    mainWindow = null;
  });
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// ── Serial Port Management ────────────────────────────────────────────────────
ipcMain.handle('list-ports', async () => {
  try {
    const { SerialPort } = require('serialport');
    const ports = await SerialPort.list();
    return ports.map(p => ({ path: p.path, manufacturer: p.manufacturer || '' }));
  } catch (e) {
    return [];
  }
});

ipcMain.handle('connect-port', async (event, { path: portPath, baud }) => {
  try {
    const { SerialPort } = require('serialport');
    const { ReadlineParser } = require('@serialport/parser-readline');

    if (serialPort && serialPort.isOpen) await serialPort.close();

    serialPort = new SerialPort({ path: portPath, baudRate: parseInt(baud) });
    parser = serialPort.pipe(new ReadlineParser({ delimiter: '\n' }));

    parser.on('data', (line) => {
      if (mainWindow) mainWindow.webContents.send('serial-data', line.trim());
    });

    serialPort.on('error', (err) => {
      if (mainWindow) mainWindow.webContents.send('serial-error', err.message);
    });

    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

ipcMain.handle('disconnect-port', async () => {
  try {
    if (serialPort && serialPort.isOpen) {
      await new Promise((res, rej) => serialPort.close(err => err ? rej(err) : res()));
    }
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

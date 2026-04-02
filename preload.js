// preload.js — exposes safe IPC bridge
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  minimize:       ()           => ipcRenderer.send('window-minimize'),
  maximize:       ()           => ipcRenderer.send('window-maximize'),
  close:          ()           => ipcRenderer.send('window-close'),
  listPorts:      ()           => ipcRenderer.invoke('list-ports'),
  connectPort:    (opts)       => ipcRenderer.invoke('connect-port', opts),
  disconnectPort: ()           => ipcRenderer.invoke('disconnect-port'),
  onSerialData:   (cb)         => ipcRenderer.on('serial-data',  (_, d) => cb(d)),
  onSerialError:  (cb)         => ipcRenderer.on('serial-error', (_, e) => cb(e)),
  removeAllListeners: (ch)     => ipcRenderer.removeAllListeners(ch)
});

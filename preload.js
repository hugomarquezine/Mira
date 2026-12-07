const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('island', {
  setIgnore: (ignore) => ipcRenderer.send('set-ignore', !!ignore),
  hitRects: (r) => ipcRenderer.send('hit-rects', r),
  media: (cmd) => ipcRenderer.send('media-cmd', cmd),
  quit: () => ipcRenderer.send('quit'),
  onMedia: (fn) => ipcRenderer.on('media', (_e, d) => fn(d)),
  onSys: (fn) => ipcRenderer.on('sys', (_e, d) => fn(d)),
  onDemo: (fn) => ipcRenderer.on('demo-notify', () => fn()),
  onOpenClaude: (fn) => ipcRenderer.on('open-claude', () => fn()),
  onClaudeKey: (fn) => ipcRenderer.on('claude-key', (_e, ok) => fn(ok)),
  onNotify: (fn) => ipcRenderer.on('notify', (_e, d) => fn(d)),
  onClaude: (fn) => ipcRenderer.on('claude', (_e, d) => fn(d)),
  claudeFocus: (id) => ipcRenderer.send('claude-focus', id),
  settings: () => ipcRenderer.invoke('settings-get'),
  setSetting: (key, value) => ipcRenderer.invoke('settings-set', { key, value }),
  onWake: (fn) => ipcRenderer.on('wake', () => fn()),
});

contextBridge.exposeInMainWorld('dockApi', {
  setIgnore: (ignore) => ipcRenderer.send('set-ignore', !!ignore),
  hitRects: (r) => ipcRenderer.send('hit-rects', r),
  click: (key, button) => ipcRenderer.send('dock-click', { key, button }),
  windowAction: (hwnd, action) => ipcRenderer.send('dock-window', { hwnd, action }),
  menu: (key, action) => ipcRenderer.send('dock-menu', { key, action }),
  sys: (what) => ipcRenderer.send('dock-sys', what),
  onItems: (fn) => ipcRenderer.on('dock-items', (_e, d) => fn(d)),
  onTray: (fn) => ipcRenderer.on('tray-info', (_e, d) => fn(d)),
  onRecycle: (fn) => ipcRenderer.on('recycle', (_e, d) => fn(d)),
  trash: (action) => ipcRenderer.send('dock-trash', action),
  trashFiles: (files) => ipcRenderer.send('dock-trash-files', Array.from(files || []).map((f) => { try { return webUtils.getPathForFile(f); } catch { return ''; } }).filter(Boolean)),
  onWake: (fn) => ipcRenderer.on('wake', () => fn()),
});

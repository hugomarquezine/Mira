// Mira (antes WinIsland) — Dynamic Island + Dock para Windows 11
const { app, BrowserWindow, screen, ipcMain, globalShortcut, shell, powerMonitor } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');

const TEST = process.env.WINISLAND_TEST === '1';
const ROOT = __dirname;
// instalado, o app fica dentro de app.asar; scripts que o PowerShell/Node executam ficam desempacotados ao lado
const SCRIPTS = path.join(ROOT.replace(/app\.asar$/, 'app.asar.unpacked'), 'scripts');
// as pastas de dados continuam com o nome antigo (WinIsland) para quem atualiza não perder ajustes e estado
const DATA_DIR = path.join(app.getPath('appData'), 'WinIsland');
try { app.setPath('userData', DATA_DIR); } catch {}

// com a tela desligada o Chromium acha que as janelas estão "tapadas" e para de desenhá-las;
// em janelas transparentes sempre-no-topo ele às vezes não volta mais. Desliga essa conta.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');

// ------------------------------------------------------------------ config
const CONFIG = (() => {
  const def = { island: true, dock: true, hideTaskbar: true, claudeMonitor: true, claudeSound: true, claudeDoneAlerts: true, autoHide: true };
  // config.json do projeto e, por cima, %APPDATA%\WinIsland\config.json (no app instalado é o único editável)
  let cfg = { ...def };
  for (const f of [path.join(ROOT, 'config.json'), path.join(DATA_DIR, 'config.json')]) {
    try { cfg = { ...cfg, ...JSON.parse(fs.readFileSync(f, 'utf8')) }; } catch {}
  }
  return cfg;
})();

if (process.env.WINISLAND_SOFTWARE === '1') app.disableHardwareAcceleration();

// chamado pelo desinstalador: desliga avisos do Claude, tira do início do Windows e devolve a barra
if (process.argv.includes('--cleanup')) {
  try { const h = require('./scripts/claude-hooks-install.js'); if (h.status()) h.remove(); } catch {}
  try { fs.unlinkSync(path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'WinIsland.lnk')); } catch {}
  try { require('child_process').spawnSync('schtasks.exe', ['/Delete', '/TN', 'WinIsland', '/F'], { windowsHide: true, timeout: 15000 }); } catch {}
  if (fs.existsSync(path.join(DATA_DIR, 'taskbar-state.json'))) {
    try {
      require('child_process').spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
        path.join(SCRIPTS, 'restore-taskbar.ps1'), '-StateDir', DATA_DIR], { windowsHide: true, timeout: 20000 });
    } catch {}
  }
  app.exit(0);
  process.exit(0);
}

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

// tamanhos (DIP)
const ISLAND = { w: 460, h: 200, top: 0 };
const DOCK = { h: 420, reserve: 64 };   // janela do dock / faixa reservada embaixo (maximizadas param acima dela)

let island = null;
let dock = null;
let mediaProc = null;
let helper = null;
let quitting = false;
let fullscreen = false;

const send = (w, ch, payload) => { if (w && !w.isDestroyed()) w.webContents.send(ch, payload); };
const LOG_FILE = path.join(app.getPath('appData'), 'WinIsland', 'app.log');
const log = (...a) => {
  try { fs.appendFileSync(LOG_FILE, `${new Date().toISOString()}  ${a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')}
`); } catch {}
  // aberto pelo Agendador de Tarefas não há console: escrever nele pode falhar
  try { console.log('[winisland]', ...a); } catch {}
};

// toda saída fica no log com o motivo: se o app "sumir", dá pra saber o que foi
let quitReason = '';
function quitApp(why) { if (!quitReason) quitReason = why; app.quit(); }
log('abriu', `v${app.getVersion()}`, process.argv.includes('--autostart') ? '(início do Windows)' : '');
process.on('uncaughtException', (e) => log('erro no app:', (e && e.stack) || String(e)));
process.on('unhandledRejection', (e) => log('promessa sem tratamento:', (e && e.stack) || String(e)));
// travada do processo principal: o "porteiro" do mouse (50 ms) para junto, e clique no dock se perde
{ let tick = Date.now(); setInterval(() => { const lag = Date.now() - tick - 250; tick = Date.now(); if (lag > 300) log('processo principal travou', `${lag} ms`); }, 250); }
app.on('child-process-gone', (_e, d) => log('processo caiu:', d.type, d.reason, d.exitCode));

// ================================================================== auxiliar nativo (PowerShell + C#)
class Helper {
  // Uma coisa por vez no ajudante: antes tudo ia direto pro PowerShell e um clique no dock esperava
  // atrás de lixeira, bandeja e ícones (até 1,5 s). Agora a fila fica aqui e o que a pessoa fez
  // (clique, teclas) passa na frente: no máximo espera o comando que já está rodando.
  constructor() { this.id = 0; this.timeouts = 0; this.pending = new Map(); this.queue = []; this.busy = null; this.ready = null; this.start(); }
  start() {
    this.proc = spawn('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-File', path.join(SCRIPTS, 'win-helper.ps1'), '-SelfPid', String(process.pid),
    ], { windowsHide: true });
    let buf = '';
    let resolveReady;
    this.ready = new Promise((r) => (resolveReady = r));
    this.ready.then(() => this.pump());
    this.proc.stdout.setEncoding('utf8');
    this.proc.stdout.on('data', (chunk) => {
      buf += chunk;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).replace(/^﻿/, '').trim();
        buf = buf.slice(i + 1);
        if (!line) continue;
        let msg; try { msg = JSON.parse(line); } catch { continue; }
        if (msg.id === 0) { resolveReady(); continue; }
        const p = this.pending.get(msg.id);
        if (!p) continue;
        this.pending.delete(msg.id);
        this.timeouts = 0;
        const ms = Date.now() - p.t0;
        if (ms > 400) log('ajudante lento:', p.cmd, `${ms} ms`, `(na fila ${p.sent - p.t0} ms, fila ${this.queue.length})`);
        msg.error ? p.reject(new Error(msg.error)) : p.resolve(msg.data);
        if (this.busy === msg.id) { this.busy = null; this.pump(); }
      }
    });
    this.proc.stderr.on('data', (d) => console.warn('[helper]', String(d).trim()));
    this.proc.on('exit', () => {
      for (const p of this.pending.values()) p.reject(new Error('helper saiu'));
      this.pending.clear();
      this.busy = null;
      if (!quitting) setTimeout(() => this.start(), 1500);
    });
  }
  pump() {
    if (this.busy || !this.queue.length || !this.proc.stdin.writable) return;
    const job = this.queue.shift();
    this.busy = job.id;
    job.sent = Date.now();
    this.pending.set(job.id, job);
    this.proc.stdin.write([job.id, job.cmd, ...job.args].join('|') + '\n');
    setTimeout(() => {
      if (!this.pending.delete(job.id)) return;
      job.reject(new Error('timeout ' + job.cmd));
      if (this.busy === job.id) { this.busy = null; this.pump(); }
      // depois de suspender o PC o PowerShell às vezes fica vivo mas mudo: reinicia
      if (++this.timeouts >= 2) { log('helper travado, reiniciando'); this.timeouts = 0; try { this.proc.kill(); } catch {} }
    }, 8000);
  }
  enqueue(urgent, cmd, args) {
    return new Promise((resolve, reject) => {
      const job = { id: ++this.id, cmd, args, resolve, reject, t0: Date.now() };
      urgent ? this.queue.unshift(job) : this.queue.push(job);
      this.pump();
    });
  }
  call(cmd, ...args) { return this.enqueue(false, cmd, args); }
  // o que a pessoa acabou de fazer: fura a fila
  now(cmd, ...args) { return this.enqueue(true, cmd, args); }
}

// ================================================================== janelas
function overlayWindow(opts) {
  const w = new BrowserWindow({
    transparent: true, backgroundColor: '#00000000', frame: false,
    alwaysOnTop: true, skipTaskbar: true, resizable: false, movable: false,
    minimizable: false, maximizable: false, fullscreenable: false,
    hasShadow: false, focusable: false, show: false, thickFrame: false,
    webPreferences: {
      preload: path.join(ROOT, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false,
    },
    ...opts,
  });
  w.setAlwaysOnTop(true, 'screen-saver');
  w.setIgnoreMouseEvents(true, { forward: true });
  w.webContents.on('console-message', (e) => {
    if (e.level === 'error' || e.level === 'warning') log(`[${opts.title} ${e.level}] ${e.message} (${e.sourceId}:${e.lineNumber})`);
  });
  w.webContents.on('render-process-gone', (_e, d) => {
    log(`[${opts.title}] renderer caiu`, d.reason);
    if (!quitting) setTimeout(() => { if (!w.isDestroyed()) w.reload(); }, 1000);
  });
  w.on('unresponsive', () => { log(`[${opts.title}] travou, recarregando`); if (!w.isDestroyed()) w.webContents.forcefullyCrashRenderer(); });
  w.once('ready-to-show', () => { if (!fullscreen) w.showInactive(); });
  return w;
}

function placeWindows() {
  const d = screen.getPrimaryDisplay();
  if (island && !island.isDestroyed()) {
    island.setBounds({
      x: Math.round(d.bounds.x + (d.bounds.width - ISLAND.w) / 2),
      y: d.bounds.y + ISLAND.top, width: ISLAND.w, height: ISLAND.h,
    });
  }
  if (dock && !dock.isDestroyed()) {
    dock.setBounds({ x: d.bounds.x, y: d.bounds.y + d.bounds.height - DOCK.h, width: d.bounds.width, height: DOCK.h });
  }
}

// o Windows às vezes empurra a janela do dock pra dentro da área de trabalho (acima da faixa reservada)
// quando a área muda; aí o dock cobre o rodapé das janelas. Confere e devolve pro lugar.
function enforcePlacement() {
  const d = screen.getPrimaryDisplay();
  const want = dock && !dock.isDestroyed() ? d.bounds.y + d.bounds.height - DOCK.h : null;
  const wantI = d.bounds.y + ISLAND.top;
  const offDock = want !== null && dock.getBounds().y !== want;
  const offIsl = island && !island.isDestroyed() && island.getBounds().y !== wantI;
  if (offDock || offIsl) { log('janela fora do lugar, recolocando', offDock ? `dock y=${dock.getBounds().y}` : '', offIsl ? 'ilha' : ''); placeWindows(); }
}

// refaz o "gancho" de mouse do Electron: sem ele a ilha e o dock não percebem o cursor
// (o Windows derruba ganchos de mouse ao suspender/bloquear, ou se o app demorar a responder)
function rehookMouse() {
  const ws = [island, dock].filter((w) => w && !w.isDestroyed());
  for (const w of ws) w.setIgnoreMouseEvents(true); // tira todas do repasse → o Electron solta o gancho
  for (const w of ws) applyIgnore(w);               // e põe de volta → gancho novo
}

// depois de suspender, bloquear a tela ou desligar o monitor: põe tudo de pé de novo
let recovering = false;
async function recoverAfterSleep(why) {
  if (recovering || quitting) return;
  recovering = true;
  log('voltando de', why, ': reerguendo janelas, mouse e ajudantes');
  try {
    if (mediaProc && why !== 'tela cheia') { try { mediaProc.kill(); } catch {} } // o exit reinicia
    for (const w of [island, dock]) {
      if (!w || w.isDestroyed()) continue;
      if (fullscreen) continue;
      if (!w.isVisible()) w.showInactive(); // mostrar de novo uma janela já visível estraga o clique
      w.setAlwaysOnTop(true, 'screen-saver'); w.moveTop();
    }
    placeWindows();
    rehookMouse();
    for (const w of [island, dock]) if (w && !w.isDestroyed()) { w.webContents.send('wake'); w.webContents.invalidate(); }
    await keepTaskbarHidden();
  } catch (e) { log('recuperação falhou:', e.message); }
  recovering = false;
}

// vigia de pausa: no "modern standby" o Windows congela o app sem mandar aviso de suspender/voltar.
// Um relógio que pula muito entre duas batidas = o PC dormiu → recupera.
// E se o usuário ficou parado muito tempo (tela apagou) e voltou a mexer, recupera também.
let lastBeat = Date.now(), maxIdle = 0;
function watchPause() {
  const now = Date.now(), gap = now - lastBeat;
  lastBeat = now;
  if (gap > 8000) { maxIdle = 0; setTimeout(() => recoverAfterSleep(`pausa de ${Math.round(gap / 1000)} s`), 1500); return; }
  const idle = powerMonitor.getSystemIdleTime();
  if (idle >= maxIdle) { maxIdle = idle; return; }
  if (maxIdle >= 120 && idle < 5) { const min = Math.round(maxIdle / 60); setTimeout(() => recoverAfterSleep(`volta depois de ${min} min parado`), 1500); }
  maxIdle = idle;
}

// vigia das páginas: se a ilha ou o dock param de responder, recarrega
const silent = new WeakMap();
async function watchRenderers() {
  if (quitting) return;
  for (const w of [island, dock]) {
    if (!w || w.isDestroyed() || w.webContents.isLoading()) continue;
    const ok = await Promise.race([w.webContents.executeJavaScript('1').then(() => true, () => false), new Promise((r) => setTimeout(() => r(false), 4000))]);
    const n = ok ? 0 : (silent.get(w) || 0) + 1;
    silent.set(w, n);
    if (n >= 2) { silent.set(w, 0); log(`[${w.getTitle()}] página muda, recarregando`); w.webContents.reload(); }
  }
}

// botão de pânico: Ctrl+Shift+R recarrega tudo
function hardRecover() {
  log('Ctrl+Shift+R: recarregando ilha e dock');
  for (const w of [island, dock]) if (w && !w.isDestroyed()) w.webContents.reload();
  setTimeout(() => recoverAfterSleep('Ctrl+Shift+R'), 1500);
}

// vigia: se o cursor anda por cima da ilha ou do dock e a página não recebe nenhum movimento,
// o gancho morreu. Refaz sozinho (no máximo a cada 5 s).
let lastCursor = null, lastRehook = 0, hookCheck = false;
async function watchMouseHook() {
  if (quitting || fullscreen) return;
  const pt = screen.getCursorScreenPoint();
  const moved = lastCursor && (pt.x !== lastCursor.x || pt.y !== lastCursor.y);
  lastCursor = pt;
  if (!moved || Date.now() - lastRehook < 5000) return;
  for (const w of [island, dock]) {
    if (!w || w.isDestroyed() || !w.isVisible()) continue;
    const b = w.getBounds();
    if (pt.x < b.x || pt.x >= b.x + b.width || pt.y < b.y || pt.y >= b.y + b.height) continue;
    if (hookCheck) return;
    hookCheck = true;
    try {
      const last = await w.webContents.executeJavaScript('window.__lastMove || 0');
      if (Date.now() - last > 1500 && Date.now() - lastRehook >= 5000) { lastRehook = Date.now(); log('mouse não chega na', w.getTitle() || 'janela', ': refazendo gancho'); rehookMouse(); }
    } catch {} finally { hookCheck = false; }
    return;
  }
}

function createIsland() {
  island = overlayWindow({ title: 'island', width: ISLAND.w, height: ISLAND.h });
  island.loadFile(path.join(ROOT, 'renderer', 'index.html'));
}

function createDock() {
  dock = overlayWindow({ title: 'dock', width: 800, height: DOCK.h });
  dock.loadFile(path.join(ROOT, 'dock', 'index.html'));
}

function windowOf(e) { return BrowserWindow.fromWebContents(e.sender); }

// estado de "atravessar o mouse" de cada janela. O Electron às vezes perde o repasse do mouse
// (depois de esconder/mostrar a janela, por exemplo): aí a ilha para de abrir no hover e de
// trocar de aba. Guardamos o estado e reaplicamos de tempos em tempos.
const ignoreState = new WeakMap();
function applyIgnore(w) {
  if (!w || w.isDestroyed()) return;
  const ignore = ignoreState.has(w) ? ignoreState.get(w) : true;
  ignore ? w.setIgnoreMouseEvents(true, { forward: true }) : w.setIgnoreMouseEvents(false);
}
// o main vigia o cursor e decide sozinho: em cima de uma parte clicável → janela pega o clique.
// Não depende do gancho de mouse do Windows, que cai depois de tela cheia, suspensão ou PC pesado.
const hitRects = new WeakMap();
ipcMain.on('hit-rects', (e, rects) => { const w = windowOf(e); if (w && Array.isArray(rects)) hitRects.set(w, rects); });
function cursorGate() {
  if (quitting || fullscreen) return;
  const pt = screen.getCursorScreenPoint();
  for (const w of [island, dock]) {
    if (!w || w.isDestroyed() || !w.isVisible()) continue;
    const rects = hitRects.get(w);
    if (!rects) continue;
    const b = w.getBounds(), x = pt.x - b.x, y = pt.y - b.y;
    const inside = rects.some((r) => x >= r[0] && x < r[2] && y >= r[1] && y < r[3]);
    const solid = ignoreState.get(w) === false;
    if (inside && !solid) { ignoreState.set(w, false); applyIgnore(w); }
    else if (!inside && solid) { ignoreState.set(w, true); applyIgnore(w); }
  }
}

ipcMain.on('set-ignore', (e, ignore) => {
  const w = windowOf(e);
  if (!w || w.isDestroyed()) return;
  ignoreState.set(w, !!ignore);
  applyIgnore(w);
});
ipcMain.on('quit', () => quitApp('botão × na aba PC'));

// tela cheia → some com tudo (vídeo, jogo, apresentação)
function setFullscreen(on) {
  if (on === fullscreen) return;
  fullscreen = on;
  log(on ? 'tela cheia: escondendo' : 'saiu da tela cheia: voltando');
  // não esconde a janela (hide/show faz o Windows engolir o "apertar" do clique depois):
  // só fica invisível, deixa o mouse passar e sai do topo
  for (const w of [island, dock]) {
    if (!w || w.isDestroyed()) continue;
    if (on) { w.setOpacity(0); w.setIgnoreMouseEvents(true); w.setAlwaysOnTop(false); }
    else { w.setAlwaysOnTop(true, 'screen-saver'); w.moveTop(); w.setOpacity(1); applyIgnore(w); }
  }
  // ao voltar, refaz tudo como depois de suspender: topo, lugar, gancho do mouse e estado das páginas
  if (!on) setTimeout(() => recoverAfterSleep('tela cheia'), 400);
}

// ================================================================== mídia
function startMediaWatcher() {
  mediaProc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File',
    path.join(SCRIPTS, 'media-watcher.ps1')], { windowsHide: true });
  let buf = '';
  mediaProc.stdout.setEncoding('utf8');
  mediaProc.stdout.on('data', (chunk) => {
    buf += chunk;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).replace(/^\uFEFF/, '').trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      try { send(island, 'media', JSON.parse(line)); } catch {}
    }
  });
  mediaProc.stderr.on('data', (d) => console.warn('[media]', String(d).trim()));
  mediaProc.on('exit', () => { mediaProc = null; if (!quitting) setTimeout(startMediaWatcher, 3000); });
}

const VK = { playpause: 0xB3, next: 0xB0, prev: 0xB1 };
ipcMain.on('media-cmd', (_e, cmd) => { if (VK[cmd]) helper.now('key', VK[cmd]).catch(() => {}); });

// ================================================================== CPU / RAM
function cpuSnapshot() {
  let idle = 0, total = 0;
  for (const c of os.cpus()) { for (const k in c.times) total += c.times[k]; idle += c.times.idle; }
  return { idle, total };
}
let cpuPrev = cpuSnapshot();
function sampleSystem() {
  const now = cpuSnapshot();
  const dT = now.total - cpuPrev.total, dI = now.idle - cpuPrev.idle;
  cpuPrev = now;
  const total = os.totalmem();
  send(island, 'sys', {
    cpu: dT > 0 ? Math.max(0, Math.min(100, (1 - dI / dT) * 100)) : 0,
    memUsed: total - os.freemem(), memTotal: total,
  });
}

// ================================================================== monitor do Claude Code
// Os hooks do Claude Code (scripts/claude-hook.mjs) mandam cada evento para cá. A ilha mostra quem está
// trabalhando, quem precisa de permissão ou fez uma pergunta, e quem terminou.
const CLAUDE_PORT = 47823;
const claude = new Map(); // session_id → sessão

function claudeSnapshot() {
  const now = Date.now();
  for (const [id, s] of claude) if (now - s.updated > 3 * 3600e3) claude.delete(id); // sem sinal há 3h
  const rank = { permission: 0, question: 0, waiting: 1, error: 2, working: 3, done: 4, idle: 5 };
  return [...claude.values()]
    .sort((a, b) => (rank[a.state] - rank[b.state]) || (b.updated - a.updated))
    .map(({ id, project, state, tool, detail, prompt, entry, since, updated, options, agent, workStart }) =>
      ({ id, project, state, tool, detail, prompt, entry, since, updated, options, agent, workStart }));
}
function pushClaude(alert) { send(island, 'claude', { sessions: claudeSnapshot(), alert: alert || null, sound: CONFIG.claudeSound }); }

function onClaudeEvent(e) {
  if (!e || !e.session_id || !e.event) return;
  let s = claude.get(e.session_id);
  if (!s) {
    if (e.event === 'SessionEnd') return;
    s = { id: e.session_id, state: 'idle', since: Date.now(), updated: Date.now() };
    claude.set(e.session_id, s);
  }
  s.project = e.cwd ? path.basename(e.cwd) : s.project || 'Claude';
  s.cwd = e.cwd || s.cwd;
  s.entry = e.entry || s.entry;
  s.updated = Date.now();
  const set = (state, extra = {}) => {
    if (s.state !== state) s.since = Date.now();
    s.state = state; Object.assign(s, { tool: undefined, detail: undefined, options: undefined }, extra);
  };
  let alert = null;
  const waiting = s.state === 'permission' || s.state === 'question';
  switch (e.event) {
    case 'SessionStart': if (s.state !== 'working') set('idle'); break;
    case 'UserPromptSubmit': set('working'); s.prompt = e.prompt; s.workStart = Date.now(); break;
    case 'PermissionRequest':
      set('permission', { tool: e.tool, detail: e.detail });
      alert = { kind: 'permission', id: s.id };
      break;
    case 'PreToolUse': // só vem para AskUserQuestion (matcher do hook)
      set('question', { detail: e.question || 'Tem uma pergunta para você', options: e.options });
      alert = { kind: 'question', id: s.id };
      break;
    case 'Notification':
      if (e.notification_type === 'permission_prompt' && s.state !== 'permission') {
        set('permission', { detail: e.message }); alert = { kind: 'permission', id: s.id };
      } else if (e.notification_type === 'elicitation_dialog' && s.state !== 'question') {
        set('question', { detail: e.message }); alert = { kind: 'question', id: s.id };
      } else if (e.notification_type === 'idle_prompt' && s.state !== 'permission' && s.state !== 'question') {
        set('waiting', { detail: 'Esperando sua resposta' });
      }
      break;
    case 'PostToolUse':
    case 'PostToolUseFailure':
      if (waiting || s.state === 'waiting' || s.state === 'idle' || s.state === 'done') set('working');
      break;
    case 'Stop': {
      const worked = Date.now() - (s.workStart || s.since);
      set('done');
      if (CONFIG.claudeDoneAlerts && worked > 20000 && !e.agent_type) alert = { kind: 'done', id: s.id };
      break;
    }
    case 'StopFailure': set('error', { detail: 'Parou com erro' }); alert = { kind: 'error', id: s.id }; break;
    case 'SessionEnd': claude.delete(s.id); break;
    default: return;
  }
  if (e.event !== 'SessionEnd') claude.set(s.id, s);
  log('claude', e.event, s.project, s.state, s.tool || '');
  pushClaude(alert);
}

function startClaudeServer() {
  const http = require('http');
  const srv = http.createServer((req, res) => {
    if (req.method !== 'POST' || req.url !== '/claude') { res.writeHead(404); res.end(); return; }
    let body = '';
    req.on('data', (d) => { body += d; if (body.length > 64 * 1024) req.destroy(); });
    req.on('end', () => {
      res.writeHead(204); res.end(); // resposta vazia: nada volta para o Claude Code
      try { onClaudeEvent(JSON.parse(body)); } catch {}
    });
  });
  srv.on('error', (e) => log('monitor do Claude: porta', CLAUDE_PORT, 'indisponível:', e.code));
  srv.listen(CLAUDE_PORT, '127.0.0.1', () => log('monitor do Claude ouvindo em 127.0.0.1:' + CLAUDE_PORT));
  setInterval(() => { if (claude.size) pushClaude(); }, 30000); // "há 3 min" se atualiza; limpa sessões mortas
}

// clique num agente → leva até a janela dele (app do Claude, terminal ou editor)
ipcMain.on('claude-focus', async (_e, id) => {
  const s = claude.get(id);
  const wins = (lastState && lastState.windows) || [];
  const proj = (s && s.project || '').toLowerCase();
  const isClaudeApp = (w) => /\\claude\.exe$/i.test(w.exe || '');
  const isTerm = (w) => /(WindowsTerminal|wezterm|alacritty|Code|Cursor|Antigravity|windsurf|powershell|pwsh|cmd|mintty|conhost)\.exe$/i.test(w.exe || '');
  const pick =
    (s && /desktop/i.test(s.entry || '') && wins.find(isClaudeApp)) ||
    (proj && wins.find((w) => isTerm(w) && (w.title || '').toLowerCase().includes(proj))) ||
    (proj && wins.find((w) => (w.title || '').toLowerCase().includes(proj) && !/explorer\.exe$/i.test(w.exe || ''))) ||
    wins.find(isClaudeApp) || wins.find(isTerm);
  log('claude: levar até', s && s.project, '→', pick ? pick.title : 'nenhuma janela');
  if (pick) { try { await helper.call('activate', pick.hwnd); } catch {} }
});

// demonstração para gravação (Ctrl+Shift+C): um agente pede permissão, depois pergunta, depois termina
function claudeDemo() {
  const id = 'demo-' + Date.now();
  const base = { session_id: id, cwd: 'C:\\Projetos\\meu-app', entry: 'cli' };
  const steps = [
    [0, { event: 'UserPromptSubmit', prompt: 'cria a tela de login com animação' }],
    [1500, { event: 'PermissionRequest', tool: 'Bash', detail: 'npm install framer-motion' }],
    [6500, { event: 'PostToolUse' }],
    [8000, { event: 'PreToolUse', question: 'Qual cor de destaque no botão?', options: ['Laranja', 'Azul', 'Preto'] }],
    [13000, { event: 'PostToolUse' }],
    [14500, { event: 'Stop' }],
  ];
  for (const [t, ev] of steps) setTimeout(() => {
    if (ev.event === 'Stop') { const s = claude.get(id); if (s) s.workStart = Date.now() - 60000; }
    onClaudeEvent({ ...base, ...ev });
  }, t);
  setTimeout(() => { claude.delete(id); pushClaude(); }, 40000);
}

// ================================================================== barra de tarefas do Windows
const STATE_DIR = path.join(app.getPath('appData'), 'WinIsland');
const STATE_FILE = path.join(STATE_DIR, 'taskbar-state.json');
let taskbarTaken = false;
let watchdogOn = false; // um vigia por execução: ele confere o arquivo de estado quando o app fecha
let dockHwnd = 0;
let reserver = null; // janela invisível que "segura" a faixa embaixo (o Windows move a janela registrada; o dock fica livre)

function hwndOf(w) {
  const b = w.getNativeWindowHandle();
  return Number(b.length >= 8 ? b.readBigUInt64LE(0) : b.readUInt32LE(0));
}

async function takeTaskbar() {
  // se o app caiu da última vez sem restaurar, o estado original está no arquivo
  let orig;
  try { orig = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')).origAutoHide; } catch {}
  if (orig === undefined) orig = Number(await helper.call('getautohide')) & 1;
  fs.mkdirSync(STATE_DIR, { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify({ origAutoHide: orig, pid: process.pid, at: new Date().toISOString() }));

  // vigia separado: se o WinIsland morrer de qualquer jeito, devolve a barra do Windows
  if (!watchdogOn) { watchdogOn = true;
  const wd = spawn(process.execPath, [path.join(SCRIPTS, 'watchdog.js'), String(process.pid), STATE_DIR], {
    detached: true, stdio: 'ignore', windowsHide: true,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  });
  wd.unref(); }

  await helper.call('setautohide', 1);
  await helper.call('taskbar', 'hide');
  taskbarTaken = true;
  await reserveDockSpace();
  log('barra do Windows: auto-ocultar ligado (original =', orig ? 'auto-ocultar' : 'fixa', ')');
}

async function reserveDockSpace() {
  if (!reserver || reserver.isDestroyed()) {
    reserver = new BrowserWindow({ show: false, width: 10, height: 10, frame: false, skipTaskbar: true, focusable: false, transparent: true });
  }
  dockHwnd = hwndOf(reserver);
  const px = Math.round(DOCK.reserve * screen.getPrimaryDisplay().scaleFactor);
  try { await helper.call('appbar', dockHwnd, px); } catch (e) { console.warn('appbar:', e.message); }
  placeWindows();
}

async function keepTaskbarHidden() {
  if (!taskbarTaken || quitting) return;
  try {
    if (await helper.call('taskbarvis') && taskbarTaken) await helper.call('taskbar', 'hide'); // Explorer reiniciou / Windows mostrou de novo
    // refazer a reserva a cada 3 s fazia o Explorer recalcular a área da tela toda vez;
    // agora só refaz quando a faixa do dock se perdeu
    const d = screen.getPrimaryDisplay();
    const want = d.bounds.y + d.bounds.height - DOCK.reserve, got = d.workArea.y + d.workArea.height;
    if (taskbarTaken && dockHwnd && Math.abs(got - want) > 1) {
      log('faixa do dock perdida (área útil termina em', got, 'e devia em', want, '): reservando de novo');
      await helper.call('appbar', dockHwnd, Math.round(DOCK.reserve * d.scaleFactor));
    }
  } catch {}
}

async function restoreTaskbar() {
  if (!taskbarTaken) return;
  taskbarTaken = false;
  let orig = 0;
  try { orig = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')).origAutoHide; } catch {}
  try {
    if (dockHwnd) await helper.call('appbarrm', dockHwnd);
    await helper.call('setautohide', orig ? 1 : 0);
    await helper.call('taskbar', 'show');
    fs.rmSync(STATE_FILE, { force: true });
    log('barra do Windows restaurada');
  } catch (e) {
    console.warn('restauração pelo app falhou, o vigia vai restaurar:', e.message);
  }
}

// ================================================================== dock: apps fixados + abertos
const PIN_DIR = path.join(app.getPath('appData'), 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned', 'TaskBar');
let pins = [];
const iconCache = new Map(); // chave → dataURL | null
const norm = (p) => (p || '').toLowerCase();

const lnkCache = new Map();
function loadPins() {
  const out = [];
  let files = [];
  try { files = fs.readdirSync(PIN_DIR).filter((f) => f.toLowerCase().endsWith('.lnk')); } catch {}
  for (const f of files) {
    const lnk = path.join(PIN_DIR, f);
    let target = '', icon = '', iconIndex = 0;
    // ler o atalho é lento e trava o processo principal: só relê se o arquivo mudou
    let mt = 0; try { mt = fs.statSync(lnk).mtimeMs; } catch {}
    const c = lnkCache.get(lnk);
    if (c && c.mt === mt) ({ target, icon, iconIndex } = c);
    else {
      try { const s = shell.readShortcutLink(lnk); target = s.target || ''; icon = s.icon || ''; iconIndex = s.iconIndex || 0; } catch {}
      lnkCache.set(lnk, { mt, target, icon, iconIndex });
    }
    const name = f.replace(/\.lnk$/i, '').replace(/\s*\(\d+\)$/, '');
    if (!target && /explor/i.test(name)) target = path.join(process.env.WINDIR || 'C:\\Windows', 'explorer.exe');
    out.push({ key: 'pin:' + norm(target || lnk), name, lnk, exe: target, icon, iconIndex, file: f });
  }
  // mesma ordem da barra do Windows: ela fica no registro (Taskband\Favorites), onde cada atalho
  // aparece pelo nome do .lnk. Quem não está lá (fixado pelo sistema novo do Win11) vai pro fim.
  const blob = readPinOrderBlob();
  const pos = (f) => {
    if (!blob) return Infinity;
    const needle = Buffer.from(f, 'utf16le');
    let i = blob.indexOf(needle);
    if (i < 0) i = blob.indexOf(needle, 1); // pode estar desalinhado em 1 byte
    return i < 0 ? Infinity : i;
  };
  out.forEach((p, idx) => { p.order = pos(p.file); p.idx = idx; });
  out.sort((a, b) => (a.order - b.order) || (a.idx - b.idx));
  pins = out;
}

// ler com reg.exe síncrono congelava o processo principal (e o mouse do dock) a cada 30 s.
// Agora devolve a última leitura e lê de novo em segundo plano; se a ordem mudou, reordena.
let pinBlob = null;
function readPinOrderBlob() {
  require('child_process').execFile('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Taskband', '/v', 'Favorites'],
    { encoding: 'utf8', windowsHide: true }, (_err, stdout) => {
      const m = /REG_BINARY\s+([0-9A-F]+)/i.exec(stdout || '');
      const b = m ? Buffer.from(m[1], 'hex') : null;
      if (b ? (pinBlob && b.equals(pinBlob)) : !pinBlob) return;
      pinBlob = b; loadPins(); lastDockJson = '';
    });
  return pinBlob;
}

// ordem estável dos apps abertos (não fixados): ordem em que foram abertos, como na barra do Windows.
// Um app novo entra no fim; trocar de janela não mexe em nada.
const runOrder = new Map(); // chave do grupo → número de ordem
const winOrder = new Map(); // hwnd → ordem em que a janela apareceu
let winSeq = 0;
function orderFor(key, started) {
  if (!runOrder.has(key)) runOrder.set(key, started > 0 ? started : Date.now());
  return runOrder.get(key);
}

async function iconFor(key, tries) {
  if (iconCache.has(key)) return iconCache.get(key);
  let url = null;
  for (const t of tries) {
    try {
      if (t.aumid) url = await helper.call('uwpicon', t.aumid);
      else if (t.file) url = await helper.call('fileicon', t.file, t.index || 0, 96);
      else if (t.hwnd) url = await helper.call('winicon', t.hwnd);
    } catch {}
    if (url) break;
  }
  if (!url) { // último recurso: ícone do shell pelo Electron
    const f = tries.find((t) => t.file);
    if (f) { try { url = (await app.getFileIcon(f.file, { size: 'large' })).toDataURL(); } catch {} }
  }
  iconCache.set(key, url);
  return url;
}

let lastDockJson = '';
let polling = false;
let lastState = { windows: [], fg: 0 };
let lastPollErr = '';

async function pollWindows() {
  if (polling || quitting) return;
  polling = true;
  try {
    const st = await helper.call('state');
    lastState = st;
    if (!!st.fullscreen !== fullscreen && st.fullscreen) log('tela cheia detectada, janela da frente:', st.fgcls || '?');
    setFullscreen(!!st.fullscreen);
    if (dock) await pushDock(st);
  } catch (e) { if (e && e.message !== lastPollErr) { lastPollErr = e.message; log('erro ao atualizar o dock:', e.message); } } finally { polling = false; }
}

// fixar/remover pelo próprio dock: por cima dos fixados da barra do Windows, sem mexer nela.
// add = apps fixados aqui; hide = fixados da barra do Windows que a pessoa tirou do dock.
const DOCK_PINS_FILE = path.join(DATA_DIR, 'dock-pins.json');
let dockPins = { add: [], hide: [] };
try { dockPins = { add: [], hide: [], ...JSON.parse(fs.readFileSync(DOCK_PINS_FILE, 'utf8')) }; } catch {}
function saveDockPins() {
  try { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(DOCK_PINS_FILE, JSON.stringify(dockPins, null, 2)); } catch (e) { log('erro ao salvar fixados:', e.message); }
}

async function pushDock(st) {
  const items = [];
  const byExe = new Map();
  const hidden = new Set(dockPins.hide);
  for (const p of pins) {
    if (hidden.has(p.key)) continue;
    const it = { key: p.key, name: p.name, pinned: true, lnk: p.lnk, exe: p.exe, windows: [] };
    items.push(it);
    if (p.exe) byExe.set(norm(p.exe), it);
    it.icon = await iconFor(it.key, [
      p.icon && { file: p.icon, index: p.iconIndex },
      p.exe && { file: p.exe },
      { file: p.lnk },
    ].filter(Boolean));
  }
  for (const a of dockPins.add) {
    if (byExe.has(norm(a.group))) continue; // já fixado na barra do Windows
    const it = { key: 'pin:' + norm(a.group), name: a.name, pinned: true, exe: a.exe || '', windows: [], icon: a.icon || null };
    if (a.aumid) it.aumid = a.aumid;
    if (a.cmd) it.cmd = a.cmd;
    items.push(it);
    byExe.set(norm(a.group), it);
  }
  for (const w of st.windows) {
    // app da Store (Calculadora, Configurações…): agrupa pelo id do app (AUMID) e usa o logo oficial do pacote
    const frameHost = /ApplicationFrameHost\.exe$/i.test(w.exe || '');
    if (frameHost) w.name = w.title;
    // app do Chrome/Edge (PWA): o nome é o começo do título ("SP Mais - Página" → "SP Mais")
    if (w.pwa) w.name = String(w.title || '').split(/ [-–—|] /)[0] || w.title;
    // perfil do Chrome/Edge (que não seja o padrão): botão próprio, com o nome e o avatar do perfil
    const prof = w.profile && w.profile.id ? w.profile : null;
    const groupKey = prof ? 'profile:' + prof.id : w.aumid ? 'aumid:' + w.aumid : frameHost ? 'uwp:' + w.title : w.exe;
    let it = byExe.get(norm(groupKey));
    if (!it) {
      it = { key: 'run:' + norm(groupKey || String(w.hwnd)), name: (prof && prof.name) || w.name || w.title, pinned: false, exe: frameHost ? '' : w.exe, windows: [] };
      if (prof) it.cmd = prof.cmd;
      if (w.aumid) it.aumid = w.aumid;
      // dá pra fixar quem sabe reabrir sozinho: exe normal, app da Store (AUMID) ou perfil do navegador
      if (!frameHost || w.aumid) { it.group = groupKey; it.pinnable = !!(prof || w.aumid || (w.exe && !/\\WindowsApps\\/i.test(w.exe))); }
      items.push(it);
      byExe.set(norm(groupKey), it);
      const store = (!!w.aumid && !w.pwa) || frameHost || /\\WindowsApps\\/i.test(w.exe || '');
      const icoM = prof && /^(.*?)(?:,(-?\d+))?$/.exec(prof.icon || '');
      const tries = prof
        ? [icoM && icoM[1] && { file: icoM[1], index: Number(icoM[2] || 0) }, { hwnd: w.hwnd }, { file: w.exe }]
        : w.pwa
        ? [{ hwnd: w.hwnd }, { file: w.exe }] // ícone do próprio app, que a janela carrega
        : store
        ? [w.aumid && { aumid: w.aumid }, { hwnd: w.hwnd }, !frameHost && { file: w.exe }]
        : [{ file: w.exe }, { hwnd: w.hwnd }];
      it.icon = await iconFor(it.key, tries.filter(Boolean));
    }
    it.windows.push({ hwnd: w.hwnd, title: w.title, min: w.min });
    if (!it.pinned && w.started > 0) it.started = Math.min(it.started || Infinity, w.started);
  }
  for (const it of items) {
    it.running = it.windows.length > 0;
    it.active = it.windows.some((w) => w.hwnd === st.fg);
    // janelas do mesmo app também em ordem fixa (a de abertura), para o clique alternar entre todas
    for (const w of it.windows) if (!winOrder.has(w.hwnd)) winOrder.set(w.hwnd, ++winSeq);
    it.windows.sort((a, b) => winOrder.get(a.hwnd) - winOrder.get(b.hwnd));
  }
  // fixados na ordem da barra; abertos depois, na ordem em que foram abertos (fica parado no lugar)
  const pinned = items.filter((i) => i.pinned);
  const running = items.filter((i) => !i.pinned);
  for (const it of running) it.order = orderFor(it.key, it.started || 0);
  running.sort((a, b) => a.order - b.order || (a.key < b.key ? -1 : 1)); // perfis do mesmo Chrome empatam: desempata pelo nome
  const alive = new Set(running.map((i) => i.key));
  for (const k of runOrder.keys()) if (!alive.has(k)) runOrder.delete(k); // fechou: se reabrir, entra no fim
  const liveHwnds = new Set(st.windows.map((w) => w.hwnd));
  for (const h of winOrder.keys()) if (!liveHwnds.has(h)) winOrder.delete(h);
  items.length = 0;
  items.push(...pinned, ...running);
  for (const it of running) { delete it.order; delete it.started; }
  watchVanished(running, st);
  const json = JSON.stringify(items);
  if (json !== lastDockJson) { lastDockJson = json; send(dock, 'dock-items', items); }
}

// app que sumiu do dock: se a janela ainda existe, anota no log o motivo (para achar casos como o WhatsApp sumindo aberto)
let prevRunning = new Map();
function watchVanished(running, st) {
  const now = new Map(running.map((i) => [i.key, { name: i.name, hwnds: i.windows.map((w) => w.hwnd) }]));
  const pinnedLive = new Set(); // fixado que continua aberto não conta
  for (const w of st.windows) pinnedLive.add(w.hwnd);
  for (const [k, v] of prevRunning) {
    if (now.has(k) || v.hwnds.some((h) => pinnedLive.has(h))) continue;
    for (const h of v.hwnds) {
      helper.call('why', h).then((r) => { if (r && r !== 'fechou') log('dock: sumiu', v.name, h, '→', r); }).catch(() => {});
    }
  }
  prevRunning = now;
}

function findItem(key) { try { return JSON.parse(lastDockJson).find((i) => i.key === key); } catch { return null; } }

// Abre pelo próprio Explorer do Windows (como a barra de tarefas faz): o app nasce independente do
// WinIsland, não herda nada dele e continua aberto mesmo se o WinIsland fechar ou travar.
function launch(it) {
  if (it.cmd) { // perfil do Chrome/Edge: abre uma janela nova nesse perfil
    const m = /^\s*"([^"]+)"\s*(.*)$/.exec(it.cmd) || /^\s*(\S+)\s*(.*)$/.exec(it.cmd);
    if (m) {
      log('abrir perfil', it.name);
      try {
        const p = spawn(m[1], [m[2]], { detached: true, stdio: 'ignore', windowsVerbatimArguments: true });
        p.on('error', (e) => log('erro ao abrir:', e.message)); p.unref();
      } catch (e) { log('erro ao abrir:', e.message); }
      return;
    }
  }
  // app da Store: abre pelo id do app, como o Menu Iniciar faz
  const target = it.lnk || (it.aumid ? 'shell:AppsFolder\\' + it.aumid : it.exe);
  if (!target || /^(uwp|aumid):/i.test(target)) return;
  log('abrir', target);
  try {
    const p = spawn(path.join(process.env.WINDIR || 'C:\\Windows', 'explorer.exe'), [target], { detached: true, stdio: 'ignore' });
    p.on('error', (e) => { log('explorer falhou, tentando direto:', e.message); shell.openPath(target).then((err) => err && log('erro ao abrir:', err)); });
    p.unref();
  } catch (e) { log('erro ao abrir:', e.message); }
}

ipcMain.on('dock-click', async (_e, { key, button }) => {
  const it = findItem(key);
  log('clique no dock:', key, 'botão', button, it ? `(${it.windows.length} janelas)` : '(item não encontrado)');
  if (!it) return;
  if (button === 1 || !it.running) { launch(it); return; }
  // estado fresco (o de 700 ms atrás pode estar velho) e: janela minimizada nunca conta como "na frente"
  // (o Windows continua dizendo que ela é a do foco depois de minimizar, e aí o clique só minimizava de novo)
  try { lastState = await helper.now('state'); } catch {}
  const fg = lastState.fg;
  const fresh = (lastState.windows || []).find((w) => w.hwnd === fg);
  const idx = fresh && !fresh.min ? it.windows.findIndex((w) => w.hwnd === fg) : -1;
  try {
    if (idx >= 0 && it.windows.length === 1) log('minimizar →', await helper.now('minimize', fg));
    else {
      const next = idx >= 0 ? it.windows[(idx + 1) % it.windows.length] : it.windows[0];
      log('ativar', next.hwnd, '→', await helper.now('activate', next.hwnd));
      // rede de segurança: se o app esconder a janela logo depois do clique, o dock mostra de novo
      setTimeout(async () => {
        try {
          if (await helper.now('why', next.hwnd) !== 'invisível') return;
          log('o app', it.name, 'escondeu a janela depois do clique: mostrando de novo →', await helper.now('unhide', next.hwnd));
          pollWindows();
        } catch {}
      }, 350);
    }
  } catch (e) { log('erro no clique:', e.message); }
  setTimeout(pollWindows, 120);
});

// fecha janelas; se alguma ficar (o app perguntou "salvar?"), traz a pergunta pra frente
async function closeWindows(hwnds) {
  for (const h of hwnds) {
    try { log('fechar', h, '→', await helper.now('close', h)); } catch (e) { log('erro ao fechar:', e.message); }
  }
  setTimeout(async () => {
    for (const h of hwnds) {
      try { if (await helper.now('reveal', h)) { log('janela', h, 'pediu confirmação: trazendo pra frente'); break; } } catch {}
    }
    pollWindows();
  }, 700);
}

ipcMain.on('dock-window', async (_e, { hwnd, action }) => {
  if (action === 'close') return closeWindows([hwnd]);
  try { await helper.now('activate', hwnd); } catch {}
  setTimeout(pollWindows, 150);
});

ipcMain.on('dock-menu', async (_e, { key, action }) => {
  const it = findItem(key);
  if (!it) return;
  log('menu do dock:', key, action);
  if (action === 'new') launch(it);
  if (action === 'pin' && it.pinnable && it.group) {
    dockPins.hide = dockPins.hide.filter((k) => k !== 'pin:' + norm(it.group) && k !== 'pin:' + norm(it.exe));
    if (!dockPins.add.some((a) => norm(a.group) === norm(it.group))) {
      dockPins.add.push({ group: it.group, name: it.name, exe: it.exe || '', aumid: it.aumid || '', cmd: it.cmd || '', icon: it.icon || '' });
    }
    saveDockPins();
  }
  if (action === 'unpin' && it.pinned) {
    const before = dockPins.add.length;
    dockPins.add = dockPins.add.filter((a) => 'pin:' + norm(a.group) !== key);
    if (dockPins.add.length === before && !dockPins.hide.includes(key)) dockPins.hide.push(key); // veio da barra do Windows
    saveDockPins();
  }
  if (action === 'pin' || action === 'unpin') { lastDockJson = ''; setTimeout(pollWindows, 50); return; }
  if (action === 'close') return closeWindows(it.windows.map((w) => w.hwnd));
  setTimeout(pollWindows, 300);
});

// ------------------------------------------------------------------ lixeira do dock
let lastRecycle = '';
async function pushRecycle(force) {
  if (!dock || dock.isDestroyed()) return;
  try {
    const info = await helper.call('recycleinfo');
    const k = JSON.stringify(info);
    if (force === true || k !== lastRecycle) { lastRecycle = k; send(dock, 'recycle', info); }
  } catch {}
}
ipcMain.on('dock-trash', async (_e, action) => {
  log('lixeira:', action);
  if (action === 'open') {
    try {
      const p = spawn(path.join(process.env.WINDIR || 'C:\\Windows', 'explorer.exe'), ['shell:RecycleBinFolder'], { detached: true, stdio: 'ignore' });
      p.on('error', () => {}); p.unref();
    } catch (e) { log('erro ao abrir a lixeira:', e.message); }
  }
  if (action === 'empty') {
    try { await helper.call('recycleempty'); } catch (e) { log('erro ao esvaziar:', e.message); }
    for (const ms of [400, 1200, 3000]) setTimeout(pushRecycle, ms);
  }
});
// arquivos soltos em cima da lixeira vão pra lixeira do Windows (dá pra restaurar)
ipcMain.on('dock-trash-files', async (_e, paths) => {
  if (!Array.isArray(paths)) return;
  for (const p of paths) {
    if (typeof p !== 'string' || !path.isAbsolute(p)) continue;
    try { await shell.trashItem(p); log('pra lixeira:', p); } catch (e) { log('erro ao mandar pra lixeira:', p, e.message); }
  }
  pushRecycle();
});

// teclas do sistema (Win = 0x5B)
const SYS = {
  start: () => helper.now('key', 0x5B),
  quick: () => helper.now('combo', 0x5B, 0x41),       // Win+A  (Wi-Fi, som, bateria)
  notif: () => helper.now('combo', 0x5B, 0x4E),       // Win+N  (notificações + calendário)
  desktop: () => helper.now('combo', 0x5B, 0x44),     // Win+D
};
ipcMain.on('dock-sys', (_e, what) => { if (SYS[what]) SYS[what]().catch(() => {}); });

// ================================================================== modo teste
async function runSelfTest() {
  const outDir = app.isPackaged ? path.join(DATA_DIR, 'test_output') : path.join(ROOT, 'test_output');
  fs.mkdirSync(outDir, { recursive: true });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const shoot = async (w, name) => fs.writeFileSync(path.join(outDir, `${name}.png`), (await w.capturePage()).toPNG());
  await wait(5000);
  if (island) {
    const shots = [
      ['compact', `__test.state('compact')`],
      ['expanded-media', `__test.state('expanded','media')`],
      ['expanded-foco', `__test.state('expanded','foco')`],
      ['expanded-pc', `__test.state('expanded','pc')`],
      ['notify', `__test.notify()`],
      ['compact-pomodoro', `__test.state('compact'); __test.startPomodoro()`],
      ['compact-playing', `(() => {
        const c = document.createElement('canvas'); c.width = c.height = 120;
        const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 120, 120);
        gr.addColorStop(0, '#2b5876'); gr.addColorStop(1, '#4e4376'); g.fillStyle = gr; g.fillRect(0, 0, 120, 120);
        g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.arc(60, 60, 22, 0, 7); g.fill();
        document.getElementById('fReset').click();
        __test.fakeMedia({ ok: true, active: true, status: 'Playing', title: 'Midnight City (Extended Version) - um título bem comprido',
          artist: 'M83', app: 'Spotify.exe', dur: 243, pos: 81, thumb: c.toDataURL(), thumbKey: 'x' });
        __test.state('compact');
      })()`],
      ['expanded-playing', `__test.state('expanded','media')`],
      ['expanded-playing-late', `0`],
    ];
    for (const [name, js] of shots) {
      await island.webContents.executeJavaScript(js);
      await wait(name === 'notify' ? 700 : 900);
      await shoot(island, name);
      log('[test] capturado', name);
    }
    log('[test] ilha:', JSON.stringify(await island.webContents.executeJavaScript('__test.report()')));
    await island.webContents.executeJavaScript(`__test.state('compact')`);

    // monitor do Claude: o hook de verdade (stdin → HTTP) + a máquina de estados + o desenho
    const hookRun = (obj) => new Promise((resolve) => {
      const p = spawn(process.execPath, [path.join(SCRIPTS, 'claude-hook.mjs')], {
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli' }, windowsHide: true,
      });
      let out = ''; p.stdout.on('data', (d) => { out += d; });
      p.on('exit', (code) => resolve({ code, out }));
      p.stdin.end(JSON.stringify(obj));
    });
    const sid = 'teste-claude';
    const cwd = 'C:/Projetos/loja-online';
    log('[test] hook prompt:', JSON.stringify(await hookRun({ hook_event_name: 'UserPromptSubmit', session_id: sid, cwd, prompt: 'arruma o carrinho de compras' })));
    await wait(400);
    log('[test] hook permissão:', JSON.stringify(await hookRun({ hook_event_name: 'PermissionRequest', session_id: sid, cwd, tool_name: 'Bash', tool_input: { command: 'npm run build && npm test' } })));
    await wait(250); await shoot(island, 'claude-notify-permission');
    onClaudeEvent({ event: 'UserPromptSubmit', session_id: 'outro', cwd: 'D:/site-portfolio', prompt: 'gera as imagens do hero' });
    onClaudeEvent({ event: 'Stop', session_id: 'velho', cwd: 'D:/api-pagamentos' });
    await wait(5600); await shoot(island, 'claude-compact-alert');
    await island.webContents.executeJavaScript(`__test.state('expanded','claude')`);
    await wait(900); await shoot(island, 'claude-expanded');
    onClaudeEvent({ event: 'PostToolUse', session_id: sid, cwd });
    onClaudeEvent({ event: 'PreToolUse', session_id: sid, cwd, question: 'Pode apagar os pedidos de teste do banco?', options: ['Sim', 'Não'] });
    await wait(300); await shoot(island, 'claude-notify-question');
    onClaudeEvent({ event: 'PostToolUse', session_id: sid, cwd });
    claude.get(sid).workStart = Date.now() - 90000;
    onClaudeEvent({ event: 'Stop', session_id: sid, cwd });
    await wait(300); await shoot(island, 'claude-notify-done');
    await wait(3600);
    await island.webContents.executeJavaScript(`__test.state('compact')`);
    await wait(700); await shoot(island, 'claude-compact-working');
    await island.webContents.executeJavaScript(`S.media.status = 'Paused'; renderCompact(); true`);
    await wait(400); await shoot(island, 'claude-split-paused');
    await island.webContents.executeJavaScript(`S.media.status = 'Playing'; renderCompact(); true`);
    log('[test] claude:', JSON.stringify(claudeSnapshot().map((x) => [x.project, x.state])));
    for (const id of [sid, 'outro', 'velho']) onClaudeEvent({ event: 'SessionEnd', session_id: id });
    await wait(300); await island.webContents.executeJavaScript(`__test.state('expanded','claude')`);
    await wait(800); await shoot(island, 'claude-empty');
    // ajustes: tela + o atalho de inicialização de verdade (volta ao estado original no fim)
    await island.webContents.executeJavaScript(`__test.state('expanded','pc'); document.getElementById('setBtn').click(); true`);
    await wait(900); await shoot(island, 'pc-settings');
    const before = startupOn();
    try {
      setStartup(true);
      const q = schtasks(['/Query', '/TN', STARTUP_TASK, '/XML']);
      log('[test] tarefa iniciar com Windows:', JSON.stringify({ existe: startupOn(), aponta: q.stdout.includes(process.execPath), autostart: q.stdout.includes('--autostart'), prioridade4: q.stdout.includes('<Priority>4</Priority>') }));
    } catch (e) { log('[test] atalho falhou:', e.message); }
    if (!before) setStartup(false);
    log('[test] atalho restaurado:', startupOn() === before, '| hooks do Claude instalados:', hooks.status());
    await island.webContents.executeJavaScript(`document.getElementById('setBtn').click(); __test.state('compact')`);
    await island.webContents.executeJavaScript(`__test.state('compact')`);
  }
  // interação simulada: mouse entra na ilha compacta → deve abrir sozinha (hover com intenção)
  if (island) {
    await island.webContents.executeJavaScript(`__test.state('compact'); S.hovering = false; true`);
    await wait(500);
    island.webContents.sendInputEvent({ type: 'mouseMove', x: 230, y: 17 });
    await wait(120);
    const early = await island.webContents.executeJavaScript('S.mode');
    await wait(600);
    const late = await island.webContents.executeJavaScript('S.mode');
    log('[test] hover ilha: 120ms =', early, '| 720ms =', late);
    island.webContents.sendInputEvent({ type: 'mouseMove', x: 230, y: 190 });
    await wait(700);
    log('[test] mouse saiu:', await island.webContents.executeJavaScript('S.mode'));
    // ociosa: sem música, foco ou Claude, a ilha sobe e some; encostar no topo traz de volta
    await island.webContents.executeJavaScript(`S.autoHide = true; S.hovering = false; S.media.active = false; S.pomo.running = false; S.claude.sessions = []; renderCompact(); updateTuck(); true`);
    await wait(2200);
    const tucked = await island.webContents.executeJavaScript(`pill.classList.contains('tucked')`);
    await shoot(island, 'tucked');
    await island.webContents.executeJavaScript(`document.getElementById('hot').dispatchEvent(new MouseEvent('mouseenter')); true`);
    await wait(800);
    const back = await island.webContents.executeJavaScript(`[pill.classList.contains('tucked'), S.mode]`);
    await shoot(island, 'tucked-reveal');
    log('[test] ociosa escondida:', tucked, '| encostou no topo -> escondida/modo:', JSON.stringify(back));
    await island.webContents.executeJavaScript(`S.autoHide = false; pill.dispatchEvent(new MouseEvent('mouseleave')); updateTuck(); true`);
    await wait(500);    // PC voltou da suspensão: reergue tudo e a ilha tem que continuar abrindo no hover
    await recoverAfterSleep('teste');
    await wait(600);
    island.webContents.sendInputEvent({ type: 'mouseMove', x: 230, y: 17 });
    await wait(800);
    const afterWake = await island.webContents.executeJavaScript('S.mode');
    island.webContents.sendInputEvent({ type: 'mouseMove', x: 230, y: 190 });
    await wait(700);
    log('[test] depois de acordar: hover =', afterWake, '| saiu =', await island.webContents.executeJavaScript('S.mode'));
  }
  if (dock) {
    let n = 0;
    for (let i = 0; i < 20; i++) { n = await dock.webContents.executeJavaScript(`document.querySelectorAll('.app').length`); if (n) break; await wait(250); }
    log('[test] dock depois de acordar: itens =', n);
  }
  if (dock) {
    const pos = await dock.webContents.executeJavaScript(`(() => { const b = [...document.querySelectorAll('.app')].find(x => x.classList.contains('multi')) || document.querySelector('.app'); if (!b) return [0, 0]; const r = b.getBoundingClientRect(); return [Math.round(r.left + r.width/2), Math.round(r.top + r.height/2)]; })()`);
    dock.webContents.sendInputEvent({ type: 'mouseMove', x: pos[0], y: pos[1] });
    await wait(700);
    await shoot(dock, 'dock-tooltip');
    log('[test] tooltip:', await dock.webContents.executeJavaScript(`document.getElementById('tip').classList.contains('show') + ' ' + document.getElementById('tip').textContent`));
    dock.webContents.sendInputEvent({ type: 'mouseDown', x: pos[0], y: pos[1], button: 'right', clickCount: 1 });
    dock.webContents.sendInputEvent({ type: 'mouseUp', x: pos[0], y: pos[1], button: 'right', clickCount: 1 });
    await wait(500);
    await shoot(dock, 'dock-menu');
    log('[test] menu aberto:', await dock.webContents.executeJavaScript(`document.getElementById('menu').classList.contains('show')`));
    await dock.webContents.executeJavaScript(`document.getElementById('menu').classList.remove('show'); true`);
    dock.webContents.sendInputEvent({ type: 'mouseMove', x: 5, y: 5 });
    await wait(300);
  }
  if (dock) {
    // ordem estável: inverter a ordem das janelas (= trocar de app em foco) não pode mexer no dock
    const names = () => JSON.parse(lastDockJson).map((i) => i.name).join(' | ');
    const st1 = await helper.call('state');
    await pushDock(st1);
    const o1 = names();
    await pushDock({ ...st1, windows: [...st1.windows].reverse(), fg: st1.windows[st1.windows.length - 1].hwnd });
    const o2 = names();
    log('[test] ordem do dock:', o1);
    log('[test] ordem estável ao trocar de foco?', o1 === o2 ? 'SIM' : 'NÃO → ' + o2);
  }
  if (dock) {
    const calc = JSON.parse(lastDockJson).find((i) => /calc/i.test(i.name) && i.running);
    if (calc) {
      const pos = await dock.webContents.executeJavaScript(`(() => { const b = [...document.querySelectorAll('.app')].find((x) => x.dataset.key === ${JSON.stringify(calc.key)}); if (!b) return null; const r = b.getBoundingClientRect(); return [Math.round(r.left + r.width/2), Math.round(r.top + r.height/2)]; })()`);
      if (pos) {
        dock.webContents.sendInputEvent({ type: 'mouseMove', x: pos[0], y: pos[1] });
        await wait(150);
        dock.webContents.sendInputEvent({ type: 'mouseDown', x: pos[0], y: pos[1], button: 'left', clickCount: 1 });
        dock.webContents.sendInputEvent({ type: 'mouseUp', x: pos[0], y: pos[1], button: 'left', clickCount: 1 });
        await wait(1200);
        const st = await helper.call('state');
        log('[test] clique na Calculadora → ela ficou em foco?', calc.windows.some((w) => w.hwnd === st.fg) ? 'SIM' : 'NÃO (foco em ' + st.fg + ')');
      } else log('[test] ícone da Calculadora não encontrado no DOM');
    } else log('[test] Calculadora não está aberta, pulando teste de clique');
  }
  if (dock) {
    await shoot(dock, 'dock');
    log('[test] dock:', JSON.stringify(await dock.webContents.executeJavaScript('__dockTest.report()')));
  }
  // tela inteira de verdade (ilha + dock por cima do desktop)
  try {
    const { desktopCapturer } = require('electron');
    const d = screen.getPrimaryDisplay();
    const src = (await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: d.size.width * d.scaleFactor, height: d.size.height * d.scaleFactor } }))[0];
    if (src) fs.writeFileSync(path.join(outDir, 'desktop.png'), src.thumbnail.toPNG());
    log('[test] capturado desktop');
  } catch (e) { console.warn('desktop capture:', e.message); }
  log('[test] barra do Windows visível?', await helper.call('taskbarvis'));
  { const d = screen.getPrimaryDisplay(); log('[test] display', JSON.stringify({ b: d.bounds, wa: d.workArea, sf: d.scaleFactor }), 'dock', dock && JSON.stringify(dock.getBounds()), 'innerH', dock && await dock.webContents.executeJavaScript('innerHeight + "/" + document.getElementById("dock").getBoundingClientRect().bottom')); }
  // dock liga/desliga pelos ajustes, sem reiniciar o app
  if (dock && island) {
    await stopDock(); await wait(1500);
    log('[test] dock desligado:', JSON.stringify({ dock: !!dock, barraVisivel: await helper.call('taskbarvis'), workArea: screen.getPrimaryDisplay().workArea.height, ilhaViva: !island.isDestroyed() }));
    startDock(); await wait(5000);
    log('[test] dock religado:', JSON.stringify({ dock: !!dock && !dock.isDestroyed(), visivel: !!dock && dock.isVisible(), barraVisivel: await helper.call('taskbarvis'), workArea: screen.getPrimaryDisplay().workArea.height }));
  }
  quitApp('fim do autoteste');
}

// ================================================================== ajustes (aba PC → engrenagem)
// Iniciar com o Windows = tarefa agendada "ao fazer logon" do próprio usuário (não precisa de admin).
// A pasta Inicializar é a última coisa que o Windows abre (às vezes mais de 1 min depois do login);
// a tarefa roda logo no login, com prioridade normal. Aponta direto para o electron.exe, sem console.
const STARTUP_LNK = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'WinIsland.lnk');
const STARTUP_TASK = 'WinIsland';
const hooks = require('./scripts/claude-hooks-install.js');
const { spawnSync } = require('child_process');

const schtasks = (args) => spawnSync('schtasks.exe', args, { windowsHide: true, timeout: 15000, encoding: 'utf8' });
let startupCache = null;
function startupOn() {
  if (startupCache === null) startupCache = schtasks(['/Query', '/TN', STARTUP_TASK]).status === 0;
  return startupCache || fs.existsSync(STARTUP_LNK); // atalho antigo ainda conta como ligado
}
function startupXml() {
  const x = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const user = `${process.env.USERDOMAIN || ''}\\${process.env.USERNAME || ''}`;
  const args = app.isPackaged ? '--autostart' : `"${ROOT}" --autostart`;
  const cwd = app.isPackaged ? path.dirname(process.execPath) : ROOT;
  return `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>Mira — Dynamic Island + Dock para Windows</Description></RegistrationInfo>
  <Triggers><LogonTrigger><Enabled>true</Enabled><UserId>${x(user)}</UserId></LogonTrigger></Triggers>
  <Principals><Principal id="Author"><UserId>${x(user)}</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <Priority>4</Priority>
  </Settings>
  <Actions Context="Author"><Exec><Command>${x(process.execPath)}</Command><Arguments>${x(args)}</Arguments><WorkingDirectory>${x(cwd)}</WorkingDirectory></Exec></Actions>
</Task>`;
}
function setStartup(on) {
  startupCache = null;
  try { fs.unlinkSync(STARTUP_LNK); } catch {} // jeito antigo (pasta Inicializar)
  if (!on) { schtasks(['/Delete', '/TN', STARTUP_TASK, '/F']); return startupOn(); }
  const f = path.join(app.getPath('temp'), 'winisland-task.xml');
  fs.writeFileSync(f, '﻿' + startupXml(), 'utf16le');
  const r = schtasks(['/Create', '/TN', STARTUP_TASK, '/XML', f, '/F']);
  try { fs.unlinkSync(f); } catch {}
  if (r.status !== 0) throw new Error('não consegui criar a tarefa de inicialização: ' + (r.stderr || r.stdout || '').trim());
  return startupOn();
}
const settingsNow = () => ({ startup: startupOn(), claudeHooks: hooks.status(), autoHide: TEST ? false : CONFIG.autoHide !== false, dock: !!dock });
// grava só a chave mudada no config.json do usuário (%APPDATA%\WinIsland), mantendo o resto
function saveUserConfig(key, value) {
  const f = path.join(DATA_DIR, 'config.json');
  let cur = {};
  try { cur = JSON.parse(fs.readFileSync(f, 'utf8')); } catch {}
  cur[key] = value;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(f, JSON.stringify(cur, null, 2));
  CONFIG[key] = value;
}
ipcMain.handle('settings-get', () => settingsNow());
ipcMain.handle('settings-set', async (_e, { key, value }) => {
  try {
    if (key === 'startup') setStartup(!!value);
    else if (key === 'dock') {
      if (!value && !island) throw new Error('sem a ilha, o dock não pode ser desligado');
      saveUserConfig('dock', !!value);
      if (value) startDock(); else await stopDock();
    }
    else if (key === 'claudeHooks') value ? hooks.install() : hooks.remove();
    else if (key === 'autoHide') saveUserConfig('autoHide', !!value);
    log('ajuste', key, value);
    return { ok: true, ...settingsNow() };
  } catch (e) {
    log('ajuste falhou', key, e.message);
    return { ok: false, error: e.message, ...settingsNow() };
  }
});
// o app mudou de pasta (ex.: WinIsland → Mira): os avisos do Claude passam a apontar para a pasta nova
function refreshHooks() {
  try { if (hooks.stale()) { hooks.install(); log('avisos do Claude: hooks regravados com o caminho atual'); } }
  catch (e) { log('avisos do Claude:', e.message); }
}
// quem usava o atalho antigo passa pra tarefa; e se a pasta do projeto mudou, regrava com o caminho atual
// schtasks síncrono aqui congelava o processo principal por até 12 s logo depois de abrir
// (ilha e dock sem mouse nesse tempo). Agora consulta em segundo plano.
const schtasksAsync = (args) => new Promise((resolve) => {
  require('child_process').execFile('schtasks.exe', args, { windowsHide: true, timeout: 15000, encoding: 'utf8' },
    (err, stdout) => resolve({ status: err ? (err.code ?? 1) : 0, stdout: stdout || '' }));
});
async function refreshStartupLink() {
  try {
    if (fs.existsSync(STARTUP_LNK)) { setStartup(true); log('início com o Windows: trocado o atalho pela tarefa de logon'); return; }
    const q = await schtasksAsync(['/Query', '/TN', STARTUP_TASK, '/XML']);
    if (startupCache === null) startupCache = q.status === 0;
    if (q.status === 0 && (!q.stdout.includes(process.execPath) || (!app.isPackaged && !q.stdout.includes(ROOT)))) setStartup(true);
  } catch (e) { log('início com o Windows:', e.message); }
}

// ================================================================== dock liga/desliga (ajustes)
// bandeja: rede com fio ou Wi-Fi, e se o PC tem bateria (PC de mesa não mostra)
let lastTray = '';
async function pushTray(force) {
  try {
    const info = await helper.call('trayinfo');
    const k = JSON.stringify(info);
    if (force || k !== lastTray) { lastTray = k; send(dock, 'tray-info', info); }
  } catch {}
}
function startDock({ t0 = Date.now(), autostart = false } = {}) {
  if (dock && !dock.isDestroyed()) return;
  loadPins(); createDock();
  dock.webContents.on('did-finish-load', () => { lastTray = ''; pushTray(true); pushRecycle(true); });
  if (CONFIG.hideTaskbar !== false) {
    dock.webContents.once('did-finish-load', async () => {
      log(`dock pronto em ${Date.now() - t0} ms`);
      // aberto pelo Windows logo no login: espera a barra do Windows existir antes de mexer nela
      if (autostart) {
        for (let i = 0; i < 40; i++) {
          try { if (await helper.call('taskbarexists')) break; } catch {}
          await new Promise((r) => setTimeout(r, 500));
        }
      }
      if (dock) takeTaskbar().catch((e) => console.error('barra:', e.message));
    });
  }
  placeWindows();
}
// desligar o dock: devolve a barra do Windows e a faixa de baixo, e fecha a janela do dock
async function stopDock() {
  await restoreTaskbar();
  if (reserver && !reserver.isDestroyed()) reserver.destroy();
  reserver = null; dockHwnd = 0;
  const w = dock; dock = null;
  if (w && !w.isDestroyed()) w.destroy();
}

// ================================================================== ciclo de vida
// abriu de novo com a ilha já aberta: em vez de não fazer nada, avisa na própria ilha
app.on('second-instance', () => {
  for (const w of [island, dock]) if (w && !w.isDestroyed()) { w.showInactive(); w.moveTop(); applyIgnore(w); }
  send(island, 'notify', { icon: 'i-check', title: 'Mira já está aberta', sub: 'Ctrl+Alt+Shift+Q para fechar', color: 'green' });
});

app.whenReady().then(async () => {
  const t0 = Date.now();
  helper = new Helper();
  // aberto pelo Windows no login: a área de trabalho ainda está montando (apps abrindo maximizados,
  // barra do Windows ainda não existe). Espera a barra existir e mais um respiro antes de criar as janelas.
  const AUTOSTART = process.argv.includes('--autostart');
  if (AUTOSTART) {
    for (let i = 0; i < 40; i++) {
      try { if (await helper.call('taskbarexists')) break; } catch {}
      await new Promise((r) => setTimeout(r, 500));
    }
    await new Promise((r) => setTimeout(r, 2500));
    log(`início do Windows: área de trabalho pronta em ${Date.now() - t0} ms`);
  }
  if (CONFIG.island) { createIsland(); startMediaWatcher(); setInterval(sampleSystem, 1500); }
  if (CONFIG.island && CONFIG.claudeMonitor) startClaudeServer();
  if (CONFIG.dock !== false) startDock({ t0, autostart: AUTOSTART });
  setInterval(() => { if (dock) loadPins(); }, 30000);
  setInterval(() => { if (dock) pushTray(); }, 5000);
  setInterval(() => { if (dock) pushRecycle(); }, 3000);
  setInterval(keepTaskbarHidden, 3000);
  placeWindows();

  setInterval(pollWindows, 700);
  setInterval(() => { // reafirma "sempre no topo" (o Windows às vezes passa janelas na frente)
    if (!fullscreen) for (const w of [island, dock]) if (w && !w.isDestroyed() && w.isVisible()) { w.setAlwaysOnTop(true, 'screen-saver'); w.moveTop(); if (ignoreState.get(w) !== false) applyIgnore(w); }
  }, 4000);

  screen.on('display-metrics-changed', () => { placeWindows(); setTimeout(placeWindows, 600); });
  setInterval(enforcePlacement, 1500);
  setInterval(watchMouseHook, 700);
  setInterval(cursorGate, 50);
  for (const ev of ['resume', 'unlock-screen', 'user-did-become-active']) {
    powerMonitor.on(ev, () => setTimeout(() => recoverAfterSleep(ev), 2500));
  }
  for (const ev of ['suspend', 'lock-screen']) powerMonitor.on(ev, () => log('windows:', ev));
  setInterval(watchPause, 2000);
  setInterval(watchRenderers, 5000);
  screen.on('display-added', placeWindows);
  screen.on('display-removed', placeWindows);

  // demos só em Ctrl+Alt+Shift: Ctrl+Shift+I/C são do DevTools e do terminal, não dá pra roubar
  globalShortcut.register('CommandOrControl+Alt+Shift+I', () => send(island, 'demo-notify'));
  // fechar: Ctrl+Alt+Shift+Q (Ctrl+Shift+Q fecha outros apps, como o Firefox, e fechava este junto sem querer)
  globalShortcut.register('CommandOrControl+Alt+Shift+Q', () => quitApp('atalho Ctrl+Alt+Shift+Q'));
  globalShortcut.register('CommandOrControl+Shift+R', hardRecover);
  if (CONFIG.claudeMonitor) {
    globalShortcut.register('CommandOrControl+Alt+Shift+D', claudeDemo);
    // abre/fecha o painel do Claude. Ctrl+Alt+Shift (Ctrl+Alt sozinho é AltGr no ABNT2)
    const ok = globalShortcut.register('CommandOrControl+Alt+Shift+C', () => send(island, 'open-claude'));
    island && island.webContents.once('did-finish-load', () => send(island, 'claude-key', ok));
  }

  // e por garantia, uns segundos depois do login, recarrega e redesenha as duas janelas uma vez
  if (AUTOSTART && !TEST) setTimeout(() => {
    log('início do Windows: redesenhando ilha e dock por garantia');
    for (const w of [island, dock]) if (w && !w.isDestroyed()) w.webContents.reload();
    setTimeout(() => recoverAfterSleep('início do Windows'), 1500);
  }, 12000);

  if (TEST) (island || dock).webContents.once('did-finish-load', runSelfTest);
  else setTimeout(() => { refreshStartupLink(); refreshHooks(); }, 8000); // fora do caminho de abertura
});

let cleaned = false;
app.on('before-quit', (e) => {
  if (cleaned) return;
  e.preventDefault();
  quitting = true;
  log('fechando:', quitReason || 'pedido do Windows (desligar, sair ou encerrar tarefa)');
  globalShortcut.unregisterAll();
  Promise.race([restoreTaskbar(), new Promise((r) => setTimeout(r, 4000))]).finally(() => {
    cleaned = true;
    try { mediaProc && mediaProc.kill(); } catch {}
    try { helper && helper.proc.kill(); } catch {}
    app.quit();
  });
});

app.on('window-all-closed', () => quitApp('todas as janelas fecharam'));

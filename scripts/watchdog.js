// WinIsland — vigia da barra de tarefas.
// Roda separado (Electron em modo Node, desanexado). Espera o WinIsland fechar;
// se ele fechou sem devolver a barra do Windows (travou / foi morto), devolve.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const [pid, stateDir] = process.argv.slice(2);
const stateFile = path.join(stateDir, 'taskbar-state.json');
const logFile = path.join(stateDir, 'vigia.log');
const log = (m) => { try { fs.appendFileSync(logFile, `${new Date().toISOString()}  ${m}\n`); } catch {} };

function alive(p) {
  try { process.kill(Number(p), 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

log(`vigia iniciado (pid ${process.pid}), aguardando WinIsland pid ${pid}`);
const timer = setInterval(() => {
  if (alive(pid)) return;
  clearInterval(timer);
  setTimeout(() => {
    if (!fs.existsSync(stateFile)) { log('WinIsland fechou e ja tinha devolvido a barra'); process.exit(0); }
    log('WinIsland fechou sem devolver a barra: restaurando');
    const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File',
      path.join(__dirname, 'restore-taskbar.ps1'), '-StateDir', stateDir], { windowsHide: true, encoding: 'utf8' });
    log(`restauracao: codigo ${r.status} ${String(r.stdout || '').trim()} ${String(r.stderr || '').trim()}`);
    process.exit(0);
  }, 700);
}, 700);

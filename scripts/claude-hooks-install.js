// Mira (antes WinIsland) — instala/remove os hooks do monitor do Claude em ~/.claude/settings.json
//   node claude-hooks-install.js            → instala (idempotente, faz backup antes)
//   node claude-hooks-install.js --remove   → remove só os hooks da WinIsland
// Também é usado pela própria ilha (aba PC → ajustes → "Avisos do Claude Code").
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const SETTINGS = path.join(os.homedir(), '.claude', 'settings.json');
// instalado: __dirname aponta para dentro do app.asar; o arquivo de verdade está em app.asar.unpacked
const HOOK_DIR = __dirname.replace(/app\.asar(?=[\\/]|$)/, 'app.asar.unpacked');
const HOOK = path.join(HOOK_DIR, 'claude-hook.mjs').replace(/\\/g, '/');
const isOurs = (h) => h && typeof h.command === 'string' && /claude-hook\.(mjs|cmd)/.test(h.command)
  && (h.command.includes(HOOK) || /winisland|[\\/]Mira[\\/]/i.test(h.command));

// evento → matcher (null = evento sem matcher)
const EVENTS = {
  SessionStart: '*',
  UserPromptSubmit: null,
  PreToolUse: 'AskUserQuestion',
  PermissionRequest: '*',
  PostToolUse: '*',
  PostToolUseFailure: '*',
  Notification: '*',
  Stop: null,
  StopFailure: null,
  SessionEnd: '*',
};

// o hook roda com Node de verdade (dentro do Electron, process.execPath é o electron.exe)
function findNode() {
  if (!process.versions.electron) return process.execPath;
  try {
    const out = execFileSync('where', ['node'], { encoding: 'utf8', windowsHide: true });
    const first = out.split(/\r?\n/).find((l) => /node\.exe$/i.test(l.trim()));
    if (first) return first.trim();
  } catch {}
  return null;
}
// sem Node instalado (app instalado pelo Setup): o próprio WinIsland.exe roda o hook em modo Node, via um .cmd
function hookCommand() {
  const node = findNode();
  if (node) return `"${node.replace(/\\/g, '/')}" "${HOOK}"`;
  const dir = path.join(process.env.APPDATA || os.homedir(), 'WinIsland');
  const cmdFile = path.join(dir, 'claude-hook.cmd');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(cmdFile, [
    '@echo off',
    'set ELECTRON_RUN_AS_NODE=1',
    `"${process.execPath}" "${HOOK.replace(/\//g, '\\')}"`,
    'exit /b 0', '',
  ].join('\r\n'));
  return `"${cmdFile.replace(/\\/g, '/')}"`;
}

function read() {
  if (!fs.existsSync(SETTINGS)) return { raw: null, settings: {} };
  const raw = fs.readFileSync(SETTINGS, 'utf8');
  return { raw, settings: raw.trim() ? JSON.parse(raw) : {} };
}

function status() {
  try {
    const { settings } = read();
    return Object.values(settings.hooks || {}).some((groups) =>
      Array.isArray(groups) && groups.some((g) => (g.hooks || []).some(isOurs)));
  } catch { return false; }
}

function apply(install) {
  const { raw, settings } = read(); // JSON inválido → lança erro e não mexe em nada
  if (raw !== null) {
    const backup = SETTINGS.replace(/\.json$/, `.winisland-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    fs.writeFileSync(backup, raw);
  }
  settings.hooks = settings.hooks || {};
  // tira qualquer hook nosso que já exista (idempotente)
  for (const [ev, groups] of Object.entries(settings.hooks)) {
    if (!Array.isArray(groups)) continue;
    const kept = groups
      .map((g) => ({ ...g, hooks: (g.hooks || []).filter((h) => !isOurs(h)) }))
      .filter((g) => g.hooks.length > 0);
    if (kept.length) settings.hooks[ev] = kept; else delete settings.hooks[ev];
  }
  if (install) {
    const cmd = hookCommand();
    for (const [ev, matcher] of Object.entries(EVENTS)) {
      const group = { hooks: [{ type: 'command', command: cmd, timeout: 5, async: true }] };
      if (matcher) group.matcher = matcher;
      (settings.hooks[ev] = settings.hooks[ev] || []).push(group);
    }
  }
  if (!Object.keys(settings.hooks).length) delete settings.hooks;
  fs.mkdirSync(path.dirname(SETTINGS), { recursive: true });
  fs.writeFileSync(SETTINGS, JSON.stringify(settings, null, 2) + '\n');
  return status();
}

// algum hook nosso aponta para outro lugar (o app mudou de pasta) ou o .cmd chama outro executável
function stale() {
  try {
    const { settings } = read();
    const ours = Object.values(settings.hooks || {}).flatMap((g) => (Array.isArray(g) ? g : []).flatMap((x) => (x.hooks || []).filter(isOurs)));
    if (!ours.length) return false;
    return ours.some((h) => {
      if (h.command.includes(HOOK)) return false;
      const m = h.command.match(/"([^"]*claude-hook\.cmd)"/);
      if (!m) return true;
      try { return !fs.readFileSync(m[1], 'utf8').includes(process.execPath) || !fs.readFileSync(m[1], 'utf8').includes(HOOK.replace(/\//g, '\\')); } catch { return true; }
    });
  } catch { return false; }
}

module.exports = { status, stale, install: () => apply(true), remove: () => apply(false) };

if (require.main === module) {
  const remove = process.argv.includes('--remove');
  apply(!remove);
  console.log(remove ? 'Hooks da Mira removidos.' : `Hooks da Mira instalados (${Object.keys(EVENTS).length} eventos).`);
  console.log('Backup do settings.json anterior salvo ao lado dele. Sessões do Claude Code abertas só passam a avisar a ilha depois de reiniciadas.');
}

// WinIsland — instala/remove os hooks do monitor do Claude em ~/.claude/settings.json
//   node claude-hooks-install.js            → instala (idempotente, faz backup antes)
//   node claude-hooks-install.js --remove   → remove só os hooks da WinIsland
// Também é usado pela própria ilha (aba PC → ajustes → "Avisos do Claude Code").
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const SETTINGS = path.join(os.homedir(), '.claude', 'settings.json');
const HOOK = path.join(__dirname, 'claude-hook.mjs').replace(/\\/g, '/');
const isOurs = (h) => h && typeof h.command === 'string' && h.command.includes('claude-hook.mjs')
  && (h.command.includes(HOOK) || /winisland/i.test(h.command));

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
  throw new Error('Node.js não encontrado no PATH');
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
    const cmd = `"${findNode().replace(/\\/g, '/')}" "${HOOK}"`;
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

module.exports = { status, install: () => apply(true), remove: () => apply(false) };

if (require.main === module) {
  const remove = process.argv.includes('--remove');
  apply(!remove);
  console.log(remove ? 'Hooks da WinIsland removidos.' : `Hooks da WinIsland instalados (${Object.keys(EVENTS).length} eventos).`);
  console.log('Backup do settings.json anterior salvo ao lado dele. Sessões do Claude Code abertas só passam a avisar a ilha depois de reiniciadas.');
}

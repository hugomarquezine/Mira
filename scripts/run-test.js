// Roda o app em modo teste: captura PNGs de cada estado em test_output/ e encerra.
const { spawn } = require('child_process');
const path = require('path');
const electron = require('electron');

const root = path.join(__dirname, '..');
const p = spawn(electron, [root], {
  cwd: root,
  env: { ...process.env, WINISLAND_TEST: '1' },
  stdio: 'inherit',
});
const kill = setTimeout(() => { console.error('[test] timeout'); p.kill(); process.exit(1); }, 150000);
p.on('exit', (code) => { clearTimeout(kill); process.exit(code || 0); });

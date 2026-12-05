#!/usr/bin/env node
// WinIsland — hook do Claude Code (só observa).
// Registrado em ~/.claude/settings.json como hook assíncrono. Lê o evento do stdin e manda um resumo
// para a ilha em http://127.0.0.1:47823 (só no seu PC).
// Regras: nunca imprime nada, nunca bloqueia, sempre sai com código 0; ilha fechada = nada acontece.

import { request } from 'node:http';
import { basename } from 'node:path';

const quit = () => process.exit(0);
process.on('uncaughtException', quit);
process.on('unhandledRejection', quit);
setTimeout(quit, 1500);

const clip = (v, n) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : undefined);

function toolSummary(tool, ti) {
  if (!tool || !ti || typeof ti !== 'object') return undefined;
  if (tool === 'Bash' || tool === 'PowerShell') return clip(ti.command, 70);
  if (ti.file_path) return basename(String(ti.file_path));
  if (ti.notebook_path) return basename(String(ti.notebook_path));
  if (ti.url) { try { return new URL(ti.url).host; } catch { return clip(ti.url, 50); } }
  if (ti.pattern) return clip(ti.pattern, 50);
  if (ti.description) return clip(ti.description, 60);
  return undefined;
}

function prettyTool(tool) {
  if (!tool) return undefined;
  const m = /^mcp__(.+?)__(.+)$/.exec(tool);
  return m ? `${m[2]} (${m[1].replace(/^plugin_|_/g, ' ').trim()})` : tool;
}

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => { buf += d; if (buf.length > 2_000_000) quit(); });
process.stdin.on('end', () => {
  let raw;
  try { raw = JSON.parse(buf); } catch { quit(); return; }
  const ti = raw.tool_input && typeof raw.tool_input === 'object' ? raw.tool_input : {};
  const q = Array.isArray(ti.questions) && ti.questions[0] ? ti.questions[0] : null;
  const ev = {
    event: clip(raw.hook_event_name, 40),
    session_id: clip(raw.session_id, 80),
    cwd: clip(raw.cwd, 400),
    tool: prettyTool(clip(raw.tool_name, 120)),
    detail: toolSummary(raw.tool_name, ti),
    notification_type: clip(raw.notification_type, 40),
    message: clip(raw.message, 160),
    question: q ? clip(q.question, 160) : undefined,
    options: q && Array.isArray(q.options) ? q.options.slice(0, 4).map((o) => clip(o && o.label, 40)) : undefined,
    prompt: clip(raw.prompt, 90),
    agent_type: clip(raw.agent_type, 60),
    entry: clip(process.env.CLAUDE_CODE_ENTRYPOINT, 40),
    at: Date.now(),
  };
  const body = JSON.stringify(ev);
  const req = request({
    host: '127.0.0.1', port: 47823, path: '/claude', method: 'POST', timeout: 800,
    headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) },
  }, (res) => { res.resume(); res.on('end', quit); });
  req.on('error', quit);
  req.on('timeout', () => { req.destroy(); quit(); });
  req.end(body);
});

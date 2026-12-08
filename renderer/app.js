'use strict';
/* Mira — renderer */

const $ = (id) => document.getElementById(id);
const pill = $('pill');
const api = window.island || {
  setIgnore() {}, media() {}, quit() {}, settings: null, setSetting: null, onMedia() {}, onSys() {}, onDemo() {},
};

const S = {
  mode: 'compact',        // compact | expanded | notify
  tab: 'media',
  hovering: false,
  media: { active: false, status: '', title: '', artist: '', app: '' },
  thumb: null,
  thumbKey: '',
  lastTrackKey: null,
  prog: { pos: 0, dur: 0, at: 0 },
  pomo: { total: 25 * 60, left: 25 * 60, running: false, endAt: 0 },
  claude: { sessions: [] },
  notifClaude: null,
  autoHide: false,
};

/* ------------------------------------------------------------------ modos */
function setMode(mode) {
  if (S.mode === mode) return;
  S.mode = mode;
  pill.classList.remove('compact', 'expanded', 'notify');
  pill.classList.add(mode);
  if (mode === 'expanded') { requestAnimationFrame(moveGlider); setTimeout(updateMarquee, 360); }
  updateTuck();
}

/* ----------------------------------------- some quando não há nada acontecendo */
let tuckT = 0;
const BOOT_SHOW_UNTIL = Date.now() + 5000;
function isIdle() {
  try { return isIdleNow(); } catch { return false; } // chamado antes de tudo carregar
}
function isIdleNow() {
  return S.mode === 'compact' && !S.hovering && !notifBusy && !isPlaying() && !S.pomo.running
    && !S.claude.sessions.some((x) => x.state === 'permission' || x.state === 'question' || x.state === 'working');
}
function updateTuck() {
  clearTimeout(tuckT);
  if (S.autoHide && isIdle()) {
    // ao abrir o app ela fica uns segundos à vista, pra pessoa saber que está rodando
    const delay = Math.max(1500, BOOT_SHOW_UNTIL - Date.now());
    if (!pill.classList.contains('tucked')) tuckT = setTimeout(() => { if (S.autoHide && isIdle()) pill.classList.add('tucked'); }, delay);
  } else pill.classList.remove('tucked');
}

function restingMode() { return S.hovering ? 'expanded' : 'compact'; }

/* --------------------------------------------- hover + click-through */
let enterT = 0, leaveT = 0;
// só avisa o main quando muda (true = cliques atravessam a ilha)
let ignoring = true;
function setIgnore(v) { if (v === ignoring) return; ignoring = v; api.setIgnore(v); }
function inRect(el, e) { const r = el.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; }
// a bolinha do Claude conta como parte da ilha enquanto aparece
function bubbleLive() { return $('bubble').classList.contains('show') && pill.classList.contains('compact'); }
// com a bolinha, a área viva vai da bolinha até a ponta da ilha (sem vão morto no meio)
function liveRect() {
  const p = pill.getBoundingClientRect();
  if (!bubbleLive()) return p;
  const b = $('bubble').getBoundingClientRect();
  return { left: Math.min(b.left, p.left), top: p.top, right: Math.max(b.right, p.right), bottom: p.bottom };
}
function overPill(e) {
  if (pill.classList.contains('tucked')) return false;
  const r = liveRect();
  const over = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  S.bubbleHover = over && bubbleLive() && e.clientX > pill.getBoundingClientRect().right; // bolinha fica à direita, como no iPhone
  return over;
}
// a posição real do mouse manda: um "saiu" falso (a janela foi reposta por cima de tudo, por exemplo)
// não pode deixar a ilha aberta com os cliques atravessando pra janela de trás
document.addEventListener('mousemove', (e) => {
  window.__lastMove = Date.now(); // o main usa pra saber se o mouse está chegando aqui
  const over = overPill(e);
  setIgnore(!over);
  if (over && !S.hovering) pill.dispatchEvent(new MouseEvent('mouseenter'));
  else if (!over && S.hovering && bubbleLive()) pill.dispatchEvent(new MouseEvent('mouseleave')); // saiu pelo vão entre bolinha e ilha
});
// faixa fininha no topo: quando a ilha está escondida, encostar o mouse ali traz ela de volta
$('hot').addEventListener('mouseenter', () => {
  if (!pill.classList.contains('tucked')) return;
  pill.dispatchEvent(new MouseEvent('mouseenter'));
});
pill.addEventListener('mouseenter', () => {
  setIgnore(false);
  S.hovering = true;
  updateTuck();
  clearTimeout(leaveT);
  clearTimeout(enterT);
  enterT = setTimeout(() => {
    if (!S.hovering || S.mode === 'notify') return;
    pickTab(S.bubbleHover);
    setMode('expanded');
  }, S.bubbleHover ? 400 : 220); // pela bolinha, espera mais: passar por ela não abre sem querer
});
// com a ilha dividida, cada parte abre o que mostra: a ilha (Claude) abre o Claude, a bolinha (capa) abre a mídia.
// o Claude abre só daquela vez: entrar depois pela ilha, já sem ele trabalhando, volta pra aba de antes
function pickTab(fromBubble) {
  if (fromBubble) { S.viaClaude = false; setTab('media'); return; }
  if (claudeAlerts().length || pill.classList.contains('split')) {
    if (!S.viaClaude) S.tabBack = S.tab === 'claude' ? 'media' : S.tab;
    S.viaClaude = true; setTab('claude'); return;
  }
  if (S.viaClaude) { S.viaClaude = false; setTab(S.tabBack || 'media'); }
}
const openFromBubble = () => { clearTimeout(enterT); pickTab(true); setMode('expanded'); };
$('bubble').addEventListener('mousedown', (e) => e.preventDefault()); // não rouba foco; abre no clique (dá pra desistir arrastando)
$('bubble').addEventListener('click', openFromBubble);
$('bubble').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openFromBubble(); } });
// atalho global (Ctrl+Alt+Shift+C): abre e fecha o painel do Claude sem mouse
api.onOpenClaude && api.onOpenClaude(() => {
  if (S.mode === 'expanded' && S.tab === 'claude') { setMode('compact'); return; }
  clearTimeout(enterT);
  if (!S.viaClaude) S.tabBack = S.tab === 'claude' ? 'media' : S.tab;
  S.viaClaude = true; setTab('claude'); setMode('expanded');
});
$('bubble').addEventListener('mouseleave', (e) => { if (!overPill(e)) pill.dispatchEvent(new MouseEvent('mouseleave')); });
pill.addEventListener('mousedown', () => {
  if (S.mode === 'notify' && S.notifClaude) { api.claudeFocus && api.claudeFocus(S.notifClaude); return; }
  if (S.mode === 'compact') { clearTimeout(enterT); pickTab(false); setMode('expanded'); }
});
pill.addEventListener('mouseleave', (e) => {
  if (e.isTrusted && overPill(e)) return; // ainda está em cima: evento falso
  setIgnore(true);
  S.hovering = false;
  clearTimeout(enterT);
  clearTimeout(leaveT);
  leaveT = setTimeout(() => { if (!S.hovering && S.mode === 'expanded') setMode('compact'); else updateTuck(); }, 320);
});

// conta pro main onde estão as partes clicáveis: ele mesmo vigia o cursor e libera o clique,
// sem depender do gancho de mouse do Windows (que cai em tela cheia, suspensão etc.)
let lastHit = '';
setInterval(() => {
  if (!api.hitRects) return;
  const r = pill.classList.contains('tucked') ? $('hot').getBoundingClientRect() : liveRect();
  const hit = JSON.stringify([[Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]]);
  if (hit !== lastHit) { lastHit = hit; api.hitRects(JSON.parse(hit)); }
}, 100);

// PC voltou da suspensão: começa do zero (fechada, deixando o mouse passar)
if (api.onWake) api.onWake(() => {
  S.hovering = false; ignoring = true; api.setIgnore(true);
  if (S.mode === 'expanded') setMode('compact');
  updateTuck();
});

/* ------------------------------------------------------------------ abas */
const tabs = [...document.querySelectorAll('.tab')];
const panels = [...document.querySelectorAll('.panel')];
const glider = $('glider');

function moveGlider() {
  const t = tabs.find((x) => x.dataset.tab === S.tab);
  if (!t) return;
  glider.style.width = t.offsetWidth + 'px';
  glider.style.transform = `translateX(${t.offsetLeft - 2}px)`;
}
function setTab(name) {
  S.tab = name;
  tabs.forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
  panels.forEach((p) => p.classList.toggle('active', p.dataset.panel === name));
  pill.classList.toggle('tab-media', name === 'media');
  syncSettingsSize();
  moveGlider();
}
tabs.forEach((t) => t.addEventListener('click', () => { S.viaClaude = false; setTab(t.dataset.tab); }));

/* ---------------------------------------------------------------- relógio */
function fmtClock(d = new Date()) {
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}
function tickClock() {
  const s = fmtClock();
  $('cClock').textContent = s;
  $('xClock').textContent = s;
}

/* ------------------------------------------------------------ notificação */
const notifQueue = [];
let notifBusy = false;
const ICON_CLASS = { orange: '', green: 'green', white: 'white' };

function notify({ icon = 'i-moon', art = null, buddy = null, claudeId = null, title, sub = '', color = 'orange', ms = 2300 }) {
  notifQueue.push({ icon, art, buddy, claudeId, title, sub, color, ms });
  if (!notifBusy) nextNotif();
}
function nextNotif() {
  const n = notifQueue.shift();
  if (!n) { notifBusy = false; setMode(restingMode()); return; }
  notifBusy = true;
  const wrap = $('nIconWrap');
  if (n.buddy) {
    wrap.innerHTML = buddySVG(n.buddy);
    wrap.className = 'n-icon buddy-wrap';
  } else {
    wrap.innerHTML = n.art ? `<img src="${n.art}" alt="" />` : `<svg class="ico"><use href="#${n.icon}"/></svg>`;
    wrap.className = 'n-icon ' + (n.art ? 'art' : (ICON_CLASS[n.color] || ''));
  }
  S.notifClaude = n.claudeId;
  document.querySelector('.v-notify').classList.toggle('clickable', !!n.claudeId);
  $('nAccent').className = 'n-accent ' + (ICON_CLASS[n.color] || '');
  $('nTitle').textContent = n.title;
  $('nSub').textContent = n.sub;
  $('nSub').classList.toggle('hidden', !n.sub);
  // reinicia a animação do ícone mesmo em notificações seguidas
  if (S.mode === 'notify') { setMode('compact'); void pill.offsetWidth; }
  setMode('notify');
  pill.classList.remove('pulse'); void pill.offsetWidth; pill.classList.add('pulse');
  S.notifKind = n.buddy;
  clearTimeout(notifT);
  notifT = setTimeout(endNotif, n.ms);
}
let notifT = 0;
function endNotif() {
  clearTimeout(notifT);
  pill.classList.remove('pulse');
  S.notifClaude = null; S.notifKind = null;
  if (notifQueue.length) { setMode('compact'); setTimeout(nextNotif, 380); }
  else { notifBusy = false; setMode(restingMode()); }
}

const DEMOS = [
  { icon: 'i-moon',   title: 'Modo Foco Ativado',  sub: 'Notificações silenciadas', color: 'orange' },
  { icon: 'i-head',   title: 'Fone conectado',     sub: 'Bateria 100%',             color: 'white'  },
  { icon: 'i-down',   title: 'Download concluído', sub: 'projeto-final.zip',        color: 'green'  },
  { icon: 'i-check',  title: 'Tudo pronto',        sub: 'Backup sincronizado',      color: 'green'  },
];
let demoIdx = 0;
function demoNotify() { notify(DEMOS[demoIdx++ % DEMOS.length]); }
api.onDemo(demoNotify);
if (api.onNotify) api.onNotify((n) => notify(n));
/* ajustes (aba PC → engrenagem) */
const pcPanel = document.querySelector('[data-panel="pc"]');
// com os ajustes abertos a ilha cresce para baixo: cabem os 4 interruptores
function syncSettingsSize() { const pp = document.querySelector('[data-panel="pc"]'); pill.classList.toggle('pc-settings', S.tab === 'pc' && !!pp && pp.classList.contains('settings')); }
function paintSettings(st) {
  if (!st) return;
  if (S.hooksOn !== st.claudeHooks) { S.hooksOn = st.claudeHooks; lastListSig = ''; renderClaude(); }
  $('swStartup').setAttribute('aria-checked', String(!!st.startup));
  $('swClaude').setAttribute('aria-checked', String(!!st.claudeHooks));
  $('swHide').setAttribute('aria-checked', String(!!st.autoHide));
  $('swDock').setAttribute('aria-checked', String(!!st.dock));
  S.autoHide = !!st.autoHide; updateTuck();
}
async function toggleSettings(on = !pcPanel.classList.contains('settings')) {
  pcPanel.classList.toggle('settings', on);
  $('setBtn').setAttribute('aria-expanded', String(on));
  syncSettingsSize();
  if (on && api.settings) paintSettings(await api.settings());
}
$('setBtn').addEventListener('click', () => toggleSettings());
$('setDone').addEventListener('click', () => toggleSettings(false));
// trocar de aba fecha os ajustes (eles ficam por cima da aba PC)
tabs.forEach((t) => t.addEventListener('click', () => { if (pcPanel.classList.contains('settings')) toggleSettings(false); }));
for (const [id, key] of [['swStartup', 'startup'], ['swClaude', 'claudeHooks'], ['swHide', 'autoHide'], ['swDock', 'dock']]) {
  $(id).addEventListener('click', async () => {
    if (!api.setSetting) return;
    const btn = $(id);
    if (btn.dataset.pending) return; // clique duplo (ou no rótulo) enquanto grava: ignora
    btn.dataset.pending = '1'; btn.setAttribute('aria-busy', 'true');
    const want = btn.getAttribute('aria-checked') !== 'true';
    btn.setAttribute('aria-checked', String(want)); // responde na hora; corrige se falhar
    // "aplicando" só aparece se demorar (150 ms) e fica pelo menos 300 ms, sem piscar
    const t0 = Date.now();
    const busyT = setTimeout(() => btn.classList.add('busy'), 150);
    let r;
    try { r = await api.setSetting(key, want); } catch (e) { r = { ok: false, error: e && e.message }; }
    clearTimeout(busyT);
    if (btn.classList.contains('busy')) await new Promise((res) => setTimeout(res, Math.max(0, 450 - (Date.now() - t0))));
    btn.classList.remove('busy');
    delete btn.dataset.pending; btn.removeAttribute('aria-busy');
    r = r || { ok: false };
    if ('startup' in r) paintSettings(r); else btn.setAttribute('aria-checked', String(!want));
    const name = $(id).closest('.sw-row').querySelector('span').textContent;
    // o próprio interruptor já confirma: a ilha só vira aviso quando falha ou quando há algo a fazer
    if (!r.ok) notify({ icon: 'i-x', title: `Não deu para mudar: ${name}`, sub: 'Tente de novo ou reinicie a Mira', color: 'white', ms: 4000 });
    else if (key === 'claudeHooks' && want) notify({ buddy: 'done', title: 'Avisos do Claude ligados', sub: 'Reinicie as sessões do Claude já abertas', color: 'green', ms: 5000 });
  });
}

/* ------------------------------------------------------------------ mídia */
function prettyApp(aumid = '') {
  const a = aumid.toLowerCase();
  if (!a) return '';
  if (a.includes('spotify')) return 'Spotify';
  if (a.includes('chrome')) return 'Chrome';
  if (a.includes('msedge') || a.includes('edge')) return 'Edge';
  if (a.includes('firefox')) return 'Firefox';
  if (a.includes('zunemusic') || a.includes('media')) return 'Media Player';
  if (a.includes('vlc')) return 'VLC';
  if (a.includes('opera')) return 'Opera';
  if (a.includes('brave')) return 'Brave';
  const last = aumid.split(/[!\\/]/).pop().replace(/\.exe$/i, '');
  return last.length > 20 ? last.slice(0, 20) + '…' : last;
}

const isPlaying = () => S.media.active && S.media.status === 'Playing';

function setArt(url) {
  const img = $('morphImg');
  if (url) {
    if (img.src !== url) img.src = url;
    img.classList.remove('hidden');
    $('morphPh').classList.add('hidden');
  } else {
    img.classList.add('hidden');
    img.removeAttribute('src');
    $('morphPh').classList.remove('hidden');
  }
}

function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), x = sec % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0');
}

function renderProgress() {
  const { dur } = S.prog;
  const show = S.media.active && dur > 1;
  $('mProg').classList.toggle('hidden', !show);
  if (!show) return;
  let pos = S.prog.pos;
  if (isPlaying()) pos += (Date.now() - S.prog.at) / 1000;
  pos = Math.min(pos, dur);
  $('mPos').textContent = fmtTime(pos);
  $('mDur').textContent = fmtTime(dur);
  $('mBar').style.width = `${(pos / dur) * 100}%`;
}

let marqueeFor = '';
function updateMarquee() {
  const box = $('mTitleBox'), span = $('mTitle');
  box.classList.remove('marquee');
  const over = span.scrollWidth - box.clientWidth;
  if (over > 4 && S.mode === 'expanded') {
    box.style.setProperty('--mq-dist', over + 12 + 'px');
    box.style.setProperty('--mq-time', Math.max(7, (over + 12) / 14) + 's');
    void box.offsetWidth;
    box.classList.add('marquee');
  }
  marqueeFor = span.textContent;
}

function renderMedia() {
  const m = S.media;
  const row = document.querySelector('.media-row');
  if (!m.active || (!m.title && !m.artist)) {
    row.classList.add('idle');
    $('mTitle').textContent = 'Nada tocando';
    $('mSub').textContent = 'Pronto';
    setArt(null);
  } else {
    row.classList.remove('idle');
    $('mTitle').textContent = m.title || 'Sem título';
    const app = prettyApp(m.app);
    $('mSub').textContent = [m.artist, app].filter(Boolean).join(' · ') || 'Tocando';
    setArt(S.thumb);
  }
  if ($('mTitle').textContent !== marqueeFor) updateMarquee();
  $('mPlay').classList.toggle('hidden', isPlaying());
  $('mPause').classList.toggle('hidden', !isPlaying());
  renderProgress();
  renderCompact();
}

function handleMedia(d) {
  if (!d || d.ok === false) return;
  const prevKey = S.lastTrackKey;
  S.media = {
    active: !!d.active,
    status: d.status || '',
    title: d.title || '',
    artist: d.artist || '',
    app: d.app || '',
  };
  S.prog = { pos: d.pos || 0, dur: d.dur || 0, at: Date.now() };
  if ('thumb' in d) {
    S.thumb = d.thumb || (d.thumbKey === S.thumbKey ? S.thumb : null);
    S.thumbKey = d.thumbKey || '';
  }
  if (!S.media.active) { S.thumb = null; S.thumbKey = ''; }

  const key = S.media.active ? `${S.media.title}|${S.media.artist}` : '';
  S.lastTrackKey = key;
  // faixa nova tocando → mini aviso estilo Dynamic Island (não na 1ª leitura)
  if (prevKey !== null && key && key !== prevKey && isPlaying() && !S.hovering && S.media.title) {
    notify({ icon: 'i-music', art: S.thumb, title: S.media.title, sub: S.media.artist || prettyApp(S.media.app), color: 'white', ms: 2200 });
  }
  renderMedia();
}
api.onMedia((d) => { if (!S.fake) handleMedia(d); });

document.querySelectorAll('[data-cmd]').forEach((b) =>
  b.addEventListener('click', () => {
    const cmd = b.dataset.cmd;
    api.media(cmd);
    if (cmd === 'playpause' && S.media.active) {   // resposta otimista; o watcher confirma em ≤2s
      const wasPlaying = isPlaying();
      if (wasPlaying) S.prog = { ...S.prog, pos: S.prog.pos + (Date.now() - S.prog.at) / 1000 };
      S.prog.at = Date.now();
      S.media.status = wasPlaying ? 'Paused' : 'Playing';
      renderMedia();
    }
  })
);

/* -------------------------------------------------------------- pomodoro */
const fmtMMSS = (s) => {
  s = Math.max(0, Math.ceil(s));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

function renderPomo() {
  const p = S.pomo;
  const t = fmtMMSS(p.left);
  $('fTime').textContent = t;
  $('cTimer').textContent = t;
  $('fTime').classList.toggle('running', p.running);
  $('fBar').style.width = `${((p.total - p.left) / p.total) * 100}%`;
  const btn = $('fStart');
  btn.textContent = p.running ? 'Pausar' : (p.left < p.total ? 'Retomar' : 'Iniciar');
  btn.classList.toggle('running', p.running);
  renderCompact();
}
function startPomo() {
  const p = S.pomo;
  if (p.running) return;
  const fresh = p.left === p.total;
  p.running = true;
  p.endAt = Date.now() + p.left * 1000;
  renderPomo();
  if (fresh) notify({ icon: 'i-moon', title: 'Modo Foco Ativado', sub: '25 min · bom trabalho', color: 'orange' });
}
function pausePomo() {
  const p = S.pomo;
  if (!p.running) return;
  p.left = Math.max(0, (p.endAt - Date.now()) / 1000);
  p.running = false;
  renderPomo();
}
function resetPomo() {
  Object.assign(S.pomo, { left: S.pomo.total, running: false, endAt: 0 });
  renderPomo();
}
function tickPomo() {
  const p = S.pomo;
  if (!p.running) return;
  p.left = Math.max(0, (p.endAt - Date.now()) / 1000);
  if (p.left <= 0) {
    resetPomo();
    notify({ icon: 'i-check', title: 'Foco concluído', sub: 'Hora de uma pausa', color: 'green', ms: 3200 });
    return;
  }
  renderPomo();
}
$('fStart').addEventListener('click', () => (S.pomo.running ? pausePomo() : startPomo()));
$('fReset').addEventListener('click', resetPomo);

/* ------------------------------------------------------------ compacto */
function show(id, on) { $(id).classList.toggle('hidden', !on); }
let cBuddyState = '';
// há quanto tempo o Claude está trabalhando (a sessão mais antiga trabalhando)
function tickWork() {
  const ws = S.claude.sessions.filter((x) => x.state === 'working').map((x) => x.workStart || x.since).filter(Boolean);
  if (!ws.length) return;
  const sec = Math.max(0, Math.floor((Date.now() - Math.min(...ws)) / 1000));
  const t = sec >= 3600 ? `${Math.floor(sec / 3600)}h${String(Math.floor(sec / 60) % 60).padStart(2, '0')}` : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  $('cWork').textContent = t;
  $('cWork').setAttribute('aria-label', `Claude trabalhando há ${t}`);
  pill.title = `Claude trabalhando há ${t} · Ctrl+Alt+Shift+C`;
}
setInterval(() => { if (!$('cWork').classList.contains('hidden')) tickWork(); }, 1000);
function renderCompact() {
  const alerts = claudeAlerts();
  const cl = alerts.length > 0;
  const working = S.claude.sessions.some((x) => x.state === 'working');
  const pomo = S.pomo.running;
  const playing = isPlaying();
  const hasArt = !!S.thumb && S.media.active;
  pill.classList.toggle('claude-alert', cl);
  // direita
  show('cClaude', cl);
  if (cl) $('cClaude').textContent = alerts.length > 1 ? `${alerts.length} pedidos` : alerts[0].state === 'permission' ? 'Permissão' : 'Pergunta';
  // com o Claude trabalhando e música, a ilha divide: Claude na ilha, capa numa bolinha ao lado (como o GPS e a música no iPhone)
  // pausada, a capa só apaga; depois de 5 s a bolinha volta pra dentro (como no iPhone): bolinha = música tocando
  if (playing) S.pausedAt = 0; else if (!S.pausedAt) S.pausedAt = Date.now();
  const pausedLong = !playing && Date.now() - S.pausedAt >= 5000;
  if (!playing && !pausedLong) { clearTimeout(S.pauseT); S.pauseT = setTimeout(renderCompact, 5000 - (Date.now() - S.pausedAt) + 30); }
  const bubbleOn = working && !cl && S.media.active && !pausedLong;
  show('cTimer', !cl && pomo);
  show('cEq', !cl && !pomo && playing && !bubbleOn);
  show('cClock', false); // a hora já fica no canto do dock
  show('xEq', playing);
  // esquerda: bonequinho (pedido / trabalhando) > foco > capa > nota > bolinha
  const buddyState = cl ? alerts[0].state : (working ? 'working' : '');
  show('cBuddy', !!buddyState);
  if (buddyState && buddyState !== cBuddyState) $('cBuddy').innerHTML = buddySVG(buddyState);
  cBuddyState = buddyState;
  if (bubbleOn) {
    const img = $('bImg');
    if (hasArt && img.src !== S.thumb) img.src = S.thumb;
    show('bImg', hasArt); show('bNote', !hasArt);
    const name = [S.media.title, S.media.artist].filter(Boolean).join(' · ') || 'Música tocando';
    $('bubble').title = playing ? name : `${name} · pausada`;
    $('bubble').setAttribute('aria-label', `${name}${playing ? '' : ', pausada'}: abrir mídia`);
  }
  show('cWork', bubbleOn && !pomo);
  $('cBuddy').setAttribute('aria-hidden', String(bubbleOn && !pomo)); // o tempo já diz "Claude trabalhando há…"
  if (bubbleOn) tickWork();
  $('bubble').classList.toggle('paused', !playing);
  $('bubble').classList.toggle('show', bubbleOn);
  $('bubble').inert = !bubbleOn;
  if (bubbleOn) { clearTimeout(S.unsplitT); pill.classList.remove('unsplit'); } // voltou logo: entra sem atraso
  if (pill.classList.contains('split') && !bubbleOn) {
    pill.classList.add('unsplit'); clearTimeout(S.unsplitT);
    S.unsplitT = setTimeout(() => pill.classList.remove('unsplit'), 450);
  }
  pill.classList.toggle('split', bubbleOn);
  pill.classList.toggle('art-compact', !cl && !pomo && hasArt && !bubbleOn);
  pill.classList.toggle('art-paused', !playing);
  show('cFocus', !cl && pomo && !buddyState);
  show('cNote', !buddyState && !pomo && S.media.active && !hasArt);
  show('cDot', !buddyState && !pomo && !S.media.active);
  updateTuck();
}

/* -------------------------------------------------------------- PC */
api.onSys(({ cpu, memUsed, memTotal }) => {
  const c = Math.round(cpu);
  $('cpuVal').textContent = `${c}%`;
  $('cpuBar').style.width = `${Math.max(2, c)}%`;
  $('cpuBar').classList.toggle('hot', c >= 85);
  const gb = (b) => (b / 1024 ** 3).toFixed(1);
  const pct = (memUsed / memTotal) * 100;
  $('ramVal').textContent = `${gb(memUsed)} / ${gb(memTotal)} GB`;
  $('ramBar').style.width = `${pct}%`;
  $('ramBar').classList.toggle('hot', pct >= 90);
});
$('quitBtn').addEventListener('click', () => api.quit());

/* ------------------------------------------------------- monitor do Claude */
// Bonequinho em pixel art (desenho próprio), 16×14. Cada estado anima por CSS.
function buddySVG(state) {
  const bub = { permission: '!', question: '?', error: '!' }[state] || '';
  return `<span class="buddy ${state}"><svg viewBox="0 0 16 14" aria-hidden="true"><g class="b-all">
    <rect class="b-body" x="4" y="2" width="8" height="1"/>
    <rect class="b-body" x="3" y="3" width="10" height="7"/>
    <rect class="b-shade" x="3" y="9" width="10" height="1"/>
    <g class="b-arm-l"><rect class="b-body" x="1" y="5" width="2" height="2"/></g>
    <g class="b-arm-r"><rect class="b-body" x="13" y="5" width="2" height="2"/></g>
    <g class="b-eyes"><rect class="b-eye" x="5" y="5" width="1" height="2"/><rect class="b-eye" x="10" y="5" width="1" height="2"/></g>
    <g class="b-happy"><rect class="b-eye" x="4" y="6" width="1" height="1"/><rect class="b-eye" x="5" y="5" width="1" height="1"/><rect class="b-eye" x="6" y="6" width="1" height="1"/><rect class="b-eye" x="9" y="6" width="1" height="1"/><rect class="b-eye" x="10" y="5" width="1" height="1"/><rect class="b-eye" x="11" y="6" width="1" height="1"/></g>
    <g class="b-sleep"><rect class="b-eye" x="4" y="6" width="3" height="1"/><rect class="b-eye" x="9" y="6" width="3" height="1"/></g>
    <g class="b-legs"><rect class="b-shade" x="4" y="10" width="1" height="2"/><rect class="b-shade" x="6" y="10" width="1" height="2"/><rect class="b-shade" x="9" y="10" width="1" height="2"/><rect class="b-shade" x="11" y="10" width="1" height="2"/></g>
  </g></svg><i class="bub">${bub}</i><i class="zz">z</i></span>`;
}

function claudeAlerts() { return S.claude.sessions.filter((x) => x.state === 'permission' || x.state === 'question'); }

const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function ago(ts) {
  const m = Math.floor((Date.now() - ts) / 60000);
  if (m < 1) return 'agora';
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h`;
}
function claudeStatus(x) {
  switch (x.state) {
    case 'permission': return `Quer usar ${x.tool || 'uma ferramenta'}${x.detail ? ': ' + x.detail : ''}`;
    case 'question': return `Pergunta: ${x.detail || ''}`;
    case 'waiting': return 'Esperando você';
    case 'working': return 'Trabalhando' + (x.prompt ? ' · ' + x.prompt : '');
    case 'done': return 'Pronto ✓';
    case 'error': return 'Parou com erro';
    default: return 'Aberto';
  }
}

let lastListSig = '';
function renderClaude() {
  const list = S.claude.sessions;
  const n = claudeAlerts().length;
  $('clBadge').textContent = n;
  $('clBadge').classList.toggle('hidden', n === 0);
  const sig = JSON.stringify(list.map((x) => [x.id, x.state, x.tool, x.detail, x.prompt, ago(x.since)]));
  if (sig !== lastListSig) {
    lastListSig = sig;
    const box = $('clList');
    if (!list.length) {
      box.innerHTML = S.hooksOn === false
        ? `<div class="cl-empty">${buddySVG('sleep')}<div><b>Avisos do Claude desligados</b>Ligue em PC → engrenagem → Avisos do Claude Code.</div></div>`
        : `<div class="cl-empty">${buddySVG('sleep')}<div><b>Nenhum agente trabalhando</b>Quando o Claude precisar de você, aparece aqui.</div></div>`;
    } else {
      box.innerHTML = list.map((x) => {
        const alert = x.state === 'permission' || x.state === 'question';
        const state = x.state === 'idle' ? 'waiting' : x.state;
        return `<button class="cl-row ${alert ? 'alert' : ''} ${x.state}" data-id="${esc(x.id)}" title="Ir até este agente">
          ${buddySVG(state)}
          <div class="cl-text"><div class="cl-proj">${esc(x.project)}</div><div class="cl-stat">${esc(claudeStatus(x))}</div></div>
          <span class="cl-time">${ago(x.since)}</span>
          <svg class="ico cl-go" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>
        </button>`;
      }).join('');
    }
  }
  renderCompact();
}
$('clList').addEventListener('click', (e) => {
  const row = e.target.closest('.cl-row');
  if (row && api.claudeFocus) api.claudeFocus(row.dataset.id);
});

// som discreto (duas notas suaves) quando o Claude precisa de você
let actx = null;
function chime(kind) {
  try {
    actx = actx || new AudioContext();
    const notes = kind === 'done' ? [659.25, 987.77] : [880, 1318.5];
    notes.forEach((f, i) => {
      const o = actx.createOscillator(), g = actx.createGain();
      const t = actx.currentTime + i * 0.13;
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(kind === 'done' ? 0.05 : 0.08, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
      o.connect(g).connect(actx.destination);
      o.start(t); o.stop(t + 0.45);
    });
  } catch {}
}

function handleClaude(d) {
  S.claude.sessions = d.sessions || [];
  renderClaude();
  // aviso na tela que já não vale (você respondeu, ou veio um mais novo do mesmo agente) → sai na hora
  const alive = (id) => { const x = S.claude.sessions.find((y) => y.id === id); return x && (x.state === 'permission' || x.state === 'question'); };
  for (let i = notifQueue.length - 1; i >= 0; i--) {
    const q = notifQueue[i];
    if (q.claudeId && (q.buddy === 'permission' || q.buddy === 'question') && (!alive(q.claudeId) || (d.alert && d.alert.id === q.claudeId))) notifQueue.splice(i, 1);
  }
  if (S.mode === 'notify' && S.notifClaude && (S.notifKind === 'permission' || S.notifKind === 'question')
      && (!alive(S.notifClaude) || (d.alert && d.alert.id === S.notifClaude))) endNotif();
  const a = d.alert;
  if (!a) return;
  const x = S.claude.sessions.find((y) => y.id === a.id);
  if (!x) return;
  const where = x.project ? ' · ' + x.project : '';
  if (a.kind === 'permission') {
    notify({ buddy: 'permission', claudeId: x.id, title: 'Claude precisa de permissão', sub: `${x.tool || 'Ferramenta'}${x.detail ? ': ' + x.detail : ''}${where}`, color: 'orange', ms: 5200 });
  } else if (a.kind === 'question') {
    notify({ buddy: 'question', claudeId: x.id, title: 'Claude tem uma pergunta', sub: (x.detail || 'Responda no Claude') + where, color: 'orange', ms: 5200 });
  } else if (a.kind === 'done') {
    notify({ buddy: 'done', claudeId: x.id, title: 'Claude terminou', sub: (x.project || '') + (x.prompt ? ' · ' + x.prompt : ''), color: 'green', ms: 3200 });
  } else if (a.kind === 'error') {
    notify({ buddy: 'error', claudeId: x.id, title: 'Claude parou com erro', sub: x.project || '', color: 'orange', ms: 4200 });
  }
  if (d.sound) chime(a.kind === 'done' ? 'done' : 'alert');
  if (S.hovering && (a.kind === 'permission' || a.kind === 'question')) setTab('claude');
}
if (api.onClaude) api.onClaude(handleClaude);

/* ------------------------------------------------------------ loop */
tickClock();
renderPomo();
renderMedia();
setTab('media');
setInterval(() => { tickClock(); tickPomo(); if (S.mode === 'expanded') renderProgress(); }, 500);
renderClaude();
if (api.settings) api.settings().then(paintSettings).catch(() => {});
setInterval(renderClaude, 20000); // atualiza o "há X min"
window.addEventListener('load', moveGlider);
document.fonts && document.fonts.ready.then(moveGlider);

/* ------------------------------------------------------- ganchos de teste */
window.__test = {
  state(mode, tab) { S.hovering = mode === 'expanded'; if (tab) setTab(tab); setMode(mode); },
  fakeMedia(d) { S.fake = true; S.lastTrackKey = null; handleMedia(d); },
  claude(d) { handleClaude(d); },
  notify() { notify({ ...DEMOS[0], ms: 4000 }); },
  startPomodoro() { startPomo(); notifQueue.length = 0; },
  report() {
    return {
      mode: S.mode, tab: S.tab, media: S.media, hasThumb: !!S.thumb,
      pomo: { left: Math.round(S.pomo.left), running: S.pomo.running },
      cpu: $('cpuVal').textContent, ram: $('ramVal').textContent,
    };
  },
};

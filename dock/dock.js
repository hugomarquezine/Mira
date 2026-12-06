'use strict';
/* WinIsland — dock */

const $ = (id) => document.getElementById(id);
const api = window.dockApi || { setIgnore() {}, click() {}, windowAction() {}, menu() {}, sys() {}, onItems() {} };
const appsEl = $('apps');
const tip = $('tip');
const menu = $('menu');

let items = [];
const nodes = new Map(); // key → elemento

/* ------------------------------------------------------- click-through */
let ignoring = true;
if (api.onWake) api.onWake(() => { ignoring = true; api.setIgnore(true); });
document.addEventListener('mousemove', (e) => {
  window.__lastMove = Date.now();
  const over = !!e.target.closest('.hit');
  if (over === !ignoring) return;
  ignoring = !over;
  api.setIgnore(ignoring);
  if (!over) scheduleMenuClose();
});
// partes clicáveis → main (ele vigia o cursor e libera o clique mesmo sem o gancho de mouse)
let lastHit = '';
setInterval(() => {
  if (!api.hitRects) return;
  const els = [...document.querySelectorAll('.hit'), ...document.querySelectorAll('.menu.show')];
  const rs = els.map((el) => el.getBoundingClientRect()).filter((r) => r.width && r.height)
    .map((r) => [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]);
  const hit = JSON.stringify(rs);
  if (hit !== lastHit) { lastHit = hit; api.hitRects(rs); }
}, 100);
document.addEventListener('mouseleave', () => { ignoring = true; api.setIgnore(true); hideTip(); scheduleMenuClose(); });

/* ------------------------------------------------------- tooltip */
let tipT = 0;
function showTip(el, text) {
  clearTimeout(tipT);
  if (menu.classList.contains('show')) return;
  tipT = setTimeout(() => {
    tip.textContent = text;
    tip.classList.add('show');
    const r = el.getBoundingClientRect();
    const w = tip.offsetWidth;
    const x = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2));
    tip.style.left = x + 'px';
  }, 380);
}
function hideTip() { clearTimeout(tipT); tip.classList.remove('show'); }

document.querySelectorAll('[data-tip]').forEach((el) => {
  el.addEventListener('mouseenter', () => showTip(el, el.dataset.tip));
  el.addEventListener('mouseleave', hideTip);
});
document.querySelectorAll('[data-sys]').forEach((el) =>
  el.addEventListener('click', () => { hideTip(); api.sys(el.dataset.sys); })
);

/* ------------------------------------------------------- apps */
function tipText(it) {
  if (it.windows.length === 1) return it.windows[0].title;
  if (it.windows.length > 1) return `${it.name} · ${it.windows.length} janelas`;
  return it.name;
}

function makeNode(it) {
  const b = document.createElement('button');
  b.className = 'app enter';
  b.dataset.key = it.key;
  b.innerHTML = '<i class="ind"></i>';
  setIcon(b, it);
  b.addEventListener('mouseenter', () => { const cur = items.find((x) => x.key === b.dataset.key); if (cur) showTip(b, tipText(cur)); });
  b.addEventListener('mouseleave', hideTip);
  b.addEventListener('click', () => {
    hideTip(); closeMenu();
    const cur = items.find((x) => x.key === b.dataset.key);
    if (cur && !cur.running) launching(b);
    api.click(b.dataset.key, 0);
  });
  b.addEventListener('auxclick', (e) => {
    if (e.button !== 1) return;
    launching(b);
    api.click(b.dataset.key, 1);
  });
  b.addEventListener('contextmenu', (e) => { e.preventDefault(); hideTip(); openMenu(b); });
  return b;
}

function setIcon(b, it) {
  const cur = b.querySelector('img, .letter');
  if (it.icon) {
    if (cur && cur.tagName === 'IMG' && cur.src === it.icon) return;
    const img = document.createElement('img');
    img.src = it.icon;
    img.draggable = false;
    cur ? cur.replaceWith(img) : b.prepend(img);
  } else if (!cur) {
    const l = document.createElement('div');
    l.className = 'letter';
    l.textContent = (it.name || '?').trim().charAt(0).toUpperCase();
    b.prepend(l);
  }
}

function launching(b) {
  b.classList.remove('launching'); void b.offsetWidth; b.classList.add('launching');
  setTimeout(() => b.classList.remove('launching'), 1600);
}

function render(list) {
  items = list;
  const keys = new Set(list.map((i) => i.key));
  // remove o que sumiu (com animação)
  for (const [key, el] of nodes) {
    if (keys.has(key)) continue;
    nodes.delete(key);
    el.classList.add('leave');
    setTimeout(() => el.remove(), 340);
  }
  // cria/atualiza na ordem certa
  let prev = null;
  for (const it of list) {
    let el = nodes.get(it.key);
    if (!el) {
      el = makeNode(it);
      nodes.set(it.key, el);
      prev ? prev.after(el) : appsEl.prepend(el);
      requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('enter')));
    } else {
      setIcon(el, it);
      if ((prev ? prev.nextElementSibling : appsEl.firstElementChild) !== el) prev ? prev.after(el) : appsEl.prepend(el);
    }
    el.classList.toggle('running', it.running);
    el.classList.toggle('active', it.active);
    el.classList.toggle('multi', it.windows.length > 1);
    if (it.running) el.classList.remove('launching');
    prev = el;
  }
}
api.onItems(render);

/* ------------------------------------------------------- menu (clique direito) */
let menuKey = null, menuT = 0;
function openMenu(btn) {
  const it = items.find((x) => x.key === btn.dataset.key);
  if (!it) return;
  clearTimeout(menuT); // um fechamento agendado antes não pode apagar o menu recém-aberto
  menuKey = it.key;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let html = `<div class="mh">${esc(it.name)}</div>`;
  if (it.windows.length) {
    html += '<div class="wins">';
    for (const w of it.windows) {
      html += `<button class="mi win" data-hwnd="${w.hwnd}"><span>${esc(w.title)}</span><i class="x" data-close="${w.hwnd}" title="Fechar">✕</i></button>`;
    }
    html += '</div>';
  }
  if (it.windows.length) html += '<div class="msep"></div>';
  html += `<button class="mi" data-act="new"><span>${it.running ? 'Nova janela' : 'Abrir'}</span></button>`;
  if (it.pinned) html += '<button class="mi" data-act="unpin"><span>Remover do dock</span></button>';
  else if (it.pinnable) html += '<button class="mi" data-act="pin"><span>Fixar no dock</span></button>';
  if (it.windows.length) html += `<button class="mi danger" data-act="close"><span>${it.windows.length > 1 ? 'Fechar todas as janelas' : 'Fechar janela'}</span></button>`;
  menu.innerHTML = html;
  menu.classList.add('show');
  const r = btn.getBoundingClientRect();
  const w = menu.offsetWidth;
  menu.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
}
function closeMenu() { menu.classList.remove('show'); menuKey = null; }
function scheduleMenuClose() { clearTimeout(menuT); menuT = setTimeout(closeMenu, 450); }
menu.addEventListener('mouseenter', () => clearTimeout(menuT));
$('dock').addEventListener('mouseenter', () => clearTimeout(menuT));
menu.addEventListener('click', (e) => {
  const x = e.target.closest('[data-close]');
  if (x) { api.windowAction(Number(x.dataset.close), 'close'); closeMenu(); return; }
  const w = e.target.closest('[data-hwnd]');
  if (w) { api.windowAction(Number(w.dataset.hwnd), 'activate'); closeMenu(); return; }
  const t = e.target.closest('[data-trash]');
  if (t) {
    if (t.dataset.trash === 'ask') { // segundo clique confirma (como o "Esvaziar Lixeira…" do Mac)
      t.dataset.trash = 'empty';
      t.classList.add('danger', 'confirm');
      t.querySelector('span').textContent = `Apagar ${recycle.count === 1 ? '1 item' : recycle.count + ' itens'} para sempre`;
      return;
    }
    api.trash(t.dataset.trash);
    if (t.dataset.trash === 'empty') { recycle = { count: 0, size: 0 }; drawBin(); gulp(); }
    closeMenu();
    return;
  }
  const a = e.target.closest('[data-act]');
  if (a && menuKey) { api.menu(menuKey, a.dataset.act); closeMenu(); }
});

/* ------------------------------------------------------- lixeira (estilo Mac) */
const trashBtn = $('trash');
const bin = $('bin');
let recycle = { count: -1, size: 0 }; // -1 = ainda não sabe (não anima na primeira leitura)

// cesto de malha translúcido: aro, fundo escuro, papéis amassados quando tem algo, corpo com nervuras
function drawBin() {
  const full = recycle.count > 0;
  const cx = 32, top = 13, rx = 19, ry = 5, bot = 57, bx = 15.5;
  const ribs = [];
  for (let i = -3; i <= 3; i++) {
    const dx = i * 5.3, r = dx / rx;
    const y1 = top + ry * Math.sqrt(1 - r * r);
    const dxb = i * 4.35, y2 = bot + 2.6 * (1 - (dxb / bx) ** 2);
    ribs.push(`<path d="M${(cx + dx).toFixed(2)} ${y1.toFixed(2)} L${(cx + dxb).toFixed(2)} ${y2.toFixed(2)}"/>`);
  }
  const papers = full ? `
    <g class="papers">
      <path d="M19 15 L21.5 5.5 L27 8 L30.5 3.5 L34 9 L31 15 Z" fill="url(#bp1)"/>
      <path d="M29 15 L31.5 7 L36 4.5 L41 7.5 L44.5 5 L45 15 Z" fill="url(#bp2)"/>
      <path d="M23 15 L25.5 9.5 L29.5 11 L32 8 L35 12.5 L36 15 Z" fill="url(#bp1)"/>
      <path d="M27 8 L28.5 11.5 M36 4.5 L37 10 M41 7.5 L40 12" stroke="rgba(0,0,0,.16)" stroke-width=".7" fill="none"/>
    </g>` : '';
  bin.innerHTML = `
    <defs>
      <linearGradient id="bb" x1="0" x2="1">
        <stop offset="0" stop-color="#8e929c"/><stop offset=".16" stop-color="#e9ebf0"/>
        <stop offset=".42" stop-color="#d0d3da"/><stop offset=".78" stop-color="#a9adb7"/><stop offset="1" stop-color="#7f838d"/>
      </linearGradient>
      <linearGradient id="bi" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a2c31"/><stop offset="1" stop-color="#4a4d55"/></linearGradient>
      <linearGradient id="bp1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d9dbe0"/></linearGradient>
      <linearGradient id="bp2" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbfbfc"/><stop offset="1" stop-color="#c9ccd3"/></linearGradient>
    </defs>
    <ellipse cx="${cx}" cy="${top}" rx="${rx}" ry="${ry}" fill="url(#bi)"/>
    ${papers}
    <path class="body" d="M${cx - rx} ${top} A${rx} ${ry} 0 0 0 ${cx + rx} ${top} L${cx + bx} ${bot} Q${cx} ${bot + 5.2} ${cx - bx} ${bot} Z" fill="url(#bb)" opacity=".94"/>
    <g stroke="rgba(52,56,64,.34)" stroke-width=".9" stroke-linecap="round">${ribs.join('')}</g>
    <path d="M${cx - bx + 1.5} ${bot - 4.5} Q${cx} ${bot + 0.8} ${cx + bx - 1.5} ${bot - 4.5}" stroke="rgba(52,56,64,.28)" stroke-width=".9" fill="none"/>
    <ellipse cx="${cx}" cy="${top}" rx="${rx}" ry="${ry}" fill="none" stroke="#f3f4f7" stroke-width="2.2"/>
    <path d="M${cx - rx + 1} ${top + 1.6} A${rx} ${ry} 0 0 0 ${cx + rx - 1} ${top + 1.6}" stroke="rgba(0,0,0,.18)" stroke-width="1" fill="none"/>`;
  const n = recycle.count;
  trashBtn.dataset.tip = n ? `Lixeira · ${n === 1 ? '1 item' : n + ' itens'}` : 'Lixeira vazia';
}
drawBin();
if (api.onRecycle) api.onRecycle((d) => {
  if (!d) return;
  const was = recycle.count;
  recycle = d;
  drawBin();
  if (d.count > was && was >= 0) gulp();
});

function gulp() { trashBtn.classList.remove('gulp'); void trashBtn.offsetWidth; trashBtn.classList.add('gulp'); }

trashBtn.addEventListener('mouseenter', () => showTip(trashBtn, trashBtn.dataset.tip));
trashBtn.addEventListener('mouseleave', hideTip);
trashBtn.addEventListener('click', () => { hideTip(); closeMenu(); api.trash('open'); });
trashBtn.addEventListener('contextmenu', (e) => {
  e.preventDefault(); hideTip();
  clearTimeout(menuT);
  menuKey = null;
  const n = recycle.count;
  let html = `<div class="mh">Lixeira${n ? ` · ${n === 1 ? '1 item' : n + ' itens'}` : ''}</div>`;
  html += '<button class="mi" data-trash="open"><span>Abrir</span></button>';
  if (n) html += '<button class="mi" data-trash="ask"><span>Esvaziar lixeira…</span></button>';
  else html += '<button class="mi off" disabled><span>A lixeira está vazia</span></button>';
  menu.innerHTML = html;
  menu.classList.add('show');
  const r = trashBtn.getBoundingClientRect();
  const w = menu.offsetWidth;
  menu.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
});

// arrastar arquivos do Explorer pra cima da lixeira
let dragDepth = 0;
trashBtn.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; trashBtn.classList.add('over'); });
trashBtn.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; });
trashBtn.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; trashBtn.classList.remove('over'); } });
trashBtn.addEventListener('drop', (e) => {
  e.preventDefault(); dragDepth = 0; trashBtn.classList.remove('over');
  if (e.dataTransfer.files.length && api.trashFiles) { api.trashFiles(Array.from(e.dataTransfer.files)); gulp(); }
});
// soltar fora da lixeira não abre o arquivo dentro do dock
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => e.preventDefault());
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });

/* ------------------------------------------------------- bandeja */
function tickClock() {
  const d = new Date();
  $('tTime').textContent = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  $('tDate').textContent = d.toLocaleDateString('pt-BR');
}
tickClock();
setInterval(tickClock, 1000);

// o main conta o tipo de rede (com fio / Wi-Fi) e se o PC tem bateria
let tray = { net: 'wifi', battery: false };
function trayTip() {
  const rede = !navigator.onLine || tray.net === 'none' ? 'Sem internet' : tray.net === 'wired' ? 'Rede com fio' : 'Wi-Fi';
  $('trayStatus').dataset.tip = tray.battery ? `${rede}, som e bateria` : `${rede} e som`;
}
function net() {
  const ico = !navigator.onLine || tray.net === 'none' ? 'i-offline' : tray.net === 'wired' ? 'i-wired' : 'i-wifi';
  $('netIco').innerHTML = `<use href="#${ico}"/>`;
  trayTip();
}
addEventListener('online', net); addEventListener('offline', net); net();
if (api.onTray) api.onTray((d) => { if (d) { tray = d; net(); if (window.__batUpd) window.__batUpd(); } });

if (navigator.getBattery) {
  navigator.getBattery().then((b) => {
    const upd = () => {
      $('bat').classList.toggle('hidden', !tray.battery); // PC de mesa: sem bateria, sem ícone
      const pct = Math.round(b.level * 100);
      $('batFill').style.width = Math.max(1, 11.2 * b.level) + 'px';
      $('batTxt').textContent = pct + '%';
      $('bat').classList.toggle('low', pct <= 20 && !b.charging);
    };
    ['levelchange', 'chargingchange', 'chargingtimechange'].forEach((ev) => b.addEventListener(ev, upd));
    window.__batUpd = upd;
    upd();
  });
}

/* ------------------------------------------------------- teste */
window.__dockTest = {
  report() {
    return {
      items: items.map((i) => ({ name: i.name, pinned: i.pinned, running: i.running, active: i.active, windows: i.windows.length, icon: !!i.icon })),
    };
  },
};

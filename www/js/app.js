// Interfaz de usuario del Continental.
import {
  RULES_TEXT, ROUNDS, contractLabel, RANK_LABEL, SUITS, isJoker,
  findContract, buildMeld, MAX_PLAYERS, MIN_PLAYERS,
} from './rules.js';
import { createGame, ranking } from './engine.js';
import { HostSession, ClientSession, loadSavedGame, clearSavedGame } from './session.js';
import { HostNet, ClientNet, peerAvailable } from './net.js';
import {
  installSprite, cardFaceSVG, cardBackSVG, cardTag, icon, avatarHTML, avatarColor, tilt, suitIcon,
} from './graphics.js';

installSprite();

const $app = document.getElementById('app');
const BOT_NAMES = ['Lola', 'Paco', 'Carmen', 'Manolo', 'Pepa', 'Antonio', 'Rosario', 'Curro'];
const TOAST_KINDS = new Set(['buy', 'down', 'close', 'swap', 'round']);

const ui = {
  screen: 'menu',
  setup: null,
  lobby: null, // anfitrión online
  clientLobby: null, // invitado online
  session: null,
  viewer: -1,
  revealed: true,
  selected: new Set(),
  staged: [],
  handOrders: {},
  newIds: new Set(),
  sortMode: localStorage.getItem('continental.sort') || 'suit',
  lastLogSeq: 0,
  overlay: null,
  disconnected: false,
  // Para animar solo lo que cambia entre dibujados
  prevDiscardId: null,
  prevMelds: new Map(),
};

// ---------- utilidades ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const savedName = () => localStorage.getItem('continental.name') || '';
const saveName = (n) => n && localStorage.setItem('continental.name', n);

let toastTimer = null;
function toast(text, kind = 'info') {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    document.body.appendChild(el);
  }
  const item = document.createElement('div');
  item.className = `toast-item ${kind}`;
  item.textContent = text;
  el.appendChild(item);
  while (el.children.length > 3) el.firstChild.remove();
  setTimeout(() => item.classList.add('hide'), 2600);
  setTimeout(() => item.remove(), 3100);
  clearTimeout(toastTimer);
}

function vibrate(ms = 30) {
  try { navigator.vibrate?.(ms); } catch { /* nada */ }
}

// cls 'sm' o 'xs' usan la cara compacta (índice grande), pensada para cartas pequeñas.
function cardHTML(c, { cls = '', rep = null, repSuit = null, attrs = '', style = '' } = {}) {
  if (!c) return `<div class="card empty ${cls}" ${attrs}></div>`;
  const compact = /\b(sm|xs)\b/.test(cls);
  const repTag = rep && isJoker(c) ? `<span class="rep">${RANK_LABEL[rep]}${repSuit ? suitIcon(repSuit) : ''}</span>` : '';
  return `<div class="card ${isJoker(c) ? 'joker' : ''} ${cls}" ${attrs}${style ? ` style="${style}"` : ''}>${cardFaceSVG(c, compact)}${repTag}</div>`;
}

const backHTML = (cls = '', alt = false) => `<div class="card back ${cls}">${cardBackSVG(alt)}</div>`;

const SUIT_ORDER = { S: 0, H: 1, C: 2, D: 3 };
function sortCards(cards, mode) {
  const key = (c) => {
    if (isJoker(c)) return [9, 0, 0];
    return mode === 'rank' ? [c.rank, SUIT_ORDER[c.suit], 0] : [SUIT_ORDER[c.suit], c.rank, 0];
  };
  return [...cards].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    return ka[0] - kb[0] || ka[1] - kb[1] || a.id.localeCompare(b.id);
  });
}

// ---------- pantallas ----------
function render() {
  const keep = saveScroll();
  let html = '';
  switch (ui.screen) {
    case 'menu': html = renderMenu(); break;
    case 'setup': html = renderSetup(); break;
    case 'join': html = renderJoin(); break;
    case 'hostLobby': html = renderHostLobby(); break;
    case 'clientLobby': html = renderClientLobby(); break;
    case 'rules': html = renderRulesScreen(); break;
    case 'game': html = renderGame(); break;
    default: html = renderMenu();
  }
  $app.innerHTML = html;
  restoreScroll(keep);
}

function saveScroll() {
  const out = {};
  for (const sel of ['.melds', '.hand', '.overlay-body']) {
    const el = $app.querySelector(sel);
    if (el) out[sel] = [el.scrollTop, el.scrollLeft];
  }
  return out;
}
function restoreScroll(keep) {
  for (const [sel, [t, l]] of Object.entries(keep)) {
    const el = $app.querySelector(sel);
    if (el) { el.scrollTop = t; el.scrollLeft = l; }
  }
}

function renderMenu() {
  const saved = loadSavedGame();
  const fan = [
    { id: 'm1', rank: 1, suit: 'S' }, { id: 'm2', rank: 13, suit: 'H' }, { id: 'm3', rank: 0, suit: null },
    { id: 'm4', rank: 12, suit: 'D' }, { id: 'm5', rank: 11, suit: 'C' },
  ];
  const item = (a, ico, title, sub = '', cls = '', extra = '') => `<button class="menu-item ${cls}" data-a="${a}" ${extra}>
      <span class="mi-ico">${icon(ico)}</span><span class="mi-text"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span></button>`;
  return `
  <div class="screen menu">
    <div class="hero">
      <div class="fan">${fan.map((c, i) => cardHTML(c, { style: `--i:${i - 2}` })).join('')}</div>
      <h1 class="logo">Continental</h1>
      <div class="tagline"><span></span>tríos y escaleras<span></span></div>
    </div>
    <div class="menu-buttons">
      ${saved ? item('resume', 'play', 'Continuar partida', `Ronda ${saved.round + 1} de 7 · ${saved.players.map((p) => esc(p.name)).join(', ')}`, 'primary') : ''}
      ${item('goSetup', 'robot', 'Contra la máquina', 'De 1 a 7 rivales', saved ? '' : 'primary', 'data-mode="bots"')}
      ${item('goSetup', 'users', 'En este dispositivo', 'Pasaos el móvil por turnos', '', 'data-mode="local"')}
      ${item('goHost', 'wifi', 'Crear sala online', 'Invita con un código')}
      ${item('goJoin', 'login', 'Unirse a una sala', 'Entra con el código de un amigo')}
      ${item('goRules', 'book', 'Reglas', '', 'ghost')}
    </div>
  </div>`;
}

function newSetup(mode) {
  const name = savedName() || 'Jugador';
  if (mode === 'bots') {
    return { mode, name, opponents: 3, maxBuys: 3, speed: 1 };
  }
  return {
    mode,
    seats: [{ name, kind: 'human' }, { name: 'Jugador 2', kind: 'human' }],
    maxBuys: 3,
    speed: 1,
  };
}

function optionsHTML(st) {
  const seg = (field, opts, cur) => `<div class="seg">${opts.map(([v, l]) => `<button class="seg-btn ${cur === v ? 'on' : ''}" data-a="setOpt" data-f="${field}" data-v="${v}">${l}</button>`).join('')}</div>`;
  return `
    <div class="field"><span class="field-label">Compras por ronda</span>
      ${seg('maxBuys', [[0, '0'], [1, '1'], [2, '2'], [3, '3'], [5, '5'], [99, '∞']], st.maxBuys)}</div>
    <div class="field"><span class="field-label">Velocidad de la máquina</span>
      ${seg('speed', [[1.6, 'Lenta'], [1, 'Normal'], [0.5, 'Rápida']], st.speed)}</div>`;
}

function screenHead(title, backAction = 'toMenu') {
  return `<header class="screen-head"><button class="icon-btn" data-a="${backAction}" aria-label="Volver">${icon('back')}</button><h2>${title}</h2></header>`;
}

function seatRowStatic(s, i, extra = '') {
  const label = s.kind === 'bot' ? 'Máquina' : s.kind === 'human' ? 'Anfitrión' : 'Conectado';
  return `<div class="seat-row">${avatarHTML(s.name, i, s.kind === 'human' ? 'human' : s.kind)}
    <span class="seat-name">${esc(s.name)}<small>${label}</small></span>${extra}</div>`;
}

function renderSetup() {
  const st = ui.setup;
  let body = '';
  if (st.mode === 'bots') {
    body = `
      <label class="field"><span class="field-label">Tu nombre</span><input data-f="name" maxlength="16" value="${esc(st.name)}"></label>
      <div class="field"><span class="field-label">Rivales</span>
        <div class="seg">${[1, 2, 3, 4, 5, 6, 7].map((n) => `<button class="seg-btn ${st.opponents === n ? 'on' : ''}" data-a="setOpt" data-f="opponents" data-v="${n}">${n}</button>`).join('')}</div>
      </div>
      <div class="opponents-preview">${Array.from({ length: st.opponents }, (_, i) => avatarHTML(BOT_NAMES[i], i + 1, 'bot', true, 'sm')).join('')}</div>`;
  } else {
    body = `<div class="seat-list">${st.seats.map((s, i) => `
      <div class="seat-row">
        ${avatarHTML(s.name, i, s.kind)}
        <input data-f="seatName" data-i="${i}" maxlength="16" value="${esc(s.name)}">
        <div class="seg small">
          <button class="seg-btn ${s.kind === 'human' ? 'on' : ''}" data-a="seatKind" data-i="${i}" data-v="human" aria-label="Persona">${icon('user')}</button>
          <button class="seg-btn ${s.kind === 'bot' ? 'on' : ''}" data-a="seatKind" data-i="${i}" data-v="bot" aria-label="Máquina">${icon('robot')}</button>
        </div>
        <button class="icon-btn subtle" data-a="removeSeat" data-i="${i}" ${st.seats.length <= MIN_PLAYERS ? 'disabled' : ''} aria-label="Quitar">${icon('x')}</button>
      </div>`).join('')}</div>
      <button class="btn ghost small add-btn" data-a="addSeat" ${st.seats.length >= MAX_PLAYERS ? 'disabled' : ''}>${icon('plus')} Añadir jugador</button>
      <p class="hint">Las personas se pasan el dispositivo en su turno y las cartas se ocultan entre turnos.</p>`;
  }
  return `
  <div class="screen setup">
    ${screenHead(st.mode === 'bots' ? 'Contra la máquina' : 'En este dispositivo')}
    <div class="panel">${body}</div>
    <div class="panel">${optionsHTML(st)}</div>
    <button class="btn primary big" data-a="startLocal">${icon('play')} Empezar partida</button>
  </div>`;
}

function renderJoin() {
  const cl = ui.clientLobby || {};
  return `
  <div class="screen setup">
    ${screenHead('Unirse a una sala')}
    <div class="panel">
      <label class="field"><span class="field-label">Tu nombre</span><input id="joinName" maxlength="16" value="${esc(savedName())}"></label>
      <label class="field"><span class="field-label">Código de la sala</span><input id="joinCode" maxlength="5" autocapitalize="characters" autocomplete="off" value="${esc(cl.code || '')}" class="code-input" placeholder="ABCDE"></label>
      ${cl.error ? `<p class="error">${esc(cl.error)}</p>` : ''}
      ${peerAvailable() ? '' : '<p class="error">No se ha podido cargar el módulo de red.</p>'}
    </div>
    <button class="btn primary big" data-a="join">${icon('login')} Entrar</button>
  </div>`;
}

function renderHostLobby() {
  const lb = ui.lobby;
  return `
  <div class="screen setup">
    ${screenHead('Sala online', 'leaveLobby')}
    <div class="panel center">
      ${lb.code ? `<div class="field-label">Código de la sala</div><div class="room-code">${[...lb.code].map((ch) => `<span>${esc(ch)}</span>`).join('')}</div><p class="hint">Compártelo con los demás jugadores para que se unan.</p>`
    : `<div class="spinner"></div><p class="hint">${esc(lb.status || 'Creando sala…')}</p>`}
      ${lb.error ? `<p class="error">${esc(lb.error)}</p>` : ''}
    </div>
    <div class="panel">
      <label class="field"><span class="field-label">Tu nombre</span><input data-f="hostName" maxlength="16" value="${esc(lb.seats[0].name)}"></label>
      <div class="field-label">Jugadores (${lb.seats.length}/${MAX_PLAYERS})</div>
      <div class="seat-list">${lb.seats.map((s, i) => seatRowStatic(s, i,
    i > 0 ? `<button class="icon-btn subtle" data-a="lobbyRemove" data-i="${i}" aria-label="Quitar">${icon('x')}</button>` : '')).join('')}</div>
      <button class="btn ghost small add-btn" data-a="lobbyAddBot" ${lb.seats.length >= MAX_PLAYERS ? 'disabled' : ''}>${icon('plus')} Añadir máquina</button>
    </div>
    <div class="panel">${optionsHTML(lb)}</div>
    <button class="btn primary big" data-a="startOnline" ${lb.seats.length < MIN_PLAYERS || !lb.code ? 'disabled' : ''}>${icon('play')} Empezar partida</button>
  </div>`;
}

function renderClientLobby() {
  const cl = ui.clientLobby;
  return `
  <div class="screen setup">
    ${screenHead(`Sala ${esc(cl.code)}`, 'leaveClient')}
    <div class="panel center">
      ${cl.seats?.length ? '' : '<div class="spinner"></div>'}
      <p class="hint">${esc(cl.status || 'Conectando…')}</p>
      ${cl.error ? `<p class="error">${esc(cl.error)}</p>` : ''}
    </div>
    ${cl.seats?.length ? `<div class="panel"><div class="field-label">Jugadores</div><div class="seat-list">${cl.seats.map((s, i) => seatRowStatic(s, i)).join('')}</div></div>` : ''}
  </div>`;
}

function renderRulesScreen() {
  return `<div class="screen rules">${screenHead('Reglas del Continental')}<div class="panel prose">${RULES_TEXT}</div></div>`;
}

// ---------- partida ----------
function currentView() {
  const s = ui.session;
  if (!s) return null;
  return s.view(ui.viewer);
}

function isHotseat() {
  return ui.session?.isHost && ui.session.localHumans.length > 1;
}

function updateViewer() {
  const s = ui.session;
  const humans = s.localHumans;
  if (!s.isHost) {
    ui.viewer = s.seat;
    ui.revealed = true;
    return;
  }
  if (humans.length <= 1) {
    ui.viewer = humans.length ? humans[0] : -1;
    ui.revealed = true;
    return;
  }
  const st = s.state;
  if ((st.phase === 'draw' || st.phase === 'play') && humans.includes(st.current) && st.current !== ui.viewer) {
    ui.viewer = st.current;
    ui.revealed = false;
    ui.selected.clear();
    ui.staged = [];
  }
  if (ui.viewer < 0) ui.viewer = humans[0];
}

function canBuyView(v, p) {
  const pl = v.players[p];
  return v.phase === 'play' && v.buyable && p !== v.current && !pl.down && v.discardCount > 0 && pl.buys < v.maxBuys;
}

function syncHand(v) {
  const me = v.players[ui.viewer];
  const hand = me?.hand || [];
  const ids = new Set(hand.map((c) => c.id));
  const prev = ui.handOrders[ui.viewer] || [];
  const prevSet = new Set(prev);
  const fresh = hand.filter((c) => !prevSet.has(c.id)).map((c) => c.id);
  ui.newIds = prev.length && fresh.length < hand.length ? new Set(fresh) : new Set();
  ui.dealt = !prev.length && hand.length > 0; // mano recién repartida: animación de reparto
  let order = prev.filter((id) => ids.has(id)).concat(fresh);
  if (ui.sortMode !== 'manual') {
    const byId = new Map(hand.map((c) => [c.id, c]));
    order = sortCards(order.map((id) => byId.get(id)), ui.sortMode).map((c) => c.id);
  }
  ui.handOrders[ui.viewer] = order;
  for (const id of [...ui.selected]) if (!ids.has(id)) ui.selected.delete(id);
  ui.staged = ui.staged.map((g) => g.filter((id) => ids.has(id))).filter((g) => g.length);
  if (me?.down) ui.staged = [];
}

function onGameUpdate() {
  if (!ui.session) return;
  updateViewer();
  const v = currentView();
  if (!v) return;
  // Avisos de lo que ocurre en la mesa
  const fresh = v.log.filter((e) => e.seq > ui.lastLogSeq);
  if (ui.lastLogSeq > 0 && v.phase !== 'roundEnd' && v.phase !== 'gameEnd') {
    for (const e of fresh.slice(-3)) if (TOAST_KINDS.has(e.kind)) toast(e.text, e.kind);
  }
  ui.lastLogSeq = v.logSeq;
  if (v.current === ui.viewer && v.phase === 'draw' && fresh.length) vibrate(25);
  ui.screen = 'game';
  render();
}

function act(action, as = ui.viewer) {
  const s = ui.session;
  if (!s) return null;
  const res = s.act(action, as);
  if (res?.error) {
    toast(res.error, 'error');
    vibrate(80);
  } else if (res?.warning) toast(res.warning, 'error');
  return res;
}

function statusText(v) {
  const me = ui.viewer;
  const cur = v.players[v.current];
  if (v.phase === 'roundEnd' || v.phase === 'gameEnd') return 'Fin de la ronda';
  if (v.current === me) {
    if (v.phase === 'draw') return 'Tu turno · roba del mazo o coge el descarte';
    if (!v.players[me].down) return `Forma ${contractLabel(v.round)} y bájate, o descarta`;
    return 'Toca una combinación para añadir cartas, o descarta';
  }
  let t = `Turno de <b>${esc(cur.name)}</b>`;
  if (v.phase === 'play' && v.buyable) t += ' · el descarte se puede comprar';
  return t;
}

function seatHTML(v, p, i) {
  const classes = ['seat'];
  if (i === v.current && (v.phase === 'draw' || v.phase === 'play')) classes.push('turn');
  if (i === ui.viewer) classes.push('me');
  if (!p.connected) classes.push('offline');
  return `<div class="${classes.join(' ')}">
    ${avatarHTML(p.name, i, p.kind, p.connected)}
    <div class="seat-body">
      <div class="seat-top"><span class="seat-nm">${esc(p.name)}</span>${i === v.dealer ? '<span class="dealer" title="Reparte">D</span>' : ''}</div>
      <div class="seat-meta">
        <span class="meta-cards" title="Cartas en la mano"><i class="mini-card"></i>${p.handCount}</span>
        <span class="meta-pts" title="Puntos">${p.score}<small>pts</small></span>
        ${p.down ? `<span class="down-badge" title="Bajado">${icon('check')}</span>` : ''}
        ${p.buys ? `<span class="buy-badge" title="Compras">${icon('cart')}${p.buys}</span>` : ''}
      </div>
    </div>
  </div>`;
}

function meldHTML(m, clickable, anim) {
  const label = m.type === 'trio' ? 'Trío' : 'Escalera';
  return `<div class="meld ${clickable ? 'clickable' : ''} ${anim}" data-a="meld" data-id="${m.id}" title="${label}">
    ${m.slots.map((sl) => cardHTML(sl.card, { cls: 'sm', rep: isJoker(sl.card) ? sl.rep : null, repSuit: m.suit })).join('')}
    ${clickable ? `<span class="meld-plus">${icon('plus')}</span>` : ''}
  </div>`;
}

// Estado derivado común a la mesa y a la barra de acciones.
function tableState(v) {
  const me = ui.viewer;
  const myP = v.players[me];
  const hot = isHotseat();
  const playing = v.phase === 'draw' || v.phase === 'play';
  const myTurn = playing && v.current === me;
  const handVisible = !!myP && (!hot || (ui.revealed && (v.current === me || !playing)));
  return { me, myP, hot, playing, myTurn, handVisible };
}

function gameActionsHTML(v) {
  const { myP, myTurn, handVisible } = tableState(v);
  const r = ROUNDS[v.round];
  const sel = ui.selected.size;
  const btn = (a, ico, label, cls = '', disabled = false) => `<button class="act-btn ${cls}" data-a="${a}" ${disabled ? 'disabled' : ''}>${icon(ico)}<span>${label}</span></button>`;
  if (!myTurn || !handVisible) return '';
  if (v.phase === 'draw') {
    return btn('drawStock', 'deck', 'Robar del mazo', 'primary') + btn('drawDiscard', 'hand', 'Coger descarte', '', !v.discardTop);
  }
  let out = '';
  if (!myP.down) {
    out += btn('group', 'layers', 'Agrupar', '', sel < 3);
    out += btn('auto', 'wand', 'Auto');
    if (ui.staged.length) out += btn('clearStage', 'undo', 'Deshacer');
    out += btn('meldDown', 'down', 'Bajarse', 'primary', ui.staged.length !== r.trios + r.escaleras);
  }
  out += btn('discard', 'discard', 'Descartar', 'danger', sel !== 1);
  return out;
}

// Tamaño de carta y separación para que la mano quepa en la pantalla.
function handMetrics(n) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const landscape = vw > vh && vh < 540;
  const cw = landscape ? Math.max(40, Math.min(60, vh * 0.13)) : Math.max(50, Math.min(86, vw * 0.155));
  // Se reserva margen para lo que se abre el abanico por los lados.
  const avail = Math.min(vw, 980) - 28 - cw * 0.45;
  const step = n > 1 ? Math.max(cw * 0.34, Math.min(cw * 0.7, (avail - cw) / (n - 1))) : cw;
  return `--cw:${cw.toFixed(1)}px;--step:${step.toFixed(1)}px`;
}

function fanStyle(i, n) {
  const d = i - (n - 1) / 2;
  const half = Math.max((n - 1) / 2, 1);
  const rot = d * Math.min(2.2, 7 / half);
  const dy = (d * d) * (12 / (half * half));
  return `--rot:${rot.toFixed(2)}deg;--dy:${dy.toFixed(1)}px;--i:${i}`;
}

function renderGame() {
  const v = currentView();
  if (!v) return '<div class="screen center"><div class="spinner"></div></div>';
  syncHand(v);
  const { me, myP, hot, playing, myTurn, handVisible } = tableState(v);

  const seats = v.players.map((p, i) => seatHTML(v, p, i)).join('');

  // Combinaciones agrupadas por dueño (con animación para las nuevas o ampliadas)
  const canAdd = myTurn && v.phase === 'play' && myP?.down && handVisible;
  const nextMelds = new Map();
  const owners = [...new Set(v.melds.map((m) => m.owner))];
  const meldsHTML = owners.length
    ? owners.map((o) => `<div class="meld-group" style="--av:${avatarColor(o)}">
        <div class="meld-owner"><i></i>${esc(v.players[o].name)}</div>
        <div class="meld-list">${v.melds.filter((m) => m.owner === o).map((m) => {
    const before = ui.prevMelds.get(m.id);
    nextMelds.set(m.id, m.slots.length);
    const anim = before === undefined ? 'fresh' : before < m.slots.length ? 'grow' : '';
    return meldHTML(m, canAdd, anim);
  }).join('')}</div></div>`).join('')
    : `<div class="empty-table"><div class="et-label">Contrato de la ronda</div><div class="et-contract">${contractLabel(v.round)}</div><div class="et-sub">Nadie se ha bajado todavía</div></div>`;
  ui.prevMelds = nextMelds;

  // Compras
  let buyHTML = '';
  if (playing && v.buyable && v.discardTop) {
    const buyers = (ui.session.localHumans || []).filter((p) => canBuyView(v, p));
    if (buyers.length) {
      buyHTML = `<div class="buybar">${buyers.map((p) => `<button class="buy-btn" data-a="buy" data-p="${p}">${icon('cart')}<span>Comprar ${cardTag(v.discardTop)}${hot ? ` <small>(${esc(v.players[p].name)})</small>` : ''}</span></button>`).join('')}</div>`;
    }
  }

  // Grupos preparados para bajarse
  let stagedHTML = '';
  const handById = new Map((myP?.hand || []).map((c) => [c.id, c]));
  if (ui.staged.length && handVisible) {
    stagedHTML = `<div class="staged">${ui.staged.map((g, i) => {
      const cards = g.map((id) => handById.get(id)).filter(Boolean);
      const m = buildMeld(cards);
      const label = m ? `${icon('check')}${m.type === 'trio' ? 'Trío' : 'Escalera'}` : `${icon('x')}No válido`;
      return `<div class="staged-group ${m ? 'ok' : 'bad'}" data-a="unstage" data-i="${i}">
        <div class="staged-label">${label}</div>
        <div class="meld">${(m ? m.slots.map((sl) => cardHTML(sl.card, { cls: 'sm', rep: isJoker(sl.card) ? sl.rep : null, repSuit: m.suit })) : cards.map((c) => cardHTML(c, { cls: 'sm' }))).join('')}</div>
      </div>`;
    }).join('')}<div class="staged-hint">Toca un grupo para deshacerlo</div></div>`;
  }

  // Mano en abanico
  const stagedIds = new Set(ui.staged.flat());
  const order = (ui.handOrders[me] || []).filter((id) => !stagedIds.has(id) && handById.has(id));
  let handHTML = '';
  if (myP && handVisible) {
    handHTML = order.map((id, i) => {
      const cls = ['hc', ui.selected.has(id) ? 'sel' : '', ui.newIds.has(id) ? 'new' : '', ui.dealt ? 'deal' : ''].join(' ');
      return cardHTML(handById.get(id), { cls, attrs: `data-a="sel" data-id="${id}"`, style: fanStyle(i, order.length) });
    }).join('');
  } else if (myP) {
    const n = Math.min(myP.handCount, 14);
    handHTML = Array.from({ length: n }, (_, i) => `<div class="card back hc" style="${fanStyle(i, n)}">${cardBackSVG()}</div>`).join('');
  }

  const lastLog = v.log.length ? v.log[v.log.length - 1].text : '';
  const canDraw = myTurn && v.phase === 'draw' && handVisible;
  const buyable = v.phase === 'play' && v.buyable;
  const top = v.discardTop;
  const dropCls = top && top.id !== ui.prevDiscardId ? 'drop' : '';
  ui.prevDiscardId = top?.id ?? null;
  const dots = ROUNDS.map((_, i) => `<i class="${i < v.round ? 'done' : i === v.round ? 'now' : ''}"></i>`).join('');
  const sortBtns = `<div class="seg tiny">
      <button class="seg-btn ${ui.sortMode === 'suit' ? 'on' : ''}" data-a="sort" data-mode="suit" aria-label="Ordenar por palo">${suitIcon('S')}${suitIcon('H')}</button>
      <button class="seg-btn ${ui.sortMode === 'rank' ? 'on' : ''}" data-a="sort" data-mode="rank" aria-label="Ordenar por valor">${icon('sortRank')}</button>
    </div>`;

  return `
  <div class="game">
    <header class="topbar">
      <button class="icon-btn" data-a="openMenu" aria-label="Menú">${icon('menu')}</button>
      <div class="round-pill">
        <div class="round-dots">${dots}</div>
        <div class="round-title">Ronda ${v.round + 1} · <b>${contractLabel(v.round)}</b></div>
      </div>
      <button class="icon-btn" data-a="openScores" aria-label="Puntuaciones">${icon('trophy')}</button>
    </header>
    <div class="seats">${seats}</div>
    <div class="table-center">
      <div class="piles">
        <div class="pile stock ${canDraw ? 'clickable' : ''}" data-a="${canDraw ? 'drawStock' : ''}">
          <div class="stack ${v.stockCount ? '' : 'empty-stack'}">${v.stockCount ? backHTML() : cardHTML(null)}<span class="count">${v.stockCount}</span></div>
          <div class="pile-label">Mazo</div>
        </div>
        <div class="pile discard ${buyable ? 'buyable' : ''} ${canDraw && top ? 'clickable' : ''}" data-a="${canDraw ? 'drawDiscard' : ''}">
          <div class="discard-slot">${top ? cardHTML(top, { cls: dropCls, style: `--tilt:${tilt(top.id, 5)}deg` }) : cardHTML(null)}</div>
          <div class="pile-label">${buyable ? 'Se puede comprar' : 'Descarte'}</div>
        </div>
        <div class="pile penalty">
          <div class="stack">${v.penaltyCount ? backHTML('', true) : cardHTML(null)}<span class="count">${v.penaltyCount}</span></div>
          <div class="pile-label">Castigo</div>
        </div>
      </div>
      <div class="status ${myTurn ? 'mine' : ''}">${statusText(v)}</div>
      <div class="ticker">${esc(lastLog)}</div>
    </div>
    <div class="melds">${meldsHTML}</div>
    ${buyHTML}
    ${stagedHTML}
    <div class="actions">${gameActionsHTML(v)}</div>
    <div class="hand-tray" style="${handMetrics(handVisible ? order.length : Math.min(myP?.handCount || 0, 14))}">
      ${handVisible ? `<div class="hand-tools"><span class="hand-count">${myP.hand.length} cartas</span>${sortBtns}</div>` : ''}
      <div class="hand ${handVisible ? '' : 'hidden-hand'}">${handHTML || '<span class="hint">Sin cartas</span>'}</div>
    </div>
    ${renderGameOverlay(v)}
  </div>`;
}

function renderGameOverlay(v) {
  const hot = isHotseat();
  const playing = v.phase === 'draw' || v.phase === 'play';
  const closeBtn = `<button class="btn primary" data-a="closeOverlay">Cerrar</button>`;
  if (ui.disconnected) {
    return overlay('Conexión perdida', `<p class="center-text">Se ha perdido la conexión con el anfitrión.</p>`,
      `<button class="btn ghost" data-a="leaveClient">Salir</button><button class="btn primary" data-a="reconnect">Reconectar</button>`, 'phoneOff');
  }
  if (ui.overlay?.type === 'menu') {
    const item = (a, ico, label, cls = '') => `<button class="menu-item ${cls}" data-a="${a}"><span class="mi-ico">${icon(ico)}</span><span class="mi-text"><b>${label}</b></span></button>`;
    return overlay('Menú', `<div class="menu-buttons">
      ${item('openScores', 'trophy', 'Puntuaciones')}
      ${item('openLog', 'clock', 'Historial')}
      ${item('openRules', 'book', 'Reglas')}
      ${item('quit', 'exit', 'Salir de la partida', 'danger')}</div>`,
    `<button class="btn primary" data-a="closeOverlay">${icon('play')} Seguir jugando</button>`, 'menu');
  }
  if (ui.overlay?.type === 'scores') return overlay('Puntuaciones', scoresTable(v), closeBtn, 'trophy');
  if (ui.overlay?.type === 'log') {
    return overlay('Historial', `<ul class="log">${[...v.log].reverse().map((e) => `<li class="${e.kind}">${esc(e.text)}</li>`).join('')}</ul>`, closeBtn, 'clock');
  }
  if (ui.overlay?.type === 'rules') return overlay('Reglas', `<div class="prose">${RULES_TEXT}</div>`, closeBtn, 'book');
  if (ui.overlay?.type === 'confirmQuit') {
    const msg = ui.session?.isHost && ui.session.net ? 'Se cerrará la sala para todos los jugadores.'
      : ui.session?.persist ? 'Podrás continuar la partida desde el menú.' : '¿Seguro que quieres salir?';
    return overlay('Salir de la partida', `<p class="center-text">${msg}</p>`,
      `<button class="btn ghost" data-a="closeOverlay">Cancelar</button><button class="btn danger" data-a="confirmQuit">Salir</button>`, 'exit');
  }
  if (ui.overlay?.type === 'jokerSide') {
    return overlay('¿Dónde pones el comodín?', '',
      `<button class="btn ghost" data-a="jokerSide" data-side="start">Al principio</button><button class="btn primary" data-a="jokerSide" data-side="end">Al final</button>`);
  }
  if (v.phase === 'roundEnd' || v.phase === 'gameEnd') return roundEndOverlay(v);
  if (hot && playing && !ui.revealed && v.current === ui.viewer) {
    const p = v.players[ui.viewer];
    return `<div class="overlay pass"><div class="pass-box">
      ${avatarHTML(p.name, ui.viewer, 'human', true, 'xl')}
      <div class="pass-title">Turno de</div>
      <div class="pass-name">${esc(p.name)}</div>
      <p>Pásale el dispositivo. Los demás, ¡no miréis!</p>
      <button class="btn primary big" data-a="reveal">${icon('eye')} Ver mis cartas</button>
    </div></div>`;
  }
  return '';
}

function overlay(title, body, footer, ico = '') {
  return `<div class="overlay"><div class="overlay-box">
    <div class="overlay-title">${ico ? icon(ico) : ''}<span>${title}</span></div>
    ${body ? `<div class="overlay-body">${body}</div>` : ''}
    <div class="overlay-footer">${footer}</div>
  </div></div>`;
}

function scoresTable(v) {
  const rounds = Math.max(...v.players.map((p) => p.roundScores.length), 0);
  const order = v.players.map((_, i) => i);
  const best = Math.min(...v.players.map((p) => p.score));
  return `<div class="scores-wrap"><table class="scores">
    <tr><th></th>${order.map((i) => `<th>${avatarHTML(v.players[i].name, i, v.players[i].kind, true, 'sm')}<div class="th-name">${esc(v.players[i].name)}</div></th>`).join('')}</tr>
    ${Array.from({ length: rounds }, (_, r) => `<tr><td class="rlabel">R${r + 1}</td>${order.map((i) => {
    const val = v.players[i].roundScores[r];
    return `<td class="${val === 0 ? 'zero' : ''}">${val ?? ''}</td>`;
  }).join('')}</tr>`).join('')}
    <tr class="total"><td class="rlabel">Total</td>${order.map((i) => `<td class="${v.players[i].score === best && rounds ? 'leader' : ''}">${v.players[i].score}</td>`).join('')}</tr></table></div>`;
}

function roundEndOverlay(v) {
  const final = v.phase === 'gameEnd';
  const order = v.players.map((_, i) => i).sort((a, b) => v.players[a].score - v.players[b].score);
  const winner = v.roundWinner;
  const rows = order.map((i, pos) => {
    const p = v.players[i];
    const last = p.roundScores[p.roundScores.length - 1] ?? 0;
    return `<div class="result-row ${i === winner ? 'winner' : ''} ${final && pos === 0 ? 'champion' : ''}" style="--d:${pos * 60}ms">
      <div class="result-head">
        ${final ? `<span class="pos">${pos + 1}</span>` : ''}
        ${avatarHTML(p.name, i, p.kind, p.connected, 'sm')}
        <span class="r-name">${esc(p.name)}${i === winner ? `<span class="r-flag">${icon('flag')} cierra</span>` : ''}</span>
        <span class="r-pts"><small>+${last}</small><b>${p.score}</b></span>
      </div>
      ${(p.hand || []).length ? `<div class="result-hand">${p.hand.map((c) => cardHTML(c, { cls: 'xs' })).join('')}</div>` : ''}
    </div>`;
  }).join('');
  const title = final
    ? `¡${esc(v.players[order[0]].name)} gana la partida!`
    : winner >= 0 ? `${esc(v.players[winner].name)} cierra la ronda ${v.round + 1}` : `Fin de la ronda ${v.round + 1}`;
  const canNext = ui.session.isHost;
  const footer = final
    ? `<button class="btn ghost" data-a="openScores">${icon('trophy')} Tabla</button><button class="btn primary" data-a="confirmQuit">Volver al menú</button>`
    : canNext ? `<button class="btn ghost" data-a="openScores">${icon('trophy')} Tabla</button><button class="btn primary" data-a="nextRound">Ronda ${v.round + 2}: ${contractLabel(v.round + 1)}</button>`
      : '<p class="hint">Esperando a que el anfitrión empiece la siguiente ronda…</p>';
  return overlay(title, `<div class="results">${rows}</div>`, footer, final ? 'trophy' : 'flag');
}

// ---------- acciones de la interfaz ----------
function startLocalGame() {
  const st = ui.setup;
  let seats;
  if (st.mode === 'bots') {
    const name = (st.name || 'Jugador').trim().slice(0, 16) || 'Jugador';
    saveName(name);
    seats = [{ name, kind: 'human' }];
    const names = [...BOT_NAMES].sort(() => Math.random() - 0.5);
    for (let i = 0; i < st.opponents; i++) seats.push({ name: names[i], kind: 'bot' });
  } else {
    seats = st.seats.map((s, i) => ({ name: (s.name || '').trim().slice(0, 16) || `Jugador ${i + 1}`, kind: s.kind }));
    if (!seats.some((s) => s.kind === 'human')) {
      toast('Tiene que jugar al menos una persona', 'error');
      return;
    }
    const firstHuman = seats.find((s) => s.kind === 'human');
    saveName(firstHuman.name);
  }
  const state = createGame(seats, { maxBuys: st.maxBuys });
  beginHostSession(state, null, true, st.speed).changed();
}

function beginHostSession(state, net, persist, speed = 1) {
  ui.session?.close?.();
  resetGameUI();
  ui.session = new HostSession(state, { net, persist, onUpdate: onGameUpdate, speed });
  return ui.session;
}

function resetGameUI() {
  ui.viewer = -1;
  ui.revealed = true;
  ui.selected = new Set();
  ui.staged = [];
  ui.handOrders = {};
  ui.lastLogSeq = 0;
  ui.overlay = null;
  ui.disconnected = false;
}

function resumeGame() {
  const s = loadSavedGame();
  if (!s) return render();
  // Los asientos remotos no se pueden recuperar: los juega la máquina.
  s.players.forEach((p) => { if (p.kind === 'remote') p.kind = 'bot'; p.connected = true; });
  const session = beginHostSession(s, null, true, 1);
  ui.lastLogSeq = s.logSeq;
  session.changed();
}

function quitGame() {
  ui.session?.close?.();
  ui.session = null;
  ui.lobby = null;
  ui.clientLobby = null;
  resetGameUI();
  ui.screen = 'menu';
  render();
}

// ----- online: anfitrión -----
function goHost() {
  if (!peerAvailable()) {
    toast('No se ha podido cargar el módulo de red', 'error');
    return;
  }
  const name = savedName() || 'Anfitrión';
  const lb = { code: null, seats: [{ name, kind: 'human' }], status: 'Creando sala…', error: null, net: null, maxBuys: 3, speed: 1 };
  ui.lobby = lb;
  const net = new HostNet({
    onReady: (code) => { lb.code = code; lb.status = ''; lb.error = null; if (ui.screen === 'hostLobby') render(); },
    onError: (msg) => {
      if (ui.session && ui.session.net === net) toast(msg, 'error');
      else { lb.error = msg; if (ui.screen === 'hostLobby') render(); }
    },
    onHello: (conn, msg) => lobbyHello(lb, conn, msg),
    onAction: (conn, action) => { if (ui.session?.net === net) ui.session.remoteAction(conn, action); },
    onClose: (conn) => lobbyClose(lb, conn),
  });
  lb.net = net;
  net.start();
  ui.screen = 'hostLobby';
  render();
}

function lobbyHello(lb, conn, msg) {
  const net = lb.net;
  const name = String(msg.name || 'Jugador').trim().slice(0, 16) || 'Jugador';
  const cid = String(msg.clientId || '');
  const session = ui.session && ui.session.net === net ? ui.session : null;
  if (session) {
    // Reconexión durante la partida
    const seat = lb.seats.findIndex((s) => s.kind === 'remote' && s.clientId === cid);
    if (seat >= 0) {
      const old = session.conns.get(seat);
      if (old && old !== conn) { session.conns.delete(seat); try { old.close(); } catch { /* nada */ } }
      session.attachRemote(seat, conn);
      lb.seats[seat].conn = conn;
      toast(`${name} se ha reconectado`);
      session.changed();
    } else {
      net.send(conn, { t: 'kicked', msg: 'La partida ya ha empezado.' });
      setTimeout(() => conn.close(), 500);
    }
    return;
  }
  const existing = lb.seats.find((s) => s.kind === 'remote' && s.clientId === cid);
  if (existing) {
    existing.conn = conn;
    existing.name = name;
  } else if (lb.seats.length >= MAX_PLAYERS) {
    net.send(conn, { t: 'kicked', msg: 'La sala está llena.' });
    setTimeout(() => conn.close(), 500);
    return;
  } else {
    lb.seats.push({ name, kind: 'remote', clientId: cid, conn });
  }
  broadcastLobby(lb);
  if (ui.screen === 'hostLobby') render();
}

function lobbyClose(lb, conn) {
  if (ui.session && ui.session.net === lb.net) {
    const seat = lb.seats.find((s) => s.conn === conn);
    if (seat) toast(`${seat.name} se ha desconectado; la máquina juega por él`, 'error');
    ui.session.remoteClosed(conn);
    return;
  }
  const i = lb.seats.findIndex((s) => s.conn === conn);
  if (i > 0) lb.seats.splice(i, 1);
  broadcastLobby(lb);
  if (ui.screen === 'hostLobby') render();
}

function broadcastLobby(lb) {
  const seats = lb.seats.map((s) => ({ name: s.name, kind: s.kind }));
  for (const s of lb.seats) if (s.conn) lb.net.send(s.conn, { t: 'lobby', code: lb.code, seats });
}

function startOnline() {
  const lb = ui.lobby;
  if (lb.seats.length < MIN_PLAYERS) return;
  const state = createGame(lb.seats.map((s) => ({ name: s.name, kind: s.kind })), { maxBuys: lb.maxBuys });
  const session = beginHostSession(state, lb.net, false, lb.speed);
  lb.seats.forEach((s, i) => { if (s.conn) session.attachRemote(i, s.conn); });
  session.changed();
}

// ----- online: invitado -----
function joinRoom(code, name) {
  if (!peerAvailable()) {
    toast('No se ha podido cargar el módulo de red', 'error');
    return;
  }
  code = code.toUpperCase().trim();
  if (code.length < 4) {
    toast('Escribe el código de la sala', 'error');
    return;
  }
  name = name.trim().slice(0, 16) || 'Jugador';
  saveName(name);
  ui.session?.close?.();
  ui.session = null;
  resetGameUI();
  const cl = { code, name, seats: [], status: 'Conectando…', error: null, net: null };
  ui.clientLobby = cl;
  const net = new ClientNet({
    onMessage: (msg) => {
      if (ui.clientLobby !== cl) return;
      if (msg.t === 'lobby') {
        cl.seats = msg.seats;
        cl.status = 'Conectado. Esperando a que el anfitrión empiece la partida…';
        if (ui.screen === 'clientLobby') render();
      } else if (msg.t === 'state') {
        if (!ui.session) ui.session = new ClientSession(net, { onUpdate: onGameUpdate });
        ui.disconnected = false;
        ui.session.receive(msg.view);
      } else if (msg.t === 'error') {
        toast(msg.msg, 'error');
      } else if (msg.t === 'kicked') {
        cl.error = msg.msg;
        net.destroy();
        ui.session = null;
        ui.screen = 'join';
        render();
      }
    },
    onError: (msg) => {
      if (ui.clientLobby !== cl) return;
      if (ui.session) { toast(msg, 'error'); return; }
      cl.error = msg;
      net.destroy();
      ui.screen = 'join';
      render();
    },
    onClose: () => {
      if (ui.clientLobby !== cl) return;
      if (ui.session) {
        ui.disconnected = true;
        render();
      } else {
        cl.error = 'El anfitrión ha cerrado la sala.';
        ui.screen = 'join';
        render();
      }
    },
  });
  cl.net = net;
  net.connect(code, name);
  ui.screen = 'clientLobby';
  render();
}

// ---------- eventos ----------
$app.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-a]');
  if (!el || el.disabled) return;
  const a = el.dataset.a;
  if (!a) return;
  handleAction(a, el);
});

function handleAction(a, el) {
  const v = ui.screen === 'game' ? currentView() : null;
  switch (a) {
    // menú
    case 'resume': resumeGame(); break;
    case 'goSetup': ui.setup = newSetup(el.dataset.mode); ui.screen = 'setup'; render(); break;
    case 'goHost': goHost(); break;
    case 'goJoin': ui.clientLobby = { code: '', error: null }; ui.screen = 'join'; render(); break;
    case 'goRules': ui.screen = 'rules'; render(); break;
    case 'toMenu': ui.screen = 'menu'; render(); break;
    case 'setOpt': {
      const target = ui.screen === 'hostLobby' ? ui.lobby : ui.setup;
      if (target) target[el.dataset.f] = Number(el.dataset.v);
      render();
      break;
    }
    case 'seatKind':
      ui.setup.seats[Number(el.dataset.i)].kind = el.dataset.v;
      render();
      break;
    case 'addSeat':
      if (ui.setup.seats.length < MAX_PLAYERS) ui.setup.seats.push({ name: `Jugador ${ui.setup.seats.length + 1}`, kind: 'bot' });
      render();
      break;
    case 'removeSeat':
      if (ui.setup.seats.length > MIN_PLAYERS) ui.setup.seats.splice(Number(el.dataset.i), 1);
      render();
      break;
    case 'startLocal': clearSavedGame(); startLocalGame(); break;
    case 'join':
      joinRoom(document.getElementById('joinCode').value, document.getElementById('joinName').value);
      break;
    case 'lobbyAddBot': {
      const lb = ui.lobby;
      if (lb.seats.length >= MAX_PLAYERS) break;
      const used = new Set(lb.seats.map((s) => s.name));
      const name = BOT_NAMES.find((n) => !used.has(n)) || `Máquina ${lb.seats.length}`;
      lb.seats.push({ name, kind: 'bot' });
      broadcastLobby(lb);
      render();
      break;
    }
    case 'lobbyRemove': {
      const lb = ui.lobby;
      const [s] = lb.seats.splice(Number(el.dataset.i), 1);
      if (s?.conn) {
        lb.net.send(s.conn, { t: 'kicked', msg: 'El anfitrión te ha sacado de la sala.' });
        setTimeout(() => s.conn.close(), 300);
      }
      broadcastLobby(lb);
      render();
      break;
    }
    case 'startOnline': startOnline(); break;
    case 'leaveLobby': ui.lobby?.net?.destroy(); quitGame(); break;
    case 'leaveClient': ui.clientLobby?.net?.destroy(); quitGame(); break;
    case 'reconnect': {
      const cl = ui.clientLobby;
      cl.net?.destroy();
      const { code, name } = cl;
      joinRoom(code, name);
      break;
    }

    // partida
    case 'openMenu': ui.overlay = { type: 'menu' }; render(); break;
    case 'openScores': ui.overlay = { type: 'scores' }; render(); break;
    case 'openLog': ui.overlay = { type: 'log' }; render(); break;
    case 'openRules': ui.overlay = { type: 'rules' }; render(); break;
    case 'closeOverlay': ui.overlay = null; render(); break;
    case 'quit': ui.overlay = { type: 'confirmQuit' }; render(); break;
    case 'confirmQuit': quitGame(); break;
    case 'reveal': ui.revealed = true; render(); break;
    case 'nextRound': ui.overlay = null; act({ type: 'nextRound' }, Math.max(ui.viewer, 0)); break;
    case 'sort':
      ui.sortMode = el.dataset.mode;
      localStorage.setItem('continental.sort', ui.sortMode);
      render();
      break;
    case 'sel': {
      // Solo se actualiza la carta y la barra de acciones, para que la transición sea suave.
      const id = el.dataset.id;
      if (ui.selected.has(id)) ui.selected.delete(id);
      else ui.selected.add(id);
      el.classList.toggle('sel', ui.selected.has(id));
      el.classList.remove('new');
      const bar = $app.querySelector('.actions');
      if (bar && v) bar.innerHTML = gameActionsHTML(v);
      vibrate(10);
      break;
    }
    case 'drawStock': ui.selected.clear(); act({ type: 'draw', source: 'stock' }); break;
    case 'drawDiscard': ui.selected.clear(); act({ type: 'draw', source: 'discard' }); break;
    case 'buy': act({ type: 'buy' }, Number(el.dataset.p)); break;
    case 'group': {
      if (ui.selected.size < 3) break;
      ui.staged.push([...ui.selected]);
      ui.selected.clear();
      render();
      break;
    }
    case 'unstage': ui.staged.splice(Number(el.dataset.i), 1); render(); break;
    case 'clearStage': ui.staged = []; render(); break;
    case 'auto': {
      const hand = v.players[ui.viewer].hand;
      const r = ROUNDS[v.round];
      const groups = findContract(hand, r.trios, r.escaleras);
      if (!groups) toast('Todavía no tienes el contrato', 'error');
      else {
        ui.staged = groups.map((g) => g.map((c) => c.id));
        ui.selected.clear();
      }
      render();
      break;
    }
    case 'meldDown': {
      const res = act({ type: 'meldDown', groups: ui.staged });
      if (res && !res.error) { ui.staged = []; ui.selected.clear(); }
      break;
    }
    case 'discard': {
      if (ui.selected.size !== 1) break;
      const [id] = ui.selected;
      const res = act({ type: 'discard', cardId: id });
      if (res && !res.error) ui.selected.clear();
      break;
    }
    case 'meld': {
      if (!v || v.current !== ui.viewer || v.phase !== 'play' || !v.players[ui.viewer]?.down) break;
      if (!ui.selected.size) { toast('Selecciona primero las cartas que quieres añadir'); break; }
      const meldId = Number(el.dataset.id);
      const meld = v.melds.find((m) => m.id === meldId);
      const hand = v.players[ui.viewer].hand;
      const ids = [...ui.selected];
      const onlyJoker = ids.length === 1 && isJoker(hand.find((c) => c.id === ids[0]));
      if (meld?.type === 'escalera' && onlyJoker && meld.slots.length < 13) {
        ui.overlay = { type: 'jokerSide', meldId };
        render();
        break;
      }
      const res = act({ type: 'addToMeld', cardIds: ids, meldId });
      if (res && !res.error) ui.selected.clear();
      break;
    }
    case 'jokerSide': {
      const meldId = ui.overlay?.meldId;
      ui.overlay = null;
      const res = act({ type: 'addToMeld', cardIds: [...ui.selected], meldId, side: el.dataset.side });
      if (res && !res.error) ui.selected.clear();
      render();
      break;
    }
    default:
      break;
  }
}

$app.addEventListener('input', onField);
$app.addEventListener('change', onField);
function onField(ev) {
  const el = ev.target;
  const f = el.dataset?.f;
  if (!f) return;
  const target = ui.screen === 'hostLobby' ? ui.lobby : ui.setup;
  if (!target) return;
  switch (f) {
    case 'name': target.name = el.value; break;
    case 'opponents': target.opponents = Number(el.value); break;
    case 'maxBuys': target.maxBuys = Number(el.value); break;
    case 'speed': target.speed = Number(el.value); break;
    case 'seatName': target.seats[Number(el.dataset.i)].name = el.value; break;
    case 'seatKind': target.seats[Number(el.dataset.i)].kind = el.value; break;
    case 'hostName':
      if (ev.type === 'change') {
        target.seats[0].name = el.value.trim().slice(0, 16) || 'Anfitrión';
        saveName(target.seats[0].name);
        broadcastLobby(target);
        render();
      }
      break;
    default: break;
  }
  if (ev.type === 'change' && el.dataset.rerender) render();
}

// Botón "atrás" de Android (plugin App de Capacitor)
function onBack() {
  if (ui.overlay) { ui.overlay = null; render(); return; }
  if (ui.screen === 'game') { ui.overlay = { type: 'menu' }; render(); return; }
  if (ui.screen === 'hostLobby') { ui.lobby?.net?.destroy(); quitGame(); return; }
  if (ui.screen === 'clientLobby') { ui.clientLobby?.net?.destroy(); quitGame(); return; }
  if (ui.screen !== 'menu') { ui.screen = 'menu'; render(); return; }
  window.Capacitor?.Plugins?.App?.exitApp?.();
}
window.Capacitor?.Plugins?.App?.addListener?.('backButton', onBack);

let resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (ui.screen === 'game') render(); }, 150);
});

render();

// Exponer para depuración
window.continental = { ui, ranking, SUITS };

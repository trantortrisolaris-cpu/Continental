// Interfaz de usuario del Continental.
import {
  RULES_TEXT, ROUNDS, contractLabel, cardLabel, SUIT_SYMBOL, RANK_LABEL, SUITS, isJoker,
  findContract, buildMeld, MAX_PLAYERS, MIN_PLAYERS,
} from './rules.js';
import { createGame, ranking } from './engine.js';
import { HostSession, ClientSession, loadSavedGame, clearSavedGame } from './session.js';
import { HostNet, ClientNet, peerAvailable } from './net.js';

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

function cardHTML(c, { cls = '', rep = null, attrs = '' } = {}) {
  if (!c) return `<div class="card empty ${cls}" ${attrs}></div>`;
  if (isJoker(c)) {
    return `<div class="card joker ${cls}" ${attrs}><span class="cr">★</span><span class="cc">★</span>${
      rep ? `<span class="rep">${RANK_LABEL[rep]}</span>` : ''}</div>`;
  }
  const red = c.suit === 'H' || c.suit === 'D';
  return `<div class="card ${red ? 'red' : 'black'} ${cls}" ${attrs}><span class="cr">${RANK_LABEL[c.rank]}</span><span class="cs">${
    SUIT_SYMBOL[c.suit]}</span><span class="cc">${SUIT_SYMBOL[c.suit]}</span></div>`;
}

const backHTML = (cls = '') => `<div class="card back ${cls}"></div>`;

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
  return `
  <div class="screen menu">
    <div class="logo"><span class="s1">♠</span><span class="s2">♥</span> Continental <span class="s2">♦</span><span class="s1">♣</span></div>
    <p class="subtitle">El clásico juego de cartas de tríos y escaleras</p>
    <div class="menu-buttons">
      ${saved ? `<button class="btn primary" data-a="resume">Continuar partida<small>Ronda ${saved.round + 1} · ${saved.players.map((p) => esc(p.name)).join(', ')}</small></button>` : ''}
      <button class="btn ${saved ? '' : 'primary'}" data-a="goSetup" data-mode="bots">Contra la máquina</button>
      <button class="btn" data-a="goSetup" data-mode="local">Varios jugadores en este dispositivo</button>
      <button class="btn" data-a="goHost">Crear sala online</button>
      <button class="btn" data-a="goJoin">Unirse a una sala online</button>
      <button class="btn ghost" data-a="goRules">Reglas</button>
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
  return `
    <label class="field">Compras por ronda
      <select data-f="maxBuys">${[0, 1, 2, 3, 4, 5, 99].map((n) => `<option value="${n}" ${st.maxBuys === n ? 'selected' : ''}>${n === 99 ? 'Sin límite' : n}</option>`).join('')}</select>
    </label>
    <label class="field">Velocidad de la máquina
      <select data-f="speed">${[[1.6, 'Lenta'], [1, 'Normal'], [0.5, 'Rápida']].map(([v, l]) => `<option value="${v}" ${st.speed === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
    </label>`;
}

function renderSetup() {
  const st = ui.setup;
  let body = '';
  if (st.mode === 'bots') {
    body = `
      <label class="field">Tu nombre <input data-f="name" maxlength="16" value="${esc(st.name)}"></label>
      <label class="field">Rivales (máquina)
        <select data-f="opponents" data-rerender="1">${[1, 2, 3, 4, 5, 6, 7].map((n) => `<option value="${n}" ${st.opponents === n ? 'selected' : ''}>${n}</option>`).join('')}</select>
      </label>`;
  } else {
    body = `<div class="seat-list">${st.seats.map((s, i) => `
      <div class="seat-row">
        <input data-f="seatName" data-i="${i}" maxlength="16" value="${esc(s.name)}">
        <select data-f="seatKind" data-i="${i}">
          <option value="human" ${s.kind === 'human' ? 'selected' : ''}>Persona</option>
          <option value="bot" ${s.kind === 'bot' ? 'selected' : ''}>Máquina</option>
        </select>
        <button class="btn small ghost" data-a="removeSeat" data-i="${i}" ${st.seats.length <= MIN_PLAYERS ? 'disabled' : ''}>✕</button>
      </div>`).join('')}</div>
      <button class="btn small" data-a="addSeat" ${st.seats.length >= MAX_PLAYERS ? 'disabled' : ''}>+ Añadir jugador</button>
      <p class="hint">Las personas se pasan el dispositivo en su turno; las cartas se ocultan entre turnos.</p>`;
  }
  return `
  <div class="screen setup">
    <h2>${st.mode === 'bots' ? 'Contra la máquina' : 'Partida en este dispositivo'}</h2>
    ${body}
    ${optionsHTML(st)}
    <div class="row">
      <button class="btn ghost" data-a="toMenu">Volver</button>
      <button class="btn primary" data-a="startLocal">Empezar</button>
    </div>
  </div>`;
}

function renderJoin() {
  const cl = ui.clientLobby || {};
  return `
  <div class="screen setup">
    <h2>Unirse a una sala</h2>
    <label class="field">Tu nombre <input id="joinName" maxlength="16" value="${esc(savedName())}"></label>
    <label class="field">Código de la sala <input id="joinCode" maxlength="5" autocapitalize="characters" value="${esc(cl.code || '')}" class="code-input"></label>
    ${cl.error ? `<p class="error">${esc(cl.error)}</p>` : ''}
    ${peerAvailable() ? '' : '<p class="error">No se ha podido cargar el módulo de red.</p>'}
    <div class="row">
      <button class="btn ghost" data-a="toMenu">Volver</button>
      <button class="btn primary" data-a="join">Entrar</button>
    </div>
  </div>`;
}

function renderHostLobby() {
  const lb = ui.lobby;
  return `
  <div class="screen setup">
    <h2>Sala online</h2>
    ${lb.code ? `<div class="room-code">${esc(lb.code)}</div><p class="hint">Comparte este código con los demás jugadores.</p>` : `<p class="hint">${esc(lb.status || 'Creando sala…')}</p>`}
    ${lb.error ? `<p class="error">${esc(lb.error)}</p>` : ''}
    <label class="field">Tu nombre <input data-f="hostName" maxlength="16" value="${esc(lb.seats[0].name)}"></label>
    <div class="seat-list">${lb.seats.map((s, i) => `
      <div class="seat-row">
        <span class="seat-name">${s.kind === 'bot' ? '🤖 ' : s.kind === 'human' ? '⭐ ' : '📱 '}${esc(s.name)}</span>
        ${i > 0 ? `<button class="btn small ghost" data-a="lobbyRemove" data-i="${i}">✕</button>` : ''}
      </div>`).join('')}</div>
    <button class="btn small" data-a="lobbyAddBot" ${lb.seats.length >= MAX_PLAYERS ? 'disabled' : ''}>+ Añadir máquina</button>
    ${optionsHTML(lb)}
    <div class="row">
      <button class="btn ghost" data-a="leaveLobby">Cerrar sala</button>
      <button class="btn primary" data-a="startOnline" ${lb.seats.length < MIN_PLAYERS || !lb.code ? 'disabled' : ''}>Empezar</button>
    </div>
  </div>`;
}

function renderClientLobby() {
  const cl = ui.clientLobby;
  return `
  <div class="screen setup">
    <h2>Sala ${esc(cl.code)}</h2>
    <p class="hint">${esc(cl.status || 'Conectando…')}</p>
    ${cl.error ? `<p class="error">${esc(cl.error)}</p>` : ''}
    <div class="seat-list">${(cl.seats || []).map((s) => `
      <div class="seat-row"><span class="seat-name">${s.kind === 'bot' ? '🤖 ' : s.kind === 'human' ? '⭐ ' : '📱 '}${esc(s.name)}</span></div>`).join('')}</div>
    <div class="row"><button class="btn ghost" data-a="leaveClient">Salir</button></div>
  </div>`;
}

function renderRulesScreen() {
  return `<div class="screen rules"><h2>Reglas del Continental</h2>${RULES_TEXT}
    <div class="row"><button class="btn primary" data-a="toMenu">Volver</button></div></div>`;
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
    if (v.phase === 'draw') return 'Tu turno: roba del mazo o coge el descarte';
    if (!v.players[me].down) return `Forma ${contractLabel(v.round)} y bájate, o descarta una carta`;
    return 'Añade cartas a las combinaciones (toca una) o descarta';
  }
  let t = `Turno de ${esc(cur.name)}`;
  if (v.phase === 'play' && v.buyable) t += ' · el descarte se puede comprar';
  return t;
}

function playerChip(v, p, i) {
  const classes = ['chip'];
  if (i === v.current) classes.push('turn');
  if (i === ui.viewer) classes.push('me');
  if (!p.connected) classes.push('offline');
  const icon = p.kind === 'bot' ? '🤖' : p.kind === 'remote' ? (p.connected ? '📱' : '📵') : '🙂';
  return `<div class="${classes.join(' ')}">
    <div class="chip-name">${icon} ${esc(p.name)}${i === v.dealer ? ' <span class="dealer" title="Reparte">D</span>' : ''}</div>
    <div class="chip-info"><span class="mini-back"></span>${p.handCount} · ${p.score} pts${p.down ? ' · <b class="down">bajado</b>' : ''}${p.buys ? ` · 🛒${p.buys}` : ''}</div>
  </div>`;
}

function meldHTML(m, clickable) {
  const label = m.type === 'trio' ? 'Trío' : 'Escalera';
  return `<div class="meld ${clickable ? 'clickable' : ''}" data-a="meld" data-id="${m.id}" title="${label}">
    ${m.slots.map((s) => cardHTML(s.card, { cls: 'sm', rep: isJoker(s.card) ? s.rep : null })).join('')}
  </div>`;
}

function renderGame() {
  const v = currentView();
  if (!v) return '<div class="screen"><p>Cargando…</p></div>';
  syncHand(v);
  const me = ui.viewer;
  const myP = v.players[me];
  const hot = isHotseat();
  const playing = v.phase === 'draw' || v.phase === 'play';
  const myTurn = playing && v.current === me;
  const handVisible = !!myP && (!hot || (ui.revealed && (v.current === me || !playing)));
  const r = ROUNDS[v.round];

  // Jugadores
  const chips = v.players.map((p, i) => playerChip(v, p, i)).join('');

  // Combinaciones agrupadas por dueño
  const canAdd = myTurn && v.phase === 'play' && myP?.down && handVisible;
  const owners = [...new Set(v.melds.map((m) => m.owner))];
  const meldsHTML = owners.length
    ? owners.map((o) => `<div class="meld-group"><div class="meld-owner">${esc(v.players[o].name)}</div><div class="meld-list">${
      v.melds.filter((m) => m.owner === o).map((m) => meldHTML(m, canAdd)).join('')}</div></div>`).join('')
    : `<div class="empty-table">Contrato: <b>${contractLabel(v.round)}</b><br><small>Nadie se ha bajado todavía</small></div>`;

  // Compras
  let buyHTML = '';
  if (playing && v.buyable && v.discardTop) {
    const buyers = (ui.session.localHumans || []).filter((p) => canBuyView(v, p));
    if (buyers.length) {
      buyHTML = `<div class="buybar">${buyers.map((p) => `<button class="btn buy" data-a="buy" data-p="${p}">🛒 Comprar ${cardLabel(v.discardTop)}${hot ? ` (${esc(v.players[p].name)})` : ''}</button>`).join('')}</div>`;
    }
  }

  // Grupos preparados para bajarse
  let stagedHTML = '';
  const handById = new Map((myP?.hand || []).map((c) => [c.id, c]));
  if (ui.staged.length && handVisible) {
    stagedHTML = `<div class="staged">${ui.staged.map((g, i) => {
      const cards = g.map((id) => handById.get(id)).filter(Boolean);
      const m = buildMeld(cards);
      const label = m ? (m.type === 'trio' ? 'Trío ✓' : 'Escalera ✓') : 'No válido ✗';
      return `<div class="staged-group ${m ? 'ok' : 'bad'}" data-a="unstage" data-i="${i}">
        <div class="staged-label">${label}</div>
        <div class="meld">${(m ? m.slots.map((sl) => cardHTML(sl.card, { cls: 'sm', rep: isJoker(sl.card) ? sl.rep : null })) : cards.map((c) => cardHTML(c, { cls: 'sm' }))).join('')}</div>
      </div>`;
    }).join('')}</div>`;
  }

  // Botones
  const sel = ui.selected.size;
  let buttons = '';
  if (myTurn && handVisible) {
    if (v.phase === 'draw') {
      buttons += `<button class="btn" data-a="drawStock">Robar del mazo</button>`;
      buttons += `<button class="btn" data-a="drawDiscard" ${v.discardTop ? '' : 'disabled'}>Coger descarte</button>`;
    } else {
      if (!myP.down) {
        buttons += `<button class="btn small" data-a="group" ${sel >= 3 ? '' : 'disabled'}>Agrupar</button>`;
        buttons += `<button class="btn small" data-a="auto">Auto</button>`;
        if (ui.staged.length) buttons += `<button class="btn small ghost" data-a="clearStage">Deshacer</button>`;
        buttons += `<button class="btn small primary" data-a="meldDown" ${ui.staged.length === r.trios + r.escaleras ? '' : 'disabled'}>Bajarse</button>`;
      }
      buttons += `<button class="btn small danger" data-a="discard" ${sel === 1 ? '' : 'disabled'}>Descartar</button>`;
    }
  }
  const sortBtns = `<button class="btn tiny ${ui.sortMode === 'suit' ? 'on' : ''}" data-a="sort" data-mode="suit">♠♥</button><button class="btn tiny ${ui.sortMode === 'rank' ? 'on' : ''}" data-a="sort" data-mode="rank">A23</button>`;

  // Mano
  const stagedIds = new Set(ui.staged.flat());
  const order = ui.handOrders[me] || [];
  let handHTML = '';
  if (myP && handVisible) {
    handHTML = order.filter((id) => !stagedIds.has(id)).map((id) => {
      const c = handById.get(id);
      if (!c) return '';
      const cls = ['hc', ui.selected.has(id) ? 'sel' : '', ui.newIds.has(id) ? 'new' : ''].join(' ');
      return cardHTML(c, { cls, attrs: `data-a="sel" data-id="${id}"` });
    }).join('');
  } else if (myP) {
    handHTML = Array.from({ length: Math.min(myP.handCount, 14) }, () => backHTML('hc')).join('');
  }

  const lastLog = v.log.length ? v.log[v.log.length - 1].text : '';
  const discardCls = v.phase === 'play' && v.buyable ? 'buyable' : '';
  const canDraw = myTurn && v.phase === 'draw' && handVisible;

  return `
  <div class="game">
    <header class="topbar">
      <button class="btn tiny ghost" data-a="openMenu">☰</button>
      <div class="round-info">Ronda ${v.round + 1}/${ROUNDS.length} · <b>${contractLabel(v.round)}</b></div>
      ${handVisible ? sortBtns : ''}
      <button class="btn tiny ghost" data-a="openScores">🏆</button>
    </header>
    <div class="players">${chips}</div>
    <div class="table-center">
      <div class="piles">
        <div class="pile ${canDraw ? 'clickable' : ''}" data-a="${canDraw ? 'drawStock' : ''}">
          ${v.stockCount ? backHTML() : cardHTML(null)}<div class="pile-label">Mazo ${v.stockCount}</div>
        </div>
        <div class="pile ${discardCls} ${canDraw && v.discardTop ? 'clickable' : ''}" data-a="${canDraw ? 'drawDiscard' : ''}">
          ${cardHTML(v.discardTop)}<div class="pile-label">${v.phase === 'play' && v.buyable ? 'Se compra' : 'Descarte'}</div>
        </div>
        <div class="pile small-pile">
          ${v.penaltyCount ? backHTML('penalty') : cardHTML(null)}<div class="pile-label">Castigo ${v.penaltyCount}</div>
        </div>
      </div>
      <div class="status ${myTurn ? 'mine' : ''}">${statusText(v)}</div>
      <div class="ticker">${esc(lastLog)}</div>
    </div>
    <div class="melds">${meldsHTML}</div>
    ${buyHTML}
    ${stagedHTML}
    <div class="actions">${buttons}</div>
    <div class="hand ${handVisible ? '' : 'hidden-hand'}">${handHTML || '<span class="hint">Sin cartas</span>'}</div>
    ${renderGameOverlay(v)}
  </div>`;
}

function renderGameOverlay(v) {
  const hot = isHotseat();
  const playing = v.phase === 'draw' || v.phase === 'play';
  if (ui.disconnected) {
    return overlay('Conexión perdida', `<p>Se ha perdido la conexión con el anfitrión.</p>`,
      `<button class="btn" data-a="leaveClient">Salir</button><button class="btn primary" data-a="reconnect">Reconectar</button>`);
  }
  if (ui.overlay?.type === 'menu') {
    return overlay('Menú', `<div class="menu-buttons">
      <button class="btn" data-a="openScores">Puntuaciones</button>
      <button class="btn" data-a="openLog">Historial</button>
      <button class="btn" data-a="openRules">Reglas</button>
      <button class="btn danger" data-a="quit">Salir de la partida</button></div>`,
    `<button class="btn primary" data-a="closeOverlay">Seguir jugando</button>`);
  }
  if (ui.overlay?.type === 'scores') return overlay('Puntuaciones', scoresTable(v), `<button class="btn primary" data-a="closeOverlay">Cerrar</button>`);
  if (ui.overlay?.type === 'log') {
    return overlay('Historial', `<ul class="log">${[...v.log].reverse().map((e) => `<li class="${e.kind}">${esc(e.text)}</li>`).join('')}</ul>`,
      `<button class="btn primary" data-a="closeOverlay">Cerrar</button>`);
  }
  if (ui.overlay?.type === 'rules') return overlay('Reglas', RULES_TEXT, `<button class="btn primary" data-a="closeOverlay">Cerrar</button>`);
  if (ui.overlay?.type === 'confirmQuit') {
    const msg = ui.session?.isHost && ui.session.net ? 'Se cerrará la sala para todos los jugadores.'
      : ui.session?.persist ? 'Podrás continuar la partida desde el menú.' : '¿Seguro que quieres salir?';
    return overlay('Salir de la partida', `<p>${msg}</p>`,
      `<button class="btn" data-a="closeOverlay">Cancelar</button><button class="btn danger" data-a="confirmQuit">Salir</button>`);
  }
  if (ui.overlay?.type === 'jokerSide') {
    return overlay('¿Dónde pones el comodín?', '',
      `<button class="btn" data-a="jokerSide" data-side="start">Al principio</button><button class="btn primary" data-a="jokerSide" data-side="end">Al final</button>`);
  }
  if (v.phase === 'roundEnd' || v.phase === 'gameEnd') return roundEndOverlay(v);
  if (hot && playing && !ui.revealed && v.current === ui.viewer) {
    return `<div class="overlay pass"><div class="pass-box">
      <div class="pass-title">Turno de</div>
      <div class="pass-name">${esc(v.players[ui.viewer].name)}</div>
      <p>Pásale el dispositivo. Los demás, ¡no miréis!</p>
      <button class="btn primary big" data-a="reveal">Ver mis cartas</button>
    </div></div>`;
  }
  return '';
}

function overlay(title, body, footer) {
  return `<div class="overlay"><div class="overlay-box">
    <div class="overlay-title">${title}</div>
    <div class="overlay-body">${body}</div>
    <div class="overlay-footer">${footer}</div>
  </div></div>`;
}

function scoresTable(v) {
  const rounds = Math.max(...v.players.map((p) => p.roundScores.length), 0);
  const order = v.players.map((_, i) => i);
  return `<table class="scores"><tr><th></th>${order.map((i) => `<th>${esc(v.players[i].name)}</th>`).join('')}</tr>
    ${Array.from({ length: rounds }, (_, r) => `<tr><td>R${r + 1}</td>${order.map((i) => `<td>${v.players[i].roundScores[r] ?? ''}</td>`).join('')}</tr>`).join('')}
    <tr class="total"><td>Total</td>${order.map((i) => `<td>${v.players[i].score}</td>`).join('')}</tr></table>`;
}

function roundEndOverlay(v) {
  const final = v.phase === 'gameEnd';
  const order = v.players.map((_, i) => i).sort((a, b) => v.players[a].score - v.players[b].score);
  const winner = v.roundWinner;
  const rows = order.map((i, pos) => {
    const p = v.players[i];
    const last = p.roundScores[p.roundScores.length - 1] ?? 0;
    return `<div class="result-row ${i === winner ? 'winner' : ''}">
      <div class="result-head"><span>${final ? `${pos + 1}º ` : ''}${esc(p.name)}${i === winner ? ' 🏁' : ''}</span>
      <span>+${last} → <b>${p.score}</b></span></div>
      <div class="result-hand">${(p.hand || []).map((c) => cardHTML(c, { cls: 'xs' })).join('')}</div>
    </div>`;
  }).join('');
  const title = final
    ? `🏆 ¡${esc(v.players[order[0]].name)} gana la partida!`
    : winner >= 0 ? `${esc(v.players[winner].name)} cierra la ronda ${v.round + 1}` : `Fin de la ronda ${v.round + 1}`;
  const canNext = ui.session.isHost;
  const footer = final
    ? `<button class="btn" data-a="openScores">Puntuaciones</button><button class="btn primary" data-a="confirmQuit">Volver al menú</button>`
    : canNext ? `<button class="btn" data-a="openScores">Tabla</button><button class="btn primary" data-a="nextRound">Siguiente ronda: ${contractLabel(v.round + 1)}</button>`
      : `<p class="hint">Esperando a que el anfitrión empiece la siguiente ronda…</p>`;
  return overlay(title, `<div class="results">${rows}</div>`, footer);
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
      const id = el.dataset.id;
      if (ui.selected.has(id)) ui.selected.delete(id);
      else ui.selected.add(id);
      render();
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

render();

// Exponer para depuración
window.continental = { ui, ranking, SUITS };

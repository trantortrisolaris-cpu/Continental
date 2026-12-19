// Sesiones de juego: la del anfitrión (ejecuta el motor, las máquinas y la red)
// y la del cliente remoto (solo recibe vistas y envía acciones).
import { applyAction, viewFor, canBuy } from './engine.js';
import { botAction, botWantsBuy } from './ai.js';

const SAVE_KEY = 'continental.save';

export function loadSavedGame() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    return s && s.version === 1 && s.phase !== 'gameEnd' ? s : null;
  } catch {
    return null;
  }
}

export function clearSavedGame() {
  localStorage.removeItem(SAVE_KEY);
}

export class HostSession {
  constructor(state, { net = null, persist = false, onUpdate = () => {}, speed = 1 } = {}) {
    this.state = state;
    this.net = net;
    this.persist = persist;
    this.onUpdate = onUpdate;
    this.speed = speed;
    this.isHost = true;
    this.botTimer = null;
    this.buyKey = null;
    this.buyTimers = [];
    this.conns = new Map(); // asiento -> conexión
    this.closed = false;
  }

  get localHumans() {
    return this.state.players.map((p, i) => (p.kind === 'human' ? i : -1)).filter((i) => i >= 0);
  }

  view(viewer) {
    return viewFor(this.state, viewer);
  }

  act(action, p) {
    const res = applyAction(this.state, p, action);
    if (!res.error) this.changed();
    return res;
  }

  isAuto(p) {
    const pl = this.state.players[p];
    return pl.kind === 'bot' || (pl.kind === 'remote' && !pl.connected);
  }

  changed() {
    if (this.closed) return;
    const s = this.state;
    if (this.persist) {
      if (s.phase === 'gameEnd') clearSavedGame();
      else localStorage.setItem(SAVE_KEY, JSON.stringify(s));
    }
    this.broadcast();
    this.onUpdate();
    this.schedule();
  }

  broadcast() {
    if (!this.net) return;
    for (const [seat, conn] of this.conns) this.net.send(conn, { t: 'state', view: viewFor(this.state, seat) });
  }

  humanCouldBuy() {
    return this.state.players.some((_, i) => !this.isAuto(i) && canBuy(this.state, i));
  }

  schedule() {
    clearTimeout(this.botTimer);
    const s = this.state;
    if (this.closed) return;
    const k = this.speed;
    if ((s.phase === 'draw' || s.phase === 'play') && this.isAuto(s.current)) {
      let delay = s.phase === 'draw' ? 800 : 500;
      if (s.phase === 'play' && s.buyable) delay = this.humanCouldBuy() ? 2600 : 1600;
      this.botTimer = setTimeout(() => this.botStep(), delay * k);
    }
    if (s.buyable) {
      const top = s.discard[s.discard.length - 1];
      const key = `${s.round}-${s.current}-${s.discard.length}-${top?.id}`;
      if (key !== this.buyKey) {
        this.buyKey = key;
        this.buyTimers.forEach(clearTimeout);
        this.buyTimers = [];
        s.players.forEach((_, p) => {
          if (p === s.current || !this.isAuto(p) || !botWantsBuy(s, p)) return;
          const t = setTimeout(() => {
            if (this.buyKey === key && this.state.buyable && botWantsBuy(this.state, p)) this.act({ type: 'buy' }, p);
          }, (500 + Math.random() * 900) * k);
          this.buyTimers.push(t);
        });
      }
    } else {
      this.buyKey = null;
    }
  }

  botStep() {
    const s = this.state;
    const p = s.current;
    if (this.closed || !this.isAuto(p)) return;
    const a = botAction(s, p);
    if (!a) return;
    let res = applyAction(s, p, a);
    if (res.error) {
      console.warn('Acción de la máquina rechazada', a, res.error);
      if (s.phase === 'draw') res = applyAction(s, p, { type: 'draw', source: 'stock' });
      else if (s.phase === 'play') res = applyAction(s, p, { type: 'discard', cardId: s.players[p].hand[0].id });
    }
    this.changed();
  }

  // ----- red -----
  attachRemote(seat, conn) {
    this.conns.set(seat, conn);
    this.state.players[seat].connected = true;
  }

  remoteAction(conn, action) {
    for (const [seat, c] of this.conns) {
      if (c === conn) {
        const res = this.act(action, seat);
        if (res.error) this.net.send(conn, { t: 'error', msg: res.error });
        else if (res.warning) this.net.send(conn, { t: 'error', msg: res.warning });
        return;
      }
    }
  }

  remoteClosed(conn) {
    for (const [seat, c] of this.conns) {
      if (c === conn) {
        this.conns.delete(seat);
        this.state.players[seat].connected = false;
        this.changed();
        return;
      }
    }
  }

  close() {
    this.closed = true;
    clearTimeout(this.botTimer);
    this.buyTimers.forEach(clearTimeout);
    this.net?.destroy();
  }
}

export class ClientSession {
  constructor(net, { onUpdate = () => {} } = {}) {
    this.net = net;
    this.onUpdate = onUpdate;
    this.isHost = false;
    this.lastView = null;
    this.seat = -1;
  }

  get localHumans() {
    return this.seat >= 0 ? [this.seat] : [];
  }

  view() {
    return this.lastView;
  }

  act(action) {
    this.net.send({ t: 'action', action });
    return { ok: true, pending: true };
  }

  receive(view) {
    this.lastView = view;
    this.seat = view.me;
    this.onUpdate();
  }

  close() {
    this.net.destroy();
  }
}

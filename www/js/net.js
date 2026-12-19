// Red entre dispositivos con WebRTC (PeerJS). El anfitrión ejecuta el motor del juego;
// los demás dispositivos envían acciones y reciben su vista del estado.

const PREFIX = 'continental-v1-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function randomCode(len = 5) {
  let s = '';
  for (let i = 0; i < len; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return s;
}

export const peerAvailable = () => typeof window !== 'undefined' && typeof window.Peer === 'function';

export function clientId() {
  let id = localStorage.getItem('continental.clientId');
  if (!id) {
    id = randomCode(12);
    localStorage.setItem('continental.clientId', id);
  }
  return id;
}

function errorText(e) {
  switch (e?.type) {
    case 'peer-unavailable': return 'No existe ninguna sala con ese código.';
    case 'network':
    case 'server-error':
    case 'socket-error':
    case 'socket-closed': return 'No hay conexión con el servidor. Comprueba tu conexión a Internet.';
    case 'browser-incompatible': return 'Este dispositivo no soporta WebRTC.';
    default: return `Error de red (${e?.type || e?.message || e}).`;
  }
}

export class HostNet {
  constructor(handlers) {
    this.h = handlers; // { onReady(code), onError(msg), onHello(conn, msg), onAction(conn, action), onClose(conn) }
    this.peer = null;
    this.conns = new Set();
    this.code = null;
    this.tries = 0;
    this.lastSeen = new Map();
    // Si un invitado deja de dar señales (latido), se considera desconectado.
    this.watchdog = setInterval(() => {
      const now = Date.now();
      for (const c of [...this.conns]) {
        if (now - (this.lastSeen.get(c) || now) > 10000) {
          this.conns.delete(c);
          this.lastSeen.delete(c);
          try { c.close(); } catch { /* nada */ }
          this.h.onClose(c);
        }
      }
    }, 3000);
  }

  start() {
    this.code = randomCode();
    const peer = new window.Peer(PREFIX + this.code, { debug: 1 });
    this.peer = peer;
    peer.on('open', () => this.h.onReady(this.code));
    peer.on('error', (e) => {
      if (e.type === 'unavailable-id' && this.tries++ < 5) {
        peer.destroy();
        this.start();
        return;
      }
      if (e.type === 'peer-unavailable') return; // un cliente se fue
      this.h.onError(errorText(e));
    });
    peer.on('disconnected', () => {
      // Perdida la conexión con el servidor de señalización: reintentar (las conexiones abiertas siguen).
      if (!peer.destroyed) setTimeout(() => !peer.destroyed && peer.reconnect(), 1500);
    });
    peer.on('connection', (conn) => {
      conn.on('open', () => { this.conns.add(conn); this.lastSeen.set(conn, Date.now()); });
      conn.on('data', (msg) => {
        if (!msg || typeof msg !== 'object') return;
        this.lastSeen.set(conn, Date.now());
        if (!this.conns.has(conn) && msg.t !== 'hello') return; // conexión ya dada por perdida
        if (msg.t === 'hello') { this.conns.add(conn); this.h.onHello(conn, msg); }
        else if (msg.t === 'action') this.h.onAction(conn, msg.action);
      });
      conn.on('close', () => {
        if (!this.conns.delete(conn)) return; // ya gestionada
        this.lastSeen.delete(conn);
        this.h.onClose(conn);
      });
      conn.on('error', () => {});
    });
  }

  send(conn, msg) {
    if (conn && conn.open) {
      try { conn.send(msg); } catch (e) { console.warn(e); }
    }
  }

  destroy() {
    clearInterval(this.watchdog);
    for (const c of this.conns) {
      try { c.close(); } catch { /* nada */ }
    }
    this.peer?.destroy();
  }
}

export class ClientNet {
  constructor(handlers) {
    this.h = handlers; // { onMessage(msg), onError(msg), onClose() }
    this.peer = null;
    this.conn = null;
    this.closedByUs = false;
  }

  connect(code, name) {
    const peer = new window.Peer({ debug: 1 });
    this.peer = peer;
    peer.on('open', () => {
      const conn = peer.connect(PREFIX + code.toUpperCase().trim(), { reliable: true, serialization: 'json' });
      this.conn = conn;
      conn.on('open', () => {
        conn.send({ t: 'hello', name, clientId: clientId() });
        this.heartbeat = setInterval(() => this.send({ t: 'ping' }), 3000);
      });
      conn.on('data', (msg) => this.h.onMessage(msg));
      conn.on('close', () => { clearInterval(this.heartbeat); if (!this.closedByUs) this.h.onClose(); });
      conn.on('error', () => {});
    });
    peer.on('error', (e) => this.h.onError(errorText(e)));
  }

  send(msg) {
    if (this.conn && this.conn.open) this.conn.send(msg);
  }

  destroy() {
    this.closedByUs = true;
    clearInterval(this.heartbeat);
    try { this.conn?.close(); } catch { /* nada */ }
    this.peer?.destroy();
  }
}

// Motor del juego: estado serializable (JSON) y acciones validadas.
import {
  ROUNDS, buildDeck, shuffle, decksFor, buildMeld, tryAddToMeld, cardLabel,
  handPoints, isJoker, contractLabel,
} from './rules.js';

const MAX_LOG = 40;

export function createGame(seats, opts = {}) {
  const s = {
    version: 1,
    players: seats.map((p) => ({
      name: p.name,
      kind: p.kind, // 'human' | 'bot' | 'remote'
      hand: [],
      down: false,
      score: 0,
      roundScores: [],
      buys: 0,
      connected: true,
    })),
    numDecks: opts.numDecks || decksFor(seats.length),
    maxBuys: opts.maxBuys ?? 3,
    round: 0,
    dealer: Math.floor(Math.random() * seats.length),
    current: 0,
    phase: 'draw',
    stock: [],
    penalty: [],
    discard: [],
    melds: [],
    buyable: false,
    nextMeldId: 1,
    log: [],
    logSeq: 0,
    roundWinner: null,
  };
  startRound(s);
  return s;
}

function log(s, text, kind = 'info') {
  s.logSeq++;
  s.log.push({ seq: s.logSeq, text, kind });
  if (s.log.length > MAX_LOG) s.log.shift();
}

export function startRound(s) {
  const n = s.players.length;
  const deck = shuffle(buildDeck(s.numDecks));
  const dealt = ROUNDS[s.round].cards;
  for (const p of s.players) {
    p.hand = deck.splice(0, dealt);
    p.down = false;
    p.buys = 0;
  }
  // El resto se divide en dos montones: el de turno (mazo) y el de castigo.
  const penaltySize = Math.floor(deck.length / 3);
  s.penalty = deck.splice(0, penaltySize);
  s.stock = deck;
  s.discard = [s.stock.pop()];
  s.melds = [];
  s.buyable = false;
  s.takenFromDiscard = null;
  s.roundWinner = null;
  s.current = (s.dealer + 1) % n;
  s.phase = 'draw';
  log(s, `Ronda ${s.round + 1}: ${contractLabel(s.round)} (${dealt} cartas). Reparte ${s.players[s.dealer].name}.`, 'round');
}

const findCard = (hand, id) => hand.findIndex((c) => c.id === id);

function refillStock(s) {
  if (s.stock.length > 0) return true;
  if (s.discard.length > 1) {
    const top = s.discard.pop();
    s.stock = shuffle(s.discard);
    s.discard = [top];
    s.buyable = false;
    log(s, 'Se baraja el descarte para formar un nuevo mazo.');
    return true;
  }
  if (s.penalty.length > 0) {
    s.stock = s.penalty;
    s.penalty = [];
    return true;
  }
  return false;
}

function drawPenalty(s) {
  if (s.penalty.length > 0) return s.penalty.pop();
  if (refillStock(s)) return s.stock.pop();
  return null;
}

export function canBuy(s, p) {
  const pl = s.players[p];
  return (
    s.phase === 'play' && s.buyable && p !== s.current && !pl.down &&
    s.discard.length > 0 && pl.buys < s.maxBuys
  );
}

// Aplica una acción del jugador p. Devuelve { ok: true } o { error: 'mensaje' }.
export function applyAction(s, p, a) {
  if (!a || typeof a.type !== 'string') return { error: 'Acción no válida' };
  if (!Number.isInteger(p) || p < 0 || p >= s.players.length) return { error: 'Jugador no válido' };
  const pl = s.players[p];
  const isTurn = p === s.current;

  switch (a.type) {
    case 'draw': {
      if (!isTurn || s.phase !== 'draw') return { error: 'No es momento de robar' };
      if (a.source === 'discard') {
        if (s.discard.length === 0) return { error: 'El descarte está vacío' };
        const c = s.discard.pop();
        pl.hand.push(c);
        s.buyable = false;
        s.phase = 'play';
        s.takenFromDiscard = c.id;
        log(s, `${pl.name} coge ${cardLabel(c)} del descarte.`);
        return { ok: true, drawn: c.id };
      }
      if (!refillStock(s)) {
        endRound(s, -1);
        return { ok: true };
      }
      const c = s.stock.pop();
      pl.hand.push(c);
      s.phase = 'play';
      s.takenFromDiscard = null;
      s.buyable = s.discard.length > 0;
      log(s, `${pl.name} roba del mazo.`);
      return { ok: true, drawn: c.id };
    }

    case 'buy': {
      if (!canBuy(s, p)) return { error: 'No puedes comprar ahora' };
      const c = s.discard.pop();
      pl.hand.push(c);
      const pen = drawPenalty(s);
      if (pen) pl.hand.push(pen);
      pl.buys++;
      s.buyable = false;
      log(s, `${pl.name} compra ${cardLabel(c)} (+1 carta de castigo).`, 'buy');
      return { ok: true, drawn: c.id };
    }

    case 'meldDown': {
      if (!isTurn || s.phase !== 'play') return { error: 'No es tu turno' };
      if (pl.down) return { error: 'Ya te has bajado' };
      const groups = a.groups;
      if (!Array.isArray(groups) || groups.length === 0) return { error: 'No hay combinaciones' };
      const seen = new Set();
      const built = [];
      const r = ROUNDS[s.round];
      let wantT = r.trios;
      let wantE = r.escaleras;
      for (const ids of groups) {
        if (!Array.isArray(ids)) return { error: 'Combinación no válida' };
        const cards = [];
        for (const id of ids) {
          if (seen.has(id)) return { error: 'Carta repetida' };
          seen.add(id);
          const i = findCard(pl.hand, id);
          if (i < 0) return { error: 'No tienes esa carta' };
          cards.push(pl.hand[i]);
        }
        const m = buildMeld(cards, wantT > 0 ? 'trio' : 'escalera');
        if (!m) return { error: 'Hay un grupo que no es un trío ni una escalera válida' };
        if (m.type === 'trio') wantT--;
        else wantE--;
        built.push(m);
      }
      if (wantT !== 0 || wantE !== 0) {
        return { error: `El contrato de esta ronda es ${contractLabel(s.round)}` };
      }
      pl.hand = pl.hand.filter((c) => !seen.has(c.id));
      for (const m of built) {
        m.id = s.nextMeldId++;
        m.owner = p;
        s.melds.push(m);
      }
      pl.down = true;
      log(s, `${pl.name} se baja.`, 'down');
      checkClose(s, p);
      return { ok: true };
    }

    case 'addToMeld': {
      if (!isTurn || s.phase !== 'play') return { error: 'No es tu turno' };
      if (!pl.down) return { error: 'Tienes que bajarte antes de añadir cartas' };
      const mi = s.melds.findIndex((m) => m.id === a.meldId);
      if (mi < 0) return { error: 'Combinación no encontrada' };
      let pending = [...(a.cardIds || [])];
      if (pending.some((id) => findCard(pl.hand, id) < 0)) return { error: 'No tienes esa carta' };
      let placed = 0;
      let lastError = null;
      let progress = true;
      while (pending.length && progress) {
        progress = false;
        for (const id of [...pending]) {
          const ci = findCard(pl.hand, id);
          const res = tryAddToMeld(s.melds[mi], pl.hand[ci], a.side);
          if (res.error) {
            lastError = res.error;
            continue;
          }
          const card = pl.hand[ci];
          pl.hand.splice(ci, 1);
          s.melds[mi] = res.meld;
          pending = pending.filter((x) => x !== id);
          placed++;
          progress = true;
          if (res.joker) {
            pl.hand.push(res.joker);
            log(s, `${pl.name} cambia ${cardLabel(card)} por un comodín.`, 'swap');
          }
        }
      }
      if (placed === 0) return { error: lastError || 'No se puede añadir' };
      const owner = s.players[s.melds[mi].owner].name;
      log(s, `${pl.name} añade ${placed} carta${placed > 1 ? 's' : ''} a la combinación de ${owner}.`);
      checkClose(s, p);
      return pending.length ? { ok: true, warning: `Algunas cartas no encajaban: ${lastError}` } : { ok: true };
    }

    case 'discard': {
      if (!isTurn || s.phase !== 'play') return { error: 'No es momento de descartar' };
      const i = findCard(pl.hand, a.cardId);
      if (i < 0) return { error: 'No tienes esa carta' };
      if (a.cardId === s.takenFromDiscard && pl.hand.length > 1) {
        return { error: 'No puedes descartar la carta que acabas de coger del descarte' };
      }
      const [c] = pl.hand.splice(i, 1);
      s.discard.push(c);
      s.buyable = false;
      s.takenFromDiscard = null;
      log(s, `${pl.name} descarta ${cardLabel(c)}.`);
      if (pl.hand.length === 0) {
        endRound(s, p);
      } else {
        s.current = (s.current + 1) % s.players.length;
        s.phase = 'draw';
      }
      return { ok: true };
    }

    case 'nextRound': {
      if (s.phase !== 'roundEnd') return { error: 'La ronda no ha terminado' };
      s.round++;
      s.dealer = (s.dealer + 1) % s.players.length;
      startRound(s);
      return { ok: true };
    }

    default:
      return { error: 'Acción desconocida' };
  }
}

function checkClose(s, p) {
  if (s.players[p].hand.length === 0 && (s.phase === 'play' || s.phase === 'draw')) endRound(s, p);
}

function endRound(s, winner) {
  s.roundWinner = winner;
  s.buyable = false;
  for (const p of s.players) {
    const pts = handPoints(p.hand);
    p.score += pts;
    p.roundScores.push(pts);
  }
  if (winner >= 0) log(s, `${s.players[winner].name} cierra la ronda ${s.round + 1}.`, 'close');
  else log(s, 'Se acabaron las cartas: la ronda termina sin ganador.', 'close');
  s.phase = s.round >= ROUNDS.length - 1 ? 'gameEnd' : 'roundEnd';
  if (s.phase === 'gameEnd') {
    const w = ranking(s)[0];
    log(s, `¡${s.players[w].name} gana la partida con ${s.players[w].score} puntos!`, 'close');
  }
}

export function ranking(s) {
  return s.players.map((_, i) => i).sort((a, b) => s.players[a].score - s.players[b].score);
}

// Vista del estado para un jugador: oculta las manos ajenas y el contenido de los montones.
export function viewFor(s, me) {
  const showAll = s.phase === 'roundEnd' || s.phase === 'gameEnd';
  return {
    me,
    round: s.round,
    dealer: s.dealer,
    current: s.current,
    phase: s.phase,
    numDecks: s.numDecks,
    maxBuys: s.maxBuys,
    stockCount: s.stock.length,
    penaltyCount: s.penalty.length,
    discardTop: s.discard.length ? s.discard[s.discard.length - 1] : null,
    discardCount: s.discard.length,
    buyable: s.buyable,
    takenFromDiscard: s.current === me ? s.takenFromDiscard ?? null : null,
    melds: s.melds,
    log: s.log,
    logSeq: s.logSeq,
    roundWinner: s.roundWinner,
    players: s.players.map((p, i) => ({
      name: p.name,
      kind: p.kind,
      down: p.down,
      score: p.score,
      roundScores: p.roundScores,
      buys: p.buys,
      connected: p.connected,
      handCount: p.hand.length,
      handPoints: showAll ? handPoints(p.hand) : undefined,
      hand: i === me || showAll ? p.hand : undefined,
    })),
  };
}

export { isJoker };

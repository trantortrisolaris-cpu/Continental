// Jugador automático ("la máquina").
// Evalúa la mano según lo cerca que está del contrato de la ronda: cuántas cartas faltan
// para completar los tríos y escaleras exigidos (descontando comodines).
import { ROUNDS, SUITS, findContract, tryAddToMeld, isJoker, cardPoints, rankAt } from './rules.js';
import { canBuy } from './engine.js';

const SI = Object.fromEntries(SUITS.map((s, i) => [s, i]));

function toCounts(hand) {
  const c = [0, 1, 2, 3].map(() => new Array(14).fill(0));
  let jokers = 0;
  for (const x of hand) {
    if (isJoker(x)) jokers++;
    else c[SI[x.suit]][x.rank]++;
  }
  return { c, jokers };
}

function evalCounts(src, jokers, trios, escaleras, escFirst) {
  const c = src.map((a) => a.slice());
  let missing = 0;
  let conc = 0;
  const doEsc = () => {
    for (let k = 0; k < escaleras; k++) {
      let best = -1;
      let bs = 0;
      let bst = 1;
      for (let s = 0; s < 4; s++) {
        for (let st = 1; st <= 13; st++) {
          let h = 0;
          for (let j = 0; j < 4; j++) if (c[s][rankAt(st, j)] > 0) h++;
          if (h > best) { best = h; bs = s; bst = st; }
        }
      }
      for (let j = 0; j < 4; j++) {
        const r = rankAt(bst, j);
        if (c[bs][r] > 0) c[bs][r]--;
      }
      // Una escalera necesita al menos 2 cartas naturales: los comodines no cubren eso.
      missing += 4 - best + (best < 2 ? 2 : 0);
      conc += best * best;
    }
  };
  const doTrio = () => {
    for (let k = 0; k < trios; k++) {
      let best = -1;
      let br = 1;
      for (let r = 1; r <= 13; r++) {
        const tot = c[0][r] + c[1][r] + c[2][r] + c[3][r];
        if (tot > best) { best = tot; br = r; }
      }
      let take = Math.min(best, 3);
      for (let s = 0; s < 4 && take > 0; s++) {
        while (c[s][br] > 0 && take > 0) { c[s][br]--; take--; }
      }
      const m = Math.min(best, 3);
      missing += 3 - m + (m < 1 ? 2 : 0);
      conc += m * m;
    }
  };
  if (escFirst) { doEsc(); doTrio(); } else { doTrio(); doEsc(); }
  return -Math.max(0, missing - jokers) * 10 + conc * 0.3;
}

// Puntuación de una mano respecto al contrato (mayor = mejor).
export function handScore(hand, round) {
  const r = ROUNDS[round];
  const { c, jokers } = toCounts(hand);
  const a = evalCounts(c, jokers, r.trios, r.escaleras, true);
  if (r.trios === 0 || r.escaleras === 0) return a;
  return Math.max(a, evalCounts(c, jokers, r.trios, r.escaleras, false));
}

// Mejor carta para descartar y puntuación de la mano resultante.
function bestDiscard(hand, round, forbidden) {
  let best = null;
  let bestScore = -Infinity;
  for (const c of hand) {
    if (isJoker(c) || c.id === forbidden) continue;
    const rest = hand.filter((x) => x !== c);
    // Desempate: a igualdad, soltar la carta que más puntos vale.
    const sc = handScore(rest, round) + cardPoints(c) / 1000;
    if (sc > bestScore) { bestScore = sc; best = c; }
  }
  if (!best) {
    best = hand.find((c) => c.id !== forbidden) || hand[0];
    bestScore = handScore(hand.filter((x) => x !== best), round);
  }
  return { card: best, score: bestScore };
}

function canPlaceSomewhere(card, melds) {
  return melds.some((m) => !tryAddToMeld(m, card).error);
}

function chooseDiscard(s, p) {
  const pl = s.players[p];
  const hand = pl.hand;
  if (pl.down) {
    // Ya bajado: soltar la carta que más puntos vale (evitando comodines si se puede).
    const allowed = hand.filter((c) => c.id !== s.takenFromDiscard);
    const pool = (allowed.length ? allowed : hand).filter((c) => !isJoker(c));
    const list = pool.length ? pool : allowed.length ? allowed : hand;
    return list.reduce((a, b) => (cardPoints(b) > cardPoints(a) ? b : a));
  }
  return bestDiscard(hand, s.round, hand.length > 1 ? s.takenFromDiscard : null).card;
}

// Mejora de la mano si se queda con la carta (y luego descarta la peor).
function gainWith(s, p, card) {
  const pl = s.players[p];
  const now = handScore(pl.hand, s.round);
  const after = bestDiscard([...pl.hand, card], s.round, card.id).score;
  return after - now;
}

// Siguiente acción de la máquina cuando es su turno (o null).
export function botAction(s, p) {
  const pl = s.players[p];
  if (s.current !== p) return null;
  if (s.phase === 'draw') {
    const top = s.discard[s.discard.length - 1];
    let take = false;
    if (top) {
      if (isJoker(top)) take = true;
      else if (pl.down) take = canPlaceSomewhere(top, s.melds);
      else take = gainWith(s, p, top) > 2;
    }
    return { type: 'draw', source: take ? 'discard' : 'stock' };
  }
  if (s.phase !== 'play') return null;
  const r = ROUNDS[s.round];
  if (!pl.down) {
    const groups = findContract(pl.hand, r.trios, r.escaleras);
    if (groups) return { type: 'meldDown', groups: groups.map((g) => g.map((c) => c.id)) };
  } else {
    // Primero cartas naturales (incluye sustituir comodines), luego comodines.
    const ordered = [...pl.hand].sort((a, b) => (isJoker(a) ? 1 : 0) - (isJoker(b) ? 1 : 0));
    for (const c of ordered) {
      for (const m of s.melds) {
        if (!tryAddToMeld(m, c).error) return { type: 'addToMeld', cardIds: [c.id], meldId: m.id };
      }
    }
  }
  const d = chooseDiscard(s, p);
  return d ? { type: 'discard', cardId: d.id } : null;
}

// ¿Quiere la máquina comprar el descarte ahora?
export function botWantsBuy(s, p) {
  if (!canBuy(s, p)) return false;
  const pl = s.players[p];
  const top = s.discard[s.discard.length - 1];
  if (pl.hand.length > ROUNDS[s.round].cards + 4 || pl.buys >= 2) return false;
  if (isJoker(top)) return true;
  // Comprar cuesta una carta de castigo: solo si acerca claramente al contrato.
  return handScore([...pl.hand, top], s.round) - handScore(pl.hand, s.round) >= 10;
}

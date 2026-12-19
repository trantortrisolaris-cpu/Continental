// Reglas del Continental: cartas, valores, contratos y validación de combinaciones.

export const SUITS = ['S', 'H', 'D', 'C'];
export const SUIT_SYMBOL = { S: '♠', H: '♥', D: '♦', C: '♣' };
export const SUIT_NAME = { S: 'picas', H: 'corazones', D: 'diamantes', C: 'tréboles' };
export const RANK_LABEL = ['★', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

// Los 7 juegos de la partida (cartas repartidas y contrato a cumplir).
export const ROUNDS = [
  { cards: 6, trios: 2, escaleras: 0 },
  { cards: 7, trios: 1, escaleras: 1 },
  { cards: 8, trios: 0, escaleras: 2 },
  { cards: 9, trios: 3, escaleras: 0 },
  { cards: 10, trios: 2, escaleras: 1 },
  { cards: 11, trios: 1, escaleras: 2 },
  { cards: 12, trios: 0, escaleras: 3 },
];

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;
export const MAX_TRIO_JOKERS = 2;
export const MIN_ESCALERA_NATURALS = 2;

export function contractLabel(round) {
  const r = ROUNDS[round];
  const parts = [];
  if (r.trios) parts.push(r.trios === 1 ? '1 trío' : `${r.trios} tríos`);
  if (r.escaleras) parts.push(r.escaleras === 1 ? '1 escalera' : `${r.escaleras} escaleras`);
  return parts.join(' y ');
}

export const isJoker = (c) => c.rank === 0;

export function cardPoints(c) {
  if (c.rank === 0) return 50;
  if (c.rank === 1) return 20;
  if (c.rank >= 8) return 10;
  return 5;
}

export function cardLabel(c) {
  if (isJoker(c)) return 'Comodín';
  return RANK_LABEL[c.rank] + SUIT_SYMBOL[c.suit];
}

export const handPoints = (hand) => hand.reduce((t, c) => t + cardPoints(c), 0);

export function decksFor(numPlayers) {
  if (numPlayers <= 4) return 2;
  if (numPlayers <= 6) return 3;
  return 4;
}

export function buildDeck(numDecks) {
  const cards = [];
  for (let d = 0; d < numDecks; d++) {
    for (const suit of SUITS) {
      for (let rank = 1; rank <= 13; rank++) cards.push({ id: `${d}${suit}${rank}`, rank, suit });
    }
    cards.push({ id: `${d}J1`, rank: 0, suit: null });
    cards.push({ id: `${d}J2`, rank: 0, suit: null });
  }
  return cards;
}

export function shuffle(arr, rng = Math.random) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Las escaleras son cíclicas: el as puede ir entre el rey y el dos (Q-K-A-2 es válida).
export const nextRank = (r) => (r === 13 ? 1 : r + 1);
export const prevRank = (r) => (r === 1 ? 13 : r - 1);
export const rankAt = (start, offset) => ((start - 1 + offset) % 13) + 1;
const offsetFrom = (start, r) => (r - start + 13) % 13;

// ---------- Construcción y validación de combinaciones ----------
// Una combinación expuesta: { id, owner, type: 'trio'|'escalera', rank?, suit?, slots: [{ card, rep }] }
// rep = valor que representa la carta (para comodines en escaleras).

export function buildTrio(cards) {
  if (cards.length < 3) return null;
  const nat = cards.filter((c) => !isJoker(c));
  const jokers = cards.filter(isJoker);
  if (nat.length < 1 || jokers.length > MAX_TRIO_JOKERS) return null;
  const rank = nat[0].rank;
  if (!nat.every((c) => c.rank === rank)) return null;
  return { type: 'trio', rank, slots: [...nat, ...jokers].map((card) => ({ card, rep: rank })) };
}

export function buildEscalera(cards) {
  const n = cards.length;
  if (n < 4 || n > 13) return null;
  const nat = cards.filter((c) => !isJoker(c));
  const jokers = cards.filter(isJoker);
  if (nat.length < MIN_ESCALERA_NATURALS) return null;
  const suit = nat[0].suit;
  if (!nat.every((c) => c.suit === suit)) return null;
  const ranks = new Set(nat.map((c) => c.rank));
  if (ranks.size !== nat.length) return null; // sin cartas repetidas
  // Buscar un inicio (que sea una carta natural) tal que todas quepan en la ventana de n cartas.
  // Se prefiere el inicio que deja los comodines al final y, a igualdad, el as como carta baja.
  let best = null;
  for (const c of nat) {
    const start = c.rank;
    if (nat.every((x) => offsetFrom(start, x.rank) < n)) {
      const span = Math.max(...nat.map((x) => offsetFrom(start, x.rank)));
      const score = span * 20 + (start === 1 ? 0 : start);
      if (!best || score < best.score) best = { start, score };
    }
  }
  if (!best) return null;
  const byRank = new Map(nat.map((c) => [c.rank, c]));
  const jk = [...jokers];
  const slots = [];
  for (let i = 0; i < n; i++) {
    const rep = rankAt(best.start, i);
    slots.push({ card: byRank.get(rep) || jk.pop(), rep });
  }
  return { type: 'escalera', suit, slots };
}

export function buildMeld(cards, preferred) {
  const order = preferred === 'escalera' ? [buildEscalera, buildTrio] : [buildTrio, buildEscalera];
  for (const f of order) {
    const m = f(cards);
    if (m) return m;
  }
  return null;
}

export const meldCards = (m) => m.slots.map((s) => s.card);

// Intenta añadir una carta a una combinación. No modifica la original.
// Devuelve { meld, joker } (joker = comodín liberado al sustituirlo) o { error }.
export function tryAddToMeld(meld, card, side) {
  const m = { ...meld, slots: meld.slots.map((s) => ({ ...s })) };
  if (m.type === 'trio') {
    if (isJoker(card)) {
      if (m.slots.filter((s) => isJoker(s.card)).length >= MAX_TRIO_JOKERS) {
        return { error: 'El trío ya tiene dos comodines' };
      }
      m.slots.push({ card, rep: m.rank });
      return { meld: m };
    }
    if (card.rank !== m.rank) return { error: 'La carta no es del mismo valor que el trío' };
    const firstJoker = m.slots.findIndex((s) => isJoker(s.card));
    const slot = { card, rep: m.rank };
    if (firstJoker < 0) m.slots.push(slot);
    else m.slots.splice(firstJoker, 0, slot);
    return { meld: m };
  }
  // Escalera
  const n = m.slots.length;
  const first = m.slots[0].rep;
  const last = m.slots[n - 1].rep;
  if (isJoker(card)) {
    if (n >= 13) return { error: 'La escalera ya está completa' };
    if (side === 'start') m.slots.unshift({ card, rep: prevRank(first) });
    else m.slots.push({ card, rep: nextRank(last) });
    return { meld: m };
  }
  if (card.suit !== m.suit) return { error: 'La carta no es del palo de la escalera' };
  const jokerSlot = m.slots.findIndex((s) => isJoker(s.card) && s.rep === card.rank);
  if (jokerSlot >= 0) {
    const joker = m.slots[jokerSlot].card;
    m.slots[jokerSlot] = { card, rep: card.rank };
    return { meld: m, joker };
  }
  if (n >= 13) return { error: 'La escalera ya está completa' };
  if (card.rank === nextRank(last)) {
    m.slots.push({ card, rep: card.rank });
    return { meld: m };
  }
  if (card.rank === prevRank(first)) {
    m.slots.unshift({ card, rep: card.rank });
    return { meld: m };
  }
  return { error: 'La carta no continúa la escalera' };
}

// ---------- Búsqueda del contrato en una mano (para la máquina y la ayuda "Auto") ----------
// Devuelve una lista de grupos (listas de cartas) que cumplen el contrato, o null.
export function findContract(hand, trios, escaleras) {
  const jokers = hand.filter(isJoker);
  const nats = hand.filter((c) => !isJoker(c));
  const used = new Set();
  const groups = [];

  // Candidatas a escalera de 4: ventana (palo, inicio) con al menos 2 naturales.
  const escCands = [];
  if (escaleras > 0) {
    for (const suit of SUITS) {
      const present = new Set(nats.filter((c) => c.suit === suit).map((c) => c.rank));
      for (let s = 1; s <= 13; s++) {
        let have = 0;
        for (let i = 0; i < 4; i++) if (present.has(rankAt(s, i))) have++;
        if (have >= MIN_ESCALERA_NATURALS) escCands.push({ suit, s, need: 4 - have });
      }
    }
    escCands.sort((a, b) => a.need - b.need);
  }
  const freeNat = (pred) => nats.find((c) => !used.has(c.id) && pred(c));

  function pickTrios(k, from, jLeft, rankList) {
    if (k === 0) return true;
    for (let i = from; i < rankList.length; i++) {
      const r = rankList[i];
      const avail = nats.filter((c) => c.rank === r && !used.has(c.id));
      if (avail.length === 0) continue;
      const take = avail.slice(0, 3);
      const needJ = 3 - take.length;
      if (needJ > MAX_TRIO_JOKERS || needJ > jLeft) continue;
      const js = jokers.filter((j) => !used.has(j.id)).slice(0, needJ);
      const group = [...take, ...js];
      group.forEach((c) => used.add(c.id));
      groups.push(group);
      if (pickTrios(k - 1, i, jLeft - needJ, rankList)) return true;
      groups.pop();
      group.forEach((c) => used.delete(c.id));
    }
    return false;
  }

  function startTrios(jLeft) {
    if (trios === 0) return true;
    const counts = new Map();
    for (const c of nats) if (!used.has(c.id)) counts.set(c.rank, (counts.get(c.rank) || 0) + 1);
    const rankList = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a));
    return pickTrios(trios, 0, jLeft, rankList);
  }

  function pickEsc(k, from, jLeft) {
    if (k === 0) return startTrios(jLeft);
    for (let i = from; i < escCands.length; i++) {
      const { suit, s } = escCands[i];
      const group = [];
      let needJ = 0;
      for (let j = 0; j < 4; j++) {
        const r = rankAt(s, j);
        const c = freeNat((x) => x.suit === suit && x.rank === r);
        if (c) {
          group.push(c);
          used.add(c.id);
        } else needJ++;
      }
      if (group.length >= MIN_ESCALERA_NATURALS && needJ <= jLeft) {
        const js = jokers.filter((j) => !used.has(j.id)).slice(0, needJ);
        js.forEach((c) => used.add(c.id));
        groups.push([...group, ...js]);
        if (pickEsc(k - 1, i, jLeft - needJ)) return true;
        groups.pop();
        js.forEach((c) => used.delete(c.id));
      }
      group.forEach((c) => used.delete(c.id));
    }
    return false;
  }

  return pickEsc(escaleras, 0, jokers.length) ? groups : null;
}

export const RULES_TEXT = `
<h3>Objetivo</h3>
<p>Terminar la partida con el <b>menor número de puntos</b>. Se juegan 7 rondas; en cada una
hay que conseguir un <b>contrato</b> y quedarse sin cartas antes que los demás.</p>
<h3>Rondas</h3>
<table class="rules-table">
<tr><th>Ronda</th><th>Cartas</th><th>Contrato</th></tr>
${ROUNDS.map((r, i) => `<tr><td>${i + 1}</td><td>${r.cards}</td><td>${contractLabel(i)}</td></tr>`).join('')}
</table>
<h3>Combinaciones</h3>
<ul>
<li><b>Trío</b>: 3 o más cartas del mismo valor, de cualquier palo. Máximo 2 comodines y al menos una carta natural.</li>
<li><b>Escalera</b>: 4 o más cartas seguidas del mismo palo, sin repetir. El as puede ir delante del 2, detrás del rey
o entre ambos (Q-K-A-2 vale). Al menos 2 cartas naturales.</li>
</ul>
<h3>Turno</h3>
<ol>
<li>Roba la carta de arriba del <b>mazo</b> o la del <b>descarte</b>.</li>
<li>Si tienes el contrato, puedes <b>bajarte</b> (exponer exactamente las combinaciones del contrato).</li>
<li>Una vez bajado, puedes <b>añadir cartas</b> a cualquier combinación de la mesa y <b>sustituir comodines</b>
de escaleras por la carta natural que representan (el comodín pasa a tu mano).</li>
<li>Termina <b>descartando</b> una carta (no puede ser la que acabas de coger del descarte).</li>
</ol>
<h3>Comprar</h3>
<p>Si el jugador de turno roba del mazo, cualquier otro jugador que no se haya bajado puede <b>comprar</b>
la carta del descarte hasta que él descarte. Quien compra se lleva además una <b>carta de castigo</b>.</p>
<h3>Cierre y puntos</h3>
<p>La ronda termina cuando un jugador se queda sin cartas. Los demás suman lo que tienen en la mano:
Comodín 50 · As 20 · K, Q, J, 10, 9, 8: 10 · del 7 al 2: 5.</p>
`;

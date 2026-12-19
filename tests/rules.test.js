import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTrio, buildEscalera, buildMeld, tryAddToMeld, findContract, cardPoints, buildDeck,
} from '../www/js/rules.js';

let n = 0;
const C = (rank, suit) => ({ id: `t${n++}`, rank, suit });
const J = () => ({ id: `t${n++}`, rank: 0, suit: null });

test('valores de las cartas', () => {
  assert.equal(cardPoints(J()), 50);
  assert.equal(cardPoints(C(1, 'S')), 20);
  assert.equal(cardPoints(C(13, 'S')), 10);
  assert.equal(cardPoints(C(8, 'S')), 10);
  assert.equal(cardPoints(C(7, 'S')), 5);
  assert.equal(cardPoints(C(2, 'S')), 5);
});

test('baraja: 54 cartas por baraja', () => {
  assert.equal(buildDeck(2).length, 108);
  assert.equal(new Set(buildDeck(3).map((c) => c.id)).size, 162);
});

test('tríos', () => {
  assert.ok(buildTrio([C(5, 'S'), C(5, 'H'), C(5, 'S')]));
  assert.ok(buildTrio([C(5, 'S'), J(), J()]));
  assert.equal(buildTrio([J(), J(), J()]), null);
  assert.equal(buildTrio([C(5, 'S'), J(), J(), J()]), null);
  assert.equal(buildTrio([C(5, 'S'), C(6, 'S'), C(5, 'H')]), null);
  assert.equal(buildTrio([C(5, 'S'), C(5, 'H')]), null);
});

test('escaleras', () => {
  assert.ok(buildEscalera([C(3, 'H'), C(4, 'H'), C(5, 'H'), C(6, 'H')]));
  assert.ok(buildEscalera([C(1, 'H'), C(2, 'H'), C(3, 'H'), C(4, 'H')]));
  assert.ok(buildEscalera([C(11, 'H'), C(12, 'H'), C(13, 'H'), C(1, 'H')]));
  assert.ok(buildEscalera([C(12, 'H'), C(13, 'H'), C(1, 'H'), C(2, 'H')]), 'el as puede ir entre K y 2');
  assert.ok(buildEscalera([C(3, 'H'), J(), C(5, 'H'), C(6, 'H')]));
  assert.equal(buildEscalera([C(3, 'H'), C(4, 'H'), C(5, 'H')]), null, 'mínimo 4');
  assert.equal(buildEscalera([C(3, 'H'), C(4, 'S'), C(5, 'H'), C(6, 'H')]), null, 'mismo palo');
  assert.equal(buildEscalera([C(3, 'H'), C(4, 'H'), C(4, 'H'), C(5, 'H')]), null, 'sin repetidas');
  assert.equal(buildEscalera([C(3, 'H'), C(5, 'H'), C(7, 'H'), C(8, 'H')]), null, 'huecos sin comodín');
  assert.equal(buildEscalera([C(3, 'H'), J(), J(), J()]), null, 'mínimo 2 naturales');
  const e = buildEscalera([C(7, 'C'), J(), C(5, 'C'), C(8, 'C')]);
  assert.deepEqual(e.slots.map((s) => s.rep), [5, 6, 7, 8]);
});

test('buildMeld elige el tipo', () => {
  assert.equal(buildMeld([C(9, 'S'), C(9, 'H'), C(9, 'D')]).type, 'trio');
  assert.equal(buildMeld([C(9, 'S'), C(10, 'S'), C(11, 'S'), C(12, 'S')]).type, 'escalera');
});

test('añadir a escaleras y sustituir comodines', () => {
  const joker = J();
  const m = buildEscalera([C(3, 'H'), joker, C(5, 'H'), C(6, 'H')]);
  let r = tryAddToMeld(m, C(7, 'H'));
  assert.ok(r.meld);
  assert.equal(r.meld.slots.length, 5);
  r = tryAddToMeld(m, C(2, 'H'));
  assert.equal(r.meld.slots[0].rep, 2);
  r = tryAddToMeld(m, C(4, 'H'));
  assert.equal(r.joker.id, joker.id, 'el comodín vuelve a la mano');
  assert.equal(r.meld.slots[1].card.rank, 4);
  assert.ok(tryAddToMeld(m, C(9, 'H')).error);
  assert.ok(tryAddToMeld(m, C(7, 'S')).error);
  r = tryAddToMeld(m, J(), 'start');
  assert.equal(r.meld.slots[0].rep, 2);
});

test('añadir a tríos', () => {
  const t = buildTrio([C(8, 'S'), C(8, 'H'), J()]);
  assert.ok(tryAddToMeld(t, C(8, 'D')).meld);
  assert.ok(tryAddToMeld(t, J()).meld);
  assert.ok(tryAddToMeld(t, C(9, 'D')).error);
  const t2 = buildTrio([C(8, 'S'), J(), J()]);
  assert.ok(tryAddToMeld(t2, J()).error);
});

test('findContract encuentra los contratos', () => {
  const hand = [C(5, 'S'), C(5, 'H'), C(5, 'D'), C(9, 'S'), C(9, 'C'), J(), C(13, 'H')];
  const g = findContract(hand, 2, 0);
  assert.ok(g);
  assert.equal(g.length, 2);
  assert.ok(g.every((grp) => buildTrio(grp)));

  const hand2 = [C(3, 'H'), C(4, 'H'), C(5, 'H'), C(6, 'H'), C(10, 'S'), C(11, 'S'), C(12, 'S'), J(), C(2, 'D')];
  const g2 = findContract(hand2, 0, 2);
  assert.ok(g2);
  assert.ok(g2.every((grp) => buildEscalera(grp)));

  assert.equal(findContract([C(3, 'H'), C(4, 'H'), C(9, 'S'), C(1, 'D')], 1, 0), null);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, applyAction, viewFor, canBuy } from '../www/js/engine.js';
import { botAction, botWantsBuy } from '../www/js/ai.js';
import { ROUNDS } from '../www/js/rules.js';

function totalCards(s) {
  return s.stock.length + s.penalty.length + s.discard.length
    + s.players.reduce((t, p) => t + p.hand.length, 0)
    + s.melds.reduce((t, m) => t + m.slots.length, 0);
}

function playBotGame(numPlayers) {
  const seats = Array.from({ length: numPlayers }, (_, i) => ({ name: `B${i}`, kind: 'bot' }));
  const s = createGame(seats);
  const expected = s.numDecks * 54;
  let steps = 0;
  while (s.phase !== 'gameEnd') {
    assert.ok(++steps < 200000, 'la partida no termina');
    if (s.phase === 'roundEnd') {
      assert.equal(applyAction(s, 0, { type: 'nextRound' }).ok, true);
      continue;
    }
    // Compras de las máquinas durante la ventana
    if (s.buyable) {
      for (let p = 0; p < numPlayers; p++) {
        if (p !== s.current && botWantsBuy(s, p)) {
          assert.ok(canBuy(s, p));
          assert.equal(applyAction(s, p, { type: 'buy' }).ok, true);
          break;
        }
      }
    }
    const a = botAction(s, s.current);
    assert.ok(a, 'la máquina debe tener una acción');
    const res = applyAction(s, s.current, a);
    assert.ok(!res.error, `acción rechazada: ${JSON.stringify(a)} -> ${res.error}`);
    if (s.phase === 'draw' || s.phase === 'play') assert.equal(totalCards(s), expected, 'no se pierden cartas');
  }
  return s;
}

test('partidas completas entre máquinas (2 a 8 jugadores)', () => {
  for (let n = 2; n <= 8; n++) {
    for (let k = 0; k < 3; k++) {
      const s = playBotGame(n);
      assert.equal(s.players[0].roundScores.length, ROUNDS.length);
      // Normalmente alguien cierra cada ronda
      assert.ok(s.players.every((p) => p.score >= 0));
    }
  }
});

test('validación de turnos', () => {
  const s = createGame([{ name: 'A', kind: 'human' }, { name: 'B', kind: 'human' }]);
  const other = (s.current + 1) % 2;
  assert.ok(applyAction(s, other, { type: 'draw', source: 'stock' }).error);
  assert.ok(applyAction(s, s.current, { type: 'discard', cardId: s.players[s.current].hand[0].id }).error);
  assert.ok(applyAction(s, s.current, { type: 'draw', source: 'stock' }).ok);
  assert.ok(s.buyable);
  // Compra del otro jugador: carta del descarte + castigo
  const before = s.players[other].hand.length;
  assert.ok(applyAction(s, other, { type: 'buy' }).ok);
  assert.equal(s.players[other].hand.length, before + 2);
  assert.ok(!s.buyable);
  assert.ok(applyAction(s, other, { type: 'buy' }).error);
  // Bajarse sin contrato falla
  const cur = s.current;
  assert.ok(applyAction(s, cur, { type: 'meldDown', groups: [[s.players[cur].hand[0].id]] }).error);
  const card = s.players[cur].hand[0].id;
  assert.ok(applyAction(s, cur, { type: 'discard', cardId: card }).ok);
  assert.equal(s.current, other);
  assert.equal(s.phase, 'draw');
});

test('la vista oculta las manos ajenas', () => {
  const s = createGame([{ name: 'A', kind: 'human' }, { name: 'B', kind: 'bot' }, { name: 'C', kind: 'bot' }]);
  const v = viewFor(s, 0);
  assert.ok(Array.isArray(v.players[0].hand));
  assert.equal(v.players[1].hand, undefined);
  assert.equal(v.players[1].handCount, ROUNDS[0].cards);
  assert.equal(v.stock, undefined);
  assert.ok(JSON.parse(JSON.stringify(v)));
});

test('bajarse con el contrato y cerrar', () => {
  const s = createGame([{ name: 'A', kind: 'human' }, { name: 'B', kind: 'human' }]);
  const p = s.current;
  const mk = (id, rank, suit) => ({ id, rank, suit });
  s.players[p].hand = [mk('a', 5, 'S'), mk('b', 5, 'H'), mk('c', 5, 'D'), mk('d', 9, 'S'), mk('e', 9, 'C'), mk('f', 0, null)];
  s.stock.push(mk('g', 13, 'H'));
  assert.ok(applyAction(s, p, { type: 'draw', source: 'stock' }).ok);
  const r = applyAction(s, p, { type: 'meldDown', groups: [['a', 'b', 'c'], ['d', 'e', 'f']] });
  assert.ok(r.ok, r.error);
  assert.ok(s.players[p].down);
  assert.equal(s.melds.length, 2);
  assert.ok(applyAction(s, p, { type: 'discard', cardId: 'g' }).ok);
  assert.equal(s.phase, 'roundEnd');
  assert.equal(s.roundWinner, p);
  assert.equal(s.players[p].roundScores[0], 0);
  assert.ok(applyAction(s, 0, { type: 'nextRound' }).ok);
  assert.equal(s.round, 1);
  assert.equal(s.players[0].hand.length, ROUNDS[1].cards);
});

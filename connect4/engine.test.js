// Run with: node --test connect4/*.test.js
const test = require('node:test'), assert = require('node:assert');
const E = require('./engine.js')();
const LEVELS = ['easy', 'medium', 'hard'];

test('detects wins in all four directions, and none early', () => {
  assert.equal(E.status([0, 0, 1, 1, 2, 2]).over, false);
  assert.equal(E.status([0, 0, 1, 1, 2, 2, 3]).winner, 0);
  assert.equal(E.status([0, 1, 0, 1, 0, 1, 0]).winner, 0);
  assert.equal(E.status([0, 1, 1, 2, 2, 3, 2, 3, 3, 6, 3]).winner, 0);
  assert.equal(E.status([6, 5, 5, 4, 4, 3, 4, 3, 3, 0, 3]).winner, 0);
  assert.equal(E.status([3, 4, 5, 6]).winner, null);
  assert.equal(E.status([4, 5, 6, 0, 0, 1, 1]).winner, null); // no wrap round the edge
});

test('every bot takes a winning move', () => {
  for (const l of LEVELS) assert.equal(E.choose([0, 6, 0, 6, 0, 5], l, 100), 0);
});

test('medium and hard block a threat', () => {
  for (const l of LEVELS.slice(1))
    for (let i = 0; i < 20; i++) assert.equal(E.choose([0, 6, 0, 5, 0], l, 30), 0);
});

test('hard stops an open three before it forms', () => {
  // Discs on columns 3 and 4 of an empty bottom row: only 2 or 5 (or 1) hold.
  assert.ok([1, 2, 5].includes(E.choose([3, 3, 4], 'hard', 300)));
});

test('endgame scores match a plain brute-force solver', () => {
  const won = (g, c, p) => [[1, 0], [0, 1], [1, 1], [1, -1]].some(([a, b]) => {
    const r = g[c].length - 1;
    let n = 1;
    for (const s of [1, -1]) for (let k = 1; g[c + a * k * s]?.[r + b * k * s] === p; k++) n++;
    return n >= 4;
  });
  function solve(g, n) {
    let best = -Infinity;
    for (let c = 0; c < 7; c++) {
      if (g[c].length === 6) continue;
      g[c].push(n & 1);
      best = Math.max(best, won(g, c, n & 1) ? 10000 - n - 1 : -solve(g, n + 1));
      g[c].pop();
    }
    return best === -Infinity ? 0 : best;
  }
  for (let found = 0; found < 40;) {
    const moves = [];
    while (moves.length < 32 && !E.status(moves).over) {
      const c = Math.floor(Math.random() * 7);
      if (E.status(moves).heights[c] < 6) moves.push(c);
    }
    if (E.status(moves).over) continue;
    found++;
    const g = Array.from({ length: 7 }, () => []);
    moves.forEach((c, i) => g[c].push(i & 1));
    const scores = E.analyse(moves, 42).map(m => m.s);
    assert.equal(Math.max(...scores.map(s => (s === 10000 ? 9967 : s))), solve(g, 32), moves.join(''));
  }
});

// Bots play each other. Run with: node --test connect4/*.test.js
const test = require('node:test'), assert = require('node:assert');
const E = require('./engine.js')();

function match(a, b, games, ms) {
  let wins = [0, 0];
  for (let g = 0; g < games; g++) {
    const moves = [];
    let s;
    while (!(s = E.status(moves)).over) {
      const c = E.choose(moves, (moves.length + g) % 2 ? b : a, ms);
      assert.ok(s.heights[c] < 6, 'legal move');
      moves.push(c);
    }
    if (s.winner !== null) wins[(s.winner + g) % 2]++;
  }
  return wins;
}
test('each difficulty clearly beats the one below', t => {
  const me = match('medium', 'easy', 60, 20), hm = match('hard', 'medium', 20, 40);
  t.diagnostic(`medium-easy ${me}, hard-medium ${hm}`);
  assert.ok(me[0] > me[1] * 3);
  assert.ok(hm[0] > hm[1] * 3);
});

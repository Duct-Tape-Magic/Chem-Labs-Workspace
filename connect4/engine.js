/* Connect 4 rules and bots. Self-contained so the page can also run it inside a
   worker by stringifying it. Cells are numbered row * 7 + col, row 0 at the bottom. */
function createEngine() {
  const COLS = 7, ROWS = 6, CELLS = 42, WIN = 10000, ORDER = [3, 2, 4, 1, 5, 0, 6];
  const WEIGHT = [0, 1, 6, 30, 0]; // value of an open line holding n of your discs

  // Every possible four-in-a-row, and the lines passing through each cell.
  const lines = [], through = Array.from({ length: CELLS }, () => []);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++)
    for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
      const er = r + 3 * dr, ec = c + 3 * dc;
      if (er >= ROWS || ec < 0 || ec >= COLS) continue;
      const line = [0, 1, 2, 3].map(i => (r + i * dr) * COLS + c + i * dc);
      line.forEach(cell => through[cell].push(lines.length));
      lines.push(line);
    }

  // Search state: discs per line for each player, and a running score for player 0.
  const height = new Int8Array(COLS);
  const count = [new Int8Array(lines.length), new Int8Array(lines.length)];
  let stones = 0, score = 0, h1 = 0, h2 = 0;

  // Zobrist hashing and transposition table.
  const z1 = new Int32Array(CELLS * 2), z2 = new Int32Array(CELLS * 2);
  // The mixing must be non-linear: with a plain xorshift, h2 is a function of h1 and
  // different positions get confused with each other.
  let seed = 123456789;
  const next = () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return t ^ (t >>> 14);
  };
  for (let i = 0; i < CELLS * 2; i++) { z1[i] = next(); z2[i] = next(); }
  const SIZE = 1 << 20;
  const tKey = new Int32Array(SIZE), tScore = new Int16Array(SIZE),
        tDepth = new Int8Array(SIZE), tFlag = new Int8Array(SIZE), tMove = new Int8Array(SIZE);

  const lineValue = i => {
    const a = count[0][i], b = count[1][i];
    return b === 0 ? WEIGHT[a] : a === 0 ? -WEIGHT[b] : 0;
  };
  const toggle = (cell, p) => { h1 ^= z1[cell * 2 + p]; h2 ^= z2[cell * 2 + p]; };

  function play(c) { // returns true if the move wins
    const p = stones & 1, cell = height[c]++ * COLS + c;
    let won = false;
    for (const i of through[cell]) {
      score -= lineValue(i);
      if (++count[p][i] === 4) won = true;
      score += lineValue(i);
    }
    toggle(cell, p); stones++;
    return won;
  }
  function undo(c) {
    stones--;
    const p = stones & 1, cell = --height[c] * COLS + c;
    for (const i of through[cell]) {
      score -= lineValue(i); count[p][i]--; score += lineValue(i);
    }
    toggle(cell, p);
  }
  function wins(c, p) { // would player p win by dropping in column c now?
    for (const i of through[height[c] * COLS + c]) if (count[p][i] === 3) return true;
    return false;
  }
  function load(moves) {
    height.fill(0); count[0].fill(0); count[1].fill(0);
    stones = score = h1 = h2 = 0;
    for (const c of moves) play(c);
  }
  const legal = () => ORDER.filter(c => height[c] < ROWS);

  const TIMEOUT = {};
  let lastLevel = null, nodes = 0, deadline = Infinity;

  // Negamax with alpha-beta. A win is worth more the fewer discs it takes.
  function search(depth, alpha, beta) {
    if ((++nodes & 2047) === 0 && Date.now() > deadline) throw TIMEOUT;
    if (stones === CELLS) return 0;
    const me = stones & 1;
    for (let c = 0; c < COLS; c++)
      if (height[c] < ROWS && wins(c, me)) return WIN - stones - 1;
    if (depth <= 0) return me ? -score : score;

    const slot = h1 & (SIZE - 1), key = h2 | 1;
    let hint = -1;
    if (tKey[slot] === key) {
      hint = tMove[slot];
      if (tDepth[slot] >= depth) {
        const s = tScore[slot], f = tFlag[slot];
        if (f === 0 || (f === 1 && s >= beta) || (f === 2 && s <= alpha)) return s;
      }
    }
    let forced = -1;
    for (let c = 0; c < COLS; c++) if (height[c] < ROWS && wins(c, 1 - me)) { forced = c; break; }

    const start = alpha;
    let best = -Infinity, move = -1;
    for (let i = -1; i < COLS; i++) {
      const c = i < 0 ? hint : ORDER[i];
      if (c < 0 || (i >= 0 && c === hint) || height[c] >= ROWS) continue;
      if (forced >= 0 && c !== forced) continue;
      play(c);
      let s;
      try { s = -search(depth - 1, -beta, -alpha); } finally { undo(c); }
      if (s > best) { best = s; move = c; }
      if (s > alpha) alpha = s;
      if (alpha >= beta) break;
    }
    tKey[slot] = key; tScore[slot] = best; tDepth[slot] = depth; tMove[slot] = move;
    tFlag[slot] = best >= beta ? 1 : best <= start ? 2 : 0;
    return best;
  }

  function rate(moves, depth) { // exact score for each root move
    return moves.map(c => {
      if (wins(c, stones & 1)) return { c, s: WIN };
      play(c);
      try { return { c, s: -search(depth - 1, -Infinity, Infinity) }; } finally { undo(c); }
    });
  }

  const bots = {
    // Takes a win, notices your threats half the time, otherwise drifts to the middle.
    easy(options) {
      const me = stones & 1;
      const win = options.find(c => wins(c, me));
      if (win !== undefined) return win;
      const block = options.find(c => wins(c, 1 - me));
      if (block !== undefined && Math.random() < 0.5) return block;
      const bag = options.flatMap(c => Array(4 - Math.abs(3 - c)).fill(c));
      return bag[Math.floor(Math.random() * bag.length)];
    },
    // Looks four moves ahead, with a little wobble between similar moves.
    medium(options) {
      const rated = rate(options, 4).map(m => ({ c: m.c, s: m.s + Math.random() * 12 }));
      return rated.reduce((a, b) => (b.s > a.s ? b : a)).c;
    },
    // Searches deeper and deeper until time runs out.
    hard(options, ms) {
      if (stones === 0) return 3;
      const me = stones & 1, win = options.find(c => wins(c, me));
      if (win !== undefined) return win;
      let best = options[0], ranked = options;
      deadline = Date.now() + ms;
      try {
        for (let depth = 2; depth <= CELLS - stones; depth++) {
          let alpha = -Infinity, top = ranked[0];
          for (const c of ranked) {
            play(c);
            let s;
            try { s = -search(depth - 1, -Infinity, -alpha); } finally { undo(c); }
            if (s > alpha) { alpha = s; top = c; }
          }
          best = top;
          ranked = [top, ...ranked.filter(c => c !== top)];
          bots.depth = depth;
          if (Math.abs(alpha) > WIN - 100) break; // outcome is settled
        }
      } catch (e) { if (e !== TIMEOUT) throw e; }
      deadline = Infinity;
      return best;
    },
  };

  return {
    choose(moves, level, ms = 1000) {
      // Forget the last bot's findings, or Medium would borrow Hard's deeper results.
      if (level !== lastLevel) { tKey.fill(0); lastLevel = level; }
      load(moves);
      return bots[level](legal(), ms);
    },
    // Board (null / 0 / 1 per cell), winning cells and whether the game is over.
    status(moves) {
      const board = Array(CELLS).fill(null), h = Array(COLS).fill(0);
      moves.forEach((c, i) => { board[h[c]++ * COLS + c] = i & 1; });
      const cells = [...new Set(lines.filter(l =>
        board[l[0]] !== null && l.every(x => board[x] === board[l[0]])).flat())];
      const winner = cells.length ? board[cells[0]] : null;
      return { board, heights: h, cells, winner, over: winner !== null || moves.length === CELLS };
    },
    // Exact score of each legal move at a given depth, for tests.
    analyse(moves, depth) { load(moves); return rate(legal(), depth); },
    searchedDepth: () => bots.depth,
  };
}
if (typeof module !== 'undefined') module.exports = createEngine;

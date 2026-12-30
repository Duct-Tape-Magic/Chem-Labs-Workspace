# Connect 4

A browser game against three bots. No build step or dependencies: open `index.html`, or serve this folder from any static host.

- **Easy (Pip)** takes a win when it sees one, but misses about half of your threats.
- **Medium (Moss)** looks four moves ahead.
- **Hard (Vex)** searches as deep as it can in about a second per move.

`engine.js` holds the rules and bots, and `index.html` the page. Run the tests with `node --test connect4/*.test.js`.

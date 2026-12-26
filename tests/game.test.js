// Run with:  node --test
const test = require("node:test");
const assert = require("node:assert/strict");
require("../js/grid.js");
require("../js/game.js");
const { Game, distancesFrom, enclosedCells, pointsFor, gradeFor, RULES, LEVELS } = globalThis.RedPen;

// Turns a little picture into a wall test. "#" is a wall.
function picture(lines) {
  const cells = lines.join("");
  return { cols: lines[0].length, rows: lines.length, wall: (i) => cells[i] === "#" };
}

// The same "random" numbers every run, so a failure can be repeated.
function seeded(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function quietGame(options = {}) {
  const events = [];
  const game = new Game({
    cols: 20,
    rows: 15,
    random: seeded(1),
    emit: (name, details) => events.push({ name, ...details }),
    ...options,
  });
  game.spawnTimer = Infinity;
  game.ladybirdTimer = Infinity;
  return { game, events };
}

function run(game, seconds) {
  for (let t = 0; t < seconds; t += 1 / 120) game.update(1 / 120);
}

// Steers so that the pen goes exactly `count` squares in one direction.
function go(game, dir, count) {
  game.steer(dir);
  let last = game.pen.cell;
  let moved = 0;
  for (let i = 0; i < 2000 && moved < count; i++) {
    game.update(1 / 240);
    if (game.pen.cell !== last) {
      last = game.pen.cell;
      moved++;
      if (moved === count - 1) return; // the next steer lands on the last square
    }
  }
}

test("distancesFrom counts steps and walks around walls", () => {
  const p = picture([
    ".#...",
    ".#.#.",
    "...#.",
  ]);
  const d = distancesFrom(0, p.cols, p.rows, p.wall);
  assert.equal(d[0], 0);
  assert.equal(d[2], 6);
  assert.equal(d[14], 10);
  assert.equal(d[1], -1);
});

test("distancesFrom marks sealed squares as unreachable", () => {
  const p = picture([
    "..#.",
    "..#.",
  ]);
  assert.equal(distancesFrom(0, p.cols, p.rows, p.wall)[3], -1);
});

test("enclosedCells finds the inside of a closed loop", () => {
  const p = picture([
    "......",
    ".####.",
    ".#..#.",
    ".####.",
    "......",
  ]);
  assert.deepEqual(enclosedCells(p.cols, p.rows, p.wall), [14, 15]);
});

test("a loop with a gap, or one that leans on the page edge, encloses nothing", () => {
  const gap = picture([
    ".....",
    ".###.",
    ".#...",
    ".###.",
    ".....",
  ]);
  assert.deepEqual(enclosedCells(gap.cols, gap.rows, gap.wall), []);
  const edge = picture([
    ".#...",
    ".#...",
    "##...",
  ]);
  assert.deepEqual(enclosedCells(edge.cols, edge.rows, edge.wall), []);
});

test("circling a bug scores it and uses up the ink", () => {
  const { game, events } = quietGame();
  const start = game.pointOf(game.pen.cell);
  game.addBug("ant", game.index(start.x + 2, start.y + 2));
  game.bugs[0].hatch = 99; // hold it still
  go(game, "right", 4);
  go(game, "down", 4);
  go(game, "left", 4);
  go(game, "up", 4);
  go(game, "right", 2);
  run(game, 0.3);
  const capture = events.find((e) => e.name === "capture");
  assert.ok(capture, "the loop should have closed");
  assert.equal(capture.count, 1);
  assert.equal(game.score, 10);
  assert.equal(game.bugs.length, 0);
});

test("bigger circles are worth much more", () => {
  assert.equal(pointsFor(1), 10);
  assert.equal(pointsFor(3), 90);
  assert.ok(pointsFor(4) > 4 * pointsFor(1));
});

test("a bug that reaches the pen costs a life, then you are safe for a moment", () => {
  const { game, events } = quietGame();
  const { x, y } = game.pointOf(game.pen.cell);
  game.addBug("ant", game.index(x + 3, y));
  run(game, 3);
  assert.equal(game.lives, RULES.lives - 1);
  assert.equal(events.filter((e) => e.name === "hit").length, 1);
});

test("ants cannot cross ink but silverfish eat through it", () => {
  for (const [kind, crosses] of [["ant", false], ["silverfish", true]]) {
    const { game } = quietGame();
    // A permanent wall of ink from top to bottom, between the bug and the pen.
    for (let r = 0; r < game.rows; r++) game.ink[game.index(5, r)] = Infinity;
    game.addBug(kind, game.index(3, 7));
    let crossed = false;
    for (let i = 0; i < 1200; i++) {
      game.update(1 / 120);
      if (game.bugs.some((b) => b.cell % game.cols > 5) || game.lives < RULES.lives) crossed = true;
    }
    assert.equal(crossed, crosses, kind);
  }
});

test("an ant turns back if the pen inks the square it is stepping onto", () => {
  const { game } = quietGame();
  const { x, y } = game.pointOf(game.pen.cell);
  game.addBug("ant", game.index(x + 1, y - 4));
  const [ant] = game.bugs;
  ant.hatch = 99;
  game.steer("up");
  while (game.pen.next !== game.index(x, y - 4)) game.update(1 / 240);
  // The ant sets off across the pen's path just before the pen gets there.
  Object.assign(ant, { hatch: 0, next: game.index(x, y - 4), t: 0 });
  let closest = Infinity;
  for (let i = 0; i < 100; i++) {
    game.update(1 / 120);
    closest = Math.min(closest, game.positionOf(ant).x - x);
  }
  assert.equal(game.lives, RULES.lives, "the pen got past");
  assert.ok(closest > 0.3, "the ant never reached the line");
});

test("a turn pressed while the page is turning still counts", () => {
  const { game } = quietGame();
  game.phase = "turning";
  game.turnAt = game.time + 0.5;
  game.steer("left");
  run(game, 0.8);
  assert.equal(game.page, 2);
  assert.equal(game.pen.dir, "left");
});

test("ink dries up", () => {
  const { game } = quietGame();
  game.steer("right");
  run(game, 1);
  assert.ok(game.trail.length > 0);
  run(game, RULES.inkLife + 2); // the pen has been stuck at the edge for a while
  assert.equal(game.trail.length, 0);
});

test("two quick turns are both remembered", () => {
  const { game } = quietGame();
  game.steer("right");
  run(game, 0.2);
  game.steer("up");
  game.steer("left");
  run(game, 0.4);
  assert.equal(game.pen.dir, "left");
});

test("only the last two pages limit turns, to 15", () => {
  assert.equal(LEVELS.length, 10);
  assert.deepEqual(LEVELS.map((l) => l.turns), [...Array(8).fill(undefined), 15, 15]);
});

test("setting off is free, and only real turns are counted", () => {
  const { game } = quietGame({ page: 9 });
  game.spawnTimer = Infinity;
  game.steer("right");
  run(game, 0.3);
  assert.equal(game.turnsLeft, 15);
  game.steer("right"); // already going that way
  run(game, 0.3);
  assert.equal(game.turnsLeft, 15);
  game.steer("down");
  run(game, 0.3);
  assert.equal(game.turnsLeft, 14);
});

test("running out of turns costs a pen, but only once the pen is stuck", () => {
  const { game, events } = quietGame({ page: 9 });
  game.steer("right");
  run(game, 0.3);
  game.turnsLeft = 1;
  game.steer("down");
  run(game, 0.2);
  assert.equal(game.turnsLeft, 0);
  assert.equal(game.lives, RULES.lives, "still allowed to carry on straight");
  game.steer("left"); // ignored: no turns left
  run(game, 0.2);
  assert.equal(game.pen.dir, "down");
  run(game, 2); // reaches the bottom edge
  assert.equal(game.lives, RULES.lives - 1);
  assert.equal(game.turnsLeft, 15, "a new pen has all its turns");
  assert.equal(events.find((e) => e.name === "hit").reason, "turns");
});

test("a new pen sets off for free if the old one was caught standing still", () => {
  const { game } = quietGame({ page: 9 });
  game.steer("right");
  run(game, 3); // stuck at the right edge, with turns left
  assert.equal(game.pen.next, -1);
  game.losePen("bug");
  game.steer("left");
  run(game, 0.3);
  assert.equal(game.pen.dir, "left");
  assert.equal(game.turnsLeft, 15);
});

test("clearing the last page wins the game", () => {
  const { game, events } = quietGame({ page: LEVELS.length, score: 500 });
  game.phase = "turning";
  game.turnAt = game.time;
  run(game, 0.1);
  const over = events.find((e) => e.name === "over");
  assert.equal(over.won, true);
  assert.equal(over.score, 500);
});

test("grades go up with the score", () => {
  assert.equal(gradeFor(0), "F");
  assert.equal(gradeFor(99999), "A+");
});

test("random play never breaks the rules", () => {
  for (let seed = 1; seed <= 60; seed++) {
    const random = seeded(seed);
    const [cols, rows] = seed % 2 ? [26, 15] : [15, 24];
    const game = new Game({ cols, rows, random });
    game.startPage(1 + (seed % LEVELS.length));
    const dirs = ["up", "right", "down", "left"];
    for (let i = 0; i < 120 * 60 && game.phase !== "over"; i++) {
      if (random() < 0.03) game.steer(dirs[(random() * 4) | 0]);
      game.update(1 / 120);
      for (const thing of [game.pen, ...game.bugs]) {
        const { x, y } = game.positionOf(thing);
        assert.ok(x >= 0 && y >= 0 && x <= cols - 1 && y <= rows - 1, "stays on the page");
        assert.equal(game.blocked[thing.cell], 0, "never stands on a sticky note");
      }
      assert.ok(game.lives >= 0 && game.lives <= RULES.maxLives);
    }
  }
});

// The rules of the game. Nothing in here draws, plays sound or touches the page,
// so the whole game can run inside a test.
//
// When something happens, the game calls emit(name, details) and the drawing and
// sound code react to it.

(function (root) {
  const RedPen = (root.RedPen = root.RedPen || {});
  const { eachNeighbour, distancesFrom, enclosedCells } = RedPen;

  const DIRECTIONS = {
    up: [0, -1],
    right: [1, 0],
    down: [0, 1],
    left: [-1, 0],
  };

  const RULES = {
    lives: 3,
    maxLives: 4,
    penSpeed: 8.5, // squares per second
    inkLife: 4.6, // seconds before ink dries up
    safeTime: 1.8, // seconds of safety after being caught
    pageTurnTime: 1.5,
    ladybirdStay: 11,
    ladybirdBonus: 50,
  };

  // Speed in squares per second.
  const BUGS = {
    ant: { speed: 2.9 },
    beetle: { speed: 3.3 },
    silverfish: { speed: 2.5 },
    ladybird: { speed: 3.6 },
  };

  // The ten pages of the notebook. Change these to make the game easier or harder.
  //   quota       bugs to catch before the page turns
  //   maxBugs     most bugs on the page at once
  //   spawnEvery  seconds between new arrivals
  //   speed       1 is normal, 1.2 is 20% faster
  //   notes       sticky notes in the way
  //   kinds       which bugs come. A bigger number means more of that kind
  //   turns       how many turns each pen has (left out = no limit)
  const LEVELS = [
    { hint: "Draw a loop around the ants", quota: 6, maxBugs: 4, spawnEvery: 1.7, speed: 1, notes: 0, kinds: { ant: 1 } },
    { hint: "Beetles run ahead to cut you off", quota: 8, maxBugs: 5, spawnEvery: 1.6, speed: 1, notes: 0, kinds: { ant: 2, beetle: 1 } },
    { hint: "Nothing can cross a sticky note", quota: 10, maxBugs: 6, spawnEvery: 1.5, speed: 1.04, notes: 2, kinds: { ant: 2, beetle: 1 } },
    { hint: "Silverfish eat through your ink", quota: 10, maxBugs: 6, spawnEvery: 1.4, speed: 1.06, notes: 1, kinds: { ant: 3, beetle: 1, silverfish: 2 } },
    { hint: "Ant swarm! Go for big circles", quota: 18, maxBugs: 10, spawnEvery: 0.9, speed: 1.06, notes: 0, kinds: { ant: 1 } },
    { hint: "Beetles everywhere", quota: 12, maxBugs: 7, spawnEvery: 1.2, speed: 1.12, notes: 3, kinds: { ant: 1, beetle: 4 } },
    { hint: "A silverfish nest. Close loops fast", quota: 12, maxBugs: 8, spawnEvery: 1.1, speed: 1.2, notes: 2, kinds: { ant: 1, silverfish: 4 } },
    { hint: "Everything at once, and faster", quota: 14, maxBugs: 8, spawnEvery: 1, speed: 1.22, notes: 3, kinds: { ant: 3, beetle: 2, silverfish: 2 } },
    { hint: "Each pen has only 15 turns", quota: 7, maxBugs: 7, spawnEvery: 0.9, speed: 1, notes: 0, kinds: { ant: 3, beetle: 1 }, turns: 15 },
    { hint: "Last page: 15 turns, every kind of bug", quota: 10, maxBugs: 8, spawnEvery: 0.8, speed: 1.06, notes: 1, kinds: { ant: 3, beetle: 2, silverfish: 1 }, turns: 15 },
  ];

  // Circling several bugs at once is worth far more than one at a time.
  function pointsFor(count) {
    return 10 * count * count;
  }

  const GRADES = [
    [2800, "A+"],
    [1900, "A"],
    [1000, "B+"],
    [600, "B"],
    [300, "C"],
    [100, "D"],
    [0, "F"],
  ];
  function gradeFor(score) {
    return GRADES.find(([needed]) => score >= needed)[1];
  }

  class Game {
    constructor({ cols, rows, random = Math.random, emit = () => {}, page = 1, score = 0 }) {
      this.cols = cols;
      this.rows = rows;
      this.random = random;
      this.emit = emit;
      this.time = 0;
      this.score = score;
      this.lives = RULES.lives;
      this.squashed = 0;
      this.bestLoop = 0;
      this.nextId = 1;
      this.startPage(page);
    }

    // ---------- pages ----------

    startPage(page) {
      this.page = page;
      this.settings = LEVELS[page - 1];
      this.turnsLeft = this.settings.turns ?? Infinity;
      this.phase = "playing"; // "playing", "turning" or "over"
      this.pageSquashed = 0;
      this.bugs = [];
      this.spawnTimer = 1;
      this.ladybirdTimer = page >= 2 ? 6 + this.random() * 8 : Infinity;
      this.safeUntil = 0;

      const middle = this.index(this.cols >> 1, this.rows >> 1);
      // A turn pressed while the page was turning still counts.
      const queue = this.pen ? this.pen.queue.slice(-1) : [];
      this.pen = { cell: middle, next: -1, t: 0, dir: null, queue };

      this.blocked = new Uint8Array(this.cols * this.rows);
      this.notes = [];
      for (let i = 0; i < this.settings.notes; i++) this.placeNote();

      this.clearInk();
      this.emit("page", { page, score: this.score, hint: this.settings.hint });
    }

    // Sticky notes: nothing can walk or draw on them.
    placeNote() {
      const [w, h] = [[2, 2], [3, 2], [2, 3]][(this.random() * 3) | 0];
      for (let attempt = 0; attempt < 40; attempt++) {
        const c = 3 + ((this.random() * (this.cols - w - 5)) | 0);
        const r = 3 + ((this.random() * (this.rows - h - 5)) | 0);
        const pen = this.pointOf(this.pen.cell);
        const nearPen =
          c - 3 <= pen.x && pen.x <= c + w + 2 && r - 3 <= pen.y && pen.y <= r + h + 2;
        const nearNote = this.notes.some(
          (n) => c < n.c + n.w + 3 && n.c < c + w + 3 && r < n.r + n.h + 3 && n.r < r + h + 3
        );
        if (nearPen || nearNote) continue;
        this.notes.push({ c, r, w, h });
        for (let y = r; y < r + h; y++) {
          for (let x = c; x < c + w; x++) this.blocked[this.index(x, y)] = 1;
        }
        return;
      }
    }

    // ---------- helpers ----------

    index(c, r) {
      return r * this.cols + c;
    }

    pointOf(i) {
      return { x: i % this.cols, y: (i / this.cols) | 0 };
    }

    // The square one step away, or -1 if that is off the page or blocked.
    step(cell, dir) {
      const { x, y } = this.pointOf(cell);
      const c = x + DIRECTIONS[dir][0];
      const r = y + DIRECTIONS[dir][1];
      if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return -1;
      const i = this.index(c, r);
      return this.blocked[i] ? -1 : i;
    }

    // Where something is right now, part way between two squares.
    positionOf(thing) {
      const a = this.pointOf(thing.cell);
      if (thing.next < 0) return a;
      const b = this.pointOf(thing.next);
      return { x: a.x + (b.x - a.x) * thing.t, y: a.y + (b.y - a.y) * thing.t };
    }

    isInk(i) {
      return this.ink[i] > this.time;
    }

    get safe() {
      return this.time < this.safeUntil;
    }

    // ---------- every frame ----------

    steer(dir) {
      const { queue } = this.pen;
      const latest = queue.length ? queue[queue.length - 1] : this.pen.dir;
      if (dir === latest && (queue.length || this.pen.next >= 0)) return;
      // Remember up to two turns, so a quick "up, left" is never lost.
      if (queue.length < 2) queue.push(dir);
      else queue[1] = dir;
    }

    update(dt) {
      if (this.phase === "over") return;
      this.time += dt;
      if (this.phase === "turning") {
        if (this.time < this.turnAt) return;
        if (this.page < LEVELS.length) this.startPage(this.page + 1);
        else this.finish(true);
        return;
      }
      this.dryInk();
      this.movePen(dt);
      if (this.phase !== "playing") return;
      this.spawn(dt);
      for (const bug of this.bugs) this.moveBug(bug, dt);
      this.bugs = this.bugs.filter((bug) => !bug.gone);
      this.checkCaught();
    }

    // ---------- ink ----------

    clearInk() {
      this.ink = new Float64Array(this.cols * this.rows); // when each square dries
      this.trail = []; // the same ink, in the order it was drawn
      this.maps = null;
    }

    dryInk() {
      let dried = 0;
      while (dried < this.trail.length && this.trail[dried].dries <= this.time) dried++;
      if (dried) {
        this.trail.splice(0, dried);
        this.maps = null;
      }
    }

    layInk(cell) {
      const dries = this.time + RULES.inkLife;
      this.ink[cell] = dries;
      this.trail.push({ cell, dries, eaten: false });
      this.maps = null;
    }

    eatInk(cell) {
      this.ink[cell] = 0;
      for (const mark of this.trail) if (mark.cell === cell) mark.eaten = true;
      this.maps = null;
      this.emit("eat", { cell });
    }

    // ---------- the pen ----------

    movePen(dt) {
      const pen = this.pen;
      if (pen.next < 0) this.choosePenStep();
      let travel = RULES.penSpeed * dt;
      while (pen.next >= 0 && travel > 0) {
        const left = 1 - pen.t;
        if (travel < left) {
          pen.t += travel;
          return;
        }
        travel -= left;
        pen.cell = pen.next;
        pen.next = -1;
        pen.t = 0;
        this.layInk(pen.cell);
        this.checkLoop();
        if (this.phase !== "playing") return;
        this.choosePenStep();
      }
    }

    choosePenStep() {
      const pen = this.pen;
      while (pen.queue.length) {
        const dir = pen.queue.shift();
        const next = this.step(pen.cell, dir);
        // Setting off is free. Changing direction uses up a turn.
        const turning = pen.dir !== null && dir !== pen.dir;
        if (turning && this.turnsLeft <= 0) continue;
        if (next >= 0) {
          if (turning) this.turnsLeft--;
          if (dir !== pen.dir) this.emit("turn", {});
          pen.dir = dir;
          pen.next = next;
          this.maps = null;
          return;
        }
      }
      if (pen.dir) {
        pen.next = this.step(pen.cell, pen.dir);
        this.maps = null;
        // No turns left and nowhere to go. (Until then the pen keeps going
        // straight, so the last turn can still finish a circle.)
        if (pen.next < 0 && this.turnsLeft <= 0) this.losePen("turns");
      }
    }

    checkLoop() {
      const cells = enclosedCells(this.cols, this.rows, (i) => this.isInk(i));
      if (!cells.length) return;
      const inside = new Set(cells);
      const caught = this.bugs.filter((b) => inside.has(b.cell) || inside.has(b.next));
      if (!caught.length) return;

      const ladybirds = caught.filter((b) => b.kind === "ladybird").length;
      const points = pointsFor(caught.length) + ladybirds * RULES.ladybirdBonus;
      const extraLife = ladybirds > 0 && this.lives < RULES.maxLives;
      if (extraLife) this.lives++;
      this.score += points;
      this.squashed += caught.length;
      this.pageSquashed += caught.length;
      this.bestLoop = Math.max(this.bestLoop, caught.length);
      this.bugs = this.bugs.filter((b) => !caught.includes(b));

      this.emit("capture", {
        cells,
        points,
        extraLife,
        count: caught.length,
        trail: this.trail,
        spots: caught.map((b) => this.positionOf(b)),
      });
      this.clearInk();

      if (this.pageSquashed >= this.settings.quota) {
        this.phase = "turning";
        this.pen.queue = [];
        this.turnAt = this.time + RULES.pageTurnTime;
        this.emit("cleared", { page: this.page });
      }
    }

    // ---------- the bugs ----------

    spawn(dt) {
      this.ladybirdTimer -= dt;
      if (this.ladybirdTimer <= 0) {
        this.ladybirdTimer = 16 + this.random() * 10;
        this.addBug("ladybird", this.farCell(2));
      }

      this.spawnTimer -= dt;
      if (this.spawnTimer > 0) return;
      this.spawnTimer = this.settings.spawnEvery;
      const room = this.settings.maxBugs - this.bugs.length;
      if (room <= 0) return;
      // Bugs often arrive in small groups, which makes bigger loops possible.
      const group = Math.min(room, 1 + ((this.random() * Math.min(1 + this.page * 0.5, 3)) | 0));
      const door = this.farCell(0);
      const kind = this.pickKind();
      let added = 0;
      this.addBug(kind, door);
      eachNeighbour(door, this.cols, this.rows, (i) => {
        if (++added < group && !this.blocked[i]) this.addBug(kind, i);
      });
    }

    pickKind() {
      const { kinds } = this.settings;
      const names = Object.keys(kinds);
      let roll = this.random() * names.reduce((sum, k) => sum + kinds[k], 0);
      return names.find((k) => (roll -= kinds[k]) < 0) || names[0];
    }

    // A free square well away from the pen, exactly `inset` squares in from the edge.
    farCell(inset) {
      const pen = this.positionOf(this.pen);
      let best = 0;
      let bestGap = -1;
      for (let attempt = 0; attempt < 12; attempt++) {
        const w = this.cols - inset * 2;
        const h = this.rows - inset * 2;
        let c = (this.random() * w) | 0;
        let r = (this.random() * h) | 0;
        if (this.random() < w / (w + h)) r = this.random() < 0.5 ? 0 : h - 1;
        else c = this.random() < 0.5 ? 0 : w - 1;
        const i = this.index(c + inset, r + inset);
        if (this.blocked[i] || this.isInk(i)) continue;
        const gap = Math.abs(c + inset - pen.x) + Math.abs(r + inset - pen.y);
        if (gap > bestGap) [best, bestGap] = [i, gap];
        if (gap >= 9) break;
      }
      return best;
    }

    addBug(kind, cell) {
      this.bugs.push({
        id: this.nextId++,
        kind,
        cell,
        next: -1,
        t: 0,
        speed: BUGS[kind].speed * this.settings.speed * (0.92 + this.random() * 0.16),
        hatch: 0.9, // crawling onto the page: can't move or hurt you yet
        wait: 0,
        leaves: kind === "ladybird" ? this.time + RULES.ladybirdStay : Infinity,
        gone: false,
      });
    }

    // Distance maps are shared by every bug and only worked out again when the
    // pen or the ink has changed.
    distances() {
      if (this.maps) return this.maps;
      const { pen, cols, rows } = this;
      const target = pen.next >= 0 ? pen.next : pen.cell;
      const inkOrNote = (i) => this.blocked[i] === 1 || this.isInk(i);
      const noteOnly = (i) => this.blocked[i] === 1;

      // Beetles aim a few squares in front of the pen to cut it off.
      let ahead = target;
      for (let i = 0; i < 5 && pen.dir && pen.next >= 0; i++) {
        const next = this.step(ahead, pen.dir);
        if (next < 0 || this.isInk(next)) break;
        ahead = next;
      }

      this.maps = {
        target,
        ahead,
        toPen: distancesFrom(target, cols, rows, inkOrNote),
        toAhead: distancesFrom(ahead, cols, rows, inkOrNote),
        throughInk: distancesFrom(target, cols, rows, noteOnly),
      };
      return this.maps;
    }

    mapFor(bug) {
      const maps = this.distances();
      if (bug.kind === "silverfish") return maps.throughInk;
      if (bug.kind === "beetle") {
        const toPen = maps.toPen[bug.cell];
        return toPen >= 0 && toPen <= 5 ? maps.toPen : maps.toAhead;
      }
      return maps.toPen;
    }

    moveBug(bug, dt) {
      if (this.time > bug.leaves) {
        bug.gone = true;
        this.emit("left", { at: this.positionOf(bug) });
        return;
      }
      if (bug.hatch > 0) {
        bug.hatch -= dt;
        return;
      }
      if (bug.wait > 0) {
        bug.wait -= dt;
        return;
      }
      // The pen has just inked the square this bug was stepping onto: turn back.
      if (
        bug.kind !== "silverfish" &&
        bug.next >= 0 &&
        bug.next !== this.pen.cell &&
        this.isInk(bug.next) &&
        !this.isInk(bug.cell)
      ) {
        [bug.cell, bug.next] = [bug.next, bug.cell];
        bug.t = 1 - bug.t;
      }
      if (bug.next < 0) {
        bug.next = this.chooseBugStep(bug);
        if (bug.next < 0) {
          bug.wait = 0.12;
          return;
        }
      }
      bug.t += bug.speed * dt;
      if (bug.t < 1) return;
      bug.cell = bug.next;
      bug.next = -1;
      bug.t = 0;
      if (bug.kind === "silverfish" && this.isInk(bug.cell)) {
        this.eatInk(bug.cell);
        bug.wait = 0.3;
      }
    }

    chooseBugStep(bug) {
      const { target } = this.distances();
      const taken = new Set();
      for (const other of this.bugs) {
        if (other !== bug) taken.add(other.next >= 0 ? other.next : other.cell);
      }
      const options = [];
      eachNeighbour(bug.cell, this.cols, this.rows, (i) => {
        if (this.blocked[i] || taken.has(i)) return;
        if (i === target && this.safe) return; // keep off a pen that can't be caught
        if (this.isInk(i) && bug.kind !== "silverfish" && i !== target) return;
        options.push(i);
      });
      if (!options.length) return -1;

      if (bug.kind === "ladybird") return this.fleeStep(options);

      const map = this.mapFor(bug);
      const here = map[bug.cell] < 0 ? Infinity : map[bug.cell];
      let best = -1;
      let bestScore = Infinity;
      for (const i of options) {
        if (map[i] < 0 || map[i] > here) continue;
        const score = map[i] + this.random() * 0.5; // random tie-break
        if (score < bestScore) [best, bestScore] = [i, score];
      }
      if (best >= 0) return best;
      // Walled in by ink: wander about inside the trap.
      return here === Infinity ? options[(this.random() * options.length) | 0] : -1;
    }

    // Ladybirds use a distance map the other way round: towards bigger numbers.
    // They stay off the rim of the page, where no loop could reach them.
    fleeStep(options) {
      const { throughInk } = this.distances();
      let best = -1;
      let bestScore = -Infinity;
      for (const i of options) {
        const { x, y } = this.pointOf(i);
        if (x < 2 || y < 2 || x >= this.cols - 2 || y >= this.rows - 2) continue;
        const score = throughInk[i] + this.random() * 2.5;
        if (score > bestScore) [best, bestScore] = [i, score];
      }
      return best;
    }

    checkCaught() {
      if (this.safe) return;
      const pen = this.positionOf(this.pen);
      const biter = this.bugs.find((bug) => {
        if (bug.kind === "ladybird" || bug.hatch > 0) return false;
        const at = this.positionOf(bug);
        return Math.hypot(at.x - pen.x, at.y - pen.y) < 0.6;
      });
      if (biter) this.losePen("bug");
    }

    // `reason` is "bug" (caught) or "turns" (none left).
    losePen(reason) {
      const pen = this.positionOf(this.pen);
      this.lives--;
      this.turnsLeft = this.settings.turns ?? Infinity; // the next pen is a fresh one
      if (this.pen.next < 0) {
        // Standing still, so the new pen sets off afresh, for free.
        this.pen.dir = null;
        this.pen.queue = [];
      }
      this.safeUntil = this.time + RULES.safeTime;
      this.clearInk();
      // Clear some space so you are not caught again straight away.
      this.bugs = this.bugs.filter((bug) => {
        const at = this.positionOf(bug);
        return Math.hypot(at.x - pen.x, at.y - pen.y) > 4;
      });
      this.emit("hit", { at: pen, lives: this.lives, reason, turns: this.settings.turns });
      if (this.lives <= 0) this.finish(false);
    }

    finish(won) {
      this.phase = "over";
      this.bugs = won ? [] : this.bugs;
      this.emit("over", {
        won,
        score: this.score,
        grade: gradeFor(this.score),
        page: this.page,
        squashed: this.squashed,
        bestLoop: this.bestLoop,
      });
    }
  }

  RedPen.Game = Game;
  RedPen.RULES = RULES;
  RedPen.DIRECTIONS = DIRECTIONS;
  RedPen.LEVELS = LEVELS;
  RedPen.pointsFor = pointsFor;
  RedPen.gradeFor = gradeFor;
})(globalThis);

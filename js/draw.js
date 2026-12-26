// Everything you see on the page. It reads the game and never changes the rules or
// the score. The one thing it adds is `bug.angle`, so bugs can turn smoothly.

(function (root) {
  const RedPen = (root.RedPen = root.RedPen || {});
  const { eachNeighbour, write, textWidth, RULES } = RedPen;

  const COLOURS = {
    paper: "#fbfcfa",
    square: "#c3d6e6",
    red: "#d01f2e",
    pencil: "#59616a",
    ant: "#22304f",
    beetle: "#1f6b52",
    silverfish: "#7b8794",
    ladybird: "#e8940c",
    note: "#ffe27a",
  };

  class Artist {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.marks = document.createElement("canvas"); // red ticks that stay on the page
      this.calm = root.matchMedia("(prefers-reduced-motion: reduce)").matches;
      this.showWorking = false;
      this.effects = [];
      this.shake = 0;
      this.clock = 0;
    }

    // ---------- size ----------

    resize(cols, rows, maxWidth, maxHeight) {
      const ratio = Math.min(root.devicePixelRatio || 1, 2);
      const cell = Math.max(4, Math.floor(Math.min(maxWidth / cols, maxHeight / rows)));
      const old = this.marks.width ? this.copy(this.marks) : null;
      this.cell = cell;
      this.cols = cols;
      this.rows = rows;
      this.ratio = ratio;
      for (const c of [this.canvas, this.marks]) {
        c.width = cols * cell * ratio;
        c.height = rows * cell * ratio;
      }
      this.canvas.style.width = cols * cell + "px";
      this.canvas.style.height = rows * cell + "px";
      if (old) this.marks.getContext("2d").drawImage(old, 0, 0, this.marks.width, this.marks.height);
      this.numbers = new Map();
    }

    copy(canvas) {
      const twin = document.createElement("canvas");
      twin.width = canvas.width;
      twin.height = canvas.height;
      twin.getContext("2d").drawImage(canvas, 0, 0);
      return twin;
    }

    cleanPage() {
      this.marks.getContext("2d").clearRect(0, 0, this.marks.width, this.marks.height);
      this.effects = [];
    }

    // Middle of a square, in pixels.
    px({ x, y }) {
      return [(x + 0.5) * this.cell, (y + 0.5) * this.cell];
    }

    // ---------- reactions to the game ----------

    onEvent(name, e) {
      if (name === "page") this.cleanPage();
      if (name === "capture") {
        this.add("wash", 0.7, e);
        this.add("points", 1.1, e);
        e.spots.forEach((at, i) => this.add("splat", 0.45, { at, delay: i * 0.06, seed: i }));
        for (const at of e.spots) this.tick(at);
      }
      if (name === "hit") {
        this.add("blot", 0.8, e);
        if (!this.calm) this.shake = 0.28;
      }
      if (name === "eat") this.add("crumbs", 0.4, { at: this.pointOf(e.cell) });
      if (name === "cleared") this.add("turn", RULES.pageTurnTime, {});
    }

    add(kind, life, data) {
      this.effects.push({ ...data, kind, life, age: 0 });
    }

    pointOf(i) {
      return { x: i % this.cols, y: (i / this.cols) | 0 };
    }

    // A faint marker's tick that stays until the page is turned.
    tick(at) {
      const ctx = this.marks.getContext("2d");
      const [x, y] = this.px(at);
      const s = this.cell * 0.5;
      ctx.save();
      ctx.scale(this.ratio, this.ratio);
      ctx.globalAlpha = 0.22;
      ctx.strokeStyle = COLOURS.red;
      ctx.lineWidth = this.cell * 0.09;
      ctx.lineCap = ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(x - s * 0.6, y);
      ctx.lineTo(x - s * 0.1, y + s * 0.6);
      ctx.lineTo(x + s, y - s * 0.8);
      ctx.stroke();
      ctx.restore();
    }

    // ---------- one frame ----------

    draw(game, dt) {
      const { ctx, cell } = this;
      this.clock += dt;
      for (const fx of this.effects) fx.age += dt;
      // The clean sheet ("turn") stays until the next page starts and clears it.
      this.effects = this.effects.filter((fx) => fx.kind === "turn" || fx.age < fx.life + (fx.delay || 0));
      this.shake = Math.max(0, this.shake - dt);

      ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
      if (this.shake > 0) {
        const push = (this.shake / 0.28) ** 2 * cell * 0.3;
        ctx.translate((Math.random() - 0.5) * push, (Math.random() - 0.5) * push);
      }
      this.drawPaper(game);
      if (this.showWorking) this.drawWorking(game);
      this.drawEffects(["wash", "crumbs"]);
      this.drawTrail(game.trail, (mark) => (mark.eaten ? 0 : (mark.dries - game.time) / RULES.inkLife));
      for (const bug of game.bugs) this.drawBug(bug, game);
      this.drawEffects(["splat", "blot"]);
      if (game.phase !== "over") this.drawPen(game);
      this.drawEffects(["points", "turn"]);
    }

    drawPaper(game) {
      const { ctx, cell, cols, rows } = this;
      ctx.fillStyle = COLOURS.paper;
      ctx.fillRect(-cell, -cell, (cols + 2) * cell, (rows + 2) * cell);
      ctx.strokeStyle = COLOURS.square;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let c = 0; c <= cols; c++) {
        ctx.moveTo(c * cell + 0.5, 0);
        ctx.lineTo(c * cell + 0.5, rows * cell);
      }
      for (let r = 0; r <= rows; r++) {
        ctx.moveTo(0, r * cell + 0.5);
        ctx.lineTo(cols * cell, r * cell + 0.5);
      }
      ctx.stroke();
      ctx.drawImage(this.marks, 0, 0, cols * cell, rows * cell);

      for (const n of game.notes) {
        const [x, y, w, h] = [n.c * cell, n.r * cell, n.w * cell, n.h * cell];
        ctx.fillStyle = "rgba(40, 50, 60, .16)";
        ctx.fillRect(x + 3, y + 4, w, h);
        ctx.fillStyle = COLOURS.note;
        ctx.fillRect(x + 1, y + 1, w - 1, h - 1);
        ctx.fillStyle = "rgba(120, 90, 0, .13)";
        ctx.fillRect(x + 1, y + 1, w - 1, cell * 0.32);
        ctx.strokeStyle = "rgba(90, 75, 20, .45)";
        ctx.lineWidth = Math.max(1, cell * 0.05);
        ctx.beginPath();
        for (let line = 0.8; line < n.h - 0.25; line += 0.45) {
          ctx.moveTo(x + cell * 0.3, y + line * cell);
          ctx.lineTo(x + w - cell * (line > n.h - 0.8 ? 0.9 : 0.3), y + line * cell);
        }
        ctx.stroke();
      }
    }

    // "Show working": the distance from the pen in every square, and the path
    // each bug is following.
    drawWorking(game) {
      if (game.phase !== "playing") return;
      const { ctx, cell, cols, rows } = this;
      const maps = game.distances();
      const map = maps.toPen;
      for (let i = 0; i < map.length; i++) {
        if (map[i] <= 0) continue;
        const { x, y } = this.pointOf(i);
        ctx.globalAlpha = Math.max(0.42, 0.95 - map[i] * 0.03);
        ctx.drawImage(this.numberPicture(map[i]), x * cell, y * cell, cell, cell);
      }
      ctx.globalAlpha = 0.75;
      ctx.strokeStyle = COLOURS.pencil;
      ctx.lineWidth = Math.max(1.5, cell * 0.07);
      ctx.setLineDash([cell * 0.22, cell * 0.2]);
      for (const bug of game.bugs) {
        if (bug.kind === "ladybird" || bug.hatch > 0) continue;
        const steps = game.mapFor(bug);
        let here = bug.next >= 0 ? bug.next : bug.cell;
        if (steps[here] < 0) continue;
        ctx.beginPath();
        ctx.moveTo(...this.px(game.positionOf(bug)));
        ctx.lineTo(...this.px(this.pointOf(here)));
        while (steps[here] > 0) {
          let closer = here;
          eachNeighbour(here, cols, rows, (n) => {
            if (steps[n] >= 0 && steps[n] < steps[closer]) closer = n;
          });
          if (closer === here) break;
          here = closer;
          ctx.lineTo(...this.px(this.pointOf(here)));
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }

    // Drawing hundreds of handwritten numbers every frame would be slow, so each
    // number is drawn once and kept as a picture.
    numberPicture(n) {
      if (!this.numbers.has(n)) {
        const pic = document.createElement("canvas");
        pic.width = pic.height = this.cell * this.ratio;
        const ctx = pic.getContext("2d");
        ctx.scale(this.ratio, this.ratio);
        ctx.strokeStyle = COLOURS.pencil;
        ctx.lineWidth = Math.max(1, this.cell * 0.045);
        const size = this.cell * 0.42;
        const text = String(n);
        write(ctx, text, (this.cell - textWidth(text) * size) / 2, (this.cell - size) / 2, size);
        this.numbers.set(n, pic);
      }
      return this.numbers.get(n);
    }

    // `strength(mark)` is how wet each bit of ink still is, from 1 down to 0.
    drawTrail(trail, strength) {
      const { ctx, cell } = this;
      ctx.strokeStyle = COLOURS.red;
      ctx.lineCap = "round";
      for (let i = 0; i < trail.length; i++) {
        const wet = strength(trail[i]);
        if (wet <= 0) continue;
        const [x, y] = this.px(this.pointOf(trail[i].cell));
        // Ink that is about to dry gets thinner and paler, as a warning.
        const fresh = Math.min(1, wet * 3.2);
        ctx.globalAlpha = 0.25 + 0.75 * fresh;
        ctx.lineWidth = cell * (0.12 + 0.16 * fresh);
        ctx.beginPath();
        ctx.moveTo(x, y);
        const next = trail[i + 1];
        if (next && !next.eaten) ctx.lineTo(...this.px(this.pointOf(next.cell)));
        else ctx.lineTo(x, y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    drawPen(game) {
      const { ctx, cell } = this;
      const { pen, trail } = game;
      const [x, y] = this.px(game.positionOf(pen));
      // Join the pen tip to the newest ink.
      if (trail.length && pen.next >= 0 && game.phase === "playing") {
        ctx.strokeStyle = COLOURS.red;
        ctx.lineWidth = cell * 0.28;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(...this.px(this.pointOf(pen.cell)));
        ctx.lineTo(x, y);
        ctx.stroke();
      }
      // Blink while safe after being caught.
      if (game.safe && Math.floor(game.time * 8) % 2) ctx.globalAlpha = 0.35;
      const lean = { left: 0.12, right: -0.12 }[pen.dir] || 0;
      this.penShape(x, y, cell, Math.PI / 4 + lean);
      ctx.globalAlpha = 1;
      if (game.settings.turns && game.phase === "playing") this.drawTurns(game.turnsLeft, x, y);
    }

    // Turns left, written beside the pen so you never have to look away from it.
    drawTurns(left, x, y) {
      const { ctx, cell } = this;
      const text = String(left);
      const size = cell * 0.8;
      const width = textWidth(text) * size;
      const tx = x + cell * 0.55 + width > this.cols * cell ? x - cell * 0.55 - width : x + cell * 0.55;
      const ty = Math.min(y + cell * 0.35, this.rows * cell - size - 3);
      ctx.strokeStyle = COLOURS.paper;
      ctx.lineWidth = size * 0.38;
      write(ctx, text, tx, ty, size);
      ctx.strokeStyle = left <= 3 ? COLOURS.red : COLOURS.ant;
      ctx.lineWidth = size * 0.13;
      write(ctx, text, tx, ty, size);
    }

    // A red ballpoint with its tip at (x, y).
    penShape(x, y, size, angle) {
      const { ctx } = this;
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = COLOURS.red;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.2, 0, 7);
      ctx.fill();
      ctx.rotate(angle);
      const w = size * 0.23;
      ctx.fillStyle = "rgba(30, 40, 50, .13)";
      ctx.fillRect(w * 0.6, -size * 2.35, w * 2, size * 1.9);
      ctx.fillStyle = "#c9cdd1"; // metal tip
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(w, -size * 0.6);
      ctx.lineTo(-w, -size * 0.6);
      ctx.fill();
      ctx.fillStyle = COLOURS.red;
      ctx.fillRect(-w, -size * 1.95, w * 2, size * 1.4);
      ctx.fillStyle = "#a01320";
      ctx.fillRect(-w, -size * 2.45, w * 2, size * 0.55);
      ctx.fillStyle = "rgba(255, 255, 255, .4)";
      ctx.fillRect(-w * 0.55, -size * 1.85, w * 0.4, size * 1.2);
      ctx.restore();
    }

    // ---------- bugs ----------

    drawBug(bug, game) {
      const { ctx, cell } = this;
      const [x, y] = this.px(game.positionOf(bug));
      // Turn smoothly towards the square it is heading for.
      if (bug.next >= 0) {
        const a = this.pointOf(bug.cell);
        const b = this.pointOf(bug.next);
        const want = Math.atan2(b.y - a.y, b.x - a.x);
        if (bug.angle === undefined) bug.angle = want;
        const turn = Math.atan2(Math.sin(want - bug.angle), Math.cos(want - bug.angle));
        bug.angle += turn * 0.25;
      }
      const grown = bug.hatch > 0 ? 1 - bug.hatch / 0.9 : 1;
      const leaving = bug.leaves - game.time < 2 && Math.floor(game.time * 6) % 2;
      ctx.save();
      ctx.globalAlpha = leaving ? 0.4 : 0.35 + 0.65 * grown;
      ctx.translate(x, y);
      ctx.rotate(bug.angle || 0);
      ctx.scale(cell * (0.4 + 0.6 * grown), cell * (0.4 + 0.6 * grown));
      const walk = bug.next >= 0 && !this.calm ? Math.sin(this.clock * bug.speed * 7 + bug.id) : 0;
      this.bugShape(bug.kind, walk);
      ctx.restore();
    }

    // Drawn facing right, about one square big.
    bugShape(kind, walk = 0) {
      const { ctx } = this;
      const blob = (x, y, rx, ry) => {
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, 0, 0, 7);
        ctx.fill();
      };
      const line = (...points) => {
        ctx.beginPath();
        points.forEach(([x, y]) => ctx.lineTo(x, y));
        ctx.stroke();
      };
      ctx.fillStyle = ctx.strokeStyle = COLOURS[kind];
      ctx.lineCap = ctx.lineJoin = "round";
      ctx.lineWidth = 0.06;

      const legs = (reach, spread) => {
        for (const side of [-1, 1]) {
          for (const i of [-1, 0, 1]) {
            const swing = walk * 0.09 * (i === 0 ? -side : side);
            line([i * 0.1, 0], [i * spread + swing, side * reach * 0.7], [i * spread * 1.5 + swing, side * reach]);
          }
        }
      };

      if (kind === "ant") {
        legs(0.42, 0.17);
        line([0.36, -0.06], [0.52, -0.2]);
        line([0.36, 0.06], [0.52, 0.2]);
        blob(-0.3, 0, 0.21, 0.16);
        blob(0.02, 0, 0.13, 0.1);
        blob(0.28, 0, 0.14, 0.13);
      } else if (kind === "beetle") {
        ctx.lineWidth = 0.075;
        legs(0.48, 0.2);
        line([0.4, -0.05], [0.56, -0.14], [0.6, -0.02]); // pincers
        line([0.4, 0.05], [0.56, 0.14], [0.6, 0.02]);
        blob(0.3, 0, 0.16, 0.2);
        blob(-0.08, 0, 0.36, 0.32);
        ctx.strokeStyle = "rgba(255, 255, 255, .65)";
        ctx.lineWidth = 0.045;
        line([-0.42, 0], [0.18, 0]);
        line([0.18, -0.26], [0.18, 0.26]);
      } else if (kind === "silverfish") {
        ctx.lineWidth = 0.05;
        const flick = walk * 0.07;
        line([-0.3, 0], [-0.62, flick]);
        line([-0.3, 0], [-0.56, -0.2 + flick]);
        line([-0.3, 0], [-0.56, 0.2 + flick]);
        line([0.36, -0.05], [0.6, -0.2 - flick]);
        line([0.36, 0.05], [0.6, 0.2 + flick]);
        ctx.beginPath();
        ctx.moveTo(-0.42, 0);
        ctx.quadraticCurveTo(0.1, -0.34, 0.4, -0.12);
        ctx.quadraticCurveTo(0.5, 0, 0.4, 0.12);
        ctx.quadraticCurveTo(0.1, 0.34, -0.42, 0);
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 255, 255, .75)";
        for (const x of [-0.18, 0, 0.18]) line([x, -0.13], [x + 0.03, 0], [x, 0.13]);
      } else {
        ctx.strokeStyle = "#2b2b2b";
        legs(0.42, 0.18);
        ctx.fillStyle = "#2b2b2b";
        blob(0.28, 0, 0.17, 0.2);
        ctx.fillStyle = COLOURS.ladybird;
        blob(-0.04, 0, 0.34, 0.32);
        ctx.lineWidth = 0.04;
        line([-0.38, 0], [0.28, 0]);
        ctx.fillStyle = "#2b2b2b";
        for (const [x, y] of [[-0.16, 0.15], [-0.16, -0.15], [0.09, 0.14], [0.09, -0.14]]) blob(x, y, 0.06, 0.06);
      }
    }

    // ---------- effects ----------

    drawEffects(kinds) {
      for (const fx of this.effects) {
        if (!kinds.includes(fx.kind)) continue;
        let t = (fx.age - (fx.delay || 0)) / fx.life;
        if (fx.kind === "turn") t = Math.min(1, t);
        if (t >= 0 && t <= 1) this[fx.kind + "Effect"](fx, t);
      }
      this.ctx.globalAlpha = 1;
    }

    // The inside of a closed loop fills with red, then fades.
    washEffect(fx, t) {
      const { ctx, cell } = this;
      ctx.fillStyle = COLOURS.red;
      ctx.globalAlpha = 0.3 * (1 - t) ** 2;
      for (const i of fx.cells) {
        const { x, y } = this.pointOf(i);
        ctx.fillRect(x * cell, y * cell, cell, cell);
      }
      this.drawTrail(fx.trail, (mark) => (mark.eaten ? 0 : (1 - t) * 0.6));
    }

    splatEffect(fx, t) {
      const { ctx, cell } = this;
      const [x, y] = this.px(fx.at);
      const grow = 1 - (1 - t) ** 3;
      ctx.globalAlpha = 1 - t * t;
      ctx.strokeStyle = COLOURS.red;
      ctx.lineCap = "round";
      ctx.lineWidth = cell * 0.13 * (1 - t) + 1;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + fx.seed;
        const near = cell * (0.25 + grow * 0.45);
        const far = near + cell * 0.38 * (1 - t);
        ctx.moveTo(x + Math.cos(a) * near, y + Math.sin(a) * near);
        ctx.lineTo(x + Math.cos(a) * far, y + Math.sin(a) * far);
      }
      ctx.stroke();
    }

    pointsEffect(fx, t) {
      const { ctx, cell } = this;
      const text = "+" + fx.points;
      const middle = fx.spots.reduce((m, p) => ({ x: m.x + p.x / fx.count, y: m.y + p.y / fx.count }), { x: 0, y: 0 });
      const size = cell * Math.min(1.1 + fx.count * 0.22, 2.8);
      const width = textWidth(text) * size;
      let [x, y] = this.px(middle);
      x = Math.max(4, Math.min(this.cols * cell - width - 4, x - width / 2));
      y = Math.max(4, Math.min(this.rows * cell - size - 4, y - size - cell));
      ctx.globalAlpha = Math.min(1, (1 - t) * 3);
      const written = Math.min(1, t * 5);
      ctx.strokeStyle = COLOURS.paper;
      ctx.lineWidth = size * 0.3;
      write(ctx, text, x, y, size, written);
      ctx.strokeStyle = COLOURS.red;
      ctx.lineWidth = size * 0.11;
      write(ctx, text, x, y, size, written);
    }

    blotEffect(fx, t) {
      const { ctx, cell } = this;
      const [x, y] = this.px(fx.at);
      const grow = 1 - (1 - t) ** 4;
      ctx.globalAlpha = 0.85 * (1 - t);
      ctx.fillStyle = COLOURS.ant;
      ctx.beginPath();
      for (let i = 0; i <= 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        const wobble = 1 + 0.16 * Math.sin(a * 5 + 1) + 0.1 * Math.sin(a * 9);
        ctx.lineTo(x + Math.cos(a) * cell * 2 * grow * wobble, y + Math.sin(a) * cell * 2 * grow * wobble);
      }
      ctx.fill();
    }

    crumbsEffect(fx, t) {
      const { ctx, cell } = this;
      const [x, y] = this.px(fx.at);
      ctx.fillStyle = COLOURS.red;
      ctx.globalAlpha = 1 - t;
      for (let i = 0; i < 5; i++) {
        const a = i * 1.26 + 0.4;
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * cell * t * 0.7, y + Math.sin(a) * cell * t * 0.7, cell * 0.07, 0, 7);
        ctx.fill();
      }
    }

    // A big tick, then a clean sheet slides over the page.
    turnEffect(fx, t) {
      const { ctx, cell, cols, rows } = this;
      const [w, h] = [cols * cell, rows * cell];
      const s = Math.min(w, h) * 0.32;
      const drawn = Math.min(1, t / 0.3);
      ctx.strokeStyle = COLOURS.red;
      ctx.lineWidth = s * 0.1;
      ctx.lineCap = ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(w / 2 - s * 0.6, h / 2);
      const down = Math.min(1, drawn * 3);
      ctx.lineTo(w / 2 - s * 0.6 + s * 0.45 * down, h / 2 + s * 0.45 * down);
      if (drawn > 0.33) {
        const up = (drawn - 0.33) / 0.67;
        ctx.lineTo(w / 2 - s * 0.15 + s * up, h / 2 + s * 0.45 - s * 1.1 * up);
      }
      ctx.stroke();
      const slide = Math.max(0, (t - 0.6) / 0.4);
      if (!slide) return;
      ctx.fillStyle = COLOURS.paper;
      if (this.calm) {
        ctx.globalAlpha = slide;
        ctx.fillRect(0, 0, w, h);
        return;
      }
      const edge = w * (1 - slide ** 2 * (3 - 2 * slide));
      ctx.shadowColor = "rgba(30, 40, 50, .35)";
      ctx.shadowBlur = cell;
      ctx.fillRect(edge, -2, w + 2, h + 4);
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
    }
  }

  RedPen.Artist = Artist;
  RedPen.COLOURS = COLOURS;
})(globalThis);

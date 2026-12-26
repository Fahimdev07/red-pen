// Joins everything up: controls, screens, saved scores and the frame loop.

(function (root) {
  const { Game, Artist, Sound, COLOURS, LEVELS, write, textWidth } = root.RedPen;
  const $ = (id) => document.getElementById(id);

  // Saving can be switched off in private windows, so never rely on it.
  const saved = {
    get(key) {
      try { return localStorage.getItem("red-pen:" + key); } catch { return null; }
    },
    set(key, value) {
      try { localStorage.setItem("red-pen:" + key, value); } catch { /* carry on without it */ }
    },
  };

  const artist = new Artist($("page"));
  const sound = new Sound(saved.get("sound") !== "off");
  let best = Number(saved.get("best")) || 0;
  let bestBefore = best; // what it was when this game started
  // The score you had on reaching each page. A page you haven't reached has no
  // entry, so the length of this list is also how many pages are unlocked.
  let reached = readReached();
  let chosen = saved.get("finished") ? 1 : reached.length; // the page Start will open
  let game;
  let screen = "start"; // "start", "playing", "paused" or "over"
  let freeze = 0; // a short stop on big moments, so they land
  let result = null;
  let endTimer; // waits a moment before showing the end screen

  function readReached() {
    try {
      const list = JSON.parse(saved.get("pages"));
      const isScore = (n) => Number.isInteger(n) && n >= 0;
      const fine = Array.isArray(list) && list.length > 0 && list.every(isScore);
      return fine ? list.slice(0, LEVELS.length) : [0];
    } catch {
      return [0];
    }
  }

  // ---------- starting and stopping ----------

  function newGame() {
    // 15 squares across the short side. The long side has as many as fit, within
    // limits, so the game is about as hard on a phone as on a laptop.
    const { clientWidth, clientHeight } = $("board");
    const long = (longSide, shortSide) =>
      Math.max(20, Math.min(28, Math.floor((longSide / shortSide) * 15)));
    const [cols, rows] =
      clientHeight > clientWidth
        ? [15, long(clientHeight, clientWidth)]
        : [long(clientWidth, clientHeight), 15];
    freeze = 0;
    clearTimeout(endTimer);
    bestBefore = best;
    // Size the drawing first: the game announces page 1 as soon as it is made.
    artist.cols = cols;
    artist.rows = rows;
    game = new Game({ cols, rows, emit: onEvent, page: chosen, score: reached[chosen - 1] });
    fit();
    artist.cleanPage();
  }

  function show(name) {
    screen = name;
    for (const id of ["start", "paused", "over"]) $(id).hidden = id !== name;
    $("pause").disabled = name !== "playing" && name !== "paused";
    document.body.classList.toggle("playing", name === "playing");
    if (name !== "playing") freeMouse();
    // With only page 1 unlocked, there is nothing to choose yet.
    $("choose").hidden = $("leave").hidden = reached.length < 2;
    showLabels();
    const main = $(name)?.querySelector(".main");
    if (main) main.focus({ preventScroll: true });
    else document.activeElement?.blur();
  }

  function showPicker() {
    $("picker").hidden = reached.length < 2;
    $("play").textContent = chosen === 1 ? "Start" : `Start page ${chosen}`;
    $("pages").replaceChildren(...LEVELS.map((level, i) => {
      const b = document.createElement("button");
      b.textContent = i + 1;
      b.disabled = i >= reached.length;
      b.setAttribute("aria-label", `Page ${i + 1}${b.disabled ? ", locked" : ""}`);
      b.setAttribute("aria-pressed", i + 1 === chosen);
      b.onclick = () => {
        chosen = i + 1;
        newGame();
        showPicker();
        $("pages").children[i].focus();
      };
      return b;
    }));
  }

  let hintTimer;
  function showHint(text) {
    $("hint").textContent = text;
    $("hint").classList.add("show");
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => $("hint").classList.remove("show"), 3200);
  }

  function play() {
    sound.wake();
    newGame();
    show("playing");
    lockMouse();
  }

  function togglePause() {
    if (screen === "playing") show("paused");
    else if (screen === "paused") {
      sound.wake();
      show("playing");
      lockMouse();
    }
  }

  function onEvent(name, e) {
    artist.onEvent(name, e);
    sound.onEvent(name, e);
    if (name === "capture" && e.count > 1) freeze = Math.min(0.05 + e.count * 0.02, 0.16);
    // Save a new best straight away, so closing the tab can't lose it.
    if (name === "capture" && game.score > best) saved.set("best", (best = game.score));
    if (name === "hit") freeze = 0.22;
    if (name === "page") {
      showHint(`Page ${e.page}. ${e.hint}`);
      // Keep your best score on reaching each page, so a retry starts from there.
      reached[e.page - 1] = Math.max(reached[e.page - 1] || 0, e.score);
      saved.set("pages", JSON.stringify(reached));
      chosen = e.page;
    }
    if (name === "hit" && e.lives > 0) {
      if (e.reason === "turns") showHint(`Out of turns! Here is a new pen with ${e.turns} more`);
      else if (e.turns) showHint(`New pen, ${e.turns} turns`);
    }
    if (name === "over") {
      result = e;
      const record = e.score > bestBefore;
      if (e.won) {
        saved.set("finished", "yes");
        chosen = 1;
      }
      endTimer = setTimeout(() => finish(record), e.won ? 200 : 900);
    }
  }

  function finish(record) {
    const s = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
    $("result").textContent =
      (result.won ? "You finished the notebook! " : "") +
      `${result.score} points${record ? ", your best yet" : ""}`;
    $("again").textContent = result.won ? "Play again" : `Retry page ${result.page}`;
    $("details").textContent =
      `You circled ${s(result.squashed, "bug")} ` +
      (result.won ? `and cleared all ${LEVELS.length} pages. ` : `and reached page ${result.page} of ${LEVELS.length}. `) +
      (result.bestLoop > 1
        ? `Your biggest circle held ${result.bestLoop}.`
        : "Try catching two or more in one circle: it scores far more.");
    $("copy").textContent = "Copy result";
    $("grade").setAttribute("aria-label", "Grade " + result.grade.replace("+", " plus"));
    gradeAge = 0;
    show("over");
  }

  // ---------- controls ----------

  const KEYS = {
    ArrowUp: "up", KeyW: "up",
    ArrowRight: "right", KeyD: "right",
    ArrowDown: "down", KeyS: "down",
    ArrowLeft: "left", KeyA: "left",
  };

  addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const dir = KEYS[e.code];
    if (dir && screen === "playing") {
      e.preventDefault();
      if (!e.repeat) game.steer(dir);
    } else if (e.repeat) {
      return;
    } else if (e.code === "KeyP") togglePause();
    // Esc only ever pauses. It also frees the mouse, which pauses by itself, so if
    // Esc could resume as well, one press might do both.
    else if (e.code === "Escape" && screen === "playing") togglePause();
    else if (e.code === "KeyX") toggleWorking();
    else if (e.code === "KeyM") toggleSound();
  });

  // Adds a small movement to a slide. Once the slide is long enough, it steers the
  // pen and starts again from zero, so one long slide can keep turning.
  function slide(sofar, dx, dy, distance) {
    sofar.x += dx;
    sofar.y += dy;
    const { x, y } = sofar;
    if (Math.max(Math.abs(x), Math.abs(y)) < distance) return;
    if (Math.abs(x) > Math.abs(y)) game.steer(x > 0 ? "right" : "left");
    else game.steer(y > 0 ? "down" : "up");
    sofar.x = sofar.y = 0;
  }

  // While you play, the mouse pointer is hidden and locked to the page, so it can't
  // wander off. Browsers only allow this straight after a click or key press, and
  // can refuse. If they do, sliding still works, just without the lock.
  const hasMouse = matchMedia("(pointer: fine)").matches;

  function lockMouse() {
    if (!hasMouse || document.pointerLockElement) return;
    try {
      $("board").requestPointerLock?.()?.catch(() => {});
    } catch { /* play on without the lock */ }
  }

  function freeMouse() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  document.addEventListener("pointerlockchange", () => {
    if (document.pointerLockElement) {
      if (screen !== "playing") freeMouse(); // paused before the lock arrived
    } else if (screen === "playing") togglePause(); // Esc was pressed
  });

  // Mouse: just slide it, no click needed. It works anywhere in the window.
  let mouse = null;
  addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    if (screen !== "playing") {
      mouse = null;
      return;
    }
    // After a short rest, start a new slide, so tiny drifts don't add up to a turn.
    if (!mouse || e.timeStamp - mouse.time > 150) mouse = { x: 0, y: 0 };
    mouse.time = e.timeStamp;
    slide(mouse, e.movementX, e.movementY, 22);
  });

  // Touch: swipe anywhere on the page. You can keep your finger down and keep turning.
  let finger = null;
  $("board").addEventListener("pointerdown", (e) => {
    if (screen !== "playing") return;
    if (e.pointerType === "mouse") return lockMouse(); // if it was refused before, try again
    if (finger) return;
    finger = { id: e.pointerId, x: 0, y: 0, lastX: e.clientX, lastY: e.clientY };
    $("board").setPointerCapture(e.pointerId);
  });
  $("board").addEventListener("pointermove", (e) => {
    if (!finger || e.pointerId !== finger.id || screen !== "playing") return;
    slide(finger, e.clientX - finger.lastX, e.clientY - finger.lastY, 16);
    finger.lastX = e.clientX;
    finger.lastY = e.clientY;
  });
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) {
    $("board").addEventListener(name, (e) => {
      if (finger && e.pointerId === finger.id) finger = null;
    });
  }

  function toggleWorking() {
    artist.showWorking = !artist.showWorking;
    $("working").setAttribute("aria-pressed", artist.showWorking);
    artist.draw(game, 0); // so it shows while paused too
  }

  function toggleSound() {
    sound.on = !sound.on;
    saved.set("sound", sound.on ? "on" : "off");
    showLabels();
  }

  // With a mouse, the buttons also show their keys, because the pointer is locked.
  function showLabels() {
    const label = (id, text, key) => {
      const hint = document.createElement("span");
      hint.className = "key";
      hint.textContent = ` (${key})`;
      $(id).replaceChildren(text, ...(hasMouse ? [hint] : []));
    };
    label("working", "Show working", "X");
    label("sound", sound.on ? "Sound on" : "Sound off", "M");
    if (screen === "paused") label("pause", "Resume", "P");
    else label("pause", "Pause", "Esc");
  }

  $("play").onclick = play;
  $("again").onclick = play;
  for (const id of ["choose", "leave"]) {
    $(id).onclick = () => {
      newGame();
      showPicker();
      show("start");
    };
  }
  $("resume").onclick = togglePause;
  // Clicked buttons give up focus, so Space or Enter can't press them mid-game.
  const button = (id, action) => {
    $(id).onclick = () => {
      action();
      if (screen === "playing") $(id).blur();
    };
  };
  button("pause", togglePause);
  button("working", toggleWorking);
  button("sound", toggleSound);

  $("copy").onclick = async () => {
    const text = `Red Pen: grade ${result.grade}, ${result.score} points, ${result.won ? "finished all" : "reached page"} ${result.page}${result.won ? " pages" : ""}, biggest circle ${result.bestLoop}`;
    try {
      await navigator.clipboard.writeText(text);
      $("copy").textContent = "Copied";
    } catch {
      $("copy").textContent = "Couldn't copy";
    }
  };

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && screen === "playing") togglePause();
  });
  addEventListener("blur", () => {
    if (screen === "playing") togglePause();
  });

  // ---------- the title and the grade, written live ----------

  let titleAge = 0;
  let gradeAge = 0;

  function prepare(canvas) {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const { clientWidth: w, clientHeight: h } = canvas;
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = COLOURS.red;
    return { ctx, w, h };
  }

  // A hand-drawn ring that overshoots a little, like a real one.
  function ring(ctx, x, y, rx, ry, amount) {
    ctx.beginPath();
    const end = amount * (Math.PI * 2 + 0.5);
    for (let a = 0; a <= end; a += 0.08) {
      const drift = 1 + 0.045 * (a / Math.PI - 1);
      ctx.lineTo(x + Math.cos(a - 2) * rx * drift, y + Math.sin(a - 2) * ry * drift);
    }
    ctx.stroke();
  }

  function drawTitle() {
    const { ctx, w, h } = prepare($("title"));
    const t = artist.calm ? 9 : titleAge;
    const size = Math.min(h * 0.62, w / (textWidth("Red Pen") + 1.9));
    const x = (w - (textWidth("Red Pen") + 1.5) * size) / 2;
    const y = (h - size) / 2;
    ctx.lineWidth = size * 0.1;
    write(ctx, "Red Pen", x, y, size, Math.min(1, t / 1.3));
    // Then it circles a bug.
    const bx = x + (textWidth("Red Pen") + 0.95) * size;
    const by = y + size * 0.62;
    const own = artist.ctx;
    artist.ctx = ctx;
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(-2.6);
    ctx.scale(size * 0.62, size * 0.62);
    artist.bugShape("ant", artist.calm || t > 2 ? 0 : Math.sin(t * 22));
    ctx.restore();
    artist.ctx = own;
    if (t > 1.5) {
      ctx.strokeStyle = COLOURS.red;
      ctx.lineWidth = size * 0.07;
      ring(ctx, bx, by, size * 0.5, size * 0.46, Math.min(1, (t - 1.5) / 0.5));
    }
  }

  function drawGrade() {
    const { ctx, w, h } = prepare($("grade"));
    const t = artist.calm ? 9 : gradeAge;
    const size = h * 0.5;
    ctx.lineWidth = size * 0.1;
    write(ctx, result.grade, (w - textWidth(result.grade) * size) / 2, (h - size) / 2, size, Math.min(1, t / 0.45));
    if (t > 0.55) {
      ctx.lineWidth = size * 0.06;
      ring(ctx, w / 2, h / 2, h * 0.52, h * 0.42, Math.min(1, (t - 0.55) / 0.4));
    }
  }

  // ---------- the frame loop ----------

  function fit() {
    const { clientWidth, clientHeight } = $("board");
    artist.resize(game.cols, game.rows, clientWidth, clientHeight);
    $("sheet").style.setProperty("--page-width", artist.canvas.style.width);
  }

  function showFacts() {
    const facts = { score: game.score, best: Math.max(best, game.score), number: game.page };
    for (const id in facts) {
      if ($(id).textContent !== String(facts[id])) $(id).textContent = facts[id];
    }
    const limited = Boolean(game.settings.turns);
    if ($("turns-left").hidden === limited) {
      $("turns-left").hidden = !limited;
      $("sheet").classList.toggle("limited", limited);
    }
    if (limited && $("turns").textContent !== String(game.turnsLeft)) {
      $("turns").textContent = game.turnsLeft;
      $("turns-left").classList.toggle("low", game.turnsLeft <= 3);
    }
    const left = Math.max(0, game.settings.quota - game.pageSquashed);
    if ($("left").textContent !== String(left)) $("left").textContent = left;
    if ($("lives").dataset.count !== String(game.lives)) {
      $("lives").dataset.count = game.lives;
      $("lives").setAttribute("aria-label", `${game.lives} ${game.lives === 1 ? "pen" : "pens"} left`);
      $("lives").replaceChildren(...Array.from({ length: game.lives }, () => document.createElement("i")));
    }
  }

  const STEP = 1 / 120;
  let before = performance.now();
  let owed = 0;

  function frame(now) {
    const dt = Math.min((now - before) / 1000, 0.1);
    before = now;
    if (freeze > 0) freeze -= dt;
    else if (screen === "playing") {
      // Always move in equal small steps, so the game plays the same on any screen.
      owed += dt;
      while (owed >= STEP && freeze <= 0) {
        game.update(STEP);
        owed -= STEP;
      }
    }
    if (screen !== "paused") artist.draw(game, dt);
    if (screen === "start") {
      titleAge += dt;
      drawTitle();
    }
    if (screen === "over") {
      gradeAge += dt;
      drawGrade();
    }
    showFacts();
    requestAnimationFrame(frame);
  }

  new ResizeObserver(() => {
    if (!game) return;
    // Before a game starts, the page can still change shape to suit the window.
    if (screen === "start") newGame();
    else {
      fit();
      // Turning a phone on its side makes the page tiny, so give the player a moment.
      const { clientWidth, clientHeight } = $("board");
      const turned = clientWidth > clientHeight !== game.cols > game.rows;
      if (turned && screen === "playing") togglePause();
    }
    artist.draw(game, 0);
  }).observe($("board"));

  root.RedPen.current = () => game; // handy in the browser console: RedPen.current()
  newGame();
  showPicker();
  show("start");
  requestAnimationFrame(frame);
})(globalThis);

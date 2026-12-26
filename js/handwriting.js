// The red-pen handwriting. Each letter is a list of pen strokes, and each stroke
// is a list of [x, y] points. y = 0 is the top of a capital, y = 1 the line it
// sits on. Storing strokes (not a font) lets the game write letters live.

(function (root) {
  const RedPen = (root.RedPen = root.RedPen || {});

  // letter: [width, stroke, stroke, ...]
  const LETTERS = {
    0: [0.68, [[0.42, 0.02], [0.12, 0.18], [0.04, 0.6], [0.22, 0.97], [0.5, 0.92], [0.64, 0.5], [0.52, 0.1], [0.34, 0.04]]],
    1: [0.42, [[0.06, 0.24], [0.28, 0.02], [0.28, 0.02], [0.25, 1]]],
    2: [0.66, [[0.06, 0.24], [0.2, 0.02], [0.5, 0.04], [0.56, 0.32], [0.3, 0.68], [0.03, 0.97], [0.03, 0.97], [0.3, 0.92], [0.64, 0.97]]],
    3: [0.62, [[0.07, 0.1], [0.34, 0], [0.55, 0.16], [0.44, 0.4], [0.22, 0.46], [0.22, 0.46], [0.52, 0.54], [0.56, 0.82], [0.3, 1], [0.03, 0.88]]],
    4: [0.7, [[0.42, 0.02], [0.05, 0.66], [0.05, 0.66], [0.66, 0.62]], [[0.5, 0.36], [0.46, 1]]],
    5: [0.64, [[0.14, 0.04], [0.1, 0.44], [0.1, 0.44], [0.4, 0.38], [0.6, 0.62], [0.48, 0.93], [0.2, 1], [0.03, 0.88]], [[0.14, 0.05], [0.56, 0.02]]],
    6: [0.64, [[0.5, 0.02], [0.18, 0.3], [0.05, 0.7], [0.24, 1], [0.52, 0.9], [0.54, 0.62], [0.32, 0.5], [0.08, 0.7]]],
    7: [0.62, [[0.04, 0.05], [0.58, 0.03], [0.58, 0.03], [0.36, 0.45], [0.24, 1]], [[0.16, 0.5], [0.5, 0.47]]],
    8: [0.64, [[0.52, 0.12], [0.3, 0], [0.1, 0.18], [0.3, 0.45], [0.56, 0.72], [0.34, 1], [0.08, 0.84], [0.22, 0.52], [0.5, 0.28], [0.5, 0.1]]],
    9: [0.64, [[0.54, 0.16], [0.3, 0], [0.06, 0.24], [0.22, 0.5], [0.48, 0.38], [0.56, 0.12], [0.56, 0.12], [0.5, 0.6], [0.36, 1]]],
    "+": [0.62, [[0.3, 0.32], [0.28, 0.82]], [[0.05, 0.58], [0.55, 0.55]]],
    A: [0.9, [[0.02, 1], [0.44, 0], [0.44, 0], [0.82, 1]], [[0.16, 0.66], [0.72, 0.62]]],
    B: [0.74, [[0.12, 0.02], [0.08, 1]], [[0.04, 0.06], [0.48, 0.02], [0.56, 0.28], [0.12, 0.47], [0.12, 0.47], [0.62, 0.54], [0.64, 0.86], [0.04, 1]]],
    C: [0.76, [[0.7, 0.18], [0.46, 0], [0.12, 0.24], [0.06, 0.68], [0.3, 1], [0.7, 0.86]]],
    D: [0.8, [[0.12, 0.02], [0.08, 1]], [[0.02, 0.05], [0.5, 0.06], [0.76, 0.44], [0.58, 0.88], [0.02, 1]]],
    F: [0.68, [[0.12, 0.02], [0.08, 1]], [[0.08, 0.05], [0.64, 0.02]], [[0.1, 0.47], [0.5, 0.45]]],
    R: [0.78, [[0.13, 0.03], [0.08, 1]], [[0.02, 0.1], [0.4, -0.02], [0.64, 0.2], [0.46, 0.46], [0.12, 0.52], [0.12, 0.52], [0.4, 0.72], [0.72, 1]]],
    P: [0.72, [[0.13, 0.03], [0.08, 1]], [[0.02, 0.1], [0.42, -0.03], [0.66, 0.22], [0.46, 0.5], [0.12, 0.54]]],
    e: [0.56, [[0.06, 0.72], [0.44, 0.64], [0.4, 0.44], [0.2, 0.42], [0.05, 0.7], [0.2, 0.99], [0.52, 0.88]]],
    d: [0.62, [[0.44, 0.5], [0.2, 0.44], [0.04, 0.74], [0.2, 1], [0.42, 0.82], [0.5, 0], [0.5, 0], [0.45, 0.8], [0.58, 1]]],
    n: [0.6, [[0.08, 0.46], [0.07, 1], [0.07, 1], [0.12, 0.66], [0.34, 0.44], [0.46, 0.6], [0.44, 0.9], [0.56, 1]]],
    " ": [0.42],
  };
  const GAP = 0.12;

  function textWidth(text) {
    return [...text].reduce((w, ch) => w + LETTERS[ch][0] + GAP, -GAP);
  }

  // Splits a stroke into many short steps along a smooth curve through its points.
  function smooth(points) {
    const out = [];
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i - 1] || points[i];
      const p1 = points[i];
      const p2 = points[i + 1];
      const p3 = points[i + 2] || p2;
      for (let s = 0; s < 8; s++) {
        const t = s / 8;
        out.push([0, 1].map((k) =>
          0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t +
            (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t +
            (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t * t * t)
        ));
      }
    }
    out.push(points[points.length - 1]);
    return out;
  }

  // Writes text with its top-left corner at (x, y). `amount` from 0 to 1 is how
  // much of it has been written so far. Returns where the pen tip is.
  function write(ctx, text, x, y, size, amount = 1) {
    const strokes = [];
    let left = 0;
    for (const ch of text) {
      const [width, ...letter] = LETTERS[ch];
      for (const stroke of letter) {
        strokes.push(smooth(stroke).map(([px, py]) => [x + (left + px) * size, y + py * size]));
      }
      left += width + GAP;
    }
    let budget = Math.ceil(strokes.reduce((n, s) => n + s.length, 0) * amount);
    let tip = [x, y];
    ctx.lineCap = ctx.lineJoin = "round";
    for (const stroke of strokes) {
      if (budget <= 0) break;
      const part = stroke.slice(0, budget);
      budget -= stroke.length;
      ctx.beginPath();
      part.forEach(([px, py]) => ctx.lineTo(px, py));
      ctx.stroke();
      tip = part[part.length - 1];
    }
    return tip;
  }

  RedPen.write = write;
  RedPen.textWidth = textWidth;
})(globalThis);

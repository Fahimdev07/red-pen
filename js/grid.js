// The two algorithms the whole game rests on.
//
// The page is a grid of squares stored in one flat array.
// Square (column c, row r) lives at index r * cols + c.

(function (root) {
  const RedPen = (root.RedPen = root.RedPen || {});

  // Calls visit(index) for the squares above, right of, below and left of i.
  function eachNeighbour(i, cols, rows, visit) {
    const c = i % cols;
    const r = (i / cols) | 0;
    if (r > 0) visit(i - cols);
    if (c < cols - 1) visit(i + 1);
    if (r < rows - 1) visit(i + cols);
    if (c > 0) visit(i - 1);
  }

  // Breadth-first search.
  // Returns how many steps every square is from `start` (-1 = can't get there).
  //
  // One search starting at the pen is enough for any number of ants: each ant
  // just steps to a neighbouring square with a smaller number.
  function distancesFrom(start, cols, rows, isWall) {
    const dist = new Int16Array(cols * rows).fill(-1);
    const queue = [start];
    dist[start] = 0;
    for (let head = 0; head < queue.length; head++) {
      const here = queue[head];
      eachNeighbour(here, cols, rows, (next) => {
        if (dist[next] === -1 && !isWall(next)) {
          dist[next] = dist[here] + 1;
          queue.push(next);
        }
      });
    }
    return dist;
  }

  // Flood fill.
  // Pour water in from the edge of the page. Ink stops it. Any square that is
  // still dry, and isn't ink itself, must be inside a closed loop.
  function enclosedCells(cols, rows, isInk) {
    const wet = new Uint8Array(cols * rows);
    const stack = [];
    const pour = (i) => {
      if (!wet[i] && !isInk(i)) {
        wet[i] = 1;
        stack.push(i);
      }
    };
    for (let c = 0; c < cols; c++) {
      pour(c);
      pour((rows - 1) * cols + c);
    }
    for (let r = 0; r < rows; r++) {
      pour(r * cols);
      pour(r * cols + cols - 1);
    }
    while (stack.length) eachNeighbour(stack.pop(), cols, rows, pour);

    const dry = [];
    for (let i = 0; i < wet.length; i++) {
      if (!wet[i] && !isInk(i)) dry.push(i);
    }
    return dry;
  }

  RedPen.eachNeighbour = eachNeighbour;
  RedPen.distancesFrom = distancesFrom;
  RedPen.enclosedCells = enclosedCells;
})(globalThis);

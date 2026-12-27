# Red Pen

Bugs are crawling over your homework. Circle them in red ink before they reach your pen.

**[Play it in your browser](https://red-pen-game.pages.dev)**

A small browser game in plain HTML, CSS and JavaScript. No libraries, no build step, no image or sound files used by the game: everything is drawn and played by code.

![Five bugs chasing the red pen across a squared notebook page](images/play.png)

## Play

Go to **[red-pen-game.pages.dev](https://red-pen-game.pages.dev)**, or download this folder and open `index.html`.

| | Laptop | Phone |
|---|---|---|
| Steer | Slide the mouse (no click), or use the arrow keys or WASD | Swipe, and keep your finger down to keep turning |
| Pause | P or Esc | Pause button |
| Show working | X | Show working button |
| Sound | M | Sound button |

- Your ink dries after a few seconds, so close the circle in time.
- More bugs in one circle score far more: 1 bug is 10 points, 2 are 40, 3 are 90.
- The edge of the page doesn't count as ink.
- On a laptop, the mouse pointer is hidden and locked to the game while you play. Esc pauses and frees it.

## The ten pages

| Page | Challenge |
|---|---|
| 1 | Ants only |
| 2 | Beetles arrive |
| 3 | Sticky notes get in the way |
| 4 | Silverfish arrive |
| 5 | An ant swarm |
| 6 | Mostly beetles |
| 7 | Mostly silverfish |
| 8 | Everything, faster |
| 9 | Each pen has only 15 turns |
| 10 | 15 turns, with every kind of bug |

You have three pens for the whole notebook. If you lose them all, you can retry the page you reached with three new ones. On pages 9 and 10, setting off is free and every change of direction uses a turn. When they run out, the pen carries on straight until it gets stuck, and then you lose it.

## The bugs

| Bug | What it does |
|---|---|
| Ant | Takes the shortest way to your pen |
| Beetle | Runs ahead to cut you off |
| Silverfish | Eats through ink |
| Ladybird | Runs away. Circle it for an extra pen |

## How it works

Press **Show working** to see the first algorithm running live.

![The same page with every square's distance from the pen pencilled in](images/working.png)

**How do the bugs find you? Breadth-first search.** Starting from the pen, the search labels every square with its number of steps from the pen, going around ink and sticky notes. Each bug then steps to a neighbouring square with a smaller number. One search serves every ant on the page, so more ants add almost no work. Ladybirds use the numbers backwards: they walk towards bigger ones.

**How does it know you drew a circle? Flood fill.** Imagine pouring water in from the edge of the page. Ink stops it. Any square still dry must be inside a closed loop, whatever shape you drew.

Both are in [`js/grid.js`](js/grid.js), and both visit each square at most once, so they take O(squares) time.

## What is in this folder

| File | Job |
|---|---|
| `index.html`, `css/style.css` | The page and how it looks |
| `js/grid.js` | The two algorithms |
| `js/game.js` | The rules. Knows nothing about drawing, so tests can run it |
| `js/handwriting.js` | The red handwriting, stored as pen strokes |
| `js/draw.js` | Draws the page, pen, bugs and effects |
| `js/sound.js` | Makes the sounds |
| `js/main.js` | Controls, screens and the frame loop |
| `tests/` | Tests for the algorithms and rules |
| `prototype/` | A bare, one-move-at-a-time version that tested the circling rule. Open its `index.html` |

## Run the tests

Needs [Node.js](https://nodejs.org) 20 or newer.

```bash
node --test
```

## Things to try changing

- Speeds, ink time and lives: `RULES` and `BUGS` at the top of `js/game.js`
- The pages, including the 15-turn limit: `LEVELS` in the same file
- Colours: `COLOURS` in `js/draw.js`

## Credits

Made by Fahim.

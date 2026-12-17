# Sculta: 3D figure showcase

A one-page three.js showcase with one vinyl figure across three full-screen views. Scroll, swipe or use the arrow keys to move between them.

![The figure](figure.png)

## The three screens

1. **Transform:** click him and he folds into a car. Each body part slides, turns and changes paint to become a car part:
   - head → glass cabin
   - jacket → body
   - legs → bumpers
   - shoes → rear wing

   Then the wheels roll out. Drag to spin him; click again to stand him back up.
2. **Look closer:** there's a galaxy inside his eyes, drawn through a stencil mask. Click him to fly through the eye into the universe, then click "Back out" to return.
3. **Neon run:** a small endless runner in a neon city. Press Play, then click, tap or press Space to jump. Dodge drones and collect orbs. Your best score is saved in the browser.

## Run it

No build step. You only need Node, to serve the files:

```
node serve.mjs
```

Open http://127.0.0.1:8080. Add `#transform`, `#eye` or `#game` to the address to open a specific screen.

## Files

| File | What it does |
| --- | --- |
| `index.html` | Page layout, styles, and the screen-to-screen navigation |
| `figure-kit.js` | Loads the figure, splits it into pieces, and sets up the scene and lights |
| `screen-transform.js` | Figure → car transformation |
| `screen-eye.js` | Galaxy inside the eyes and the fly-in |
| `screen-game.js` | Neon runner game |
| `figure.glb` | The figure model |
| `serve.mjs` | Tiny local static server |

Built with [three.js](https://threejs.org) 0.170, loaded from unpkg.

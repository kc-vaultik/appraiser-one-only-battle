# The Appraiser: One & Only

Vaultik authenticator battle. Pick **One** or **Only**, then swipe the real watches, bags, and cards. Leave fakes. Never cut a charge.

Desk code: `appvlt123`.

## Play

Open [index.html](index.html) in a browser, or use GitHub Pages once it is on:

https://kc-vaultik.github.io/appraiser-one-only-battle/

Landscape is best. Touch or mouse. Sound starts on the first tap.

## Modes

- **Versus the desk** — you against the other magpie. It waits to read a piece, then commits. It tightens when you pull ahead.
- **Two at the desk** — same phone. Left thumb is One (WASD + F). Right thumb is Only (arrows + space).

## Takeover

Everything playable is in this folder. No build step.

| File | Role |
| --- | --- |
| `index.html` | Entry. Loads `game.js`. |
| `game.js` | Loop, scoring, AI, power-ups, both modes. |
| `assets/` | Portraits and pieces. Paths are listed in `ASSETS.md`. |

Scoring, spawn weights, and AI reaction sit near the top of `game.js`. Best score is `localStorage` key `vaultik.appraiser.v1`.

Brass ring = authentic. Ember dash = fake. Charge = bomb. Loupe reveals the mark. Hourglass slows the desk.

Curtain line, do not change unless the film does: "Together, they became the Appraiser."

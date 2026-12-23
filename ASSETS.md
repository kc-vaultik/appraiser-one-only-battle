# Asset paths

The static demo is this folder. Paths are relative to `index.html`.

| File | What it is |
| --- | --- |
| `game.js` | The whole game. No build step. |
| `index.html` | Standalone entry for GitHub Pages or any static host. |
| `assets/one.png` | One — brass-collar magpie. |
| `assets/only.png` | Only — crest and ivory beak-band. |
| `assets/watch.png` | Authentic watch. Solid brass ring in play. |
| `assets/watch-fake.png` | Fake watch. Ember dashed ring. |
| `assets/bag.png` | Authentic bag. |
| `assets/bag-fake.png` | Fake bag. |
| `assets/card.png` | Authentic metal card. |
| `assets/card-fake.png` | Fake card. |
| `assets/bomb.png` | Charge. Never cut. Filename kept; the game calls it a charge. |
| `assets/loupe.png` | Loupe power-up. Reveals the mark. |
| `assets/slow.png` | Hourglass power-up. Slows the desk. |
| `assets/icon-192.png`, `assets/icon-512.png` | Home-screen and tab icon: the authentic watch in a brass ring. |
| `assets/share.jpg` | Link preview card, 1200×630. No text. |

Every PNG has a transparent background, is trimmed to the piece with a 4px margin, and carries no text. Pieces are at most 384px on the long side, portraits 512px. They are not square: the game fits each one inside its ring by its longer side, so a replacement can be any shape. Rings, marks, and labels are drawn by `game.js`, never baked into the art.

Demo desk code: `appvlt123`.

GitHub Pages: publish this folder as the site root (or set the Pages source so `/index.html` is this file). Do not rename the `assets/` folder unless you also change the `assetBase` passed to `AppraiserBattle.mount`.

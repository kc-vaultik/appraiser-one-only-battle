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
| `assets/bomb.png` | Charge. Never slice. |
| `assets/loupe.png` | Magnifying-glass power-up. |
| `assets/slow.png` | Hourglass power-up. Slows the desk. |

Demo desk code: `appvlt123`.

GitHub Pages: publish this folder as the site root (or set the Pages source so `/index.html` is this file). Do not rename the `assets/` folder unless you also change the `assetBase` passed to `AppraiserBattle.mount`.

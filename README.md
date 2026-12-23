# The Appraiser: One & Only

Vaultik authenticator battle. Pick **One** or **Only**, then cut the authentic watches, bags, and cards as they cross the desk. Leave the fakes. Never cut a charge.

Desk code: `appvlt123`.

## Run it

No build. Either:

- double-click `index.html`, or
- serve the folder and open it on a phone on the same network:

  ```
  python3 -m http.server 8000
  ```

  then `http://<this machine>:8000/`.

GitHub Pages, once it is on for this repo, serves the same folder from the root of `main`.

Landscape is best; portrait works on a taller desk. Touch or mouse (hold and drag). Sound starts on the first tap.

## Reading the desk

| Mark | Meaning |
| --- | --- |
| Solid brass ring | Authentic. Cut it. Only this scores. |
| Ember dashed ring | Fake. Cutting it costs 150 and ends the run. |
| Three turning ember bars | Charge. Cutting it costs 300, ends the run, and kills the blade for a moment. |
| Dotted ivory ring | Loupe or hourglass. Worth no score. |

A piece enters unread. Its ring sweeps on a quarter of a second later. The loupe shows every mark at once and names it. The hourglass slows the desk, not the clock.

Authentic cuts inside two seconds of each other build a run: 100, 150, 200, then 250 a piece.

## Modes

- **Versus the desk** — the other magpie works the same pieces. Its beak travels to a piece, an arc closes round the piece while it reads, then it cuts or lets go. Take the piece first and it swings at air. It backs off charges, cuts the odd fake, and gets quicker and surer the further ahead you are.
- **Two at the desk** — same phone, split down the middle, the same deal on both sides. Left thumb is One (WASD + F). Right thumb is Only (arrows + space). A blade stops at the centre line.

Other keys: Esc pauses, Enter resumes or runs it back, M mutes.

## Desk credits

A Versus round earns desk credits: +1 for each authentic cut, −1 for a fake, −3 for a charge, +5 for beating the other magpie. At most 50 a round and 150 a day. Two at the desk earns none.

Out of the box nothing leaves the device: credits are counted and held in `localStorage`, and the results screen says so. To turn them into leads or account balance, deploy the claim service in `server/` and set `credits.endpoint` in `config.js`. Then the results screen asks for an email once (with a one-line consent), or, when a host app mounts the game with an `account` token, credits each round to that account with no form. `server/README.md` has the contract, the anti-forgery rules, and what must be settled before a credit is promised any value.

"Send the desk" shares a link that carries the desk code and a referral tag (`?desk=appvlt123&from=…`), so a shared link opens straight on the hand select and the claim service can see who sent whom.

A host page can listen for `appraiser:round:start`, `appraiser:round:end`, `appraiser:claim` and `appraiser:share` on `window`, or pass `onEvent` to `mount`.

## Takeover

| File | Role |
| --- | --- |
| `index.html` | Entry. Loads `config.js`, then `game.js`. |
| `config.js` | Host settings: credits endpoint, partner, embed origin. Safe to leave empty. |
| `game.js` | Loop, deal, scoring, the other magpie, sound, both modes. |
| `assets/` | Portraits and pieces. Listed in `ASSETS.md`. |
| `manifest.webmanifest` | Lets a phone add the desk to its home screen, full screen, landscape. |
| `server/` | Optional claim service for desk credits. Not needed to play. Not deployed. |

`index.html` loads `config.js?v=N` and `game.js?v=N`. Raise N whenever either file changes, or phones keep the old one for a while.

Every number that shapes a round (length, run window, deal weights, spacing, the other magpie's read time and error rates) is in `TUNE` at the top of `game.js`.

Best score, mute, shake, the chosen bird, and held credits live in `localStorage` under `vaultik.appraiser.v1`. Reduced motion in the OS turns off shake and hit-stop.

Curtain line, do not change unless the film does: "Together, they became the Appraiser."

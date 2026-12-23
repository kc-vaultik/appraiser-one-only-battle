# Claim service for desk credits

The game runs with no backend. This folder is what you deploy when credits should leave the device and land on an account or an email. It has not been deployed or run against a live project; `claim-core.mjs` is covered by `test-core.mjs`, the Supabase wrapper is written to the same contract but untested.

## Contract

`POST {endpoint}/start` `{ device, partner }` → `{ token }`
Called when a Versus round opens. The token is signed here and names the device and the time.

`POST {endpoint}/claim` `{ v, token, device, partner, account, email, from, held, round }` → `{ credited, today, balance, reason }`
Called when a round ends and an identity is known. `round` is `{ mode, score, rival, won, authentic, fakes, charges, run, seconds }`.

The game treats any non-200 or missing `credited` as "not kept" and holds the credits on the device.

## Why a forged claim is not worth making

- No token, no credits. Tokens are HMAC-signed with `APPRAISER_SECRET`.
- A token cannot be claimed before 45 seconds have passed, or twice (primary key on `rid`).
- Credits are recomputed here from the round's counts: +1 authentic, −1 fake, −3 charge, +5 for beating the other magpie, at most 50.
- At most 150 a day per identity, and 40 rounds a day per IP.

So the most a script can take is what a good hour of honest play takes. Price a credit with that ceiling in mind: 150 a day is the number to multiply.

The rules live in `RULES` in `claim-core.mjs` and in `TUNE.credits` in `game.js`. Keep them equal; the server's are the ones that count.

## Deploy on Supabase

1. Run `schema.sql`.
2. `cp claim-core.mjs supabase/functions/appraiser/` then `supabase functions deploy appraiser --no-verify-jwt`.
3. `supabase secrets set APPRAISER_SECRET=<64 random chars> ALLOWED_ORIGINS=https://<where the game is served>`.
4. Put the function URL in `config.js` as `credits.endpoint`.

Use a project of its own or a schema of its own. It needs nothing from the Vaultik or Collect databases, and should not be given access to them.

## Crediting an account instead of an email

Inside Collect or a Vaultik portal, mount the game with a short-lived token:

```js
AppraiserBattle.mount(node, { account: sessionToken, credits: { partner: "collect", endpoint: "…" } });
```

Then fill in `accountId()` in the function to verify that token and return the account id. With an account there is no email form; each round is credited as it ends. Do not pass the token or any personal detail in the page URL.

A host page can also just listen: every round fires `appraiser:round:end` on `window` (and by `postMessage` to `embedOrigin` when framed) with the same `round` object.

## Before credits are worth anything

- **Insurance.** Credits that reduce an insurance premium, or are given for buying cover, can count as a rebate or inducement, which many US states and other markets restrict. That needs the insurer's and broker's compliance sign-off per market before any copy mentions it. Credits toward things Vaultik or Collect sell themselves (a guarantee renewal, an authentication, a card, a drop) do not carry that problem.
- **Terms.** What a credit is worth, when it expires, that it has no cash value, and who can earn.
- **Privacy.** The email form shows one consent line and stores it with the address. The site's privacy notice has to cover it, and leads need an unsubscribe path wherever they are sent on.

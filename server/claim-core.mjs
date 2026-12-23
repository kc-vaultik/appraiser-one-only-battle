/* Claim rules for desk credits. Pure functions on WebCrypto, so the same file
   runs in a Supabase Edge Function (Deno), a Worker, or Node 18+.

   The browser is never trusted. What keeps credits honest:
   - a round token only this service can sign, issued when the round opens
   - a token is good once, and not before a round could have finished
   - the credit count is recomputed here from the round's counts, then capped
   - a daily cap per identity, so a forged round is worth no more than a real one */

export const RULES = {
  perAuthentic: 1,
  perFake: -1,
  perCharge: -3,
  win: 5,
  roundCap: 50,
  dayCap: 150,
  minSeconds: 45, // a round is 48s; nothing can be claimed sooner
  maxSeconds: 900, // a token left open on a paused phone
  maxAuthentic: 90, // more pieces than a round deals
  maxPerCut: 250, // top of the run ladder
};

const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function key(secret) {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function issueToken(secret, device, now = Date.now()) {
  const body = b64u(enc.encode(JSON.stringify({ rid: crypto.randomUUID(), device: String(device).slice(0, 64), iat: now })));
  const sig = b64u(await crypto.subtle.sign("HMAC", await key(secret), enc.encode(body)));
  return body + "." + sig;
}

export async function readToken(secret, token) {
  if (typeof token !== "string" || token.length > 600) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await key(secret), unb64u(sig), enc.encode(body));
    if (!ok) return null;
    const p = JSON.parse(new TextDecoder().decode(unb64u(body)));
    return typeof p.rid === "string" && typeof p.device === "string" && Number.isFinite(p.iat) ? p : null;
  } catch {
    return null;
  }
}

const int = (v) => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : -1);

// Credits for one round, recomputed from its counts. Returns { credits, reason }.
export function gradeRound(round, token, device, now = Date.now()) {
  if (!token) return { credits: 0, reason: "no-token" };
  if (token.device !== device) return { credits: 0, reason: "wrong-device" };
  const age = (now - token.iat) / 1000;
  if (age < RULES.minSeconds) return { credits: 0, reason: "too-soon" };
  if (age > RULES.maxSeconds) return { credits: 0, reason: "expired" };
  if (!round || round.mode !== "ai") return { credits: 0, reason: "no-round" };
  const a = int(round.authentic);
  const f = int(round.fakes);
  const c = int(round.charges);
  const score = int(round.score);
  if (a < 0 || f < 0 || c < 0 || score < 0) return { credits: 0, reason: "bad-counts" };
  if (a > RULES.maxAuthentic || score > a * RULES.maxPerCut) return { credits: 0, reason: "implausible" };
  const won = round.won === true && score > int(round.rival);
  const raw = a * RULES.perAuthentic + f * RULES.perFake + c * RULES.perCharge + (won ? RULES.win : 0);
  return { credits: Math.max(0, Math.min(RULES.roundCap, raw)), reason: "ok" };
}

// Apply what is left of today's cap.
export function capForDay(credits, alreadyToday) {
  return Math.max(0, Math.min(credits, RULES.dayCap - Math.max(0, alreadyToday)));
}

export function cleanEmail(v) {
  const e = String(v || "").trim().toLowerCase();
  return e.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(e) ? e : "";
}

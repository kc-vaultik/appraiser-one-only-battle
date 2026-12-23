// Supabase Edge Function: POST /appraiser/start and POST /appraiser/claim.
// Secrets: APPRAISER_SECRET (long random string), ALLOWED_ORIGINS (comma list),
// and optionally ACCOUNT_JWKS_URL if a host app passes its own signed account token.
// Copy ../../../claim-core.mjs next to this file before deploying.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { RULES, issueToken, readToken, gradeRound, capForDay, cleanEmail } from "./claim-core.mjs";

const SECRET = Deno.env.get("APPRAISER_SECRET") ?? "";
const ORIGINS = (Deno.env.get("ALLOWED_ORIGINS") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CONSENT = "Sends your email and credit total to {partner}. Nothing else.";
const IP_ROUNDS_PER_DAY = 40;

function cors(origin: string | null) {
  const ok = origin && ORIGINS.includes(origin) ? origin : ORIGINS[0] ?? "";
  return { "access-control-allow-origin": ok, "access-control-allow-headers": "content-type", "access-control-allow-methods": "POST, OPTIONS", vary: "origin" };
}

// Replace with real verification of the host app's token (Collect session, Vaultik SSO).
// Until then no account claims are accepted, only email ones.
async function accountId(_token: string): Promise<string | null> {
  return null;
}

Deno.serve(async (req) => {
  const headers = { ...cors(req.headers.get("origin")), "content-type": "application/json" };
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST" || !SECRET) return reply({ error: "unavailable" }, 405);
  let body: any;
  try {
    body = await req.json();
  } catch {
    return reply({ error: "bad-json" }, 400);
  }
  const device = String(body?.device ?? "").slice(0, 64);
  if (!device) return reply({ error: "no-device" }, 400);
  const path = new URL(req.url).pathname;

  if (path.endsWith("/start")) return reply({ token: await issueToken(SECRET, device) });
  if (!path.endsWith("/claim")) return reply({ error: "not-found" }, 404);

  const partner = body.partner === "collect" ? "collect" : "vaultik";
  const account = body.account ? await accountId(String(body.account)) : null;
  const email = account ? "" : cleanEmail(body.email);
  if (!account && !email) return reply({ error: "no-identity" }, 400);
  const identity = account ?? "email:" + email;
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || null;
  const day = new Date().toISOString().slice(0, 10);

  const token = await readToken(SECRET, body.token);
  const graded = gradeRound(body.round, token, device);

  const { data: mine } = await db.from("appraiser_rounds").select("credits").eq("identity", identity).eq("day", day);
  const already = (mine ?? []).reduce((n, r) => n + r.credits, 0);
  let credits = capForDay(graded.credits, already);
  if (ip) {
    const { count } = await db.from("appraiser_rounds").select("rid", { count: "exact", head: true }).eq("ip", ip).eq("day", day);
    if ((count ?? 0) >= IP_ROUNDS_PER_DAY) credits = 0;
  }

  if (email) {
    await db.from("appraiser_leads").upsert(
      { email, partner, device, referred_by: String(body.from ?? "").replace(/[^a-z0-9_-]/gi, "").slice(0, 24) || null, consent_text: CONSENT.replace("{partner}", partner), last_seen: new Date().toISOString() },
      { onConflict: "email", ignoreDuplicates: false },
    );
  }

  if (token && graded.reason === "ok") {
    const r = body.round;
    const { error } = await db.from("appraiser_rounds").insert({ rid: token.rid, identity, device, partner, day, credits, score: r.score, authentic: r.authentic, fakes: r.fakes, charges: r.charges, ip });
    if (error) credits = 0; // the primary key refuses a round claimed twice
  } else credits = 0;

  const { data: bal } = await db.from("appraiser_balances").select("balance").eq("identity", identity).eq("partner", partner).maybeSingle();
  return reply({ credited: credits, today: Math.min(RULES.dayCap, already + credits), balance: bal?.balance ?? credits, reason: graded.reason });
});

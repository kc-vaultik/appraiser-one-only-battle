/* The Appraiser: One & Only — self-contained desk battle.
   No build step. Asset base is passed to mount(), or taken from the
   script's data-assets. Everything that shapes play sits in TUNE. */
(function () {
  const DEMO = "appvlt123";
  const SAVE_KEY = "vaultik.appraiser.v1";

  /* ---- Numbers that shape a round. Change here, then play again. ---- */
  const TUNE = {
    round: 48, // seconds
    comboWindow: 2.0, // seconds between authentic cuts to hold a run
    comboCap: 4, // highest multiplier
    base: 100, // an authentic cut; each run step adds half again
    fakeCost: 150,
    chargeCost: 300,
    chargeLock: 0.65, // seconds the blade is dead after a charge
    weights: { charge: 0.1, power: 0.07, fake: 0.26 }, // the rest is authentic
    firstCharge: 7, // pieces dealt before a charge may appear
    markTime: 0.24, // seconds for a ring to resolve once a piece is in view
    gravity: 2.3, // screen heights per second squared; flight time is size-independent
    apex: [0.2, 0.44], // how high pieces rise, as a share of desk height from the top
    gap: { ai: [0.58, 0.4], split: [0.95, 0.62] }, // seconds between pieces, open → close
    pair: { ai: 0.28, split: 0.14 }, // chance the next piece follows at once
    maxLive: { ai: 7, split: 4 },
    tempo: 0.16, // how much faster the desk runs by the close
    loupe: 7,
    hourglass: 5,
    slowRate: 0.45,
    rival: {
      // each pair runs from trailing badly → sharpest (you well ahead)
      lead: 1400, // score lead that moves the rival from even to sharpest
      notice: [0.22, 0.04],
      read: [0.5, 0.14],
      travel: [1100, 2000],
      cutsAuthentic: [0.74, 0.95],
      cutsFake: [0.24, 0.05],
      cutsCharge: [0.05, 0.015],
      whiff: [0.14, 0.03],
      rest: [0.2, 0.02],
    },
    // Desk credits. Versus only. Small and capped on purpose: a forged round
    // can never be worth more than an honest good one. The server re-checks all of it.
    credits: { perAuthentic: 1, perFake: -1, perCharge: -3, win: 5, roundCap: 50, dayCap: 150 },
  };

  /* What the host page may set, in config.js or in mount(node, { ... }):
       credits.enabled     show and keep desk credits (default true)
       credits.endpoint    base URL of the claim service (see server/). Empty: credits stay on the device.
       credits.claimUrl    a page to open with the held total, if there is no endpoint
       credits.partner     "vaultik" | "collect" | any label, sent with every claim
       credits.redeemLine  one line of copy under the total. Empty by default: promise nothing you cannot honour.
       account             opaque, short-lived token from the host app. With it, rounds are credited without an email.
       embedOrigin         origin allowed to receive round results by postMessage when framed
       onEvent(name, data) every round start, round end and claim */
  const CONFIG = { credits: { enabled: true, endpoint: "", claimUrl: "", partner: "vaultik", redeemLine: "" }, account: "", embedOrigin: "", onEvent: null };

  const ROUND = TUNE.round;
  const BRASS = "#c6a15a";
  const BRASS_HI = "#e8d7a8";
  const IVORY = "#f3ead7";
  const EMBER = "#d4654a";
  const INK = "#12100c";
  const FILES = ["one", "only", "watch", "watch-fake", "bag", "bag-fake", "card", "card-fake", "bomb", "loupe", "slow"];

  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reduced = motionQuery.matches;
  const images = {};
  let assetBase = "./assets/";
  let host = null;
  let ac = null;
  let raf = 0;
  let alive = false;
  let audioCtx = null;
  let master = null;
  let noiseBuf = null;

  const G = blank();

  function blank() {
    return {
      screen: "gate",
      you: "one",
      mode: "ai",
      shake: true,
      mute: false,
      best: 0,
      bestCombo: 0,
      taught: false,
      wallet: { held: 0, banked: 0, day: "", today: 0, streak: 0, device: "", email: "" },
      from: "",
      round: null,
      w: 0,
      h: 0,
      dpr: 1,
      time: 0,
      now: 0,
      left: ROUND,
      over: 0,
      spawnIn: 0.5,
      slow: 0,
      hitstop: 0,
      trauma: 0,
      flash: 0,
      coach: 0,
      coachText: "",
      lessonGiven: false,
      lastTick: 0,
      items: [],
      halves: [],
      particles: [],
      pops: [],
      floaters: [],
      launches: [],
      deck: [],
      dealt: 0,
      pointers: new Map(),
      keyBlades: [],
      keys: new Set(),
      reticleL: { x: 0, y: 0, on: false },
      reticleR: { x: 0, y: 0, on: false },
      rival: null,
      touch: { x: 0, y: 0, t: -9 },
      seq: 1,
      players: null,
      bg: null,
    };
  }

  /* ---------------------------------------------------------------- save */

  function loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      const s = JSON.parse(raw);
      if (s.you === "one" || s.you === "only") G.you = s.you;
      if (s.mode === "ai" || s.mode === "split") G.mode = s.mode;
      if (typeof s.shake === "boolean") G.shake = s.shake;
      if (typeof s.mute === "boolean") G.mute = s.mute;
      if (typeof s.best === "number") G.best = s.best;
      if (typeof s.bestCombo === "number") G.bestCombo = s.bestCombo;
      if (typeof s.taught === "boolean") G.taught = s.taught;
      if (s.wallet && typeof s.wallet === "object") {
        const w = s.wallet;
        for (const k of ["held", "banked", "today", "streak"]) if (Number.isFinite(w[k]) && w[k] >= 0) G.wallet[k] = Math.floor(w[k]);
        for (const k of ["day", "device", "email"]) if (typeof w[k] === "string") G.wallet[k] = w[k].slice(0, 120);
      }
    } catch {
      /* ignore broken saves */
    }
  }

  function writeSave() {
    try {
      localStorage.setItem(
        SAVE_KEY,
        JSON.stringify({
          v: 1,
          you: G.you,
          mode: G.mode,
          shake: G.shake,
          mute: G.mute,
          best: G.best,
          bestCombo: G.bestCombo,
          taught: G.taught,
          wallet: G.wallet,
        }),
      );
    } catch {
      /* private mode */
    }
  }

  function loadImages() {
    const base = assetBase.endsWith("/") ? assetBase : assetBase + "/";
    for (const name of FILES) {
      if (images[name] && images[name].dataset.src === base + name + ".png") continue;
      const img = new Image();
      img.decoding = "async";
      img.dataset.src = base + name + ".png";
      img.src = img.dataset.src;
      images[name] = img;
    }
  }

  /* --------------------------------------------------------------- sound */

  function ensureAudio() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!audioCtx) {
      try {
        audioCtx = new AC({ latencyHint: "interactive" });
      } catch {
        return;
      }
      master = audioCtx.createGain();
      master.gain.value = 0.85;
      const comp = audioCtx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 5;
      comp.attack.value = 0.003;
      comp.release.value = 0.18;
      master.connect(comp);
      comp.connect(audioCtx.destination);
      const len = audioCtx.sampleRate;
      noiseBuf = audioCtx.createBuffer(1, len, len);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (audioCtx.state === "suspended") audioCtx.resume();
  }

  function out(pan) {
    if (audioCtx.createStereoPanner && pan) {
      const p = audioCtx.createStereoPanner();
      p.pan.value = clamp(pan, -0.8, 0.8);
      p.connect(master);
      return p;
    }
    return master;
  }

  function partial(dest, freq, to, dur, peak, type, delay) {
    const t = audioCtx.currentTime + (delay || 0);
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = type || "sine";
    o.frequency.setValueAtTime(freq, t);
    if (to && to !== freq) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  function hiss(dest, type, f0, f1, q, dur, peak, delay) {
    const t = audioCtx.currentTime + (delay || 0);
    const src = audioCtx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = audioCtx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const g = audioCtx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(dest);
    src.start(t, Math.random() * 0.8);
    src.stop(t + dur + 0.03);
  }

  // Run steps climb a major pentatonic so a held run sounds like one phrase.
  const STEPS = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3, 2];

  function sfx(kind, opt) {
    if (G.mute) return;
    ensureAudio();
    if (!audioCtx || audioCtx.state !== "running") return;
    const o = opt || {};
    const dest = out(o.pan || 0);
    const soft = o.rival ? 0.45 : 1;
    if (kind === "cut") {
      // Blade through leather, then brass ringing: the hit and the reward.
      const f = (o.rival ? 587 : 880) * STEPS[Math.min(STEPS.length - 1, (o.run || 1) - 1)];
      hiss(dest, "bandpass", 1700, 5600, 1.1, 0.11, 0.5 * soft);
      partial(dest, 170, 80, 0.07, 0.26 * soft, "sine");
      partial(dest, f, f, 0.28, 0.26 * soft, "sine", 0.012);
      partial(dest, f * 2.76, f * 2.76, 0.13, 0.09 * soft, "sine", 0.012);
      partial(dest, f * 5.4, f * 5.4, 0.06, 0.02 * soft, "sine", 0.012);
    } else if (kind === "fake") {
      // Hollow knock. No ring: nothing real was struck.
      hiss(dest, "lowpass", 900, 260, 0.7, 0.12, 0.34 * soft);
      partial(dest, 150, 62, 0.2, 0.3 * soft, "sine");
      partial(dest, 233, 196, 0.16, 0.06 * soft, "triangle", 0.01);
    } else if (kind === "charge") {
      hiss(dest, "lowpass", 2400, 90, 0.5, 0.6, 0.7 * soft);
      partial(dest, 96, 30, 0.6, 0.7 * soft, "sine");
      partial(dest, 48, 28, 0.5, 0.4 * soft, "sine", 0.02);
    } else if (kind === "power") {
      partial(dest, 1318, 1318, 0.42, 0.07 * soft, "sine");
      partial(dest, 1976, 1976, 0.5, 0.05 * soft, "sine", 0.07);
      hiss(dest, "bandpass", 5200, 7400, 3, 0.2, 0.03 * soft);
    } else if (kind === "air") {
      hiss(dest, "bandpass", 1500, 3600, 1.4, 0.09, 0.07);
    } else if (kind === "ui") {
      partial(dest, 1180, 940, 0.035, 0.05, "sine");
    } else if (kind === "tick") {
      partial(dest, 760, 520, 0.04, 0.05, "sine");
    } else if (kind === "end") {
      partial(dest, 392, 392, 1.1, 0.08, "triangle");
      partial(dest, 494, 494, 1.1, 0.06, "triangle", 0.09);
      partial(dest, 587, 587, 1.3, 0.07, "triangle", 0.18);
      partial(dest, 1174, 1174, 0.9, 0.02, "sine", 0.18);
    }
  }

  /* -------------------------------------------------------------- hands */

  function makePlayer(id, lane) {
    return {
      id,
      lane,
      score: 0,
      shown: 0,
      combo: 0,
      bestCombo: 0,
      lastGood: -99,
      loupe: 0,
      lock: 0,
      sting: 0,
      correct: 0,
      wrong: 0,
      charges: 0,
      human: false,
      ai: false,
    };
  }

  function otherId(id) {
    return id === "one" ? "only" : "one";
  }

  function setupPlayers() {
    if (G.mode === "split") {
      G.players = { a: makePlayer("one", 0), b: makePlayer("only", 1) };
    } else {
      G.players = { a: makePlayer(G.you, null), b: makePlayer(otherId(G.you), null) };
    }
    G.players.a.human = true;
    G.players.b.human = G.mode === "split";
    G.players.b.ai = G.mode === "ai";
  }

  function hue(id) {
    return id === "one" ? BRASS : IVORY;
  }

  /* ----------------------------------------------------------------- css */

  const CSS = `
    .desk, .desk * { box-sizing: border-box; }
    .desk {
      position: fixed; inset: 0; z-index: 1;
      background: ${INK}; color: ${IVORY};
      font-family: Outfit, ui-sans-serif, system-ui, sans-serif;
      touch-action: none; user-select: none; -webkit-user-select: none;
      -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent; overflow: hidden;
    }
    .desk canvas { display: block; width: 100%; height: 100%; touch-action: none; }
    .desk button, .desk input { font: inherit; color: inherit; }
    .desk button {
      min-height: 48px; border: 1px solid rgba(198,161,90,0.55);
      background: transparent; border-radius: 2px; letter-spacing: 0.1em;
      text-transform: uppercase; font-size: 12px; font-weight: 600; padding: 0 20px; cursor: pointer;
    }
    .desk button.primary { background: ${BRASS}; color: ${INK}; border-color: ${BRASS}; }
    .desk button:active { transform: translateY(1px); }
    .desk button:focus-visible, .desk input:focus-visible { outline: 2px solid ${BRASS_HI}; outline-offset: 3px; }
    .mark { margin: 0; letter-spacing: 0.42em; font-size: 10px; font-weight: 600; color: ${BRASS}; }
    .sheet {
      position: absolute; inset: 0; display: flex; overflow: auto; -webkit-overflow-scrolling: touch;
      padding: calc(env(safe-area-inset-top) + 18px) calc(env(safe-area-inset-right) + 24px)
               calc(env(safe-area-inset-bottom) + 18px) calc(env(safe-area-inset-left) + 24px);
      background: linear-gradient(180deg, rgba(18,16,12,0.72), rgba(18,16,12,0.9));
      touch-action: pan-y;
    }
    .sheet[hidden] { display: none; }
    .sheet[data-screen="pause"] { background: rgba(18,16,12,0.94); }
    .inner { margin: auto 0; width: 100%; display: flex; flex-direction: column; gap: 14px; }
    .sheet h1 {
      font-family: Fraunces, Georgia, serif; font-weight: 520;
      font-size: clamp(30px, min(10vw, 13vh), 64px); line-height: 0.96; margin: 0; letter-spacing: -0.025em;
    }
    .sheet h1 em { font-style: italic; font-weight: 520; color: ${BRASS_HI}; display: block; }
    .lede { margin: 0; max-width: 30rem; color: #cbbfa6; line-height: 1.45; font-size: 15px; }
    .field { display: flex; flex-direction: column; gap: 14px; max-width: 380px; }
    .field label { display: flex; flex-direction: column; gap: 6px; }
    .field span { font-size: 11px; letter-spacing: 0.18em; text-transform: uppercase; color: #cbbfa6; }
    .field input {
      min-height: 48px; font-size: 18px; background: transparent; border: 0;
      border-bottom: 1px solid ${BRASS}; border-radius: 0; padding: 6px 2px; letter-spacing: 0.12em;
      user-select: text; -webkit-user-select: text;
    }
    .row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
    .err { min-height: 1.2em; margin: 0; color: ${EMBER}; font-size: 14px; }
    .hint { margin: 0; color: #a99e88; font-size: 13px; line-height: 1.4; }
    .select { display: grid; grid-template-columns: minmax(0, 1fr); gap: 18px; }
    .col { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
    .cast { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .desk .bird {
      display: grid; grid-template-columns: auto 1fr; align-items: center; column-gap: 12px;
      padding: 10px 12px; text-align: left; text-transform: none; letter-spacing: 0;
      background: rgba(18,16,12,0.5); border-color: rgba(243,234,215,0.16); min-height: 0;
    }
    .desk .bird img { width: clamp(52px, 17vh, 96px); height: clamp(52px, 17vh, 96px); object-fit: contain; grid-row: span 2; }
    .desk .bird b { font-family: Fraunces, Georgia, serif; font-size: 22px; font-weight: 520; align-self: end; line-height: 1; }
    .desk .bird small { color: #cbbfa6; font-size: 12px; line-height: 1.3; font-weight: 380; align-self: start; }
    .bird[aria-checked="true"] { border-color: ${BRASS}; box-shadow: inset 0 0 0 1px ${BRASS}; }
    .modes { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .desk .modes button { padding: 0 8px; border-color: rgba(243,234,215,0.2); color: #cbbfa6; }
    .desk .modes button[aria-pressed="true"] { border-color: ${BRASS}; color: ${BRASS_HI}; box-shadow: inset 0 0 0 1px ${BRASS}; }
    .tells { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 6px 16px; color: #cbbfa6; font-size: 13px; }
    .tells li { display: flex; gap: 8px; align-items: center; }
    .ring { width: 14px; height: 14px; border-radius: 50%; display: inline-block; flex: none; }
    .ring.real { border: 2px solid ${BRASS}; }
    .ring.fake { border: 2px dashed ${EMBER}; }
    .ring.charge { background: ${EMBER}; box-shadow: 0 0 0 3px rgba(212,101,74,0.25); }
    .turn { display: none; }
    .check { display: flex; gap: 8px; align-items: center; font-size: 13px; color: #cbbfa6; min-height: 32px; }
    .check input { width: 18px; height: 18px; accent-color: ${BRASS}; }
    @media (orientation: landscape) and (min-width: 600px) {
      .select { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); column-gap: 32px; align-items: center; }
    }
    @media (orientation: portrait) {
      .turn { display: block; }
      .cast { grid-template-columns: 1fr; }
    }
    .hud {
      position: absolute; top: 0; left: 0; right: 0; z-index: 2; pointer-events: none;
      display: grid; grid-template-columns: 1fr auto 1fr; align-items: start; gap: 8px;
      padding: calc(env(safe-area-inset-top) + 8px) calc(env(safe-area-inset-right) + 12px) 0 calc(env(safe-area-inset-left) + 12px);
    }
    .hud[hidden] { display: none; }
    .side { display: flex; gap: 8px; align-items: center; min-width: 0; transition: opacity 0.2s; }
    .side.right { flex-direction: row-reverse; text-align: right; }
    .side img { width: 34px; height: 34px; object-fit: contain; flex: none; }
    .side .who { display: block; font-size: 9px; letter-spacing: 0.2em; text-transform: uppercase; color: #a99e88; }
    .side .who i { font-style: normal; color: ${BRASS_HI}; }
    .side strong {
      display: inline-block; font-family: Fraunces, Georgia, serif; font-size: 24px; font-weight: 520;
      font-variant-numeric: tabular-nums; line-height: 1; transform-origin: left center; color: #cbbfa6;
    }
    .side.right strong { transform-origin: right center; }
    .side.lead strong { color: ${IVORY}; }
    .side.stung strong { color: ${EMBER}; }
    .combo { display: flex; gap: 6px; align-items: center; height: 12px; margin-top: 2px; }
    .side.right .combo { flex-direction: row-reverse; }
    .combo b { font-size: 11px; font-weight: 600; letter-spacing: 0.06em; color: ${BRASS}; min-width: 16px; }
    .combo i { display: block; width: 40px; height: 2px; background: ${BRASS}; transform-origin: left center; transform: scaleX(0); }
    .side.right .combo i { transform-origin: right center; }
    .mid { display: flex; align-items: center; gap: 2px; }
    .timer { font-family: Fraunces, Georgia, serif; font-size: 22px; font-variant-numeric: tabular-nums; text-align: center; line-height: 1; min-width: 58px; color: #cbbfa6; }
    .timer small { display: block; font-family: Outfit, sans-serif; font-size: 8px; letter-spacing: 0.22em; color: ${BRASS}; height: 10px; margin-top: 3px; }
    .timer.late { color: ${EMBER}; }
    .desk .quiet {
      pointer-events: auto; min-height: 44px; min-width: 52px; padding: 0; border: 0; background: transparent;
      font-size: 9px; letter-spacing: 0.2em; color: #a99e88; opacity: 0.75;
    }
    .pause-mark { display: inline-flex; gap: 4px; vertical-align: middle; }
    .pause-mark i { width: 2px; height: 12px; background: #a99e88; display: block; }
    .coach {
      position: absolute; left: 16px; right: 16px; bottom: calc(env(safe-area-inset-bottom) + 14px);
      text-align: center; margin: 0; color: ${IVORY}; font-size: 13px; letter-spacing: 0.04em;
      text-shadow: 0 1px 10px #000, 0 0 2px #000; pointer-events: none; z-index: 2;
    }
    .film {
      font-family: Fraunces, Georgia, serif; font-style: italic; font-weight: 520;
      font-size: clamp(18px, min(4.6vw, 7vh), 30px); line-height: 1.25; margin: 0; max-width: 20em; color: ${BRASS_HI};
    }
    .stats { display: flex; gap: 8px 26px; flex-wrap: wrap; margin: 0; padding: 0; list-style: none; }
    .stats b { display: block; font-family: Fraunces, Georgia, serif; font-size: 26px; font-weight: 520; font-variant-numeric: tabular-nums; line-height: 1.05; }
    .stats span { color: #a99e88; font-size: 10px; letter-spacing: 0.16em; text-transform: uppercase; }
    .end-cast { display: flex; gap: 14px; align-items: center; }
    .end-cast img { width: clamp(52px, 18vh, 84px); height: clamp(52px, 18vh, 84px); object-fit: contain; flex: none; }
    .end-cast h1 { font-size: clamp(26px, min(8vw, 11vh), 52px); }
    .purse { display: flex; flex-wrap: wrap; gap: 8px 14px; align-items: center; border-top: 1px solid rgba(198,161,90,0.25); padding-top: 10px; }
    .purse[hidden], .keep[hidden], .keep-link[hidden] { display: none; }
    .purse .hint { color: #cbbfa6; }
    .purse .hint b { color: ${BRASS_HI}; font-weight: 600; }
    .purse .fine { flex-basis: 100%; font-size: 11px; color: #8f856f; }
    .purse .fine:empty { display: none; }
    .keep { display: flex; gap: 8px; align-items: center; }
    .desk .keep input {
      min-height: 40px; width: min(52vw, 220px); font-size: 16px; background: transparent; border: 0;
      border-bottom: 1px solid ${BRASS}; border-radius: 0; padding: 4px 2px; user-select: text; -webkit-user-select: text;
    }
    .desk .keep button, .keep-link {
      min-height: 40px; padding: 0 14px; font-size: 11px; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase;
      border: 1px solid ${BRASS}; border-radius: 2px; color: ${BRASS_HI}; text-decoration: none; display: inline-flex; align-items: center;
    }
    .desk .keep button:disabled { opacity: 0.5; }
    @media (max-height: 430px) {
      .sheet[data-screen="end"] .inner { gap: 9px; }
      .sheet[data-screen="end"] .stats b { font-size: 22px; }
    }
    @media (prefers-reduced-motion: reduce) {
      .desk button:active { transform: none; }
      .side { transition: none; }
    }
  `;

  function injectCss() {
    const old = document.getElementById("appraiser-css");
    if (old) old.remove();
    const style = document.createElement("style");
    style.id = "appraiser-css";
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  function el(html) {
    const wrap = document.createElement("div");
    wrap.innerHTML = html.trim();
    return wrap.firstElementChild;
  }

  /* --------------------------------------------------------------- mount */

  function mount(node, opts) {
    unmount();
    alive = true;
    host = node;
    Object.assign(G, blank());
    if (opts && opts.assetBase) assetBase = opts.assetBase;
    else if (document.currentScript && document.currentScript.dataset.assets) {
      assetBase = document.currentScript.dataset.assets;
    }
    const given = Object.assign({}, window.APPRAISER_CONFIG || {}, opts || {});
    Object.assign(CONFIG.credits, (window.APPRAISER_CONFIG || {}).credits || {}, (opts || {}).credits || {});
    CONFIG.account = typeof given.account === "string" ? given.account : "";
    CONFIG.embedOrigin = typeof given.embedOrigin === "string" ? given.embedOrigin : "";
    CONFIG.onEvent = typeof given.onEvent === "function" ? given.onEvent : null;
    loadSave();
    let deskParam = "";
    try {
      const q = new URLSearchParams(location.search);
      deskParam = (q.get("desk") || "").trim().toLowerCase();
      G.from = (q.get("from") || "").replace(/[^a-z0-9_-]/gi, "").slice(0, 24);
    } catch {
      /* no query string to read */
    }
    if (!G.wallet.device) {
      G.wallet.device = "d" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      writeSave();
    }
    loadImages();
    injectCss();
    ac = new AbortController();
    const sig = ac.signal;
    host.innerHTML = "";
    const desk = el(`<div class="desk"></div>`);
    host.appendChild(desk);
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    desk.appendChild(canvas);
    const ctx = canvas.getContext("2d", { alpha: false });

    const side = (id, cls) => `
      <div class="side ${cls}" id="${id}">
        <img alt="" width="34" height="34" />
        <div><span class="who"></span><strong>0</strong><span class="combo"><b></b><i></i></span></div>
      </div>`;

    desk.insertAdjacentHTML(
      "beforeend",
      `
      <div class="hud" hidden>
        ${side("side-a", "")}
        <div class="mid">
          <button type="button" class="quiet" id="btn-mute" aria-pressed="false">Sound</button>
          <div class="timer" role="timer"><span>0:48</span><small></small></div>
          <button type="button" class="quiet" id="btn-pause" aria-label="Pause"><span class="pause-mark"><i></i><i></i></span></button>
        </div>
        ${side("side-b", "right")}
      </div>
      <p class="coach" hidden></p>
      <section class="sheet" data-screen="gate"><div class="inner">
        <p class="mark">VAULTIK</p>
        <h1>The Appraiser <em>One & Only</em></h1>
        <p class="lede">Two magpies. One desk. Cut what is authentic.</p>
        <form class="field" id="gate-form">
          <label><span>Desk code</span>
            <input name="code" inputmode="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go" aria-label="Desk code" />
          </label>
          <div class="row">
            <button class="primary" type="submit">Enter the desk</button>
          </div>
        </form>
        <p class="err" id="gate-err" role="alert"></p>
        <p class="hint">House code for this demo: appvlt123</p>
      </div></section>
      <section class="sheet" data-screen="select" hidden><div class="inner select">
        <div class="col">
          <p class="mark">CHOOSE A HAND</p>
          <h1>Who reads <em>the piece?</em></h1>
          <div class="cast" role="radiogroup" aria-label="Magpie">
            <button type="button" class="bird" data-bird="one" role="radio">
              <img alt="One, a magpie in a brass collar" />
              <b>One</b>
              <small>Brass collar.</small>
            </button>
            <button type="button" class="bird" data-bird="only" role="radio">
              <img alt="Only, a crested magpie with an ivory beak-band" />
              <b>Only</b>
              <small>Crest and ivory beak-band.</small>
            </button>
          </div>
        </div>
        <div class="col">
          <div class="modes" role="group" aria-label="Mode">
            <button type="button" data-mode="ai" aria-pressed="true">Versus the desk</button>
            <button type="button" data-mode="split" aria-pressed="false">Two at the desk</button>
          </div>
          <p class="hint" id="mode-hint"></p>
          <ul class="tells">
            <li><i class="ring real"></i> Solid brass. Authentic. Cut it.</li>
            <li><i class="ring fake"></i> Ember dash. Fake. Leave it.</li>
            <li><i class="ring charge"></i> Charge. Never.</li>
          </ul>
          <p class="hint turn">Turn the phone. The desk is wider that way.</p>
          <div class="row">
            <button class="primary" type="button" id="btn-start">Open the desk</button>
            <label class="check"><input type="checkbox" id="shake-toggle" /> Screen shake</label>
          </div>
        </div>
      </div></section>
      <section class="sheet" data-screen="pause" hidden><div class="inner">
        <p class="mark">HOLDING</p>
        <h1>The desk <em>is still.</em></h1>
        <div class="row">
          <button class="primary" type="button" id="btn-resume">Resume</button>
          <button type="button" id="btn-leave">Leave the desk</button>
        </div>
      </div></section>
      <section class="sheet" data-screen="end" hidden><div class="inner">
        <p class="mark">CURTAIN</p>
        <div class="end-cast"><img alt="" id="end-portrait" /><h1 id="end-title"></h1></div>
        <p class="film">Together, they became the Appraiser.</p>
        <ul class="stats" id="end-stats"></ul>
        <p class="hint" id="end-record"></p>
        <div class="purse" id="purse" hidden>
          <p class="hint" id="purse-line"></p>
          <form class="keep" id="keep-form" hidden>
            <input name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" enterkeyhint="send" placeholder="Email" aria-label="Email" required />
            <button type="submit">Keep my credits</button>
          </form>
          <a class="keep-link" id="keep-link" target="_blank" rel="noopener" hidden>Claim credits</a>
          <p class="hint fine" id="purse-fine"></p>
        </div>
        <div class="row">
          <button class="primary" type="button" id="btn-again">Run it back</button>
          <button type="button" id="btn-hands">Change hands</button>
          <button type="button" id="btn-share">Send the desk</button>
        </div>
      </div></section>
    `,
    );

    const $ = (sel) => desk.querySelector(sel);
    const ui = {
      desk,
      canvas,
      ctx,
      hud: $(".hud"),
      coach: $(".coach"),
      sideA: $("#side-a"),
      sideB: $("#side-b"),
      timer: $(".timer"),
      timerText: $(".timer span"),
      timerNote: $(".timer small"),
      err: $("#gate-err"),
      form: $("#gate-form"),
      modeHint: $("#mode-hint"),
      shake: $("#shake-toggle"),
      mute: $("#btn-mute"),
      again: $("#btn-again"),
      endTitle: $("#end-title"),
      endPortrait: $("#end-portrait"),
      endStats: $("#end-stats"),
      endRecord: $("#end-record"),
      purse: $("#purse"),
      purseLine: $("#purse-line"),
      purseFine: $("#purse-fine"),
      keepForm: $("#keep-form"),
      keepLink: $("#keep-link"),
      share: $("#btn-share"),
    };
    G.ui = ui;

    ui.shake.checked = G.shake && !reduced;
    ui.shake.disabled = reduced;
    paintMute(ui);
    paintBirds(ui);
    paintSelect(ui);

    const on = (node, type, fn, extra) => node.addEventListener(type, fn, Object.assign({ signal: sig }, extra || {}));

    // The first gesture anywhere may start audio.
    on(desk, "pointerdown", ensureAudio, { capture: true });
    if (motionQuery.addEventListener) {
      on(motionQuery, "change", () => {
        reduced = motionQuery.matches;
        ui.shake.disabled = reduced;
        ui.shake.checked = G.shake && !reduced;
      });
    }

    on(ui.form, "submit", (e) => {
      e.preventDefault();
      ensureAudio();
      const value = new FormData(ui.form).get("code");
      const code = String(value || "").trim().toLowerCase();
      if (code !== DEMO) {
        ui.err.textContent = "That code is not on this desk.";
        sfx("fake");
        return;
      }
      ui.err.textContent = "";
      ui.form.querySelector("input").blur();
      sfx("ui");
      show("select");
    });

    desk.querySelectorAll("[data-bird]").forEach((btn) => {
      on(btn, "click", () => {
        G.you = btn.dataset.bird;
        writeSave();
        paintSelect(ui);
        sfx("ui");
      });
    });
    desk.querySelectorAll("[data-mode]").forEach((btn) => {
      on(btn, "click", () => {
        G.mode = btn.dataset.mode;
        writeSave();
        paintSelect(ui);
        sfx("ui");
      });
    });
    on(ui.shake, "change", () => {
      G.shake = ui.shake.checked;
      writeSave();
    });
    on($("#btn-start"), "click", () => {
      sfx("ui");
      startRound(ui);
    });
    on($("#btn-pause"), "click", () => {
      if (G.screen === "play") show("pause");
    });
    on($("#btn-resume"), "click", () => show("play"));
    on($("#btn-leave"), "click", () => show("select"));
    on(ui.again, "click", () => {
      sfx("ui");
      startRound(ui);
    });
    on($("#btn-hands"), "click", () => show("select"));
    on(ui.share, "click", () => shareDesk(ui));
    on(ui.keepForm, "submit", (e) => {
      e.preventDefault();
      const email = String(new FormData(ui.keepForm).get("email") || "").trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) {
        ui.purseFine.textContent = "That email does not look right.";
        return;
      }
      G.wallet.email = email;
      writeSave();
      claim(ui);
    });
    on(ui.mute, "click", () => {
      G.mute = !G.mute;
      paintMute(ui);
      writeSave();
      if (!G.mute) sfx("ui");
    });

    on(window, "keydown", (e) => {
      if (e.repeat) return;
      if (e.target && e.target.tagName === "INPUT") return;
      G.keys.add(e.code);
      const playKeys = ["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyF"];
      if (G.screen === "play" && playKeys.includes(e.code)) e.preventDefault();
      if (e.code === "Escape" && G.screen === "play") show("pause");
      else if ((e.code === "Escape" || e.code === "Enter") && G.screen === "pause") {
        e.preventDefault();
        show("play");
      } else if (e.code === "KeyM" && (G.screen === "play" || G.screen === "pause")) ui.mute.click();
      if (G.screen === "play" && !G.over) {
        ensureAudio();
        if (G.mode === "split") {
          if (e.code === "KeyF") keyboardSlash(0);
          if (e.code === "Space") keyboardSlash(1);
        } else if (e.code === "Space" || e.code === "KeyF") keyboardSlash(null);
      }
    });
    on(window, "keyup", (e) => G.keys.delete(e.code));
    on(window, "blur", () => G.keys.clear());
    on(document, "visibilitychange", () => {
      if (document.hidden && G.screen === "play") show("pause");
      if (!document.hidden && audioCtx && audioCtx.state === "suspended") audioCtx.resume();
    });
    on(document, "gesturestart", (e) => e.preventDefault());

    on(canvas, "pointerdown", (e) => onDown(e, ui), { passive: false });
    on(canvas, "pointermove", (e) => onMove(e), { passive: false });
    on(canvas, "pointerup", (e) => onUp(e));
    on(canvas, "pointercancel", (e) => onUp(e));
    on(canvas, "contextmenu", (e) => e.preventDefault());

    const ro = new ResizeObserver(() => resize(ui));
    ro.observe(desk);
    sig.addEventListener("abort", () => ro.disconnect());
    on(window, "resize", () => resize(ui));
    resize(ui);
    show(deskParam === DEMO ? "select" : "gate");

    let last = performance.now();
    const frame = (now) => {
      if (!alive) return;
      const real = Math.min(0.05, (now - last) / 1000);
      last = now;
      G.now = now / 1000;
      try {
        if (G.screen === "play") update(real, ui);
        else idle(real);
        draw(ui);
      } catch (err) {
        // One bad frame must not leave a dead desk on someone's phone.
        if (!G.fault) console.error(err);
        G.fault = (G.fault || 0) + 1;
        if (G.fault > 30 && G.screen === "play") {
          G.fault = 0;
          show("select");
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  }

  function show(name) {
    G.screen = name;
    if (!G.ui) return;
    G.ui.desk.querySelectorAll("[data-screen]").forEach((node) => {
      node.hidden = node.dataset.screen !== name;
    });
    const live = name === "play" || name === "pause";
    G.ui.hud.hidden = !live;
    G.ui.coach.hidden = name !== "play";
    G.pointers.clear();
    G.keys.clear();
    if (name === "play") syncHud(true);
    if (name === "end") G.ui.again.focus({ preventScroll: true });
  }

  function paintMute(ui) {
    ui.mute.setAttribute("aria-pressed", G.mute ? "true" : "false");
    ui.mute.textContent = G.mute ? "Muted" : "Sound";
  }

  function paintBirds(ui) {
    ui.desk.querySelector('[data-bird="one"] img').src = images.one.src;
    ui.desk.querySelector('[data-bird="only"] img').src = images.only.src;
  }

  function paintSelect(ui) {
    ui.desk.querySelectorAll("[data-bird]").forEach((btn) => {
      btn.setAttribute("aria-checked", btn.dataset.bird === G.you ? "true" : "false");
    });
    ui.desk.querySelectorAll("[data-mode]").forEach((btn) => {
      btn.setAttribute("aria-pressed", btn.dataset.mode === G.mode ? "true" : "false");
    });
    ui.desk.querySelector(".cast").style.opacity = G.mode === "split" ? "0.55" : "1";
    ui.modeHint.textContent =
      G.mode === "split"
        ? "Same phone. Left thumb is One (WASD + F). Right thumb is Only (arrows + space)."
        : nameOf(otherId(G.you)) + " works the same desk. It reads, then commits. Faster when you lead.";
  }

  function resize(ui) {
    const rect = ui.desk.getBoundingClientRect();
    G.w = Math.max(1, rect.width);
    G.h = Math.max(1, rect.height);
    G.dpr = Math.min(window.devicePixelRatio || 1, 2);
    ui.canvas.width = Math.round(G.w * G.dpr);
    ui.canvas.height = Math.round(G.h * G.dpr);
    if (!G.reticleL.on) {
      G.reticleL.x = G.w * (G.mode === "split" ? 0.26 : 0.4);
      G.reticleL.y = G.h * 0.5;
    }
    if (!G.reticleR.on) {
      G.reticleR.x = G.w * 0.74;
      G.reticleR.y = G.h * 0.5;
    }
    paintBackdrop();
  }

  // The desk itself is painted once per size: lamp pool, grain, the front edge.
  function paintBackdrop() {
    const pad = 16;
    const c = document.createElement("canvas");
    c.width = Math.round((G.w + pad * 2) * G.dpr);
    c.height = Math.round((G.h + pad * 2) * G.dpr);
    const x = c.getContext("2d");
    x.scale(G.dpr, G.dpr);
    const W = G.w + pad * 2;
    const H = G.h + pad * 2;
    const g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#1f1a13");
    g.addColorStop(0.55, "#15120d");
    g.addColorStop(1, "#090807");
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
    const pool = x.createRadialGradient(W / 2, H * 0.46, 10, W / 2, H * 0.5, Math.max(W, H) * 0.6);
    pool.addColorStop(0, "rgba(198,161,90,0.17)");
    pool.addColorStop(0.6, "rgba(198,161,90,0.04)");
    pool.addColorStop(1, "rgba(198,161,90,0)");
    x.fillStyle = pool;
    x.fillRect(0, 0, W, H);
    const n = document.createElement("canvas");
    n.width = n.height = 96;
    const nx = n.getContext("2d");
    const img = nx.createImageData(96, 96);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 150 + Math.random() * 105;
      img.data[i] = v;
      img.data[i + 1] = v * 0.96;
      img.data[i + 2] = v * 0.86;
      img.data[i + 3] = 9;
    }
    nx.putImageData(img, 0, 0);
    x.fillStyle = x.createPattern(n, "repeat");
    x.fillRect(0, 0, W, H);
    G.bg = { canvas: c, pad };
  }

  /* --------------------------------------------------------------- round */

  function startRound(ui) {
    G.items = [];
    G.halves = [];
    G.pops = [];
    G.floaters = [];
    G.launches = [];
    G.keyBlades = [];
    G.deck = [];
    G.dealt = 0;
    for (const p of G.particles) p.on = false;
    G.pointers.clear();
    G.time = 0;
    G.left = ROUND;
    G.over = 0;
    G.spawnIn = 0.7;
    G.slow = 0;
    G.hitstop = 0;
    G.trauma = 0;
    G.flash = 0;
    G.lastTick = 0;
    G.lessonGiven = false;
    G.reticleL.on = false;
    G.reticleR.on = false;
    setupPlayers();
    G.rival = G.mode === "ai" ? makeRival() : null;
    say(G.taught ? "" : G.mode === "split" ? "Cut the brass ring on your side. Leave the ember dash." : "Cut the brass ring. Leave the ember dash.", 4.2);
    const aImg = ui.sideA.querySelector("img");
    const bImg = ui.sideB.querySelector("img");
    aImg.src = images[G.players.a.id].src;
    bImg.src = images[G.players.b.id].src;
    aImg.alt = nameOf(G.players.a.id);
    bImg.alt = nameOf(G.players.b.id);
    resize(ui);
    show("play");
    G.round = { started: Date.now(), token: "", mode: G.mode };
    emit("round:start", { mode: G.mode, you: G.players.a.id });
    if (creditsOn() && G.mode === "ai" && CONFIG.credits.endpoint) {
      const mine = G.round;
      post("/start", { device: G.wallet.device, partner: CONFIG.credits.partner }).then((r) => {
        if (r && typeof r.token === "string") mine.token = r.token;
      });
    }
  }

  function say(text, secs) {
    G.coachText = text;
    G.coach = text ? secs : 0;
  }

  function nameOf(id) {
    return id === "one" ? "One" : "Only";
  }

  function unit() {
    return clamp(Math.min(G.w, G.h) / 390, 0.85, 1.7);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }

  function rand(a, b) {
    return a + Math.random() * (b - a);
  }

  function progress() {
    return clamp(1 - G.left / ROUND, 0, 1);
  }

  /* The deal. The opening is fixed so a first round shows a real piece, then
     a fake, then (once ever) a charge on its own. After that it is weighted,
     with guards against the runs that feel unfair. Two at the desk deals the
     same sequence to both sides. */
  function deal(i) {
    while (G.deck.length <= i) {
      const n = G.deck.length;
      const prev = G.deck[n - 1];
      const prev2 = G.deck[n - 2];
      let k = "real";
      let solo = false;
      if (n < 2 || n === 3 || n === 4) k = "real";
      else if (n === 2) k = "fake";
      else if (!G.taught && n === TUNE.firstCharge + 1) {
        k = "charge";
        solo = true;
      } else {
        const w = TUNE.weights;
        const r = Math.random();
        const sincePower = n - lastIndex((d) => d.k === "loupe" || d.k === "slow");
        if (r < w.charge) {
          if (n >= TUNE.firstCharge && (G.taught || n > TUNE.firstCharge + 1) && prev.k !== "charge" && !prev.solo) k = "charge";
        } else if (r < w.charge + w.power) {
          if (n >= 6 && sincePower > 10) k = Math.random() < 0.5 ? "loupe" : "slow";
        } else if (r < w.charge + w.power + w.fake) {
          if (!(prev.k === "fake" && prev2.k === "fake")) k = "fake";
        }
      }
      G.deck.push({ k, solo, art: ["watch", "bag", "card"][(Math.random() * 3) | 0] });
    }
    return G.deck[i];
  }

  function lastIndex(fn) {
    for (let i = G.deck.length - 1; i >= 0; i--) if (fn(G.deck[i])) return i;
    return -99;
  }

  function radiusFor(kind) {
    return (kind === "charge" ? 38 : kind === "loupe" || kind === "slow" ? 35 : 43) * unit();
  }

  // Closest a new arc would ever come to the pieces already in the air.
  function clearance(x, vx, vy, g, r, isCharge, lane) {
    let worst = 1e9;
    for (const o of G.items) {
      if (!o.alive) continue;
      if (o.lane !== lane) continue;
      const wide = isCharge || o.k === "charge" ? 1.25 : 1.02;
      for (let t = 0; t < 1.7; t += 0.1) {
        const ax = x + vx * t;
        const ay = G.h + r + 6 + vy * t + 0.5 * g * t * t;
        const bx = o.x + o.vx * t;
        const by = o.y + o.vy * t + 0.5 * o.g * t * t;
        if (ay > G.h && by > G.h) continue;
        worst = Math.min(worst, Math.hypot(ax - bx, ay - by) - (r + o.r) * wide);
      }
    }
    for (const l of G.launches) {
      if (G.time - l.t < 0.5) worst = Math.min(worst, Math.abs(x - l.x) - (isCharge || l.charge ? 3.2 : 1.5) * r);
    }
    return worst;
  }

  function launch(card, lane, mirror) {
    const kind = card.k === "real" || card.k === "fake" ? card.art : card.k;
    const r = radiusFor(card.k);
    const u = unit();
    const g = TUNE.gravity * G.h;
    const y0 = G.h + r + 6;
    const topSafe = 58 * Math.min(u, 1.2) + r;
    const apex = Math.max(topSafe, G.h * rand(TUNE.apex[0], TUNE.apex[1]));
    const vy = -Math.sqrt(2 * g * (y0 - apex));
    const flight = (2 * -vy) / g;
    let x;
    let vx;
    let rot;
    let vr;
    if (mirror) {
      x = G.w - mirror.x;
      vx = -mirror.vx;
      rot = -mirror.rot;
      vr = -mirror.vr;
    } else {
      let minX = G.w * 0.1;
      let maxX = G.w * 0.9;
      if (lane === 0) {
        minX = G.w * 0.08;
        maxX = G.w * 0.42;
      }
      // Try a few columns and keep the one that stays clear of any charge.
      const mid = lane === 0 ? G.w * 0.25 : G.w * 0.5;
      let best = -1e9;
      for (let tries = 0; tries < 12; tries++) {
        const cx = rand(minX + r, maxX - r);
        const drift = clamp((mid - cx) * rand(0.1, 0.5) + rand(-0.05, 0.05) * G.w, -0.16 * G.w, 0.16 * G.w);
        const cvx = (lane == null ? drift : drift * 0.5) / flight;
        const c = clearance(cx, cvx, vy, g, r, card.k === "charge", lane);
        if (c > best) {
          best = c;
          x = cx;
          vx = cvx;
        }
        if (c > 0) break;
      }
      rot = rand(-0.5, 0.5);
      vr = rand(-0.9, 0.9);
    }
    const item = {
      id: G.seq++,
      k: card.k, // real | fake | charge | loupe | slow
      kind, // sprite family
      x,
      y: y0,
      vx,
      vy,
      g,
      r,
      rot,
      vr,
      lane,
      alive: true,
      seen: 0,
      mark: card.k === "charge" ? 1 : 0,
      caption: card.solo ? "CHARGE · LEAVE IT" : "",
      solo: card.solo,
    };
    G.launches.push({ x, t: G.time, charge: card.k === "charge" });
    if (G.launches.length > 12) G.launches.shift();
    G.items.push(item);
    return item;
  }

  function spawn(dt) {
    if (G.left < 0.9 || G.over) return;
    G.spawnIn -= dt;
    if (G.spawnIn > 0) return;
    const split = G.mode === "split";
    const key = split ? "split" : "ai";
    const liveCount = split ? countLane(0) : G.items.length;
    if (liveCount >= TUNE.maxLive[key]) return;
    const card = deal(G.dealt++);
    const first = launch(card, split ? 0 : null, null);
    if (split) launch(card, 1, first);
    const next = deal(G.dealt);
    const t = progress();
    let gap = lerp(TUNE.gap[key][0], TUNE.gap[key][1], t) * rand(0.8, 1.25);
    if (G.left < 10) gap *= 0.88;
    if (card.solo || next.solo) gap = Math.max(gap, 1.05);
    else if (G.dealt > 5 && card.k !== "charge" && next.k !== "charge" && Math.random() < TUNE.pair[key]) gap = 0.16;
    G.spawnIn = gap;
  }

  function countLane(lane) {
    let n = 0;
    for (const it of G.items) if (it.lane === lane && it.alive) n++;
    return n;
  }

  /* -------------------------------------------------------------- update */

  function update(real, ui) {
    if (G.hitstop > 0) {
      G.hitstop -= real;
      syncHud(false);
      return;
    }
    const dt = real * (G.slow > 0 ? TUNE.slowRate : 1);
    G.slow = Math.max(0, G.slow - real);
    G.time += dt;
    G.coach = Math.max(0, G.coach - real);

    if (G.over) {
      G.over -= real;
      stepItems(dt * 0.6, real);
      decay(dt, real);
      syncHud(false);
      if (G.over <= 0) finish(ui);
      return;
    }

    G.left -= real;
    if (G.left <= 0) {
      G.left = 0;
      G.over = 0.75;
      G.pointers.clear();
      sfx("end");
      syncHud(false);
      return;
    }
    const whole = Math.ceil(G.left);
    if (whole <= 5 && whole !== G.lastTick) {
      G.lastTick = whole;
      sfx("tick");
    }

    for (const p of [G.players.a, G.players.b]) {
      p.loupe = Math.max(0, p.loupe - real);
      p.lock = Math.max(0, p.lock - real);
      p.sting = Math.max(0, p.sting - real);
      if (p.combo > 0 && G.time - p.lastGood > TUNE.comboWindow) p.combo = 0;
    }

    stepItems(dt * (1 + TUNE.tempo * progress()), real);
    spawn(dt);
    if (G.rival) stepRival(real);
    moveReticles(real);
    decay(dt, real);
    syncHud(false);
  }

  function stepItems(dt, real) {
    for (const it of G.items) {
      it.vy += it.g * dt;
      it.x += it.vx * dt;
      it.y += it.vy * dt;
      it.rot += it.vr * dt;
      if (it.lane === 0) it.x = clamp(it.x, it.r + 4, G.w * 0.5 - it.r - 6);
      if (it.lane === 1) it.x = clamp(it.x, G.w * 0.5 + it.r + 6, G.w - it.r - 4);
      if (it.y < G.h - it.r * 0.4) {
        it.seen += real;
        const instant = it.k === "charge" || loupeOn(it);
        it.mark = instant ? 1 : Math.min(1, it.mark + real / TUNE.markTime);
      }
      if (it.y > G.h + it.r + 30 && it.vy > 0) {
        it.alive = false;
        if (it.solo) learnCharge();
      }
    }
    G.items = G.items.filter((it) => it.alive);
  }

  function learnCharge() {
    if (G.taught) return;
    G.taught = true;
    writeSave();
  }

  function idle(real) {
    G.time += real;
    decay(real, real);
  }

  function decay(dt, real) {
    G.trauma = Math.max(0, G.trauma - real * 1.9);
    G.flash = Math.max(0, G.flash - real * 2.2);
    for (const h of G.halves) {
      h.life -= dt;
      h.x += h.vx * dt;
      h.y += h.vy * dt;
      h.vy += h.g * dt;
      h.spin += h.vr * dt;
    }
    G.halves = G.halves.filter((h) => h.life > 0);
    for (const p of G.particles) {
      if (!p.on) continue;
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - 2.2 * dt;
      p.vy += 620 * dt;
      if (p.life <= 0) p.on = false;
    }
    for (const p of G.pops) p.life -= real;
    G.pops = G.pops.filter((p) => p.life > 0);
    for (const f of G.floaters) {
      f.life -= real;
      f.y -= (f.life > f.max - 0.12 ? 150 : 22) * real;
    }
    G.floaters = G.floaters.filter((f) => f.life > 0);
    G.keyBlades = G.keyBlades.filter((b) => G.now - b.pts[b.pts.length - 1].t < 0.3);
  }

  function moveReticles(real) {
    const speed = 620 * unit() * real;
    const K = (c) => G.keys.has(c);
    if (G.mode !== "split") {
      nudge(G.reticleL, K("ArrowLeft") || K("KeyA"), K("ArrowRight") || K("KeyD"), K("ArrowUp") || K("KeyW"), K("ArrowDown") || K("KeyS"), speed, null);
      return;
    }
    nudge(G.reticleL, K("KeyA"), K("KeyD"), K("KeyW"), K("KeyS"), speed, 0);
    nudge(G.reticleR, K("ArrowLeft"), K("ArrowRight"), K("ArrowUp"), K("ArrowDown"), speed, 1);
  }

  function nudge(r, left, right, up, down, speed, lane) {
    const dx = (right ? 1 : 0) - (left ? 1 : 0);
    const dy = (down ? 1 : 0) - (up ? 1 : 0);
    if (!dx && !dy) return;
    r.on = true;
    const m = Math.hypot(dx, dy) || 1;
    const minX = lane === 1 ? G.w * 0.5 + 16 : 16;
    const maxX = lane === 0 ? G.w * 0.5 - 16 : G.w - 16;
    r.x = clamp(r.x + (dx / m) * speed, minX, maxX);
    r.y = clamp(r.y + (dy / m) * speed, 16, G.h - 16);
  }

  function keyboardSlash(lane) {
    const player = lane === 1 ? G.players.b : G.players.a;
    const r = lane === 1 ? G.reticleR : G.reticleL;
    r.on = true;
    const u = unit();
    const dir = lane === 1 ? -1 : 1;
    const x1 = r.x - 56 * u * dir;
    const y1 = r.y - 26 * u;
    const x2 = r.x + 56 * u * dir;
    const y2 = r.y + 26 * u;
    const t = G.now;
    G.keyBlades.push({
      player,
      pts: [
        { x: x1, y: y1, t: t - 0.05 },
        { x: r.x, y: r.y - 3 * u, t: t - 0.02 },
        { x: x2, y: y2, t },
      ],
    });
    if (player.lock > 0) return;
    if (!trySlash(player, x1, y1, x2, y2)) sfx("air", { pan: panOf(r.x) });
  }

  /* --------------------------------------------------------------- input */

  function xy(e) {
    const rect = G.ui.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function fence(player, p) {
    if (G.mode !== "split") return p;
    if (player.lane === 0) p.x = Math.min(p.x, G.w * 0.5 - 2);
    else p.x = Math.max(p.x, G.w * 0.5 + 2);
    return p;
  }

  function onDown(e, ui) {
    if (G.screen !== "play" || G.over) return;
    e.preventDefault();
    try {
      ui.canvas.setPointerCapture(e.pointerId);
    } catch {
      /* Lost or synthetic pointers still cut through the events themselves. */
    }
    const p = xy(e);
    let player = G.players.a;
    if (G.mode === "split") player = p.x < G.w / 2 ? G.players.a : G.players.b;
    fence(player, p);
    G.pointers.set(e.pointerId, { player, travel: 0, armed: false, pts: [{ x: p.x, y: p.y, t: G.now }] });
  }

  function onMove(e) {
    const rec = G.pointers.get(e.pointerId);
    if (!rec || G.screen !== "play" || G.over) return;
    e.preventDefault();
    // Coalesced samples keep a fast flick from skipping over a piece.
    const batch = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
    const list = batch && batch.length ? batch : [e];
    for (const ev of list) feed(rec, fence(rec.player, xy(ev)));
  }

  function feed(rec, p) {
    const pts = rec.pts;
    const last = pts[pts.length - 1];
    const len = Math.hypot(p.x - last.x, p.y - last.y);
    if (len < 0.5) return;
    rec.travel += len;
    pts.push({ x: p.x, y: p.y, t: G.now });
    if (pts.length > 40) pts.shift();
    G.touch.x = p.x;
    G.touch.y = p.y;
    G.touch.t = G.now;
    if (rec.player.lock > 0) return;
    // A tap is not a cut. Once the finger has travelled, everything it has
    // crossed since it landed counts, however slowly it moved.
    if (!rec.armed) {
      if (rec.travel < 10 * unit()) return;
      rec.armed = true;
      for (let i = 1; i < pts.length; i++) trySlash(rec.player, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y, rec);
      return;
    }
    trySlash(rec.player, last.x, last.y, p.x, p.y, rec);
  }

  function onUp(e) {
    const rec = G.pointers.get(e.pointerId);
    if (rec) {
      rec.up = true;
      G.keyBlades.push({ player: rec.player, pts: rec.pts });
    }
    G.pointers.delete(e.pointerId);
  }

  function segHit(x1, y1, x2, y2, cx, cy, r) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len2 = dx * dx + dy * dy;
    let t = len2 < 0.01 ? 0 : ((cx - x1) * dx + (cy - y1) * dy) / len2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = x1 + dx * t;
    const py = y1 + dy * t;
    return (px - cx) * (px - cx) + (py - cy) * (py - cy) <= r * r;
  }

  // Generous on what you want, tight on what you fear.
  function reach(it) {
    const u = unit();
    if (it.k === "charge") return it.r * 0.78;
    if (it.k === "fake") return it.r * 0.92;
    return it.r + 9 * u;
  }

  function trySlash(player, x1, y1, x2, y2, rec) {
    if (!player || player.lock > 0 || G.screen !== "play" || G.over) return false;
    let ang = Math.atan2(y2 - y1, x2 - x1);
    if (rec && rec.pts.length > 3) {
      const a = rec.pts[rec.pts.length - 4];
      ang = Math.atan2(y2 - a.y, x2 - a.x);
    }
    let any = false;
    for (const it of G.items) {
      if (!it.alive) continue;
      if (G.mode === "split" && it.lane !== player.lane) continue;
      if (it.y > G.h + it.r * 0.2) continue;
      if (segHit(x1, y1, x2, y2, it.x, it.y, reach(it))) {
        resolve(it, player, ang);
        any = true;
        if (player.lock > 0) break;
      }
    }
    return any;
  }

  /* --------------------------------------------------------------- rival */

  /* The other magpie is a cursor with a job, not a timer. It notices a piece,
     travels to it, holds on it while it reads (the sweeping arc is the tell),
     then winds up and cuts, or lets go. You can take the piece out from under
     it at any point, and it will swing at air. */
  function makeRival() {
    return {
      x: G.w * 0.72,
      y: G.h * 0.56,
      state: "rest",
      t: rand(0.5, 0.9),
      target: null,
      read: 0,
      need: 0,
      skill: 0.5,
      judged: new Set(),
      blade: [],
      sx: 0,
      sy: 0,
      ex: 0,
      ey: 0,
      ang: 0,
      struck: false,
      flinch: 0,
      shrug: 0,
    };
  }

  function grade(pair, s) {
    return lerp(pair[0], pair[1], s);
  }

  function stepRival(real) {
    const R = G.rival;
    const T = TUNE.rival;
    const me = G.players.b;
    const lead = G.players.a.score - me.score;
    const want = clamp(0.5 + lead / (2 * T.lead), 0.1, 1);
    R.skill += (want - R.skill) * Math.min(1, real * 1.5);
    const s = R.skill;
    const u = unit();
    R.flinch = Math.max(0, R.flinch - real);
    R.shrug = Math.max(0, R.shrug - real);
    R.blade = R.blade.filter((p) => G.now - p.t < 0.2);
    const tgt = R.target && R.target.alive ? R.target : null;

    if (me.lock > 0) {
      R.state = "rest";
      R.t = 0.2;
      R.target = null;
      return;
    }

    if (R.state === "rest") {
      R.t -= real;
      glide(R, G.w * 0.7, G.h * 0.58, 260 * u, real);
      if (R.t <= 0) {
        const pick = choose(R, s);
        if (pick) {
          R.target = pick;
          R.state = "seek";
        }
      }
    } else if (R.state === "seek") {
      if (!tgt || tgt.y > G.h - tgt.r) return letGo(R, s, false);
      const d = glide(R, tgt.x, tgt.y, grade(T.travel, s) * u, real);
      if (tgt.k === "charge" && d < tgt.r * 2.6) return recoil(R, tgt, s);
      if (d < tgt.r * 0.7) {
        R.state = "read";
        R.read = 0;
        // An ember dash is quicker to dismiss than brass is to trust.
        R.need = grade(T.read, s) * rand(0.85, 1.2) * (me.loupe > 0 ? 0.55 : 1) * (tgt.k === "fake" ? 0.6 : 1);
      }
    } else if (R.state === "read") {
      if (!tgt) return letGo(R, s, true);
      if (tgt.y > G.h - tgt.r * 0.5) return letGo(R, s, false);
      glide(R, tgt.x, tgt.y, 2400 * u, real);
      R.read += real;
      if (R.read >= R.need) {
        R.judged.add(tgt.id);
        const sure = me.loupe > 0;
        let cut;
        if (tgt.k === "real") cut = Math.random() < (sure ? 0.98 : grade(T.cutsAuthentic, s));
        else if (tgt.k === "fake") cut = Math.random() < (sure ? 0.02 : grade(T.cutsFake, s));
        else cut = Math.random() < 0.8;
        if (!cut) {
          R.shrug = 0.3;
          return letGo(R, s, false);
        }
        windUp(R, tgt, s);
      }
    } else if (R.state === "wind") {
      R.t -= real;
      const k = 1 - clamp(R.t / 0.08, 0, 1);
      R.x = lerp(R.wx, R.sx, k);
      R.y = lerp(R.wy, R.sy, k);
      if (R.t <= 0) {
        R.state = "slash";
        R.t = 0.11;
        R.struck = false;
        R.blade.push({ x: R.x, y: R.y, t: G.now });
      }
    } else if (R.state === "slash") {
      R.t -= real;
      const k = 1 - clamp(R.t / 0.11, 0, 1);
      const px = R.x;
      const py = R.y;
      // Track the piece while swinging so a moving target is still struck true.
      const ox = tgt && !R.miss ? tgt.x - R.cx : 0;
      const oy = tgt && !R.miss ? tgt.y - R.cy : 0;
      R.x = lerp(R.sx, R.ex, k) + ox;
      R.y = lerp(R.sy, R.ey, k) + oy;
      R.blade.push({ x: R.x, y: R.y, t: G.now });
      if (!R.struck && tgt && segHit(px, py, R.x, R.y, tgt.x, tgt.y, tgt.r * 0.8)) {
        R.struck = true;
        resolve(tgt, me, R.ang);
      }
      if (R.t <= 0) {
        if (!R.struck) sfx("air", { pan: panOf(R.x) });
        R.target = null;
        R.state = "rest";
        R.t = grade(T.rest, s) * rand(0.8, 1.3) + (R.struck ? 0 : 0.2);
      }
    }
  }

  function glide(R, tx, ty, speed, real) {
    const dx = tx - R.x;
    const dy = ty - R.y;
    const d = Math.hypot(dx, dy);
    if (d < 0.5) return d;
    // Ease in to the piece: quick across the desk, soft on arrival.
    const step = Math.min(d, Math.max(speed * 0.25, Math.min(speed, d * 9)) * real);
    R.x += (dx / d) * step;
    R.y += (dy / d) * step;
    return d - step;
  }

  function choose(R, s) {
    let best = null;
    let bestScore = -1e9;
    const notice = grade(TUNE.rival.notice, s);
    for (const it of G.items) {
      if (!it.alive || R.judged.has(it.id) || it.seen < notice) continue;
      // Time left before the piece drops back past the desk edge.
      const a = 0.5 * it.g;
      const disc = it.vy * it.vy - 4 * a * (it.y - (G.h - it.r));
      const leftAir = disc > 0 ? (-it.vy + Math.sqrt(disc)) / (2 * a) : 0;
      if (leftAir < 0.55) continue;
      if (it.k === "charge") {
        // It will not go for a charge on purpose; now and then it drifts near one.
        if (Math.random() > 0.3) {
          R.judged.add(it.id);
          continue;
        }
      }
      // Nearest first, but it would rather work the part of the desk your blade is not on.
      const d = Math.hypot(it.x - R.x, it.y - R.y);
      const yours = G.now - G.touch.t < 1.2 ? Math.min(G.w * 0.4, Math.hypot(it.x - G.touch.x, it.y - G.touch.y)) : 0;
      const sc = -d + yours * 0.8 + rand(0, 140) + (it.k === "charge" ? -60 : 0);
      if (sc > bestScore) {
        bestScore = sc;
        best = it;
      }
    }
    return best;
  }

  function letGo(R, s, beaten) {
    R.target = null;
    R.state = "rest";
    R.t = grade(TUNE.rival.rest, s) * rand(0.8, 1.3) + (beaten ? 0.18 : 0);
  }

  function recoil(R, tgt, s) {
    R.judged.add(tgt.id);
    if (Math.random() < grade(TUNE.rival.cutsCharge, s)) return windUp(R, tgt, s);
    const dx = R.x - tgt.x;
    const dy = R.y - tgt.y;
    const d = Math.hypot(dx, dy) || 1;
    R.x += (dx / d) * tgt.r * 0.9;
    R.y += (dy / d) * tgt.r * 0.9;
    R.flinch = 0.34;
    letGo(R, s, false);
    R.t += 0.22;
  }

  function windUp(R, tgt, s) {
    const u = unit();
    const dir = Math.random() < 0.5 ? -1 : 1;
    const ang = rand(-0.6, 0.6);
    const ux = Math.cos(ang) * dir;
    const uy = Math.sin(ang) * dir;
    const half = tgt.r + 34 * u;
    R.miss = tgt.k !== "charge" && Math.random() < grade(TUNE.rival.whiff, s);
    const off = R.miss ? (tgt.r + rand(12, 26) * u) * (Math.random() < 0.5 ? -1 : 1) : rand(-0.3, 0.3) * tgt.r;
    R.cx = tgt.x;
    R.cy = tgt.y;
    R.sx = tgt.x - ux * half - uy * off;
    R.sy = tgt.y - uy * half + ux * off;
    R.ex = tgt.x + ux * half - uy * off;
    R.ey = tgt.y + uy * half + ux * off;
    R.wx = R.x;
    R.wy = R.y;
    R.ang = Math.atan2(uy, ux);
    R.state = "wind";
    R.t = 0.08;
  }

  /* ---------------------------------------------------------------- cuts */

  function panOf(x) {
    return (x / G.w) * 1.4 - 0.7;
  }

  function resolve(it, player, ang) {
    if (!it.alive) return;
    it.alive = false;
    const mine = !player.ai;
    const fresh = !G.taught;
    const pan = panOf(it.x);
    const img = spriteFor(it);
    G.halves.push(half(it, img, -1, ang), half(it, img, 1, ang));
    G.pops.push({ kind: "line", x: it.x, y: it.y, ang, r: it.r * 1.5, life: 0.12, max: 0.12, color: IVORY });
    if (it.solo) learnCharge();

    if (it.k === "loupe" || it.k === "slow") {
      if (it.k === "loupe") player.loupe = TUNE.loupe;
      else G.slow = TUNE.hourglass;
      G.pops.push({ kind: "ring", x: it.x, y: it.y, r: it.r, life: 0.4, max: 0.4, color: BRASS_HI });
      floater(it, it.k === "loupe" ? "LOUPE" : "HOURGLASS", "", BRASS_HI, mine);
      burst(it.x, it.y, BRASS_HI, 10, ang);
      sfx("power", { pan, rival: !mine });
      return;
    }

    if (it.k === "charge") {
      player.score = Math.max(0, player.score - TUNE.chargeCost);
      player.combo = 0;
      player.lock = TUNE.chargeLock;
      player.sting = 0.9;
      player.charges++;
      player.wrong++;
      G.pops.push({ kind: "ring", x: it.x, y: it.y, r: it.r, life: 0.5, max: 0.5, color: EMBER, big: true });
      G.pops.push({ kind: "ring", x: it.x, y: it.y, r: it.r * 0.5, life: 0.34, max: 0.34, color: IVORY, big: true });
      floater(it, "CHARGE", "−" + TUNE.chargeCost, EMBER, mine);
      burst(it.x, it.y, EMBER, 26, null);
      burst(it.x, it.y, "#3a2a22", 10, null);
      // The blast shoves the rest of the desk.
      for (const o of G.items) {
        if (!o.alive || o.lane !== it.lane) continue;
        const dx = o.x - it.x;
        const dy = o.y - it.y;
        const d = Math.hypot(dx, dy) || 1;
        const push = clamp(1 - d / (G.h * 0.7), 0, 1) * G.h * 0.5;
        o.vx += (dx / d) * push;
        o.vy += (dy / d) * push * 0.6;
      }
      G.flash = mine ? 0.5 : 0.2;
      if (!reduced && G.shake) G.trauma = Math.min(1, G.trauma + (mine ? 0.85 : 0.4));
      if (!reduced) G.hitstop = mine ? 0.09 : 0.03;
      sfx("charge", { pan, rival: !mine });
      if (mine && navigator.vibrate && !reduced) navigator.vibrate([18, 30, 40]);
      if (mine && !G.lessonGiven && fresh) say("That was a charge. The run is gone. Leave them.", 3);
      if (mine) G.lessonGiven = true;
      bump(player, true);
      return;
    }

    if (it.k === "fake") {
      player.score = Math.max(0, player.score - TUNE.fakeCost);
      player.combo = 0;
      player.sting = 0.6;
      player.wrong++;
      G.pops.push({ kind: "ring", x: it.x, y: it.y, r: it.r, life: 0.34, max: 0.34, color: EMBER, dash: true });
      floater(it, "FAKE", "−" + TUNE.fakeCost, EMBER, mine);
      burst(it.x, it.y, EMBER, 12, ang);
      if (!reduced && G.shake && mine) G.trauma = Math.min(1, G.trauma + 0.34);
      sfx("fake", { pan, rival: !mine });
      if (mine && navigator.vibrate && !reduced) navigator.vibrate(24);
      bump(player, true);
      return;
    }

    // Authentic. The only thing that pays.
    if (G.time - player.lastGood <= TUNE.comboWindow) player.combo += 1;
    else player.combo = 1;
    player.bestCombo = Math.max(player.bestCombo, player.combo);
    player.lastGood = G.time;
    player.correct++;
    const run = Math.min(TUNE.comboCap, player.combo);
    const pts = Math.round(TUNE.base * (1 + (run - 1) * 0.5));
    player.score += pts;
    G.pops.push({ kind: "ring", x: it.x, y: it.y, r: it.r, life: 0.3, max: 0.3, color: BRASS });
    floater(it, run > 1 ? "×" + run : "", "+" + pts, mine ? BRASS_HI : "#a99e88", mine);
    burst(it.x, it.y, BRASS, 9 + run * 2, ang);
    burst(it.x, it.y, IVORY, 3, ang);
    if (mine) {
      if (!reduced && G.shake) G.trauma = Math.min(1, G.trauma + 0.1 + run * 0.03);
      // A beat of stillness on the cut. Not when two thumbs share the clock.
      if (!reduced && G.mode === "ai") G.hitstop = 0.028 + run * 0.006;
      if (navigator.vibrate && !reduced) navigator.vibrate(8);
    }
    sfx("cut", { pan, run, rival: !mine });
    bump(player, false);
  }

  function half(it, img, dir, ang) {
    const nx = -Math.sin(ang) * dir;
    const ny = Math.cos(ang) * dir;
    const sp = G.h * rand(0.36, 0.52);
    const along = G.h * 0.22;
    return {
      img,
      x: it.x,
      y: it.y,
      vx: nx * sp + Math.cos(ang) * along + it.vx * 0.4,
      vy: ny * sp + Math.sin(ang) * along + it.vy * 0.35 - G.h * 0.12,
      g: it.g * 0.9,
      rot: it.rot,
      ang,
      spin: 0,
      vr: dir * rand(2.5, 5),
      life: 0.6,
      max: 0.6,
      r: it.r,
      side: dir,
    };
  }

  function burst(x, y, color, n, ang) {
    if (reduced) n = Math.min(n, 3);
    const u = unit();
    for (let i = 0; i < n; i++) {
      let p = G.particles.find((q) => !q.on);
      if (!p) {
        if (G.particles.length > 160) return;
        p = { on: false };
        G.particles.push(p);
      }
      // Shards follow the blade; a blast goes everywhere.
      const a = ang == null ? rand(0, Math.PI * 2) : ang + (Math.random() < 0.5 ? 0 : Math.PI) + rand(-0.55, 0.55);
      const sp = rand(120, 520) * u;
      p.on = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(a) * sp;
      p.vy = Math.sin(a) * sp - 60 * u;
      p.life = rand(0.25, 0.55);
      p.max = p.life;
      p.color = color;
      p.size = rand(1.5, 3.6) * u;
      p.a = a;
    }
  }

  function floater(it, top, text, color, mine) {
    G.floaters.push({ x: it.x, y: it.y - it.r * 1.15, top, text, color, mine, life: 0.85, max: 0.85 });
  }

  function bump(player, bad) {
    const ui = G.ui;
    if (!ui || reduced) return;
    const node = (player === G.players.a ? ui.sideA : ui.sideB).querySelector("strong");
    if (!node.animate) return;
    node.animate(
      bad
        ? [{ transform: "translateX(-4px)" }, { transform: "translateX(4px)" }, { transform: "translateX(-2px)" }, { transform: "none" }]
        : [{ transform: "scale(1.2)" }, { transform: "scale(1)" }],
      { duration: bad ? 240 : 190, easing: "ease-out" },
    );
  }

  function spriteFor(it) {
    if (it.k === "charge") return images.bomb;
    if (it.k === "loupe") return images.loupe;
    if (it.k === "slow") return images.slow;
    return images[it.k === "fake" ? it.kind + "-fake" : it.kind];
  }

  /* ----------------------------------------------------------------- hud */

  function syncHud(force) {
    const ui = G.ui;
    if (!ui || !G.players) return;
    const a = G.players.a;
    const b = G.players.b;
    paintSide(ui.sideA, a, b, force);
    paintSide(ui.sideB, b, a, force);
    const label = clock(G.left);
    if (ui.timerText.textContent !== label) ui.timerText.textContent = label;
    const note = G.slow > 0 ? "SLOW" : "";
    if (ui.timerNote.textContent !== note) ui.timerNote.textContent = note;
    ui.timer.classList.toggle("late", G.left <= 10);
    const coach = G.coach > 0 ? G.coachText : "";
    if (ui.coach.textContent !== coach) ui.coach.textContent = coach;
    if (coach) ui.coach.style.opacity = String(Math.min(1, G.coach * 2));
  }

  function paintSide(node, self, other, force) {
    if (force) self.shown = self.score;
    else if (self.shown !== self.score) {
      const d = self.score - self.shown;
      self.shown = Math.abs(d) < 2 ? self.score : self.shown + d * 0.28;
    }
    const strong = node.querySelector("strong");
    const text = commas(self.shown);
    if (strong.textContent !== text) strong.textContent = text;
    node.classList.toggle("lead", self.score > other.score);
    node.classList.toggle("stung", self.sting > 0);
    node.style.opacity = self.lock > 0 ? "0.45" : "1";
    const who = node.querySelector(".who");
    const tag = nameOf(self.id) + (self.loupe > 0 ? " · <i>LOUPE</i>" : "");
    if (who.dataset.tag !== tag) {
      who.dataset.tag = tag;
      who.innerHTML = tag;
    }
    const run = Math.min(TUNE.comboCap, self.combo);
    const b = node.querySelector(".combo b");
    const c = run >= 2 ? "×" + run : "";
    if (b.textContent !== c) b.textContent = c;
    const fuse = self.combo >= 1 ? clamp(1 - (G.time - self.lastGood) / TUNE.comboWindow, 0, 1) : 0;
    node.querySelector(".combo i").style.transform = "scaleX(" + fuse.toFixed(3) + ")";
  }

  function commas(n) {
    return Math.round(n).toLocaleString("en-US");
  }

  function clock(s) {
    const t = Math.max(0, Math.ceil(s));
    return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0");
  }

  function finish(ui) {
    const a = G.players.a;
    const b = G.players.b;
    const tie = a.score === b.score;
    const top = a.score >= b.score ? a : b;
    const gap = Math.abs(a.score - b.score);
    let title = "A matched pair.";
    if (!tie && G.mode === "ai") title = top === a ? "The desk is yours." : nameOf(b.id) + " had the sharper eye.";
    if (!tie && G.mode === "split") title = nameOf(top.id) + " kept the desk.";
    ui.endTitle.textContent = title;
    ui.endPortrait.src = images[top.id].src;
    ui.endPortrait.alt = nameOf(top.id);
    const bestRun = G.mode === "split" ? Math.max(a.bestCombo, b.bestCombo) : a.bestCombo;
    const watched = G.mode === "split" ? Math.max(a.score, b.score) : a.score;
    let record = "";
    if (watched > G.best) {
      G.best = watched;
      record = "New desk record.";
    } else if (G.best > 0) record = "Desk record " + commas(G.best) + ".";
    if (!tie) record = "By " + commas(gap) + ". " + record;
    if (bestRun > G.bestCombo) G.bestCombo = bestRun;
    G.taught = true;
    writeSave();
    const eye = (p) => (p.correct + p.wrong ? Math.round((p.correct / (p.correct + p.wrong)) * 100) + "%" : "—");
    const rows = [
      [nameOf(a.id), commas(a.score)],
      [nameOf(b.id), commas(b.score)],
    ];
    if (G.mode === "ai") rows.push(["Your eye", eye(a)], ["Longest run", a.bestCombo > 1 ? String(a.bestCombo) : "—"], ["Charges cut", String(a.charges)]);
    else rows.push(["One's eye", eye(a)], ["Only's eye", eye(b)], ["Longest run", bestRun > 1 ? String(bestRun) : "—"]);
    ui.endStats.innerHTML = "";
    for (const [k, v] of rows) {
      const li = document.createElement("li");
      const bEl = document.createElement("b");
      const sEl = document.createElement("span");
      bEl.textContent = v;
      sEl.textContent = k;
      li.append(bEl, sEl);
      ui.endStats.appendChild(li);
    }
    ui.endRecord.textContent = record.trim();
    G.items = [];
    const result = {
      mode: G.mode,
      you: a.id,
      score: a.score,
      rival: b.score,
      won: a.score > b.score,
      authentic: a.correct,
      fakes: a.wrong - a.charges,
      charges: a.charges,
      run: a.bestCombo,
      seconds: Math.round((Date.now() - G.round.started) / 1000),
    };
    result.credits = settle(result);
    G.round.result = result;
    paintPurse(ui, result.credits, "");
    emit("round:end", result);
    show("end");
    if (result.credits > 0 && CONFIG.credits.endpoint && (CONFIG.account || G.wallet.email)) claim(ui);
  }

  /* ------------------------------------------------------------- credits */

  function creditsOn() {
    return CONFIG.credits.enabled !== false;
  }

  function today() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  // What a round earned, after the round cap and what is left of today's cap.
  function settle(r) {
    if (!creditsOn() || r.mode !== "ai") return 0;
    const C = TUNE.credits;
    const w = G.wallet;
    const day = today();
    if (w.day !== day) {
      const y = new Date();
      y.setDate(y.getDate() - 1);
      const yest = y.getFullYear() + "-" + String(y.getMonth() + 1).padStart(2, "0") + "-" + String(y.getDate()).padStart(2, "0");
      w.streak = w.day === yest ? w.streak + 1 : 1;
      w.day = day;
      w.today = 0;
    }
    let earned = r.authentic * C.perAuthentic + r.fakes * C.perFake + r.charges * C.perCharge + (r.won ? C.win : 0);
    earned = clamp(Math.round(earned), 0, C.roundCap);
    earned = Math.min(earned, Math.max(0, C.dayCap - w.today));
    w.today += earned;
    w.held += earned;
    writeSave();
    return earned;
  }

  function paintPurse(ui, earned, note) {
    const on = creditsOn() && G.mode === "ai";
    ui.purse.hidden = !on;
    if (!on) return;
    const w = G.wallet;
    const C = TUNE.credits;
    const cc = CONFIG.credits;
    const full = w.today >= C.dayCap;
    let line = "<b>+" + earned + " desk credits.</b> ";
    line += full ? "Today's " + C.dayCap + " are in. The desk pays again tomorrow." : w.today + " of today's " + C.dayCap + ".";
    if (w.streak > 1) line += " Day " + w.streak + " running.";
    if (w.banked > 0) line += " " + commas(w.banked) + " kept.";
    ui.purseLine.innerHTML = line;
    const canPost = !!cc.endpoint;
    const known = !!(CONFIG.account || w.email);
    ui.keepForm.hidden = !(canPost && !known && w.held > 0);
    ui.keepLink.hidden = !(!canPost && cc.claimUrl && w.held > 0);
    if (!ui.keepLink.hidden) {
      const sep = cc.claimUrl.includes("?") ? "&" : "?";
      ui.keepLink.href = cc.claimUrl + sep + "credits=" + w.held + "&device=" + encodeURIComponent(w.device) + (G.from ? "&from=" + G.from : "");
    }
    let fine = note;
    if (!fine) {
      if (!canPost && !cc.claimUrl) fine = commas(w.held) + " held on this device.";
      else if (canPost && !known) fine = "Sends your email and credit total to " + partnerName() + ". Nothing else.";
      else if (cc.redeemLine) fine = cc.redeemLine;
    }
    ui.purseFine.textContent = fine;
  }

  function partnerName() {
    const p = String(CONFIG.credits.partner || "Vaultik");
    return p.charAt(0).toUpperCase() + p.slice(1);
  }

  function post(path, body) {
    const base = CONFIG.credits.endpoint.replace(/\/+$/, "");
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 7000);
    return fetch(base + path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: ctl.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .finally(() => clearTimeout(timer));
  }

  // Hand the held credits to the claim service. Held credits stay held until it says yes.
  function claim(ui) {
    const w = G.wallet;
    const r = G.round && G.round.result;
    if (!CONFIG.credits.endpoint || w.held <= 0 || G.claiming) return;
    G.claiming = true;
    const btn = ui.keepForm.querySelector("button");
    btn.disabled = true;
    ui.purseFine.textContent = "Keeping them…";
    post("/claim", {
      v: 1,
      token: (G.round && G.round.token) || "",
      device: w.device,
      partner: CONFIG.credits.partner,
      account: CONFIG.account || "",
      email: CONFIG.account ? "" : w.email,
      from: G.from,
      held: w.held,
      round: r || null,
    }).then((res) => {
      G.claiming = false;
      btn.disabled = false;
      if (!G.ui) return;
      if (res && Number.isFinite(res.credited)) {
        const got = clamp(Math.floor(res.credited), 0, w.held);
        w.banked = Number.isFinite(res.balance) ? Math.max(0, Math.floor(res.balance)) : w.banked + got;
        w.held = 0;
        writeSave();
        emit("claim", { credited: got, balance: w.banked });
        // The service has the last word. What it would not verify is let go, not re-sent.
        const where = CONFIG.account ? "Credited to your " + partnerName() + " account." : "Kept under " + w.email + ".";
        paintPurse(ui, r ? r.credits : 0, got > 0 ? got + " credits. " + where : "This round could not be verified, so it was not kept.");
      } else {
        paintPurse(ui, r ? r.credits : 0, "Could not reach " + partnerName() + ". Your credits are still held here.");
      }
    });
  }

  function shareDesk(ui) {
    const r = (G.round && G.round.result) || { score: 0, won: false };
    let url = location.href.split("#")[0].split("?")[0];
    if (!/^https?:/.test(url)) url = "";
    if (url) url += "?desk=" + DEMO + "&from=" + G.wallet.device.slice(0, 12);
    const text = (r.won ? "I kept the desk with " : "The desk beat me at ") + commas(r.score) + ". The Appraiser: One & Only. Your cut.";
    emit("share", { score: r.score });
    const done = (msg) => {
      ui.share.textContent = msg;
      setTimeout(() => {
        if (G.ui) ui.share.textContent = "Send the desk";
      }, 1800);
    };
    if (navigator.share && url) {
      navigator.share({ title: "The Appraiser: One & Only", text, url }).catch(() => {});
    } else if (navigator.clipboard && url) {
      navigator.clipboard.writeText(text + " " + url).then(() => done("Link copied"), () => done("Copy failed"));
    } else done("Open it from a web address to send");
  }

  function emit(name, data) {
    const detail = Object.assign({ partner: CONFIG.credits.partner }, data);
    try {
      if (CONFIG.onEvent) CONFIG.onEvent(name, detail);
      window.dispatchEvent(new CustomEvent("appraiser:" + name, { detail }));
      if (CONFIG.embedOrigin && window.parent && window.parent !== window) {
        window.parent.postMessage({ type: "appraiser:" + name, detail }, CONFIG.embedOrigin);
      }
    } catch {
      /* a host page's listener must never break the desk */
    }
  }

  /* ---------------------------------------------------------------- draw */

  function draw(ui) {
    const ctx = ui.ctx;
    if (!ctx || !G.w) return;
    const u = unit();
    const shake = !reduced && G.shake ? G.trauma * G.trauma : 0;
    const ox = shake ? (Math.random() * 2 - 1) * 11 * shake : 0;
    const oy = shake ? (Math.random() * 2 - 1) * 9 * shake : 0;
    ctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
    if (G.bg) ctx.drawImage(G.bg.canvas, ox - G.bg.pad, oy - G.bg.pad, G.w + G.bg.pad * 2, G.h + G.bg.pad * 2);
    else {
      ctx.fillStyle = INK;
      ctx.fillRect(0, 0, G.w, G.h);
    }
    ctx.save();
    ctx.translate(ox, oy);
    const live = G.screen === "play" || G.screen === "pause";
    if (G.mode === "split" && live) {
      ctx.strokeStyle = "rgba(198,161,90,0.3)";
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 9]);
      ctx.beginPath();
      ctx.moveTo(G.w / 2, 58);
      ctx.lineTo(G.w / 2, G.h);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (G.slow > 0 && live) {
      ctx.fillStyle = "rgba(243,234,215,0.045)";
      ctx.fillRect(-20, -20, G.w + 40, G.h + 40);
    }

    if (live) {
      for (const it of G.items) drawItem(ctx, it, u);
      if (G.rival) drawRivalTell(ctx, G.rival, u);
    }
    for (const h of G.halves) drawHalf(ctx, h);
    for (const p of G.pops) drawPop(ctx, p, u);
    if (live) {
      for (const b of G.keyBlades) drawBlade(ctx, b.pts, hue(b.player.id), b.player.lock > 0, u);
      for (const rec of G.pointers.values()) drawBlade(ctx, rec.pts, hue(rec.player.id), rec.player.lock > 0, u);
      if (G.rival) drawBlade(ctx, G.rival.blade, hue(G.players.b.id), false, u * 0.8);
    }
    for (const p of G.particles) {
      if (!p.on) continue;
      ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.size;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 0.022, p.y - p.vy * 0.022);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (const f of G.floaters) drawFloater(ctx, f, u);
    if (G.screen === "play") {
      if (G.reticleL.on) drawReticle(ctx, G.reticleL, hue(G.players.a.id), u);
      if (G.mode === "split" && G.reticleR.on) drawReticle(ctx, G.reticleR, hue(G.players.b.id), u);
      if (G.rival) drawRival(ctx, G.rival, u);
    }
    ctx.restore();

    // A wrong cut burns in from the edge of whoever made it.
    if (live && G.players) {
      const a = G.players.a;
      const b = G.players.b;
      if (G.mode === "split") {
        sting(ctx, a.sting, 0, G.w * 0.5, 1);
        sting(ctx, b.sting, G.w, G.w * 0.5, -1);
      } else if (a.sting > 0) {
        sting(ctx, a.sting, 0, G.w * 0.32, 1);
        sting(ctx, a.sting, G.w, G.w * 0.32, -1);
      }
    }
    if (G.flash > 0) {
      ctx.globalAlpha = Math.min(0.42, G.flash) * (reduced ? 0.5 : 1);
      ctx.fillStyle = EMBER;
      ctx.fillRect(0, 0, G.w, G.h);
      ctx.globalAlpha = 1;
    }
    if (G.over > 0) {
      ctx.globalAlpha = clamp(1 - G.over / 0.75, 0, 1) * 0.6;
      ctx.fillStyle = INK;
      ctx.fillRect(0, 0, G.w, G.h);
      ctx.globalAlpha = 1;
    }
  }

  function sting(ctx, amount, edge, depth, dir) {
    if (amount <= 0) return;
    const g = ctx.createLinearGradient(edge, 0, edge + depth * dir, 0);
    g.addColorStop(0, "rgba(212,101,74," + (0.5 * Math.min(1, amount * 1.6)).toFixed(3) + ")");
    g.addColorStop(1, "rgba(212,101,74,0)");
    ctx.fillStyle = g;
    ctx.fillRect(dir > 0 ? edge : edge - depth, 0, depth, G.h);
  }

  function drawItem(ctx, it, u) {
    const R = it.r;
    const m = it.mark;
    const loupe = loupeOn(it);
    const x = it.x;
    const y = it.y;

    // A lit pad under every piece so ink-black leather still reads on the desk.
    let tint = "243,234,215";
    let lift = 0.1;
    if (it.k === "real") {
      tint = m > 0.5 ? "214,178,104" : tint;
      lift = 0.1 + 0.14 * m;
    } else if (it.k === "fake") {
      tint = m > 0.5 ? "212,101,74" : tint;
      lift = 0.1 + 0.06 * m;
    } else if (it.k === "charge") {
      tint = "212,101,74";
      lift = 0.2 + 0.12 * Math.sin(G.now * 11);
    } else lift = 0.16;
    const pad = ctx.createRadialGradient(x, y, R * 0.2, x, y, R * 1.35);
    pad.addColorStop(0, "rgba(" + tint + "," + lift.toFixed(3) + ")");
    pad.addColorStop(0.75, "rgba(" + tint + "," + (lift * 0.55).toFixed(3) + ")");
    pad.addColorStop(1, "rgba(" + tint + ",0)");
    ctx.fillStyle = pad;
    ctx.beginPath();
    ctx.arc(x, y, R * 1.35, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(it.rot);
    blit(ctx, spriteFor(it), R * (loupe ? 1.78 : 1.62));
    ctx.restore();

    const start = -Math.PI / 2;
    ctx.lineCap = "butt";
    if (it.k === "charge") {
      // Not a ring at all: three heavy ember bars turning round a hot core.
      const spin = reduced ? 0 : G.now * 2.2;
      const rr = R + 5 * u + (reduced ? 0 : Math.sin(G.now * 11) * 1.5 * u);
      ctx.strokeStyle = EMBER;
      ctx.lineWidth = 5 * u;
      for (let i = 0; i < 3; i++) {
        const a0 = spin + (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(x, y, rr, a0, a0 + 1.15);
        ctx.stroke();
      }
      ctx.lineWidth = 1.2 * u;
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      ctx.arc(x, y, rr + 6 * u, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else if (it.k === "loupe" || it.k === "slow") {
      ctx.strokeStyle = BRASS_HI;
      ctx.lineWidth = 1.6 * u;
      ctx.setLineDash([1.5 * u, 5 * u]);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(x, y, R + 3 * u, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineCap = "butt";
    } else {
      // Unread: a hairline. Read: the ring sweeps on, brass solid or ember dash.
      if (m < 1) {
        ctx.strokeStyle = "rgba(243,234,215," + (0.3 * (1 - m)).toFixed(3) + ")";
        ctx.lineWidth = 1 * u;
        ctx.beginPath();
        ctx.arc(x, y, R + 2 * u, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (m > 0) {
        if (it.k === "fake") {
          ctx.strokeStyle = EMBER;
          ctx.lineWidth = (loupe ? 4.4 : 3.6) * u;
          const dash = (2 * Math.PI * (R + 2 * u)) / 14;
          ctx.setLineDash([dash * 0.52, dash * 0.48]);
          ctx.lineDashOffset = reduced ? 0 : -G.now * 18 * u;
        } else {
          ctx.strokeStyle = BRASS;
          ctx.lineWidth = (loupe ? 4.4 : 3.6) * u;
        }
        ctx.beginPath();
        ctx.arc(x, y, R + 2 * u, start, start + Math.PI * 2 * m);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.lineDashOffset = 0;
        if (it.k === "real" && m >= 1) {
          ctx.strokeStyle = "rgba(232,215,168,0.55)";
          ctx.lineWidth = 1 * u;
          ctx.beginPath();
          ctx.arc(x, y, R + 2 * u, start + 0.5, start + 1.5);
          ctx.stroke();
        }
      }
    }

    const label = loupe && it.k !== "loupe" && it.k !== "slow" ? (it.k === "charge" ? "CHARGE" : it.k === "fake" ? "FAKE" : "AUTHENTIC") : it.caption;
    if (label && it.y < G.h - R) {
      const bad = it.k !== "real";
      ctx.font = "600 " + Math.round(9.5 * u) + "px Outfit, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const w = ctx.measureText(label).width + 12 * u;
      const ly = y + R + 15 * u;
      ctx.fillStyle = "rgba(18,16,12,0.86)";
      ctx.fillRect(x - w / 2, ly - 8 * u, w, 16 * u);
      ctx.fillStyle = bad ? EMBER : BRASS_HI;
      ctx.fillText(label, x, ly + 0.5);
      ctx.textBaseline = "alphabetic";
    }
  }

  function loupeOn(it) {
    if (!G.players) return false;
    if (G.mode === "split") return (it.lane === 1 ? G.players.b : G.players.a).loupe > 0;
    return G.players.a.loupe > 0;
  }

  function blit(ctx, img, box) {
    if (img && img.complete && img.naturalWidth) {
      const s = box / Math.max(img.naturalWidth, img.naturalHeight);
      const w = img.naturalWidth * s;
      const h = img.naturalHeight * s;
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      return;
    }
    ctx.fillStyle = BRASS;
    ctx.beginPath();
    ctx.arc(0, 0, box * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawHalf(ctx, h) {
    const L = h.r * 1.5;
    ctx.save();
    ctx.globalAlpha = clamp(h.life / (h.max * 0.45), 0, 1);
    ctx.translate(h.x, h.y);
    ctx.rotate(h.spin);
    ctx.rotate(h.ang);
    ctx.beginPath();
    ctx.rect(-L, h.side < 0 ? -L : 0, L * 2, L);
    ctx.clip();
    ctx.rotate(h.rot - h.ang);
    blit(ctx, h.img, h.r * 1.62);
    ctx.restore();
  }

  function drawPop(ctx, p, u) {
    const k = 1 - p.life / p.max;
    ctx.save();
    ctx.globalAlpha = (1 - k) * (1 - k);
    ctx.strokeStyle = p.color;
    if (p.kind === "line") {
      ctx.lineCap = "round";
      ctx.lineWidth = lerp(4, 0.5, k) * u;
      const len = p.r * (1 + k * 0.5);
      ctx.beginPath();
      ctx.moveTo(p.x - Math.cos(p.ang) * len, p.y - Math.sin(p.ang) * len);
      ctx.lineTo(p.x + Math.cos(p.ang) * len, p.y + Math.sin(p.ang) * len);
      ctx.stroke();
    } else {
      const grow = reduced ? 1.15 : p.big ? 3.4 : 1.7;
      ctx.lineWidth = lerp(p.big ? 9 : 4, 0.5, k) * u;
      if (p.dash) ctx.setLineDash([7 * u, 6 * u]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * lerp(1, grow, 1 - (1 - k) * (1 - k)), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // A blade is a ribbon that thins with age: wide and soft under, bright on top.
  function drawBlade(ctx, pts, color, dead, u) {
    const n = pts.length;
    if (n < 2) return;
    const LIFE = 0.17;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (let pass = 0; pass < 2; pass++) {
      ctx.strokeStyle = dead ? "rgba(212,101,74,0.5)" : pass === 0 ? color : "#fffaf0";
      for (let i = 1; i < n; i++) {
        const age = (G.now - pts[i].t) / LIFE;
        if (age >= 1) continue;
        const k = 1 - age;
        ctx.globalAlpha = (pass === 0 ? 0.5 : 0.95) * k;
        ctx.lineWidth = (pass === 0 ? 11 : 3.2) * k * u;
        ctx.beginPath();
        ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
        ctx.lineTo(pts[i].x, pts[i].y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawFloater(ctx, f, u) {
    const k = f.life / f.max;
    const size = (f.mine ? 22 : 15) * u;
    ctx.save();
    ctx.globalAlpha = clamp(k * 2.2, 0, 1) * (f.mine ? 1 : 0.8);
    ctx.textAlign = "center";
    ctx.shadowColor = "rgba(0,0,0,0.75)";
    ctx.shadowBlur = 6;
    ctx.fillStyle = f.color;
    if (f.text) {
      ctx.font = "600 " + Math.round(size) + "px Fraunces, Georgia, serif";
      ctx.fillText(f.text, f.x, f.y);
    }
    if (f.top) {
      ctx.font = "600 " + Math.round(size * 0.48) + "px Outfit, sans-serif";
      ctx.fillText(f.top, f.x, f.y - (f.text ? size * 0.95 : 0));
    }
    ctx.restore();
  }

  function drawReticle(ctx, r, color, u) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 1.5 * u;
    ctx.beginPath();
    ctx.arc(r.x, r.y, 13 * u, 0, Math.PI * 2);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      ctx.moveTo(r.x + dx * 7 * u, r.y + dy * 7 * u);
      ctx.lineTo(r.x + dx * 19 * u, r.y + dy * 19 * u);
    }
    ctx.stroke();
    ctx.restore();
  }

  // The tell: an arc closing round the piece the other magpie is reading.
  function drawRivalTell(ctx, R, u) {
    const tgt = R.target;
    if (!tgt || !tgt.alive) return;
    if (R.state !== "read" && R.state !== "wind" && R.state !== "slash") return;
    const k = R.state === "read" ? clamp(R.read / R.need, 0, 1) : 1;
    const rr = tgt.r + 10 * u;
    ctx.save();
    ctx.strokeStyle = hue(G.players.b.id);
    ctx.lineCap = "round";
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = 2.2 * u;
    ctx.beginPath();
    ctx.arc(tgt.x, tgt.y, rr, Math.PI / 2, Math.PI / 2 + Math.PI * 2 * k);
    ctx.stroke();
    ctx.restore();
  }

  // The other magpie's eye on the desk: a small beak that points where it looks.
  function drawRival(ctx, R, u) {
    const tgt = R.target && R.target.alive ? R.target : null;
    let ang = Math.PI * 0.75;
    if (R.state === "slash" || R.state === "wind") ang = R.ang;
    else if (tgt) ang = Math.atan2(tgt.y - R.y, tgt.x - R.x);
    let x = R.x;
    let y = R.y;
    if (R.flinch > 0 && !reduced) x += Math.sin(G.now * 70) * 5 * u * (R.flinch / 0.34);
    if (R.shrug > 0 && !reduced) y += Math.sin((R.shrug / 0.3) * Math.PI) * -6 * u;
    if (R.state === "read" && tgt) {
      // Sit just off the piece while reading so it never hides the ring.
      x = tgt.x + tgt.r * 1.05;
      y = tgt.y - tgt.r * 1.05;
      ang = Math.PI * 0.75;
    }
    const c = hue(G.players.b.id);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.globalAlpha = R.state === "rest" ? 0.55 : 1;
    ctx.fillStyle = c;
    ctx.strokeStyle = "rgba(18,16,12,0.9)";
    ctx.lineWidth = 1.5 * u;
    ctx.beginPath();
    ctx.moveTo(11 * u, 0);
    ctx.lineTo(-7 * u, -6.5 * u);
    ctx.lineTo(-3.5 * u, 0);
    ctx.lineTo(-7 * u, 6.5 * u);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    if (R.flinch > 0) {
      ctx.save();
      ctx.globalAlpha = R.flinch / 0.34;
      ctx.strokeStyle = EMBER;
      ctx.lineWidth = 1.5 * u;
      ctx.beginPath();
      ctx.arc(x, y, 15 * u, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function unmount() {
    alive = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (ac) ac.abort();
    ac = null;
    if (host) host.innerHTML = "";
    host = null;
    G.ui = null;
    G.pointers.clear();
    G.keys.clear();
  }

  window.AppraiserBattle = { mount, unmount };
})();

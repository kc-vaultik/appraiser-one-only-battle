/* The Appraiser: One & Only — self-contained desk battle.
   Asset base is passed to mount(), or taken from the script's data-assets. */
(function () {
  const DEMO = "appvlt123";
  const SAVE_KEY = "vaultik.appraiser.v1";
  const ROUND = 48;
  const COMBO_WINDOW = 1.65;
  const FILES = [
    "one",
    "only",
    "watch",
    "watch-fake",
    "bag",
    "bag-fake",
    "card",
    "card-fake",
    "bomb",
    "loupe",
    "slow",
  ];

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const images = {};
  let assetBase = "./assets/";
  let host = null;
  let ac = null;
  let raf = 0;
  let alive = false;
  let audioCtx = null;
  let master = null;
  let sfxBus = null;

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
      w: 0,
      h: 0,
      dpr: 1,
      time: 0,
      left: ROUND,
      spawnIn: 0.4,
      spawnInR: 0.7,
      slow: 0,
      hitstop: 0,
      trauma: 0,
      flash: 0,
      flashColor: "rgba(212,101,74,0.35)",
      coach: 6.2,
      items: [],
      halves: [],
      particles: [],
      trails: [],
      floaters: [],
      pointers: new Map(),
      keys: new Set(),
      reticleL: { x: 0, y: 0, on: false },
      reticleR: { x: 0, y: 0, on: false },
      kbSlashL: 0,
      kbSlashR: 0,
      aiGap: 0,
      seq: 1,
      players: null,
      noise: null,
    };
  }

  function loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      const s = JSON.parse(raw);
      if (s.you === "one" || s.you === "only") G.you = s.you;
      if (typeof s.shake === "boolean") G.shake = s.shake;
      if (typeof s.mute === "boolean") G.mute = s.mute;
      if (typeof s.best === "number") G.best = s.best;
      if (typeof s.bestCombo === "number") G.bestCombo = s.bestCombo;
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
          shake: G.shake,
          mute: G.mute,
          best: G.best,
          bestCombo: G.bestCombo,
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

  function ensureAudio() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!audioCtx) {
      audioCtx = new AC({ latencyHint: "interactive" });
      master = audioCtx.createGain();
      sfxBus = audioCtx.createGain();
      sfxBus.connect(master);
      master.connect(audioCtx.destination);
      master.gain.value = 0.9;
    }
    if (audioCtx.state === "suspended") audioCtx.resume();
  }

  function envGain(t, peak, dur) {
    const g = audioCtx.createGain();
    g.connect(sfxBus);
    const now = audioCtx.currentTime;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, peak), now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    return g;
  }

  function tone(freq, dur, type, peak, slide) {
    if (!audioCtx || G.mute) return;
    const o = audioCtx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, audioCtx.currentTime);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, slide), audioCtx.currentTime + dur);
    const g = envGain(0, peak, dur);
    o.connect(g);
    o.start();
    o.stop(audioCtx.currentTime + dur + 0.02);
    o.onended = () => {
      o.disconnect();
      g.disconnect();
    };
  }

  function noise(dur, peak, hp) {
    if (!audioCtx || G.mute) return;
    const len = Math.floor(audioCtx.sampleRate * dur);
    const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = last * (hp ? 0.92 : 0.6) + white * (hp ? 0.4 : 0.4);
      data[i] = last * (1 - i / len);
    }
    const src = audioCtx.createBufferSource();
    src.buffer = buf;
    const g = envGain(0, peak, dur);
    src.connect(g);
    src.start();
    src.onended = () => {
      src.disconnect();
      g.disconnect();
    };
  }

  function sfx(kind, combo) {
    if (G.mute) return;
    ensureAudio();
    if (!audioCtx) return;
    const wobble = 0.94 + Math.random() * 0.12;
    if (kind === "good") {
      noise(0.05, 0.18, true);
      tone(620 * wobble + combo * 28, 0.09, "triangle", 0.12, 980 * wobble);
      tone(180, 0.07, "sine", 0.06, 90);
    } else if (kind === "fake") {
      tone(196 * wobble, 0.16, "sawtooth", 0.05, 70);
      noise(0.08, 0.12, false);
    } else if (kind === "bomb") {
      noise(0.28, 0.4, false);
      tone(70, 0.32, "sine", 0.22, 36);
    } else if (kind === "power") {
      tone(660 * wobble, 0.12, "sine", 0.08, 990);
      tone(990, 0.16, "triangle", 0.05, 1320);
    } else if (kind === "ui") {
      tone(520, 0.04, "sine", 0.04, 740);
    } else if (kind === "end") {
      tone(392, 0.4, "sine", 0.06, 392);
      tone(523, 0.5, "triangle", 0.05, 659);
    }
  }

  function makePlayer(id, lane) {
    return {
      id,
      lane,
      score: 0,
      combo: 0,
      bestCombo: 0,
      lastGood: -99,
      loupe: 0,
      lock: 0,
      slices: 0,
      correct: 0,
      wrong: 0,
      bombs: 0,
    };
  }

  function otherId(id) {
    return id === "one" ? "only" : "one";
  }

  function playerById(id) {
    return G.players.a.id === id ? G.players.a : G.players.b;
  }

  function setupPlayers() {
    if (G.mode === "split") {
      G.players = { a: makePlayer("one", 0), b: makePlayer("only", 1) };
    } else {
      G.players = {
        a: makePlayer(G.you, null),
        b: makePlayer(otherId(G.you), null),
      };
    }
    G.players.a.human = true;
    G.players.b.human = G.mode === "split";
    G.players.b.ai = G.mode === "ai";
  }

  const CSS = `
    .desk, .desk * { box-sizing: border-box; }
    .desk {
      position: fixed; inset: 0; z-index: 1;
      background: #12100c; color: #f3ead7;
      font-family: Outfit, ui-sans-serif, system-ui, sans-serif;
      touch-action: none; user-select: none; -webkit-user-select: none;
      -webkit-touch-callout: none; overflow: hidden;
    }
    .desk canvas { display: block; width: 100%; height: 100%; touch-action: none; }
    .desk button, .desk input { font: inherit; color: inherit; }
    .desk button {
      min-height: 48px; border: 1px solid rgba(198,161,90,0.55);
      background: transparent; border-radius: 2px; letter-spacing: 0.08em;
      text-transform: uppercase; font-size: 13px; font-weight: 600; padding: 0 18px;
    }
    .desk button.primary { background: #c6a15a; color: #12100c; border-color: #c6a15a; }
    .desk button:active { transform: translateY(1px); }
    .desk button:focus-visible, .desk input:focus-visible {
      outline: 2px solid #e8d7a8; outline-offset: 3px;
    }
    .mark {
      margin: 0 0 10px; letter-spacing: 0.46em; font-size: 11px; font-weight: 600;
      color: #c6a15a; text-indent: 0.46em;
    }
    .sheet {
      position: absolute; inset: 0; display: flex; flex-direction: column;
      justify-content: center; gap: 14px;
      padding: calc(env(safe-area-inset-top) + 22px) 22px calc(env(safe-area-inset-bottom) + 92px);
      overflow: auto; background: linear-gradient(180deg, rgba(18,16,12,0.55), rgba(18,16,12,0.78));
    }
    .sheet[hidden] { display: none; }
    .sheet h1 {
      font-family: Fraunces, Georgia, serif; font-weight: 520; font-size: clamp(40px, 11vw, 68px);
      line-height: 0.92; margin: 0; letter-spacing: -0.03em;
    }
    .sheet h1 em { font-style: italic; font-weight: 520; color: #e8d7a8; display: block; }
    .lede { margin: 0; max-width: 34rem; color: #cbbfa6; line-height: 1.45; font-size: 15px; }
    .field { display: flex; flex-direction: column; gap: 8px; max-width: 420px; }
    .field span { font-size: 12px; letter-spacing: 0.16em; text-transform: uppercase; color: #cbbfa6; }
    .field input {
      min-height: 52px; font-size: 18px; background: transparent; border: 0;
      border-bottom: 1px solid #c6a15a; border-radius: 0; padding: 8px 2px;
      letter-spacing: 0.12em;
    }
    .row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
    .err { min-height: 1.2em; margin: 0; color: #d4654a; font-size: 14px; }
    .hint { margin: 0; color: #cbbfa6; font-size: 13px; }
    .cast { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; max-width: 520px; }
    .bird {
      display: flex; flex-direction: column; align-items: stretch; gap: 8px;
      padding: 8px; text-align: left; text-transform: none; letter-spacing: 0;
      background: rgba(18,16,12,0.45); border-color: rgba(243,234,215,0.16); min-height: 0;
    }
    .bird img { width: 100%; aspect-ratio: 1; object-fit: contain; background: radial-gradient(circle at 50% 40%, #2a2418, #12100c 70%); }
    .bird b { font-family: Fraunces, Georgia, serif; font-size: 22px; font-weight: 520; letter-spacing: 0; text-transform: none; }
    .bird small { color: #cbbfa6; font-size: 12px; letter-spacing: 0; text-transform: none; line-height: 1.35; font-weight: 380; }
    .bird[aria-pressed="true"] { border-color: #c6a15a; box-shadow: inset 0 0 0 1px #c6a15a; }
    .modes { display: flex; gap: 8px; flex-wrap: wrap; }
    .modes button[aria-pressed="true"] { border-color: #c6a15a; color: #e8d7a8; }
    .tells { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; color: #cbbfa6; font-size: 13px; }
    .tells li { display: flex; gap: 8px; align-items: center; }
    .ring { width: 14px; height: 14px; border-radius: 50%; display: inline-block; flex: none; }
    .ring.real { border: 2px solid #c6a15a; }
    .ring.fake { border: 2px dashed #d4654a; }
    .ring.bomb { background: #d4654a; box-shadow: 0 0 0 3px rgba(212,101,74,0.25); }
    .hud {
      position: absolute; top: 0; left: 0; right: 0; z-index: 2;
      padding: calc(env(safe-area-inset-top) + 8px) 10px 0; pointer-events: none;
    }
    .hud[hidden] { display: none; }
    .scoreboard {
      display: grid; grid-template-columns: 1fr auto 1fr; gap: 8px; align-items: center;
      pointer-events: none;
    }
    .side { display: flex; gap: 8px; align-items: center; min-width: 0; }
    .side.right { flex-direction: row-reverse; text-align: right; }
    .side img { width: 40px; height: 40px; object-fit: cover; border-radius: 50%; border: 1px solid rgba(198,161,90,0.7); background: #1c1812; }
    .side .who { font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #cbbfa6; }
    .side strong { display: block; font-family: Fraunces, Georgia, serif; font-size: 26px; font-weight: 520; font-variant-numeric: tabular-nums; line-height: 1; }
    .side.lead strong { color: #e8d7a8; }
    .combo { font-size: 12px; letter-spacing: 0.14em; color: #c6a15a; min-height: 1em; }
    .timer {
      font-family: Fraunces, Georgia, serif; font-size: 28px; font-variant-numeric: tabular-nums;
      text-align: center; line-height: 1;
    }
    .timer small { display: block; font-family: Outfit, sans-serif; font-size: 10px; letter-spacing: 0.18em; color: #cbbfa6; margin-top: 4px; }
    .legend {
      margin: 8px 0 0; text-align: center; font-size: 11px; letter-spacing: 0.08em;
      text-transform: uppercase; color: #cbbfa6;
    }
    .tools { display: flex; justify-content: center; gap: 6px; margin-top: 6px; pointer-events: auto; }
    .tools button, .ghost {
      min-height: 44px; min-width: 44px; padding: 0 10px; letter-spacing: 0.12em; font-size: 11px;
      background: rgba(18,16,12,0.72);
    }
    .pause-mark { display: inline-flex; gap: 3px; }
    .pause-mark i { width: 3px; height: 12px; background: #f3ead7; display: block; }
    .coach {
      position: absolute; left: 16px; right: 16px; bottom: calc(env(safe-area-inset-bottom) + 22px);
      text-align: center; margin: 0; color: #f3ead7; font-size: 14px;
      text-shadow: 0 1px 8px #000; pointer-events: none;
    }
    .film {
      font-family: Fraunces, Georgia, serif; font-style: italic; font-weight: 520;
      font-size: clamp(22px, 5.4vw, 34px); line-height: 1.25; margin: 6px 0 0; max-width: 18em;
    }
    .stats { display: flex; gap: 18px; flex-wrap: wrap; margin: 0; padding: 0; list-style: none; }
    .stats b { display: block; font-family: Fraunces, Georgia, serif; font-size: 28px; font-weight: 520; }
    .stats span { color: #cbbfa6; font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; }
    .end-cast { display: flex; gap: 16px; align-items: center; }
    .end-cast img { width: 72px; height: 72px; border-radius: 50%; object-fit: cover; border: 1px solid #c6a15a; background: #1c1812; }
    .check { display: flex; gap: 8px; align-items: center; font-size: 13px; color: #cbbfa6; }
    .check input { width: 18px; height: 18px; accent-color: #c6a15a; }
    @media (max-height: 520px) {
      .sheet h1 { font-size: 34px; }
      .bird img { max-height: 28vh; }
      .cast { max-width: none; }
    }
    @media (prefers-reduced-motion: reduce) {
      .desk button:active { transform: none; }
    }
  `;

  function injectCss() {
    if (document.getElementById("appraiser-css")) return;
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

  function mount(node, opts) {
    unmount();
    alive = true;
    host = node;
    Object.assign(G, blank());
    if (opts && opts.assetBase) assetBase = opts.assetBase;
    else if (document.currentScript && document.currentScript.dataset.assets) {
      assetBase = document.currentScript.dataset.assets;
    }
    loadSave();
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

    desk.insertAdjacentHTML(
      "beforeend",
      `
      <div class="hud" hidden>
        <div class="scoreboard">
          <div class="side" id="side-a">
            <img alt="" width="40" height="40" />
            <div><div class="who"></div><strong>0</strong><div class="combo"></div></div>
          </div>
          <div class="timer"><span>0:48</span><small>DESK</small></div>
          <div class="side right" id="side-b">
            <img alt="" width="40" height="40" />
            <div><div class="who"></div><strong>0</strong><div class="combo"></div></div>
          </div>
        </div>
        <p class="legend">Brass ring real · ember dash fake · charge leave</p>
        <div class="tools">
          <button type="button" id="btn-mute" aria-pressed="false">Sound</button>
          <button type="button" id="btn-pause" aria-label="Pause"><span class="pause-mark"><i></i><i></i></span></button>
        </div>
      </div>
      <p class="coach" hidden></p>
      <section class="sheet" data-screen="gate">
        <p class="mark">VAULTIK</p>
        <h1>The Appraiser <em>One & Only</em></h1>
        <p class="lede">Two magpies. One desk. Swipe what is real.</p>
        <form class="field" id="gate-form">
          <label><span>Desk code</span>
            <input name="code" inputmode="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" aria-label="Desk code" />
          </label>
          <div class="row">
            <button class="primary" type="submit">Enter the desk</button>
          </div>
        </form>
        <p class="err" id="gate-err" role="alert"></p>
        <p class="hint">House code for this demo: appvlt123</p>
      </section>
      <section class="sheet" data-screen="select" hidden>
        <p class="mark">CHOOSE A HAND</p>
        <h1>Who reads <em>the piece?</em></h1>
        <div class="cast" role="radiogroup" aria-label="Character">
          <button type="button" class="bird" data-bird="one" role="radio">
            <img alt="One, a magpie in a brass collar" />
            <b>One</b>
            <small>Sees the hallmark first.</small>
          </button>
          <button type="button" class="bird" data-bird="only" role="radio">
            <img alt="Only, a magpie with an ivory beak band" />
            <b>Only</b>
            <small>Hears the hollow case.</small>
          </button>
        </div>
        <div class="modes" role="group" aria-label="Mode">
          <button type="button" data-mode="ai" aria-pressed="true">Versus the desk</button>
          <button type="button" data-mode="split" aria-pressed="false">Two at the desk</button>
        </div>
        <ul class="tells">
          <li><i class="ring real"></i> Solid brass ring — authentic. Cut it.</li>
          <li><i class="ring fake"></i> Ember dash — fake. Leave it.</li>
          <li><i class="ring bomb"></i> Charge — never.</li>
        </ul>
        <p class="hint" id="mode-hint">The other magpie is the desk. It reads fast when you pull ahead.</p>
        <label class="check"><input type="checkbox" id="shake-toggle" /> Screen shake</label>
        <div class="row">
          <button class="primary" type="button" id="btn-start">Open the desk</button>
          <button type="button" class="ghost" id="btn-back">Code</button>
        </div>
      </section>
      <section class="sheet" data-screen="pause" hidden>
        <p class="mark">HOLDING</p>
        <h1>The desk <em>is still.</em></h1>
        <div class="row">
          <button class="primary" type="button" id="btn-resume">Resume</button>
          <button type="button" id="btn-leave">Leave</button>
        </div>
      </section>
      <section class="sheet" data-screen="end" hidden>
        <p class="mark">CURTAIN</p>
        <div class="end-cast"><img alt="" id="end-portrait" width="72" height="72" /><div><h1 id="end-title"></h1></div></div>
        <p class="film">Together, they became the Appraiser.</p>
        <ul class="stats" id="end-stats"></ul>
        <p class="hint" id="end-record"></p>
        <div class="row">
          <button class="primary" type="button" id="btn-again">Run it back</button>
          <button type="button" id="btn-hands">Change hands</button>
        </div>
      </section>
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
      timer: $(".timer span"),
      err: $("#gate-err"),
      form: $("#gate-form"),
      modeHint: $("#mode-hint"),
      shake: $("#shake-toggle"),
      mute: $("#btn-mute"),
      endTitle: $("#end-title"),
      endPortrait: $("#end-portrait"),
      endStats: $("#end-stats"),
      endRecord: $("#end-record"),
    };
    G.ui = ui;

    ui.shake.checked = G.shake && !reduced;
    ui.mute.setAttribute("aria-pressed", G.mute ? "true" : "false");
    ui.mute.textContent = G.mute ? "Muted" : "Sound";
    paintBirds(ui);
    paintSelect(ui);

    ui.form.addEventListener(
      "submit",
      (e) => {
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
        sfx("ui");
        show("select");
      },
      { signal: sig },
    );

    desk.querySelectorAll("[data-bird]").forEach((btn) => {
      btn.addEventListener(
        "click",
        () => {
          ensureAudio();
          G.you = btn.dataset.bird;
          writeSave();
          paintSelect(ui);
          sfx("ui");
        },
        { signal: sig },
      );
    });
    desk.querySelectorAll("[data-mode]").forEach((btn) => {
      btn.addEventListener(
        "click",
        () => {
          ensureAudio();
          G.mode = btn.dataset.mode;
          paintSelect(ui);
          sfx("ui");
        },
        { signal: sig },
      );
    });
    ui.shake.addEventListener(
      "change",
      () => {
        G.shake = ui.shake.checked;
        writeSave();
      },
      { signal: sig },
    );
    $("#btn-start").addEventListener(
      "click",
      () => {
        ensureAudio();
        sfx("ui");
        startRound(ui);
      },
      { signal: sig },
    );
    $("#btn-back").addEventListener("click", () => show("gate"), { signal: sig });
    $("#btn-pause").addEventListener(
      "click",
      () => {
        if (G.screen === "play") show("pause");
      },
      { signal: sig },
    );
    $("#btn-resume").addEventListener(
      "click",
      () => {
        ensureAudio();
        show("play");
      },
      { signal: sig },
    );
    $("#btn-leave").addEventListener("click", () => show("select"), { signal: sig });
    $("#btn-again").addEventListener(
      "click",
      () => {
        ensureAudio();
        startRound(ui);
      },
      { signal: sig },
    );
    $("#btn-hands").addEventListener("click", () => show("select"), { signal: sig });
    ui.mute.addEventListener(
      "click",
      () => {
        G.mute = !G.mute;
        ui.mute.setAttribute("aria-pressed", G.mute ? "true" : "false");
        ui.mute.textContent = G.mute ? "Muted" : "Sound";
        writeSave();
        if (!G.mute) {
          ensureAudio();
          sfx("ui");
        }
      },
      { signal: sig },
    );

    const keyOpt = { signal: sig };
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.repeat) return;
        G.keys.add(e.code);
        if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyF"].includes(e.code)) {
          e.preventDefault();
        }
        if (e.code === "Escape" && G.screen === "play") show("pause");
        if ((e.code === "Enter" || e.code === "Space") && G.screen === "pause") {
          e.preventDefault();
          show("play");
        }
        if (G.screen === "play") {
          ensureAudio();
          if (G.mode === "split") {
            if (e.code === "KeyF") keyboardSlash(0);
            if (e.code === "Space") keyboardSlash(1);
          } else if (e.code === "Space" || e.code === "KeyF") {
            keyboardSlash(null);
          }
        }
      },
      keyOpt,
    );
    window.addEventListener("keyup", (e) => G.keys.delete(e.code), keyOpt);
    window.addEventListener("blur", () => G.keys.clear(), keyOpt);
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden && G.screen === "play") show("pause");
        if (!document.hidden && audioCtx && audioCtx.state === "suspended") audioCtx.resume();
      },
      keyOpt,
    );

    canvas.addEventListener("pointerdown", (e) => onDown(e, ui), { signal: sig, passive: false });
    canvas.addEventListener("pointermove", (e) => onMove(e), { signal: sig, passive: false });
    canvas.addEventListener("pointerup", (e) => onUp(e), { signal: sig });
    canvas.addEventListener("pointercancel", (e) => onUp(e), { signal: sig });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault(), { signal: sig });

    const ro = new ResizeObserver(() => resize(ui));
    ro.observe(desk);
    sig.addEventListener("abort", () => ro.disconnect());
    window.addEventListener("resize", () => resize(ui), keyOpt);
    resize(ui);
    show("gate");
    makeNoise();

    let last = performance.now();
    const frame = (now) => {
      if (!alive) return;
      const real = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (G.screen === "play") update(real, ui);
      else idle(real);
      draw(ui);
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
    if (name === "play") syncHud(true);
  }

  function paintBirds(ui) {
    ui.desk.querySelector('[data-bird="one"] img').src = images.one.src;
    ui.desk.querySelector('[data-bird="only"] img').src = images.only.src;
  }

  function paintSelect(ui) {
    ui.desk.querySelectorAll("[data-bird]").forEach((btn) => {
      const on = btn.dataset.bird === G.you;
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.setAttribute("aria-checked", on ? "true" : "false");
    });
    ui.desk.querySelectorAll("[data-mode]").forEach((btn) => {
      btn.setAttribute("aria-pressed", btn.dataset.mode === G.mode ? "true" : "false");
    });
    ui.modeHint.textContent =
      G.mode === "split"
        ? "Left thumb is One (WASD + F). Right thumb is Only (arrows + space)."
        : "The other magpie is the desk. It reads faster when you pull ahead.";
  }

  function resize(ui) {
    const rect = ui.desk.getBoundingClientRect();
    G.w = Math.max(1, rect.width);
    G.h = Math.max(1, rect.height);
    G.dpr = Math.min(window.devicePixelRatio || 1, 2);
    ui.canvas.width = Math.round(G.w * G.dpr);
    ui.canvas.height = Math.round(G.h * G.dpr);
    if (!G.reticleL.on) {
      G.reticleL.x = G.w * 0.28;
      G.reticleL.y = G.h * 0.48;
    }
    if (!G.reticleR.on) {
      G.reticleR.x = G.w * 0.72;
      G.reticleR.y = G.h * 0.48;
    }
  }

  function makeNoise() {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const x = c.getContext("2d");
    const img = x.createImageData(128, 128);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 180 + Math.random() * 60;
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 28;
    }
    x.putImageData(img, 0, 0);
    G.noise = c;
  }

  function startRound(ui) {
    G.items = [];
    G.halves = [];
    G.trails = [];
    G.floaters = [];
    G.pointers.clear();
    G.time = 0;
    G.left = ROUND;
    G.spawnIn = 0.35;
    G.spawnInR = 0.55;
    G.slow = 0;
    G.hitstop = 0;
    G.trauma = 0;
    G.flash = 0;
    G.coach = 5.5;
    G.aiGap = 0;
    setupPlayers();
    const aImg = ui.sideA.querySelector("img");
    const bImg = ui.sideB.querySelector("img");
    aImg.src = images[G.players.a.id].src;
    bImg.src = images[G.players.b.id].src;
    aImg.alt = nameOf(G.players.a.id);
    bImg.alt = nameOf(G.players.b.id);
    show("play");
    syncHud(true);
  }

  function nameOf(id) {
    return id === "one" ? "One" : "Only";
  }

  function scale() {
    return Math.min(G.w, G.h) / 800;
  }

  function rollItem(lane) {
    const t = ROUND - G.left;
    const bombW = t < 4 ? 0 : 0.1;
    const powW = 0.085;
    const fakeW = 0.3;
    const r = Math.random();
    let kind = "watch";
    let fake = false;
    if (r < bombW) kind = "bomb";
    else if (r < bombW + powW) kind = Math.random() < 0.5 ? "loupe" : "slow";
    else {
      const goods = ["watch", "bag", "card"];
      kind = goods[(Math.random() * goods.length) | 0];
      fake = r > 1 - fakeW;
    }
    const s = scale();
    const radius = (kind === "bomb" ? 46 : kind === "loupe" || kind === "slow" ? 40 : 54) * Math.max(0.72, s);
    let minX = G.w * 0.12;
    let maxX = G.w * 0.88;
    if (lane === 0) {
      minX = G.w * 0.08;
      maxX = G.w * 0.42;
    } else if (lane === 1) {
      minX = G.w * 0.58;
      maxX = G.w * 0.92;
    }
    const x = minX + Math.random() * (maxX - minX);
    const rise = G.h * (0.46 + Math.random() * 0.22);
    const g = 2300 * Math.max(0.85, s);
    const vy = -Math.sqrt(2 * g * rise);
    const item = {
      id: G.seq++,
      kind,
      fake,
      x,
      y: G.h + radius + 8,
      vx: (G.w * 0.5 - x) * (0.15 + Math.random() * 0.25) * (lane == null ? 1 : 0.35),
      vy,
      r: radius,
      rot: Math.random() * 6,
      vr: (Math.random() - 0.5) * 2.4,
      lane,
      alive: true,
      age: 0,
      seen: -1,
      aiDone: false,
      g,
    };
    if (G.mode === "ai") planAI(item);
    return item;
  }

  function planAI(it) {
    const human = G.players.a;
    const ai = G.players.b;
    const lead = human.score - ai.score;
    let reaction = 0.4 + Math.random() * 0.22;
    let acc = 0.78;
    if (lead > 480) {
      reaction *= 0.74;
      acc = 0.93;
    } else if (lead < -620) {
      reaction *= 1.28;
      acc = 0.66;
    }
    if (ai.loupe > 0) acc = 0.97;
    acc -= Math.min(0.05, G.time / 800);
    let wants = false;
    let think = false;
    if (it.kind === "bomb") wants = Math.random() < (lead > 700 ? 0.14 : 0.07);
    else if (it.kind === "loupe" || it.kind === "slow") wants = Math.random() < 0.78;
    else if (it.fake) {
      wants = Math.random() > acc;
      think = !wants;
    } else {
      wants = Math.random() < acc;
      think = !wants;
    }
    it.reaction = reaction;
    it.aiWants = wants;
    it.showThink = think;
    it.aiErr = (Math.random() - 0.5) * (lead < -620 ? 54 : 20);
  }

  function update(real, ui) {
    if (G.hitstop > 0 && !reduced) {
      G.hitstop -= real;
      decayPresentation(real);
      return;
    }
    const slowMo = G.slow > 0;
    const dt = real * (slowMo ? 0.5 : 1);
    G.slow = Math.max(0, G.slow - real);
    G.time += dt;
    G.left -= real;
    G.coach = Math.max(0, G.coach - real);
    G.aiGap = Math.max(0, G.aiGap - real);
    for (const p of [G.players.a, G.players.b]) {
      p.loupe = Math.max(0, p.loupe - real);
      p.lock = Math.max(0, p.lock - real);
      if (p.combo > 0 && G.time - p.lastGood > COMBO_WINDOW) p.combo = 0;
    }
    if (G.left <= 0) {
      G.left = 0;
      finish(ui);
      return;
    }
    const s = scale();
    for (const it of G.items) {
      it.age += dt;
      it.vy += it.g * dt;
      it.x += it.vx * dt;
      it.y += it.vy * dt;
      it.rot += it.vr * dt;
      if (it.lane === 0) it.x = Math.min(G.w * 0.47, Math.max(G.w * 0.06, it.x));
      if (it.lane === 1) it.x = Math.min(G.w * 0.94, Math.max(G.w * 0.53, it.x));
      const band = it.y < G.h * 0.8 && it.y > G.h * 0.18;
      if (band && it.seen < 0) it.seen = G.time;
      if (
        G.mode === "ai" &&
        !it.aiDone &&
        it.alive &&
        it.seen >= 0 &&
        G.time - it.seen >= it.reaction &&
        band &&
        G.aiGap <= 0 &&
        G.players.b.lock <= 0
      ) {
        it.aiDone = true;
        G.aiGap = 0.2;
        aiAct(it);
      }
      if (it.y > G.h + it.r + 40 && it.vy > 0) it.alive = false;
    }
    G.items = G.items.filter((it) => it.alive);

    const interval = Math.max(0.52, 1.02 - G.time * 0.012);
    if (G.mode === "split") {
      G.spawnIn -= dt;
      G.spawnInR -= dt;
      if (G.spawnIn <= 0 && countLane(0) < 4) {
        G.items.push(rollItem(0));
        G.spawnIn = interval * (0.85 + Math.random() * 0.3);
      }
      if (G.spawnInR <= 0 && countLane(1) < 4) {
        G.items.push(rollItem(1));
        G.spawnInR = interval * (0.85 + Math.random() * 0.3);
      }
    } else {
      G.spawnIn -= dt;
      if (G.spawnIn <= 0 && G.items.length < 7) {
        G.items.push(rollItem(null));
        if (G.time > 16 && Math.random() < 0.28 && G.items.length < 7) G.items.push(rollItem(null));
        G.spawnIn = interval * (0.8 + Math.random() * 0.35);
      }
    }

    moveReticles(real);
    decayPresentation(dt);
    syncHud(false);
    if (G.coach > 0) {
      const text = "Swipe the real. Leave the fake. Never the charge.";
      if (ui.coach.textContent !== text) ui.coach.textContent = text;
      ui.coach.style.opacity = String(Math.min(1, G.coach));
    } else if (ui.coach.textContent) {
      ui.coach.textContent = "";
    }
  }

  function countLane(lane) {
    let n = 0;
    for (const it of G.items) if (it.lane === lane && it.alive) n++;
    return n;
  }

  function idle(real) {
    G.time += real;
    decayPresentation(real);
  }

  function decayPresentation(dt) {
    G.trauma = Math.max(0, G.trauma - dt * 1.6);
    G.flash = Math.max(0, G.flash - dt * 1.8);
    for (const h of G.halves) {
      h.life -= dt;
      h.x += h.vx * dt;
      h.y += h.vy * dt;
      h.vy += 900 * dt;
      h.rot += h.vr * dt;
    }
    G.halves = G.halves.filter((h) => h.life > 0);
    for (const p of G.particles) {
      if (!p.on) continue;
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 400 * dt;
      if (p.life <= 0) p.on = false;
    }
    for (const t of G.trails) t.life -= dt;
    G.trails = G.trails.filter((t) => t.life > 0);
    for (const f of G.floaters) {
      f.life -= dt;
      f.y -= 36 * dt;
    }
    G.floaters = G.floaters.filter((f) => f.life > 0);
  }

  function moveReticles(real) {
    const speed = 520 * real;
    if (G.mode !== "split") {
      let dx = 0;
      let dy = 0;
      if (G.keys.has("ArrowLeft") || G.keys.has("KeyA")) dx -= 1;
      if (G.keys.has("ArrowRight") || G.keys.has("KeyD")) dx += 1;
      if (G.keys.has("ArrowUp") || G.keys.has("KeyW")) dy -= 1;
      if (G.keys.has("ArrowDown") || G.keys.has("KeyS")) dy += 1;
      if (dx || dy) {
        G.reticleL.on = true;
        const m = Math.hypot(dx, dy) || 1;
        G.reticleL.x = clamp(G.reticleL.x + (dx / m) * speed, 20, G.w - 20);
        G.reticleL.y = clamp(G.reticleL.y + (dy / m) * speed, 20, G.h - 20);
      }
      return;
    }
    nudge(G.reticleL, G.keys.has("KeyA"), G.keys.has("KeyD"), G.keys.has("KeyW"), G.keys.has("KeyS"), speed, 0);
    nudge(G.reticleR, G.keys.has("ArrowLeft"), G.keys.has("ArrowRight"), G.keys.has("ArrowUp"), G.keys.has("ArrowDown"), speed, 1);
  }

  function nudge(r, left, right, up, down, speed, lane) {
    let dx = (right ? 1 : 0) - (left ? 1 : 0);
    let dy = (down ? 1 : 0) - (up ? 1 : 0);
    if (!dx && !dy) return;
    r.on = true;
    const m = Math.hypot(dx, dy) || 1;
    const minX = lane === 1 ? G.w * 0.52 : 16;
    const maxX = lane === 0 ? G.w * 0.48 : G.w - 16;
    r.x = clamp(r.x + (dx / m) * speed, minX, maxX);
    r.y = clamp(r.y + (dy / m) * speed, 16, G.h - 16);
  }

  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }

  function keyboardSlash(lane) {
    const player = lane === 1 ? G.players.b : G.players.a;
    const r = lane === 1 ? G.reticleR : G.reticleL;
    r.on = true;
    const x1 = r.x - 46;
    const y1 = r.y - 18;
    const x2 = r.x + 58;
    const y2 = r.y + 26;
    addTrail(x1, y1, x2, y2, player.id === "one" ? "#c6a15a" : "#f3ead7");
    trySlash(player, x1, y1, x2, y2, 0.04);
  }

  function xy(e) {
    const rect = G.ui.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function onDown(e, ui) {
    if (G.screen !== "play") return;
    e.preventDefault();
    ensureAudio();
    try {
      ui.canvas.setPointerCapture(e.pointerId);
    } catch {
      /* Lost or synthetic pointers still slash via the events themselves. */
    }
    const p = xy(e);
    let player = G.players.a;
    if (G.mode === "split") player = p.x < G.w / 2 ? G.players.a : G.players.b;
    G.pointers.set(e.pointerId, { player, pts: [{ x: p.x, y: p.y, t: performance.now() }] });
  }

  function onMove(e) {
    const rec = G.pointers.get(e.pointerId);
    if (!rec || G.screen !== "play") return;
    e.preventDefault();
    const p = xy(e);
    const now = performance.now();
    const last = rec.pts[rec.pts.length - 1];
    trySlash(rec.player, last.x, last.y, p.x, p.y, (now - last.t) / 1000);
    rec.pts.push({ x: p.x, y: p.y, t: now });
    if (rec.pts.length > 14) rec.pts.shift();
  }

  function onUp(e) {
    G.pointers.delete(e.pointerId);
  }

  function segHit(x1, y1, x2, y2, cx, cy, r) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len2 = dx * dx + dy * dy;
    if (len2 < 1) return Math.hypot(x1 - cx, y1 - cy) <= r;
    let t = ((cx - x1) * dx + (cy - y1) * dy) / len2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = x1 + dx * t;
    const py = y1 + dy * t;
    return (px - cx) * (px - cx) + (py - cy) * (py - cy) <= r * r;
  }

  function trySlash(player, x1, y1, x2, y2, dtMove) {
    if (!player || player.lock > 0 || G.screen !== "play") return;
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len < 11) return;
    const speed = dtMove > 0 ? len / dtMove : 9999;
    if (speed < 260 && len < 34) return;
    for (const it of G.items) {
      if (!it.alive) continue;
      if (G.mode === "split" && it.lane !== player.lane) continue;
      if (segHit(x1, y1, x2, y2, it.x, it.y, it.r + 8)) resolve(it, player);
    }
  }

  function aiAct(it) {
    const ai = G.players.b;
    const color = ai.id === "one" ? "#c6a15a" : "#f3ead7";
    if (it.kind === "bomb" && !it.aiWants) return;
    if ((it.kind === "loupe" || it.kind === "slow") && !it.aiWants) return;
    if (!it.aiWants) {
      const y = it.y + it.aiErr;
      addTrail(it.x - it.r - 10, y - 30, it.x - 8, y - 6, "rgba(203,191,166,0.0)");
      addTrail(it.x - it.r * 0.2, it.y - it.r - 12, it.x + it.r * 0.9, it.y - it.r - 28, "rgba(243,234,215,0.45)");
      return;
    }
    const x1 = it.x - it.r - 36;
    const y1 = it.y - 12 + it.aiErr;
    const x2 = it.x + it.r + 40;
    const y2 = it.y + 22 + it.aiErr;
    addTrail(x1, y1, x2, y2, color);
    trySlash(ai, x1, y1, x2, y2, 0.05);
  }

  function addTrail(x1, y1, x2, y2, color) {
    G.trails.push({
      pts: [
        { x: x1, y: y1 },
        { x: (x1 + x2) / 2, y: (y1 + y2) / 2 - 6 },
        { x: x2, y: y2 },
      ],
      color,
      life: 0.22,
      max: 0.22,
    });
  }

  function resolve(it, player) {
    if (!it.alive) return;
    it.alive = false;
    player.slices++;
    const img = spriteFor(it);
    G.halves.push(half(it, img, -1), half(it, img, 1));
    if (it.kind === "loupe") {
      player.loupe = 7;
      player.score += 30;
      grant(player, it, "+30", "#e8d7a8", "power");
      burst(it.x, it.y, "#e8d7a8", 14);
      return;
    }
    if (it.kind === "slow") {
      G.slow = 5;
      player.score += 40;
      grant(player, it, "+40", "#e8d7a8", "power");
      burst(it.x, it.y, "#c6a15a", 14);
      return;
    }
    if (it.kind === "bomb") {
      player.score = Math.max(0, player.score - 300);
      player.combo = 0;
      player.lock = 0.55;
      player.bombs++;
      player.wrong++;
      floater(it.x, it.y, "−300", "#d4654a");
      burst(it.x, it.y, "#d4654a", 22);
      G.flash = 0.45;
      G.flashColor = "rgba(212,101,74,0.38)";
      if (!reduced && G.shake) G.trauma = Math.min(1, G.trauma + 0.75);
      if (!reduced) G.hitstop = 0.07;
      sfx("bomb");
      if (navigator.vibrate && !reduced) navigator.vibrate(28);
      return;
    }
    if (it.fake) {
      player.score = Math.max(0, player.score - 150);
      player.combo = 0;
      player.wrong++;
      floater(it.x, it.y, "−150", "#d4654a");
      burst(it.x, it.y, "#d4654a", 12);
      G.flash = 0.22;
      G.flashColor = "rgba(212,101,74,0.22)";
      if (!reduced && G.shake) G.trauma = Math.min(1, G.trauma + 0.28);
      sfx("fake");
      return;
    }
    if (G.time - player.lastGood <= COMBO_WINDOW) player.combo += 1;
    else player.combo = 1;
    player.bestCombo = Math.max(player.bestCombo, player.combo);
    player.lastGood = G.time;
    player.correct++;
    const mult = Math.min(8, player.combo);
    const pts = Math.round(110 * (1 + (mult - 1) * 0.45));
    player.score += pts;
    floater(it.x, it.y, (mult > 1 ? "×" + mult + "  " : "") + "+" + pts, "#e8d7a8");
    burst(it.x, it.y, "#c6a15a", 10 + mult);
    if (!reduced && G.shake) G.trauma = Math.min(1, G.trauma + 0.16);
    if (!reduced && mult >= 4) G.hitstop = 0.035;
    sfx("good", mult);
    if (navigator.vibrate && !reduced) navigator.vibrate(10);
  }

  function grant(player, it, label, color, sound) {
    floater(it.x, it.y, label, color);
    sfx(sound);
  }

  function half(it, img, dir) {
    return {
      img,
      x: it.x,
      y: it.y,
      vx: dir * (180 + Math.random() * 160) + it.vx * 0.2,
      vy: it.vy * 0.25 - 80,
      rot: it.rot,
      vr: dir * 4,
      life: 0.38,
      max: 0.38,
      r: it.r,
      clip: dir,
    };
  }

  function burst(x, y, color, n) {
    if (reduced) n = Math.min(n, 4);
    for (let i = 0; i < n; i++) {
      let p = G.particles.find((q) => !q.on);
      if (!p) {
        p = { on: false };
        G.particles.push(p);
        if (G.particles.length > 180) G.particles.shift();
      }
      const a = Math.random() * Math.PI * 2;
      const sp = 70 + Math.random() * 280;
      p.on = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(a) * sp;
      p.vy = Math.sin(a) * sp;
      p.life = 0.28 + Math.random() * 0.28;
      p.max = p.life;
      p.color = color;
      p.size = 1.5 + Math.random() * 2.5;
    }
  }

  function floater(x, y, text, color) {
    G.floaters.push({ x, y, text, color, life: 0.7, max: 0.7 });
  }

  function spriteFor(it) {
    if (it.kind === "bomb") return images.bomb;
    if (it.kind === "loupe") return images.loupe;
    if (it.kind === "slow") return images.slow;
    return images[it.fake ? it.kind + "-fake" : it.kind];
  }

  function syncHud(force) {
    const ui = G.ui;
    if (!ui || !G.players) return;
    const a = G.players.a;
    const b = G.players.b;
    setStrong(ui.sideA, a, b);
    setStrong(ui.sideB, b, a);
    const label = clock(G.left);
    if (ui.timer.textContent !== label) ui.timer.textContent = label;
    ui.timer.parentElement.querySelector("small").textContent = G.slow > 0 ? "SLOW" : a.loupe > 0 || b.loupe > 0 ? "LOUPE" : "DESK";
    if (force) {
      ui.sideA.querySelector(".who").textContent = nameOf(a.id);
      ui.sideB.querySelector(".who").textContent = nameOf(b.id);
    }
  }

  function setStrong(node, self, other) {
    const text = commas(self.score);
    const strong = node.querySelector("strong");
    if (strong.textContent !== text) strong.textContent = text;
    node.classList.toggle("lead", self.score > other.score);
    const combo = node.querySelector(".combo");
    const c = self.combo >= 2 ? "×" + self.combo : self.loupe > 0 ? "loupe" : "";
    if (combo.textContent !== c) combo.textContent = c;
  }

  function commas(n) {
    return Math.round(n).toLocaleString("en-US");
  }

  function clock(s) {
    const t = Math.max(0, Math.ceil(s));
    return "0:" + String(t).padStart(2, "0");
  }

  function finish(ui) {
    const a = G.players.a;
    const b = G.players.b;
    const top = a.score === b.score ? a : a.score > b.score ? a : b;
    const tie = a.score === b.score;
    let title = "A matched pair.";
    if (!tie && G.mode === "ai") title = top === a ? "The desk is yours." : "The other eye was sharper.";
    if (!tie && G.mode === "split") title = top.id === "one" ? "One kept the desk." : "Only kept the desk.";
    ui.endTitle.textContent = title;
    ui.endPortrait.src = images[top.id].src;
    ui.endPortrait.alt = nameOf(top.id);
    const humanBest = Math.max(a.bestCombo, G.mode === "split" ? b.bestCombo : 0);
    const watched = G.mode === "split" ? Math.max(a.score, b.score) : a.score;
    let record = "";
    if (watched > G.best) {
      G.best = watched;
      record = "New desk record.";
    } else if (G.best > 0) record = "Desk record " + commas(G.best) + ".";
    if (humanBest > G.bestCombo) G.bestCombo = humanBest;
    writeSave();
    const acc = (p) => (p.slices ? Math.round((p.correct / p.slices) * 100) + "%" : "—");
    ui.endStats.innerHTML = "";
    const bestRun = G.mode === "split" ? Math.max(a.bestCombo, b.bestCombo) : a.bestCombo;
    const rows = [
      [nameOf(a.id), commas(a.score)],
      [nameOf(b.id), commas(b.score)],
      [G.mode === "ai" ? "Your eye" : "One's eye", acc(a)],
      ["Best run", bestRun ? "×" + bestRun : "—"],
    ];
    for (const [k, v] of rows) {
      const li = document.createElement("li");
      const bEl = document.createElement("b");
      const sEl = document.createElement("span");
      bEl.textContent = v;
      sEl.textContent = k;
      li.append(bEl, sEl);
      ui.endStats.appendChild(li);
    }
    ui.endRecord.textContent = record;
    sfx("end");
    show("end");
  }

  function draw(ui) {
    const ctx = ui.ctx;
    if (!ctx || !G.w) return;
    const shake = !reduced && G.shake ? G.trauma * G.trauma : 0;
    const ox = shake ? (Math.random() * 2 - 1) * 10 * shake : 0;
    const oy = shake ? (Math.random() * 2 - 1) * 8 * shake : 0;
    ctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
    ctx.fillStyle = "#100e0b";
    ctx.fillRect(0, 0, G.w, G.h);
    const g = ctx.createLinearGradient(0, 0, 0, G.h);
    g.addColorStop(0, "#221c14");
    g.addColorStop(0.5, "#14110d");
    g.addColorStop(1, "#070605");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, G.w, G.h);
    ctx.save();
    ctx.translate(ox, oy);
    const pool = ctx.createRadialGradient(G.w * 0.5, G.h * 0.42, 10, G.w * 0.5, G.h * 0.45, G.w * 0.62);
    pool.addColorStop(0, "rgba(198,161,90,0.16)");
    pool.addColorStop(1, "rgba(198,161,90,0)");
    ctx.fillStyle = pool;
    ctx.fillRect(0, 0, G.w, G.h);
    if (G.noise) {
      ctx.globalAlpha = 0.18;
      ctx.drawImage(G.noise, 0, 0, G.w, G.h);
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = "rgba(198,161,90,0.28)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(28, G.h * 0.86);
    ctx.lineTo(G.w - 28, G.h * 0.86);
    ctx.stroke();
    if (G.mode === "split" && (G.screen === "play" || G.screen === "pause")) {
      ctx.strokeStyle = "rgba(198,161,90,0.45)";
      ctx.setLineDash([4, 8]);
      ctx.beginPath();
      ctx.moveTo(G.w / 2, 72);
      ctx.lineTo(G.w / 2, G.h - 24);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (G.slow > 0 && G.screen === "play") {
      ctx.fillStyle = "rgba(180, 200, 220, 0.07)";
      ctx.fillRect(0, 0, G.w, G.h);
    }

    const list = G.items.slice().sort((a, b) => a.y - b.y);
    for (const it of list) drawItem(ctx, it);
    for (const h of G.halves) drawHalf(ctx, h);
    for (const t of G.trails) drawTrail(ctx, t);
    drawLiveTrails(ctx);
    for (const p of G.particles) {
      if (!p.on) continue;
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.size, p.size);
      ctx.globalAlpha = 1;
    }
    for (const f of G.floaters) {
      ctx.globalAlpha = Math.max(0, f.life / f.max);
      ctx.fillStyle = f.color;
      ctx.font = "600 18px Fraunces, Georgia, serif";
      ctx.textAlign = "center";
      ctx.fillText(f.text, f.x, f.y);
      ctx.globalAlpha = 1;
    }
    if (G.screen === "play") {
      if (G.reticleL.on) drawReticle(ctx, G.reticleL, "#c6a15a");
      if (G.mode === "split" && G.reticleR.on) drawReticle(ctx, G.reticleR, "#f3ead7");
    }
    ctx.restore();
    if (G.flash > 0) {
      ctx.globalAlpha = Math.min(0.5, G.flash);
      ctx.fillStyle = G.flashColor;
      ctx.fillRect(0, 0, G.w, G.h);
      ctx.globalAlpha = 1;
    }
  }

  function drawItem(ctx, it) {
    ctx.save();
    ctx.translate(it.x, it.y + 10);
    ctx.scale(1, 0.28);
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath();
    ctx.arc(0, 0, it.r * 0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (G.slow > 0) {
      ctx.save();
      ctx.globalAlpha = 0.25;
      ctx.translate(it.x - it.vx * 0.03, it.y - it.vy * 0.03);
      ctx.rotate(it.rot);
      blit(ctx, spriteFor(it), it.r * 2.05);
      ctx.restore();
    }

    ctx.save();
    ctx.translate(it.x, it.y);
    ctx.rotate(it.rot);
    const pop = loupeOn(it) ? 1.08 : 1;
    blit(ctx, spriteFor(it), it.r * 2.15 * pop);
    ctx.restore();

    ctx.beginPath();
    ctx.arc(it.x, it.y, it.r + 8, 0, Math.PI * 2);
    if (it.kind === "bomb") {
      ctx.lineWidth = 3;
      ctx.strokeStyle = G.time % 0.4 < 0.2 ? "#d4654a" : "rgba(212,101,74,0.45)";
      ctx.setLineDash([]);
    } else if (it.kind === "loupe" || it.kind === "slow") {
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#e8d7a8";
      ctx.setLineDash([3, 6]);
    } else if (it.fake) {
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = "#d4654a";
      ctx.setLineDash([5, 5]);
    } else {
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = "#c6a15a";
      ctx.setLineDash([]);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    if (it.kind === "bomb") {
      ctx.fillStyle = "#d4654a";
      ctx.beginPath();
      ctx.arc(it.x, it.y - it.r - 12, 3.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (it.fake) {
      ctx.strokeStyle = "#d4654a";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(it.x + it.r * 0.2, it.y - it.r * 0.1);
      ctx.lineTo(it.x + it.r * 0.55, it.y + it.r * 0.35);
      ctx.stroke();
    } else if (it.kind !== "loupe" && it.kind !== "slow") {
      ctx.fillStyle = "#e8d7a8";
      diamond(ctx, it.x, it.y - it.r - 8, 4);
    }

    if (loupeOn(it)) {
      const label = it.kind === "bomb" ? "CHARGE" : it.kind === "loupe" ? "LOUPE" : it.kind === "slow" ? "TEMPO" : it.fake ? "FAKE" : "REAL";
      ctx.font = "600 11px Outfit, sans-serif";
      const w = ctx.measureText(label).width + 12;
      ctx.fillStyle = it.fake || it.kind === "bomb" ? "rgba(80,28,20,0.92)" : "rgba(28,24,16,0.92)";
      ctx.fillRect(it.x - w / 2, it.y + it.r + 8, w, 18);
      ctx.fillStyle = it.fake || it.kind === "bomb" ? "#d4654a" : "#e8d7a8";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, it.x, it.y + it.r + 17);
      ctx.textBaseline = "alphabetic";
    }
  }

  function loupeOn(it) {
    if (!G.players || G.screen !== "play") return false;
    if (G.mode === "split") {
      const owner = it.lane === 1 ? G.players.b : G.players.a;
      return owner.loupe > 0;
    }
    return G.players.a.loupe > 0;
  }

  function diamond(ctx, x, y, r) {
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r, y);
    ctx.closePath();
    ctx.fill();
  }

  function blit(ctx, img, size) {
    if (img && img.complete && img.naturalWidth) {
      ctx.drawImage(img, -size / 2, -size / 2, size, size);
      return;
    }
    ctx.fillStyle = "#c6a15a";
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.28, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawHalf(ctx, h) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, h.life / h.max);
    ctx.translate(h.x, h.y);
    ctx.rotate(h.rot);
    ctx.beginPath();
    ctx.rect(h.clip < 0 ? -h.r * 1.2 : 0, -h.r * 1.2, h.r * 1.2, h.r * 2.4);
    ctx.clip();
    blit(ctx, h.img, h.r * 2.15);
    ctx.restore();
  }

  function drawTrail(ctx, t) {
    const pts = t.pts;
    if (pts.length < 2) return;
    ctx.save();
    ctx.globalAlpha = Math.max(0, t.life / t.max);
    ctx.strokeStyle = t.color;
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
    ctx.restore();
  }

  function drawLiveTrails(ctx) {
    for (const rec of G.pointers.values()) {
      const pts = rec.pts;
      if (pts.length < 2) continue;
      ctx.save();
      ctx.strokeStyle = rec.player.id === "one" ? "rgba(198,161,90,0.9)" : "rgba(243,234,215,0.9)";
      ctx.lineWidth = 6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawReticle(ctx, r, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(r.x, r.y, 16, 0, Math.PI * 2);
    ctx.moveTo(r.x - 22, r.y);
    ctx.lineTo(r.x - 8, r.y);
    ctx.moveTo(r.x + 8, r.y);
    ctx.lineTo(r.x + 22, r.y);
    ctx.moveTo(r.x, r.y - 22);
    ctx.lineTo(r.x, r.y - 8);
    ctx.moveTo(r.x, r.y + 8);
    ctx.lineTo(r.x, r.y + 22);
    ctx.stroke();
    ctx.restore();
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

/* Bazeh Studio – mixtape maker.
   Songs in order → trimmed, volume-matched, blended with equal-power crossfades → M4A audio or a YouTube MP4
   (spinning record, now-playing titles, equaliser). Runs in the browser; songs are decoded two at a time to save memory. */
(function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const el = (t, p = {}, kids = []) => { const n = Object.assign(document.createElement(t), p); kids.forEach((k) => n.append(k)); return n; };
  const clock = (s) => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${String(m).padStart(2, "0")}:${x}`; };
  const short = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? `${h} h ${m} min` : `${m}:${String(s % 60).padStart(2, "0")}`; };
  const COLORS = ["#d7261e", "#f2b705", "#1f8a3b", "#a9bcb7"];
  const canExport = "AudioEncoder" in window && "VideoEncoder" in window;
  if (!canExport) $("#nosupport").hidden = false;

  const S = { tracks: [], sr: 44100, acodec: null, cover: null, coverURL: "", logo: null, busy: false, cancel: false, plan: null, peaks: null, uid: 0 };

  // ---------- audio setup ----------
  const ctxs = {};
  const ctxFor = (sr) => ctxs[sr] || (ctxs[sr] = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: sr }));
  (async () => {
    if (!canExport) return;
    for (const [codec, name, sr] of [["mp4a.40.2", "aac", 44100], ["opus", "opus", 48000]]) {
      try { if ((await AudioEncoder.isConfigSupported({ codec, sampleRate: sr, numberOfChannels: 2, bitrate: 192000 })).supported) { S.acodec = { codec, name }; S.sr = sr; return; } } catch (e) {}
    }
  })();

  // ---------- adding songs ----------
  function guessTitle(name) {
    let b = name.replace(/\.[^.]+$/, "").replace(/^[0-9a-f]{8}-/i, "").replace(/_[A-Za-z0-9_-]{11}$/, "");
    b = b.replace(/_+/g, " ");
    b = b.replace(/[([](official|lyrics?|audio|video|visuali[sz]er|hd|hq)[^)\]]*[)\]]/gi, "").replace(/\b(official|lyrics?|visuali[sz]er|music video|audio|hd|hq)\b.*$/i, "").replace(/_+/g, " ").replace(/\s+/g, " ").trim();
    const parts = b.split(/\s*[-–]\s+|\s+[-–]\s*/);
    return parts.length >= 2 ? `${parts[0].trim()} – ${parts.slice(1).join(" ").trim()}` : b;
  }
  async function addFiles(files) {
    const list = files.filter((f) => f.type.startsWith("audio/") || /\.(mp3|m4a|wav|aac|ogg|flac)$/i.test(f.name));
    for (const f of list) S.tracks.push({ id: ++S.uid, file: f, title: guessTitle(f.name), ready: false, dur: 0, in: 0, out: 0, rms: 0.1 });
    paintSongs();
    for (const t of S.tracks.filter((x) => !x.ready && !x.analysing)) await analyse(t);
  }
  async function analyse(t) {
    t.analysing = true; paintSongs();
    try {
      const buf = await ctxFor(S.sr).decodeAudioData(await t.file.arrayBuffer());
      const sr = buf.sampleRate, L = buf.getChannelData(0), R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L, win = Math.floor(sr * 0.02);
      let first = -1, last = 0;
      for (let w = 0; w * win < buf.length; w++) {
        let s = 0; const a = w * win, z = Math.min(buf.length, a + win);
        for (let k = a; k < z; k += 4) { const v = (L[k] + R[k]) * 0.5; s += v * v; }
        if (Math.sqrt(s / ((z - a) / 4)) > 0.008) { if (first < 0) first = w; last = w; }
      }
      t.in = Math.max(0, first * 0.02 - 0.05); t.out = Math.min(buf.duration, (last + 1) * 0.02 + 0.3); t.dur = buf.duration;
      let s = 0, c = 0; const a = Math.floor(t.in * sr), z = Math.floor(t.out * sr);
      for (let k = a; k < z; k += 32) { const v = (L[k] + R[k]) * 0.5; s += v * v; c++; }
      t.rms = Math.sqrt(s / Math.max(1, c)) || 0.1;
      t.ready = true;
    } catch (e) { t.error = true; }
    t.analysing = false; paintSongs();
  }

  function paintSongs() {
    const ol = $("#songs"); ol.innerHTML = "";
    S.tracks.forEach((t, i) => {
      const inp = el("input", { value: t.title, "aria-label": `Song ${i + 1} title` });
      inp.addEventListener("input", () => { t.title = inp.value; plan(); });
      const b = (txt, lbl, fn, dis) => { const x = el("button", { type: "button", textContent: txt, title: lbl, disabled: !!dis }); x.setAttribute("aria-label", lbl); x.addEventListener("click", fn); return x; };
      const tools = el("div", { className: "tools" }, [
        b("↑", "Move up", () => { [S.tracks[i - 1], S.tracks[i]] = [S.tracks[i], S.tracks[i - 1]]; paintSongs(); }, i === 0),
        b("↓", "Move down", () => { [S.tracks[i + 1], S.tracks[i]] = [S.tracks[i], S.tracks[i + 1]]; paintSongs(); }, i === S.tracks.length - 1),
        b("×", "Remove", () => { S.tracks.splice(i, 1); cache.delete(t.id); paintSongs(); }),
      ]);
      const time = el("time", { textContent: t.error ? "can't read" : t.ready ? short(t.out - t.in) : "reading…" });
      ol.append(el("li", { className: t.ready ? "" : "busy" }, [el("span", { className: "n", textContent: String(i + 1).padStart(2, "0") }), inp, time, tools]));
    });
    plan();
  }

  // ---------- the plan: when each song comes in ----------
  function plan() {
    const T = S.tracks.filter((t) => t.ready);
    const xf = +$("#xf").value; $("#xf-val").textContent = xf ? `${xf} seconds` : "none (straight cut)";
    if (!T.length) { S.plan = null; paintPlan(); return; }
    const med = [...T.map((t) => t.rms)].sort((a, b) => a - b)[Math.floor(T.length / 2)];
    const norm = $("#norm").checked;
    const P = T.map((t) => ({ t, len: t.out - t.in, gain: norm ? Math.min(2.8, Math.max(0.4, med / t.rms)) : 1, start: 0, xfOut: 0, xfIn: 0 }));
    for (let i = 0; i < P.length; i++) {
      if (i) P[i].start = P[i - 1].start + P[i - 1].len - P[i - 1].xfOut;
      if (i < P.length - 1) { const x = Math.min(xf, P[i].len / 3, P[i + 1].len / 3); P[i].xfOut = x; P[i + 1].xfIn = x; }
    }
    const last = P[P.length - 1];
    S.plan = { P, total: last.start + last.len, chapter: P.map((p, i) => (i ? p.start + p.xfIn / 2 : 0)) };
    paintPlan();
  }
  function paintPlan() {
    const p = S.plan, n = p ? p.P.length : 0;
    $("#sum-n").textContent = n; $("#sum-len").textContent = p ? short(p.total) : "0:00";
    $("#sum-size").textContent = p ? `${Math.round((p.total * (1.5e6 + 192000)) / 8 / 1048576)} MB` : "–";
    const tl = $("#timeline"); tl.innerHTML = "";
    if (p) p.P.forEach((x, i) => { const s = el("span"); s.style.left = (x.start / p.total) * 100 + "%"; s.style.width = (x.len / p.total) * 100 + "%"; s.style.background = COLORS[i % 4]; s.title = x.t.title; tl.append(s); });
    const pick = $("#tr-pick"), keep = pick.value; pick.innerHTML = "";
    if (p) for (let i = 1; i < n; i++) pick.append(el("option", { value: i, textContent: `${i} → ${i + 1}: ${p.P[i - 1].t.title.split(" – ").pop()} into ${p.P[i].t.title.split(" – ").pop()}` }));
    if (keep && pick.querySelector(`option[value="${keep}"]`)) pick.value = keep;
    const ready = n >= 2 && !S.tracks.some((t) => !t.ready && !t.error) && canExport && !S.busy;
    $("#make-audio").disabled = $("#make-video").disabled = !ready; $("#tr-play").disabled = n < 2 || S.busy;
    if (!S.busy) status(n >= 2 ? (ready ? `Ready: ${n} songs, ${short(p.total)}. Listen to a blend, then make the mix.` : "Reading songs…") : "Drop at least 2 songs to start.");
    paintCaps(); drawStill();
  }
  $("#xf").addEventListener("input", plan);
  $("#norm").addEventListener("change", plan);
  ["#title", "#genre"].forEach((s) => $(s).addEventListener("input", () => { paintCaps(); drawStill(); }));

  // ---------- mixing ----------
  const cache = new Map();                       // track id → decoded AudioBuffer (at most 3 kept)
  async function bufOf(t) {
    if (cache.has(t.id)) return cache.get(t.id);
    const b = await ctxFor(S.sr).decodeAudioData(await t.file.arrayBuffer());
    cache.set(t.id, b);
    while (cache.size > 3) cache.delete(cache.keys().next().value);
    return b;
  }
  // mix samples [s0, s0+n) of the whole mixtape
  async function mixRange(s0, n) {
    const sr = S.sr, P = S.plan.P, L = new Float32Array(n), R = new Float32Array(n);
    for (let i = 0; i < P.length; i++) {
      const p = P[i], ts = Math.round(p.start * sr), te = ts + Math.round(p.len * sr);
      const a = Math.max(s0, ts), z = Math.min(s0 + n, te); if (a >= z) continue;
      const b = await bufOf(p.t), cl = b.getChannelData(0), cr = b.numberOfChannels > 1 ? b.getChannelData(1) : cl, off = Math.round(p.t.in * sr);
      const xi = Math.max(1, (i ? p.xfIn : 0.02) * sr), xo = Math.max(1, (i < P.length - 1 ? p.xfOut : 1.5) * sr);
      for (let s = a; s < z; s++) {
        const local = s - ts, rem = te - s, src = off + local;
        let g = p.gain;
        if (local < xi) g *= Math.sin((local / xi) * Math.PI / 2);
        if (rem < xo) g *= Math.sin((rem / xo) * Math.PI / 2);
        L[s - s0] += (cl[src] || 0) * g; R[s - s0] += (cr[src] || 0) * g;
      }
    }
    for (let k = 0; k < n; k++) { L[k] = limit(L[k]); R[k] = limit(R[k]); }
    return [L, R];
  }
  const limit = (x) => { const a = Math.abs(x); return a <= 0.8 ? x : Math.sign(x) * (0.8 + 0.15 * Math.tanh((a - 0.8) / 0.15)); };

  // ---------- listen to a blend ----------
  let trSrc = null, trAnim = 0;
  $("#tr-play").addEventListener("click", async () => {
    if (trSrc) { trSrc.stop(); return; }
    const i = +$("#tr-pick").value, p = S.plan.P[i], sr = S.sr, ctx = ctxFor(sr);
    const t0 = Math.max(0, p.start - 8), t1 = Math.min(S.plan.total, p.start + p.xfIn + 8), n = Math.round((t1 - t0) * sr);
    $("#tr-play").textContent = "Mixing…";
    const [L, R] = await mixRange(Math.round(t0 * sr), n);
    const ab = ctx.createBuffer(2, n, sr); ab.copyToChannel(L, 0); ab.copyToChannel(R, 1);
    await ctx.resume();
    trSrc = ctx.createBufferSource(); trSrc.buffer = ab; trSrc.connect(ctx.destination);
    const startAt = ctx.currentTime; trSrc.start();
    $("#tr-play").textContent = "■ Stop";
    const tick = () => { const t = t0 + (ctx.currentTime - startAt); const k = Math.floor((ctx.currentTime - startAt) * sr); let s = 0; for (let j = k; j < k + 1024 && j < n; j += 8) s += L[j] * L[j]; drawFrame(cx, 1280, 720, t, Math.sqrt(s / 128)); trAnim = requestAnimationFrame(tick); };
    tick();
    trSrc.onended = () => { trSrc = null; cancelAnimationFrame(trAnim); $("#tr-play").textContent = "▶ Play blend"; };
  });

  // ---------- the video picture ----------
  const cv = $("#cv"), cx = cv.getContext("2d");
  const LAYERS = {};
  function layers(W, H) {
    const key = `${W}x${H}:${S.coverURL}`; if (LAYERS[key]) return LAYERS[key];
    Object.keys(LAYERS).forEach((k) => { if (!k.endsWith(":" + S.coverURL)) delete LAYERS[k]; });
    const mk = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
    // background: the cover, blown up and blurred, darkened
    const bg = mk(W, H), g = bg.getContext("2d");
    g.fillStyle = "#0a1a1c"; g.fillRect(0, 0, W, H);
    if (S.cover) { g.filter = `blur(${Math.round(W / 40)}px) saturate(1.1)`; const s = Math.max(W / S.cover.width, H / S.cover.height) * 1.15; g.drawImage(S.cover, (W - S.cover.width * s) / 2, (H - S.cover.height * s) / 2, S.cover.width * s, S.cover.height * s); g.filter = "none"; }
    const gr = g.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, "rgba(10,26,28,.55)"); gr.addColorStop(1, "rgba(10,26,28,.88)");
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    // the record
    const D = Math.round(H * 0.66), rec = mk(D, D), r = rec.getContext("2d"), c = D / 2;
    r.fillStyle = "#0c0c0c"; r.beginPath(); r.arc(c, c, c, 0, Math.PI * 2); r.fill();
    for (let k = c * 0.36; k < c * 0.98; k += Math.max(2, D / 220)) { r.strokeStyle = `rgba(255,255,255,${0.035 + 0.03 * Math.sin(k)})`; r.lineWidth = 1; r.beginPath(); r.arc(c, c, k, 0, Math.PI * 2); r.stroke(); }
    const sheen = r.createLinearGradient(0, 0, D, D); sheen.addColorStop(0.35, "rgba(255,255,255,0)"); sheen.addColorStop(0.5, "rgba(255,255,255,.07)"); sheen.addColorStop(0.65, "rgba(255,255,255,0)");
    r.fillStyle = sheen; r.beginPath(); r.arc(c, c, c, 0, Math.PI * 2); r.fill();
    r.save(); r.beginPath(); r.arc(c, c, c * 0.34, 0, Math.PI * 2); r.clip();
    if (S.cover) { const s = Math.max((c * 0.68) / S.cover.width, (c * 0.68) / S.cover.height); r.drawImage(S.cover, c - (S.cover.width * s) / 2, c - (S.cover.height * s) / 2, S.cover.width * s, S.cover.height * s); }
    else { r.fillStyle = "#f2b705"; r.fill(); }
    r.restore();
    [["#1f8a3b", 0.345], ["#f2b705", 0.355], ["#d7261e", 0.365]].forEach(([col, k]) => { r.strokeStyle = col; r.lineWidth = D * 0.008; r.beginPath(); r.arc(c, c, c * k, 0, Math.PI * 2); r.stroke(); });
    r.fillStyle = "#0a1a1c"; r.beginPath(); r.arc(c, c, D * 0.012, 0, Math.PI * 2); r.fill();
    return (LAYERS[key] = { bg, rec, D });
  }
  function wrap(ctx, text, max, maxRows) {
    const words = text.split(/\s+/), out = []; let cur = "";
    words.forEach((w) => { const t = cur ? cur + " " + w : w; if (ctx.measureText(t).width > max && cur) { out.push(cur); cur = w; } else cur = t; });
    if (cur) out.push(cur);
    if (out.length > maxRows) { out.length = maxRows; out[maxRows - 1] = out[maxRows - 1].replace(/\s*\S*$/, "") + "…"; }
    return out;
  }
  function drawFrame(ctx, W, H, t, lvl) {
    const p = S.plan; if (!p) { ctx.fillStyle = "#0a1a1c"; ctx.fillRect(0, 0, W, H); return; }
    const u = H / 720, Ly = layers(W, H);
    ctx.drawImage(Ly.bg, 0, 0);
    // which song is on
    let i = 0; p.chapter.forEach((c, k) => { if (c <= t) i = k; });
    const cur = p.P[i], nxt = p.P[i + 1], since = t - p.chapter[i];
    // equaliser ring + spinning record
    const rx = W * 0.3, ry = H * 0.5, D = Ly.D, rad = D / 2;
    const N = 72, v = Math.min(1, lvl * 3.2);
    for (let k = 0; k < N; k++) {
      const ang = (k / N) * Math.PI * 2 - Math.PI / 2, wob = 0.45 + 0.55 * Math.abs(Math.sin(k * 2.3 + t * 3.1) * Math.cos(k * 0.7 - t * 1.7));
      const len = 6 * u + v * wob * 46 * u;
      ctx.strokeStyle = COLORS[k % 3]; ctx.globalAlpha = 0.5 + 0.5 * v; ctx.lineWidth = 4 * u; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(rx + Math.cos(ang) * (rad + 10 * u), ry + Math.sin(ang) * (rad + 10 * u)); ctx.lineTo(rx + Math.cos(ang) * (rad + 10 * u + len), ry + Math.sin(ang) * (rad + 10 * u + len)); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.save(); ctx.translate(rx, ry); ctx.rotate(t * Math.PI * 2 * 0.55); ctx.shadowColor = "rgba(0,0,0,.6)"; ctx.shadowBlur = 30 * u; ctx.drawImage(Ly.rec, -rad, -rad); ctx.restore();
    // words
    const x0 = W * 0.58, maxW = W * 0.37, a = Math.min(1, since / 0.8);
    const title = $("#title").value.trim() || "DJ Bazeh Mix";
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#f2b705"; ctx.font = `700 ${Math.round(24 * u)}px "Bricolage Grotesque", sans-serif`;
    wrap(ctx, title, maxW, 2).forEach((r, k) => ctx.fillText(r, x0, H * 0.2 + k * 30 * u));
    ctx.fillStyle = "rgba(246,238,223,.7)"; ctx.font = `600 ${Math.round(19 * u)}px "Bricolage Grotesque", sans-serif`;
    ctx.fillText(`Now playing · ${String(i + 1).padStart(2, "0")} / ${String(p.P.length).padStart(2, "0")}`, x0, H * 0.36);
    ctx.globalAlpha = a;
    const [artist, ...rest] = cur.t.title.split(" – "), song = rest.join(" – ") || artist;
    ctx.fillStyle = "#fffaf0"; ctx.font = `600 ${Math.round(46 * u)}px Lora, Georgia, serif`;
    const rows = wrap(ctx, song, maxW, 2); rows.forEach((r, k) => ctx.fillText(r, x0, H * 0.36 + 58 * u + k * 54 * u));
    if (rest.length) { ctx.fillStyle = "#f2b705"; ctx.font = `700 ${Math.round(28 * u)}px "Bricolage Grotesque", sans-serif`; ctx.fillText(artist, x0, H * 0.36 + 58 * u + rows.length * 54 * u); }
    ctx.globalAlpha = 1;
    if (nxt) { ctx.fillStyle = "rgba(246,238,223,.55)"; ctx.font = `italic 400 ${Math.round(20 * u)}px Lora, Georgia, serif`; wrap(ctx, "Next: " + nxt.t.title, maxW, 1).forEach((r) => ctx.fillText(r, x0, H * 0.72)); }
    // progress along the bottom
    const by = H - 46 * u, bx = 48 * u, bw = W - 96 * u;
    ctx.fillStyle = "rgba(246,238,223,.18)"; ctx.fillRect(bx, by, bw, 4 * u);
    ctx.fillStyle = "#f2b705"; ctx.fillRect(bx, by, bw * Math.min(1, t / p.total), 4 * u);
    ctx.fillStyle = "rgba(10,26,28,.9)"; p.chapter.forEach((c) => c > 0 && ctx.fillRect(bx + bw * (c / p.total) - 1, by - 2 * u, 2 * u, 8 * u));
    ctx.fillStyle = "rgba(246,238,223,.75)"; ctx.font = `600 ${Math.round(16 * u)}px "Bricolage Grotesque", sans-serif`;
    ctx.fillText(clock(t), bx, by - 12 * u); ctx.textAlign = "right"; ctx.fillText(clock(p.total), bx + bw, by - 12 * u);
    if (S.logo) { const lh = 34 * u, lw = lh * S.logo.width / S.logo.height; ctx.globalAlpha = 0.95; ctx.drawImage(S.logo, W - 48 * u - lw, 34 * u, lw, lh); ctx.globalAlpha = 1; }
    // fade in from black, out to black
    const edge = Math.min(t / 1.2, (p.total - t) / 2); if (edge < 1) { ctx.fillStyle = `rgba(0,0,0,${1 - Math.max(0, edge)})`; ctx.fillRect(0, 0, W, H); }
  }
  function drawStill() { if (!S.busy && !trSrc) drawFrame(cx, 1280, 720, S.plan ? Math.min(S.plan.total, 12) : 0, 0.25); }

  // ---------- cover ----------
  const SLEEVES = ["sleeve-lovers.webp", "sleeve-gregory.webp", "sleeve-richie.webp", "sleeve-kenyan.webp", "hero.webp", "beach.webp"];
  async function setCover(blob, url) { S.cover = await createImageBitmap(blob); S.coverURL = url; document.querySelectorAll("#covers button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.url === url))); drawStill(); }
  SLEEVES.forEach((n, k) => {
    const url = "../../assets/img/" + n, b = el("button", { type: "button", title: "Use this cover" }, [el("img", { src: url, alt: "" })]);
    b.dataset.url = url; b.setAttribute("aria-pressed", "false");
    b.addEventListener("click", async () => setCover(await (await fetch(url)).blob(), url));
    $("#covers").append(b);
    if (k === 0) fetch(url).then((r) => r.blob()).then((bl) => setCover(bl, url)).catch(() => {});
  });
  $("#cover-file").addEventListener("change", (e) => { const f = e.target.files[0]; if (f) setCover(f, URL.createObjectURL(f)); });
  fetch("../../assets/img/logo.png").then((r) => r.blob()).then(createImageBitmap).then((b) => { S.logo = b; drawStill(); }).catch(() => {});

  // ---------- export ----------
  async function make(withVideo) {
    if (S.busy || !S.plan || !S.acodec) { if (!S.acodec) status("This browser can't make audio files. Use Chrome or Edge.", "bad"); return; }
    const p = S.plan, sr = S.sr, total = Math.round(p.total * sr), fps = 24;
    const q = $("#quality") ? +$("#quality").value : 720, W = q === 1080 ? 1920 : 1280, H = q === 1080 ? 1080 : 720;
    const slug = ($("#title").value.trim() || "DJ Bazeh Mix").replace(/[\\/:*?"<>|]/g, "");
    const fname = `${slug}.${withVideo ? "mp4" : "m4a"}`;
    // long videos go straight to a file on disk where the browser allows it
    let handle = null, stream = null;
    if (withVideo && "showSaveFilePicker" in window) {
      try { handle = await showSaveFilePicker({ suggestedName: fname, types: [{ description: "MP4 video", accept: { "video/mp4": [".mp4"] } }] }); }
      catch (e) { if (e && e.name === "AbortError") return; }
    }
    let vcfg = null;
    if (withVideo) {
      for (const codec of ["avc1.640028", "avc1.4d0028", "avc1.42e028"]) {
        const c = { codec, width: W, height: H, bitrate: q === 1080 ? 3e6 : 1.5e6, framerate: fps, avc: { format: "avc" } };
        try { if ((await VideoEncoder.isConfigSupported(c)).supported) { vcfg = c; break; } } catch (e) {}
      }
      if (!vcfg) { status("This browser can't make MP4 video. Use Chrome or Edge.", "bad"); return; }
    }
    S.busy = true; S.cancel = false; paintPlan();
    $("#cancel").hidden = false; $("#progress").hidden = false;
    await Promise.all(["600 40px Lora", "italic 400 20px Lora", '700 24px "Bricolage Grotesque"', '600 19px "Bricolage Grotesque"'].map((f) => document.fonts.load(f).catch(() => {})));
    if (handle) stream = await handle.createWritable();
    const target = stream ? new Mp4Muxer.FileSystemWritableFileStreamTarget(stream) : new Mp4Muxer.ArrayBufferTarget();
    const muxer = new Mp4Muxer.Muxer({ target, audio: { codec: S.acodec.name, numberOfChannels: 2, sampleRate: sr }, ...(withVideo ? { video: { codec: "avc", width: W, height: H, frameRate: fps } } : {}), fastStart: stream ? false : "in-memory", firstTimestampBehavior: "offset" });
    let failed = null;
    const aenc = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: (e) => { failed = e; } });
    aenc.configure({ codec: S.acodec.codec, sampleRate: sr, numberOfChannels: 2, bitrate: 192000 });
    const venc = withVideo ? new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: (e) => { failed = e; } }) : null;
    if (venc) venc.configure(vcfg);
    const oc = withVideo ? ("OffscreenCanvas" in window ? new OffscreenCanvas(W, H) : Object.assign(document.createElement("canvas"), { width: W, height: H })) : null;
    const ox = oc && oc.getContext("2d");
    const BINS = 600, bin = new Float64Array(BINS), cnt = new Float64Array(BINS);
    const t0 = performance.now(); let frame = 0;
    try {
      for (let s = 0; s < total; s += sr) {
        if (S.cancel || failed) break;
        const n = Math.min(sr, total - s), [L, R] = await mixRange(s, n);
        for (let k = 0; k < n; k += 16) { const b = Math.min(BINS - 1, Math.floor(((s + k) / total) * BINS)); bin[b] += L[k] * L[k] + R[k] * R[k]; cnt[b] += 2; }
        const data = new Float32Array(n * 2); data.set(L, 0); data.set(R, n);
        const ad = new AudioData({ format: "f32-planar", sampleRate: sr, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((s / sr) * 1e6), data });
        aenc.encode(ad); ad.close();
        while (aenc.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 1));
        if (withVideo) {
          for (; frame / fps < (s + n) / sr; frame++) {
            const t = frame / fps, k0 = Math.max(0, Math.floor((t * sr) - s)); let e = 0;
            for (let k = k0; k < Math.min(n, k0 + 2048); k += 8) e += L[k] * L[k];
            drawFrame(ox, W, H, t, Math.sqrt(e / 256));
            const vf = new VideoFrame(oc, { timestamp: Math.round((frame * 1e6) / fps), duration: Math.round(1e6 / fps) });
            venc.encode(vf, { keyFrame: frame % (fps * 5) === 0 }); vf.close();
            while (venc.encodeQueueSize > 6) await new Promise((r) => setTimeout(r, 1));
          }
        }
        const pct = (s + n) / total, el2 = (performance.now() - t0) / 1000, eta = pct > 0.01 ? el2 / pct - el2 : 0;
        $("#progress span").style.width = (pct * 100).toFixed(1) + "%";
        status(`Making ${withVideo ? "video" : "mix"}… ${Math.round(pct * 100)}%${eta ? `, about ${short(eta)} left` : ""}`);
        if (withVideo && s % (sr * 4) === 0) drawFrame(cx, 1280, 720, s / sr, 0.3);
        await new Promise((r) => setTimeout(r, 0));
      }
      if (failed) throw failed;
      if (S.cancel) { status("Stopped."); if (stream) await stream.abort(); return; }
      await aenc.flush(); if (venc) await venc.flush();
      muxer.finalize();
      // waveform for the website
      const v = Array.from(bin, (x, k) => Math.sqrt(x / Math.max(1, cnt[k]))), sorted = [...v].sort((a, b) => a - b);
      const lo = sorted[Math.floor(BINS * 0.02)] * 0.7, hi = sorted[Math.floor(BINS * 0.995)];
      S.peaks = v.map((x) => Math.round(Math.min(1, Math.max(0, (x - lo) / ((hi - lo) || 1))) * 235 + 12));
      let size, url = null;
      if (stream) { await stream.close(); size = (await handle.getFile()).size; }
      else { const blob = new Blob([target.buffer], { type: withVideo ? "video/mp4" : "audio/mp4" }); size = blob.size; url = URL.createObjectURL(blob); }
      const kids = [el("span", {}, [el("b", { textContent: handle ? handle.name : fname }), el("br"), el("small", { textContent: `${short(p.total)}, ${(size / 1048576).toFixed(0)} MB${handle ? ", saved where you chose" : ""}` })])];
      if (url) { const a = el("a", { href: url, download: fname, className: "btn btn-gold", textContent: "Download" }); kids.push(a); setTimeout(() => a.click(), 50); }
      $("#results").prepend(el("li", {}, kids));
      status(`Done in ${short((performance.now() - t0) / 1000)}.`, "ok");
      paintCaps();
    } catch (e) {
      status("Something went wrong: " + (e && e.message ? e.message : e), "bad");
      if (stream) try { await stream.abort(); } catch (x) {}
    } finally {
      try { aenc.close(); } catch (e) {} try { venc && venc.close(); } catch (e) {}
      S.busy = false; $("#cancel").hidden = true; $("#progress").hidden = true; $("#progress span").style.width = "0";
      const msg = $("#status").textContent; paintPlan(); status(msg, $("#status").className.replace("status", "").trim());
    }
  }
  $("#make-audio").addEventListener("click", () => make(false));
  $("#make-video").addEventListener("click", () => make(true));
  $("#cancel").addEventListener("click", () => { S.cancel = true; });
  function status(t, kind = "") { const s = $("#status"); s.textContent = t; s.className = "status " + kind; }

  // ---------- tracklist, description, website snippet ----------
  function paintCaps() {
    const box = $("#caps"); box.innerHTML = "";
    const p = S.plan;
    if (!p || p.P.length < 2) { box.append(el("p", { className: "hint", textContent: "The tracklist appears here once songs are added." })); return; }
    const title = $("#title").value.trim() || "DJ Bazeh Mix", genre = $("#genre").value.trim() || "Reggae";
    const list = p.P.map((x, i) => `${clock(p.chapter[i])} ${x.t.title}`).join("\n");
    const artists = [...new Set(p.P.map((x) => x.t.title.split(" – ")[0]))].slice(0, 5);
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const blocks = [
      ["Tracklist (YouTube chapters)", list],
      ["YouTube title", `${title} 🎶 | ${artists.slice(0, 3).join(", ")} | DJ Bazeh`.slice(0, 100)],
      ["YouTube description", `${title} 🎶 ${p.P.length} ${genre.toLowerCase()} songs non-stop, mixed by DJ Bazeh.\n\nTRACKLIST\n${list}\n\n📻 Bazeh Radio, reggae on air all day: https://djbazeh.netlify.app\nSubscribe for more mixes & lyric videos: https://www.youtube.com/@DjBazeh\n\nFollow DJ Bazeh:\nFacebook: https://www.facebook.com/@DjBazeh\nInstagram: https://www.instagram.com/djbazeh/\nTikTok: https://www.tiktok.com/@djbazeh\n\nCopyright Infringement not Intended. Music and Sounds used belong to their rightful owners. Mix shared for listening and promotion.\n\n#DJBazeh #${genre.replace(/[^A-Za-z]/g, "")}Mix ${artists.map((a) => "#" + a.replace(/[^A-Za-z0-9]/g, "")).join(" ")}`],
      ["Add it to Bazeh Radio (website)", `Put the .m4a in the site's audio folder as audio/${slug}.m4a, the waveform file in assets/peaks/${slug}.json, then add this to the mixes list in assets/data.js:\n\n{\n  id: "${slug}", title: ${JSON.stringify(title)}, genre: ${JSON.stringify(genre)}, added: "${new Date().toISOString().slice(0, 10)}",\n  audio: "audio/${slug}.m4a", yt: "PASTE_YOUTUBE_ID", sleeve: "sleeve-lovers.webp", length: ${Math.round(p.total)},\n  blurb: ${JSON.stringify(`${p.P.length} songs non-stop.`)},\n  tracks: [\n${p.P.map((x, i) => `    [${Math.round(p.chapter[i] * 10) / 10}, ${JSON.stringify(x.t.title)}],`).join("\n")}\n  ],\n},`],
    ];
    blocks.forEach(([name, text]) => {
      const b = el("button", { type: "button", textContent: "Copy" });
      b.addEventListener("click", () => navigator.clipboard.writeText(text).then(() => { b.textContent = "Copied"; setTimeout(() => (b.textContent = "Copy"), 1500); }));
      const head = el("header", {}, [el("b", { textContent: name }), b]);
      if (name.startsWith("Add it") && S.peaks) {
        const d = el("a", { href: URL.createObjectURL(new Blob([JSON.stringify(S.peaks)], { type: "application/json" })), download: `${slug}.json`, textContent: "Waveform file", className: "cap-dl" });
        d.style.cssText = "font:600 .8rem var(--display);margin-left:auto;margin-right:10px;align-self:center"; head.insertBefore(d, b);
      }
      box.append(el("div", { className: "cap" }, [head, el("pre", { textContent: text })]));
    });
  }

  // ---------- wiring ----------
  $("#files").addEventListener("change", (e) => { addFiles([...e.target.files]); e.target.value = ""; });
  [["#drop", (f) => addFiles(f)], ["#cover-drop", (f) => f[0] && setCover(f[0], URL.createObjectURL(f[0]))]].forEach(([sel, fn]) => {
    const d = $(sel);
    d.addEventListener("dragover", (e) => { e.preventDefault(); d.classList.add("over"); });
    d.addEventListener("dragleave", () => d.classList.remove("over"));
    d.addEventListener("drop", (e) => { e.preventDefault(); d.classList.remove("over"); fn([...e.dataTransfer.files]); });
  });
  plan();
})();

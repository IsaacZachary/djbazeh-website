/* Bazeh Studio – makes Lyrical Bazeh lyric videos in the browser.
   Song + LRC + pictures  →  MP4 (H.264 + AAC) through WebCodecs and mp4-muxer. Nothing is uploaded anywhere. */
(function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const el = (t, p = {}, kids = []) => { const n = Object.assign(document.createElement(t), p); kids.forEach((k) => n.append(k)); return n; };
  const fmt = (s) => { s = Math.max(0, s); const m = Math.floor(s / 60), x = Math.floor(s % 60); return `${m}:${String(x).padStart(2, "0")}`; };
  const store = { get: (k) => { try { return localStorage.getItem("bs-" + k) || ""; } catch (e) { return ""; } }, set: (k, v) => { try { localStorage.setItem("bs-" + k, v); } catch (e) {} } };

  const S = { buf: null, audioURL: "", audioName: "", lines: [], imgs: [], logo: null, start: 0, end: 0, format: "full", sStart: 0, sEnd: 0, rms: null, busy: false, cancel: false, shortCount: 0 };
  const canExport = "VideoEncoder" in window && "AudioEncoder" in window && "VideoFrame" in window;
  if (!canExport) $("#nosupport").hidden = false;

  // ---------------- song ----------------
  const preview = new Audio(); preview.preload = "auto";
  let actx;
  async function loadAudio(file) {
    $("#audio-name").textContent = "Reading " + file.name + "…";
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const buf = await actx.decodeAudioData(await file.arrayBuffer());
      S.buf = buf; S.audioName = file.name;
      if (S.audioURL) URL.revokeObjectURL(S.audioURL);
      S.audioURL = URL.createObjectURL(file); preview.src = S.audioURL;
      analyse();
      $("#audio-name").textContent = `${file.name} · ${fmt(buf.duration)}${S.start > 0.2 ? ` · ${S.start.toFixed(1)}s of silence cut` : ""}`;
      if (!$("#artist").value || !$("#song").value) guessNames(file.name);
      $("#s-song").classList.add("done");
    } catch (e) {
      $("#audio-name").textContent = "Couldn't read that file. Try an MP3.";
    }
    refresh();
  }
  function guessNames(name) {
    const base = name.replace(/\.[^.]+$/, "").replace(/^[0-9a-f]{8}-/, "").replace(/_[A-Za-z0-9_-]{11}$/, "").replace(/\((official|lyrics?|audio|video)[^)]*\)|\[[^\]]*\]/gi, "").replace(/_/g, " ").trim();
    const m = base.split(/\s+[-–]\s+|-(?=[A-Z])/);
    if (m.length >= 2) { if (!$("#artist").value) $("#artist").value = m[0].trim(); if (!$("#song").value) $("#song").value = m.slice(1).join(" ").replace(/official.*$/i, "").trim(); }
    saveText();
  }
  // loudness per 1/30 s (for the equaliser) + where the music really starts and ends
  function analyse() {
    const b = S.buf, sr = b.sampleRate, ch = b.getChannelData(0), ch2 = b.numberOfChannels > 1 ? b.getChannelData(1) : ch;
    const step = Math.floor(sr / 30), n = Math.ceil(b.length / step), rms = new Float32Array(n);
    let first = -1, last = 0;
    for (let i = 0; i < n; i++) {
      let s = 0; const a = i * step, z = Math.min(b.length, a + step);
      for (let k = a; k < z; k += 4) { const v = (ch[k] + ch2[k]) * 0.5; s += v * v; }
      const r = Math.sqrt(s / Math.max(1, (z - a) / 4)); rms[i] = r;
      if (r > 0.01) { if (first < 0) first = i; last = i; }
    }
    S.rms = rms;
    S.start = Math.max(0, (first < 0 ? 0 : first / 30) - 0.05);
    S.end = Math.min(b.duration, (last + 1) / 30 + 0.4);
  }
  const level = (t) => (S.rms ? S.rms[Math.min(S.rms.length - 1, Math.max(0, Math.floor(t * 30)))] || 0 : 0);

  // ---------------- lyrics ----------------
  function parseLRC(txt) {
    const out = [];
    txt.split(/\r?\n/).forEach((raw) => {
      const tags = [...raw.matchAll(/\[(\d{1,2}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g)];
      if (!tags.length) return;
      let text = raw.replace(/\[[^\]]*\]/g, "").trim();
      if (!text) return;
      let meaning = "";
      if (text.includes(" | ")) { [text, meaning] = text.split(" | ").map((x) => x.trim()); }
      tags.forEach((m) => out.push({ t: +m[1] * 60 + parseFloat(m[2].replace(":", ".")), text, meaning }));
    });
    return out.sort((a, b) => a.t - b.t);
  }
  function onLRC() {
    S.lines = parseLRC($("#lrc").value);
    const st = $("#lrc-status");
    if (!$("#lrc").value.trim()) { st.textContent = ""; st.className = "status"; }
    else if (!S.lines.length) { st.textContent = "No timed lines found. Each line needs a time like [00:13.52]."; st.className = "status bad"; }
    else {
      const meaning = S.lines.some((l) => l.meaning);
      st.textContent = `${S.lines.length} lines, ${fmt(S.lines[0].t)} to ${fmt(S.lines[S.lines.length - 1].t)}${meaning ? ", with meanings" : ""}.`;
      st.className = "status ok";
      $("#s-lrc").classList.add("done");
    }
    saveText(); fillShortPickers(); fillHook(); refresh();
  }

  // ---------------- pictures ----------------
  async function addImages(files) {
    for (const f of files) {
      try { S.imgs.push({ bmp: await createImageBitmap(f), url: URL.createObjectURL(f) }); } catch (e) {}
    }
    paintThumbs(); refresh();
  }
  const BRAND = ["hero.webp", "about.webp", "beach.webp", "crowd-vertical.webp", "crate-bg.webp", "avatar.webp"];
  BRAND.forEach((name) => {
    const url = "../assets/img/" + name;
    const b = el("button", { type: "button", title: "Add this background" }, [el("img", { src: url, alt: "", loading: "lazy" })]);
    b.addEventListener("click", async () => { const r = await fetch(url); S.imgs.push({ bmp: await createImageBitmap(await r.blob()), url }); paintThumbs(); refresh(); });
    $("#brandpick").append(b);
  });
  function paintThumbs() {
    const box = $("#thumbs"); box.innerHTML = "";
    S.imgs.forEach((im, i) => {
      const x = el("button", { type: "button", textContent: "×", title: "Remove" });
      x.addEventListener("click", () => { S.imgs.splice(i, 1); paintThumbs(); refresh(); });
      box.append(el("figure", {}, [el("img", { src: im.url, alt: `Picture ${i + 1}` }), x]));
    });
    $("#s-img").classList.toggle("done", S.imgs.length > 0);
  }
  fetch("../assets/img/logo.png").then((r) => r.blob()).then(createImageBitmap).then((b) => { S.logo = b; }).catch(() => {});

  // ---------------- the look ----------------
  function range() {
    return S.format === "short" ? [S.sStart, S.sEnd] : [S.start, S.end || (S.buf ? S.buf.duration : 0)];
  }
  function cover(ctx, bmp, W, H, z, px, py) {
    const s = Math.max(W / bmp.width, H / bmp.height) * z, w = bmp.width * s, h = bmp.height * s;
    ctx.drawImage(bmp, (W - w) / 2 + px * (w - W) / 2, (H - h) / 2 + py * (h - H) / 2, w, h);
  }
  function wrap(ctx, text, max) {
    const words = text.split(/\s+/), out = []; let cur = "";
    words.forEach((w) => { const t = cur ? cur + " " + w : w; if (ctx.measureText(t).width > max && cur) { out.push(cur); cur = w; } else cur = t; });
    if (cur) out.push(cur);
    return out;
  }
  const ease = (x) => x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x);

  function draw(ctx, W, H, t) {
    const vert = H > W, u = (vert ? W : H) / 1080, dh = $("#style").value === "dancehall";
    const [r0, r1] = range(), len = Math.max(1, r1 - r0);
    ctx.fillStyle = "#0a1a1c"; ctx.fillRect(0, 0, W, H);

    // pictures: slow drift, soft crossfades
    const N = S.imgs.length;
    if (N) {
      const seg = len / N, x = (t - r0) / seg, i = Math.max(0, Math.min(N - 1, Math.floor(x))), XF = Math.min(1.6, seg * 0.3);
      const paint = (k, a) => {
        if (k < 0 || k >= N || a <= 0) return;
        const p = ((t - r0) - k * seg + XF) / (seg + XF * 2), dir = k % 2 ? -1 : 1;
        ctx.globalAlpha = a; cover(ctx, S.imgs[k].bmp, W, H, 1.06 + 0.08 * p, dir * (p - 0.5) * 0.5, (k % 3 - 1) * 0.15);
      };
      paint(i, 1);
      const into = (t - r0) - (i + 1) * seg;                // seconds until the next picture
      if (i + 1 < N && into > -XF) paint(i + 1, ease((into + XF) / XF));
      ctx.globalAlpha = 1;
    }
    // shade so the words read on any picture
    let g = ctx.createLinearGradient(0, H * (vert ? 0.35 : 0.4), 0, H);
    g.addColorStop(0, "rgba(6,16,18,0)"); g.addColorStop(1, "rgba(6,16,18,.78)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    g = ctx.createLinearGradient(0, 0, 0, H * 0.18); g.addColorStop(0, "rgba(6,16,18,.55)"); g.addColorStop(1, "rgba(6,16,18,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H * 0.18);

    // artist · song, top left
    const artist = $("#artist").value.trim(), song = $("#song").value.trim();
    ctx.textBaseline = "alphabetic"; ctx.textAlign = "left"; ctx.fillStyle = "rgba(246,238,223,.92)";
    ctx.font = `600 ${Math.round(30 * u)}px "Bricolage Grotesque", sans-serif`;
    ctx.fillText([artist, song].filter(Boolean).join("  ·  "), 48 * u, 66 * u);

    // logo + equaliser, bottom right (top right on shorts so TikTok buttons don't cover it)
    const lw = 150 * u, lx = W - lw - 40 * u, ly = vert ? 40 * u : H - 110 * u;
    for (let b = 0; b < 12; b++) {
      const v = Math.min(1, level(t - b * 0.02) * 4.5) * (0.55 + 0.45 * Math.sin(b * 1.7 + t * 6) ** 2);
      const bh = 6 * u + v * 46 * u;
      ctx.fillStyle = b % 3 === 0 ? "#d7261e" : b % 3 === 1 ? "#f2b705" : "#1f8a3b";
      ctx.globalAlpha = 0.85; ctx.fillRect(lx + b * (lw / 12), ly + 62 * u - bh, lw / 12 - 3 * u, bh);
    }
    ctx.globalAlpha = 1;
    if (S.logo) { const lh = 42 * u, lwi = lh * S.logo.width / S.logo.height; ctx.globalAlpha = 0.95; ctx.drawImage(S.logo, lx + lw / 2 - lwi / 2, ly + 66 * u, lwi, lh); ctx.globalAlpha = 1; }
    else { ctx.font = `800 ${Math.round(20 * u)}px "Bricolage Grotesque"`; ctx.fillStyle = "#f2b705"; ctx.textAlign = "center"; ctx.fillText("LYRICAL BAZEH", lx + lw / 2, ly + 92 * u); }

    // the lyric line
    const L = S.lines; if (!L.length) return;
    const lead = dh ? 0.05 : 0.12, fin = dh ? 0.14 : 0.35, fout = dh ? 0.12 : 0.3, hold = 7;
    let i = -1; for (let k = 0; k < L.length; k++) if (L[k].t - lead <= t) i = k;
    if (i < 0) return;
    const ln = L[i], next = L[i + 1], start = ln.t - lead, stop = Math.min(next ? next.t - lead : Infinity, ln.t + hold);
    let a = ease((t - start) / fin); if (t > stop - fout) a = Math.min(a, ease((stop - t) / fout));
    if (a <= 0) return;
    const size = Math.round((dh ? (vert ? 78 : 72) : (vert ? 70 : 64)) * u);
    ctx.font = dh ? `800 ${size}px Montserrat, sans-serif` : `600 ${size}px Lora, Georgia, serif`;
    ctx.textAlign = "center";
    const maxW = W * (vert ? 0.84 : 0.78), rows = wrap(ctx, ln.text, maxW), lh = size * 1.22;
    const baseY = vert ? H * 0.6 : H * 0.74;
    const lift = dh ? (1 - a) * 14 * u : (1 - a) * 10 * u;
    ctx.save(); ctx.globalAlpha = a;
    ctx.shadowColor = "rgba(0,0,0,.6)"; ctx.shadowBlur = 18 * u; ctx.shadowOffsetY = 3 * u;
    ctx.fillStyle = "#fffaf0";
    rows.forEach((r, k) => ctx.fillText(r, W / 2, baseY - (rows.length - 1 - k) * lh + lift));
    // under the line: the meaning (gold) or a soft preview of the next line
    const sub = ln.meaning || (!dh && next && next.t - ln.t < 9 ? next.text : "");
    if (sub) {
      const ss = Math.round((ln.meaning ? 40 : 34) * u);
      ctx.font = `italic 400 ${ss}px Lora, Georgia, serif`;
      ctx.fillStyle = ln.meaning ? "#f2b705" : "rgba(246,238,223,.55)";
      ctx.shadowBlur = 10 * u;
      wrap(ctx, sub, maxW).slice(0, 2).forEach((r, k) => ctx.fillText(r, W / 2, baseY + lift + ss * 1.6 + k * ss * 1.25));
    }
    ctx.restore();
  }

  function loadFonts() {
    return Promise.all(['600 40px Lora', 'italic 400 40px Lora', '800 40px Montserrat', '600 30px "Bricolage Grotesque"', '800 20px "Bricolage Grotesque"'].map((f) => document.fonts.load(f).catch(() => {}))).then(() => document.fonts.ready);
  }
  loadFonts();

  // ---------------- preview ----------------
  const cv = $("#cv"), cx = cv.getContext("2d");
  let raf = 0, scrubT = 0;
  function sizePreview() {
    const vert = S.format === "short";
    cv.width = vert ? 540 : 1280; cv.height = vert ? 960 : 720;
    $("#screen").classList.toggle("vert", vert);
  }
  function frame() {
    const [r0, r1] = range();
    let t = preview.paused ? scrubT : preview.currentTime;
    if (!preview.paused && t >= r1) { preview.pause(); t = r1; }
    draw(cx, cv.width, cv.height, t);
    $("#scrub").value = r1 > r0 ? ((t - r0) / (r1 - r0)) * 100 : 0;
    $("#tlabel").textContent = `${fmt(t - r0)} / ${fmt(r1 - r0)}`;
    raf = requestAnimationFrame(frame);
  }
  $("#play").addEventListener("click", () => {
    if (!S.buf) return;
    if (preview.paused) { const [r0, r1] = range(); if (scrubT < r0 || scrubT >= r1 - 0.2) scrubT = r0; preview.currentTime = scrubT; preview.play(); $("#play").textContent = "❚❚"; }
    else { scrubT = preview.currentTime; preview.pause(); }
  });
  preview.addEventListener("pause", () => { scrubT = preview.currentTime; $("#play").textContent = "▶"; });
  $("#scrub").addEventListener("input", (e) => { const [r0, r1] = range(); scrubT = r0 + (e.target.value / 100) * (r1 - r0); if (!preview.paused) preview.currentTime = scrubT; });

  // ---------------- format + short range ----------------
  function setFormat(f) {
    S.format = f; preview.pause();
    $("#fmt-full").setAttribute("aria-pressed", String(f === "full")); $("#fmt-short").setAttribute("aria-pressed", String(f === "short"));
    $("#shortrange").hidden = f !== "short";
    sizePreview(); scrubT = range()[0]; refresh();
  }
  $("#fmt-full").addEventListener("click", () => setFormat("full"));
  $("#fmt-short").addEventListener("click", () => setFormat("short"));

  function fillShortPickers() {
    const a = $("#s-start"), b = $("#s-end"); a.innerHTML = ""; b.innerHTML = "";
    const L = S.lines; if (!L.length) return;
    L.forEach((l, i) => a.append(el("option", { value: i, textContent: `${fmt(l.t)}  ${l.text.slice(0, 42)}` })));
    // start on the first time the hook (most repeated line) is sung
    const count = {}; L.forEach((l) => { const k = l.text.toLowerCase().replace(/[^a-z ]/g, ""); count[k] = (count[k] || 0) + 1; });
    const top = Object.entries(count).sort((x, y) => y[1] - x[1])[0][0];
    let si = Math.max(0, L.findIndex((l) => l.text.toLowerCase().replace(/[^a-z ]/g, "") === top) - 1);
    a.value = si; fillEnd(true);
  }
  function lineEnd(i) { const L = S.lines; return L[i + 1] ? L[i + 1].t - 0.15 : Math.min(L[i].t + 6, S.buf ? S.end : L[i].t + 6); }
  function fillEnd(auto) {
    const L = S.lines, si = +$("#s-start").value, b = $("#s-end"), keep = b.value; b.innerHTML = "";
    for (let i = si; i < L.length; i++) { const d = lineEnd(i) - (L[si].t - 0.3); if (d > 75) break; b.append(el("option", { value: i, textContent: `${fmt(d)}  ${L[i].text.slice(0, 40)}` })); }
    if (auto || !b.querySelector(`option[value="${keep}"]`)) {
      let best = si; for (let i = si; i < L.length; i++) if (lineEnd(i) - L[si].t <= 50) best = i;
      b.value = best;
    } else b.value = keep;
    setShort();
  }
  function setShort() {
    const L = S.lines; if (!L.length) return;
    const si = +$("#s-start").value, ei = +$("#s-end").value;
    S.sStart = Math.max(0, L[si].t - 0.3); S.sEnd = lineEnd(ei) + 0.9;
    const d = S.sEnd - S.sStart;
    $("#s-len").textContent = `${Math.round(d)}s${d > 60 ? " (too long for Shorts)" : ""}`;
    $("#s-len").style.color = d > 60 ? "#ff8a80" : "";
    if (S.format === "short") { scrubT = S.sStart; refresh(); }
  }
  $("#s-start").addEventListener("change", () => fillEnd(true));
  $("#s-end").addEventListener("change", setShort);

  // ---------------- export ----------------
  async function pickVideoCodec(W, H) {
    for (const codec of ["avc1.640028", "avc1.4d0028", "avc1.42e028"]) {
      const cfg = { codec, width: W, height: H, bitrate: W * H > 1e6 ? 8e6 : 4e6, framerate: 30, avc: { format: "avc" } };
      try { if ((await VideoEncoder.isConfigSupported(cfg)).supported) return cfg; } catch (e) {}
    }
    return null;
  }
  async function pickAudioCodec(sr) {
    for (const [codec, name] of [["mp4a.40.2", "aac"], ["opus", "opus"]]) {
      const cfg = { codec, sampleRate: sr, numberOfChannels: 2, bitrate: 192000 };
      try { if ((await AudioEncoder.isConfigSupported(cfg)).supported) return [cfg, name]; } catch (e) {}
    }
    return [null, null];
  }

  async function make() {
    if (S.busy) return;
    const fmtNow = S.format, [r0, r1] = range(), q = +$("#quality").value;
    const W = fmtNow === "short" ? (q === 1080 ? 1080 : 720) : (q === 1080 ? 1920 : 1280), H = fmtNow === "short" ? (q === 1080 ? 1920 : 1280) : (q === 1080 ? 1080 : 720);
    const fps = 30, frames = Math.round((r1 - r0) * fps), sr = S.buf.sampleRate;
    const vcfg = await pickVideoCodec(W, H), [acfg, aname] = await pickAudioCodec(sr);
    if (!vcfg || !acfg) { status("This browser can't make MP4 video. Use Chrome or Edge.", "bad"); return; }

    S.busy = true; S.cancel = false; preview.pause();
    $("#make").disabled = true; $("#cancel").hidden = false; $("#progress").hidden = false;
    await loadFonts();
    const muxer = new Mp4Muxer.Muxer({
      target: new Mp4Muxer.ArrayBufferTarget(),
      video: { codec: "avc", width: W, height: H, frameRate: fps },
      audio: { codec: aname, numberOfChannels: 2, sampleRate: sr },
      fastStart: "in-memory", firstTimestampBehavior: "offset",
    });
    let failed = null;
    const venc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: (e) => { failed = e; } });
    venc.configure(vcfg);
    const aenc = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: (e) => { failed = e; } });
    aenc.configure(acfg);
    const t0 = performance.now();
    try {
      // sound, with a soft fade at both ends of shorts
      const a0 = Math.floor(r0 * sr), a1 = Math.min(S.buf.length, Math.floor(r1 * sr)), L = S.buf.getChannelData(0), R = S.buf.numberOfChannels > 1 ? S.buf.getChannelData(1) : L;
      const fadeIn = fmtNow === "short" ? 0.25 * sr : 0.02 * sr, fadeOut = fmtNow === "short" ? 1.2 * sr : 0.6 * sr;
      for (let s = a0; s < a1; s += 1024) {
        const n = Math.min(1024, a1 - s), data = new Float32Array(n * 2);
        for (let k = 0; k < n; k++) {
          const p = s + k - a0, g = Math.min(1, p / fadeIn, (a1 - s - k) / fadeOut);
          data[k] = L[s + k] * g; data[n + k] = R[s + k] * g;
        }
        const ad = new AudioData({ format: "f32-planar", sampleRate: sr, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(((s - a0) / sr) * 1e6), data });
        aenc.encode(ad); ad.close();
      }
      await aenc.flush();
      // pictures
      const oc = "OffscreenCanvas" in window ? new OffscreenCanvas(W, H) : Object.assign(document.createElement("canvas"), { width: W, height: H });
      const ox = oc.getContext("2d");
      for (let f = 0; f < frames; f++) {
        if (S.cancel || failed) break;
        const t = r0 + f / fps;
        draw(ox, W, H, t);
        // the last second fades to black
        const left = r1 - t; if (left < 1) { ox.fillStyle = `rgba(0,0,0,${1 - left})`; ox.fillRect(0, 0, W, H); }
        const vf = new VideoFrame(oc, { timestamp: Math.round((f * 1e6) / fps), duration: Math.round(1e6 / fps) });
        venc.encode(vf, { keyFrame: f % (fps * 2) === 0 }); vf.close();
        while (venc.encodeQueueSize > 6) await new Promise((r) => setTimeout(r, 1));
        if (f % 15 === 0) {
          const pct = f / frames, el2 = (performance.now() - t0) / 1000, eta = pct > 0.02 ? el2 / pct - el2 : 0;
          $("#progress span").style.width = (pct * 100).toFixed(1) + "%";
          status(`Making ${fmtNow === "short" ? "short" : "full video"}… ${Math.round(pct * 100)}%${eta ? `, about ${fmt(eta)} left` : ""}`);
          draw(cx, cv.width, cv.height, t);
          await new Promise((r) => setTimeout(r, 0));
        }
      }
      if (failed) throw failed;
      if (S.cancel) { status("Stopped."); return; }
      await venc.flush(); muxer.finalize();
      const blob = new Blob([muxer.target.buffer], { type: "video/mp4" });
      const artist = $("#artist").value.trim() || "Artist", song = $("#song").value.trim() || "Song";
      const name = fmtNow === "short" ? `${song} Short ${++S.shortCount}.mp4` : `${artist} - ${song} (Lyrics).mp4`;
      const url = URL.createObjectURL(blob);
      const a = el("a", { href: url, download: name, className: "btn btn-gold", textContent: "Download" });
      $("#results").prepend(el("li", {}, [el("span", {}, [el("b", { textContent: name }), el("br"), el("small", { textContent: `${fmt(r1 - r0)}, ${(blob.size / 1048576).toFixed(1)} MB, ${W}×${H}` })]), a]));
      status(`Done in ${fmt((performance.now() - t0) / 1000)}. Download it below.`, "ok");
      a.click();
    } catch (e) {
      status("Something went wrong while making the video: " + (e && e.message ? e.message : e), "bad");
    } finally {
      try { venc.close(); } catch (e) {} try { aenc.close(); } catch (e) {}
      S.busy = false; $("#cancel").hidden = true; $("#progress").hidden = true; $("#progress span").style.width = "0"; refresh(true);
    }
  }
  $("#make").addEventListener("click", make);
  $("#cancel").addEventListener("click", () => { S.cancel = true; });
  function status(t, kind = "") { const s = $("#make-status"); s.textContent = t; s.className = "status " + kind; }

  // ---------------- captions ----------------
  function fillHook() {
    const h = $("#hook"), keep = h.value; h.innerHTML = "";
    const seen = new Set();
    S.lines.forEach((l) => { if (!seen.has(l.text)) { seen.add(l.text); h.append(el("option", { value: l.text, textContent: l.text })); } });
    const sStart = S.lines[+$("#s-start").value]; if (keep && seen.has(keep)) h.value = keep; else if (sStart) h.value = sStart.text;
    paintCaps();
  }
  function paintCaps() {
    const artist = $("#artist").value.trim(), song = $("#song").value.trim(), hook = $("#hook").value;
    const box = $("#caps"); box.innerHTML = "";
    if (!artist || !song) { box.append(el("p", { className: "hint", textContent: "Fill in the artist and song to get captions." })); return; }
    const tag = (s) => "#" + s.replace(/[^A-Za-z0-9]/g, "");
    const low = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
    const dh = $("#style").value === "dancehall";
    const genre = dh ? "Dancehall" : "Reggae";
    const uniq = []; S.lines.forEach((l) => { if (!uniq.length || uniq[uniq.length - 1] !== l.text) uniq.push(l.text + (l.meaning ? `  (${l.meaning})` : "")); });
    const lyrics = uniq.join("\n");
    const tags = [artist, song, `${artist} ${song} lyrics`, `${song} lyrics`, `${genre.toLowerCase()} lyrics`, dh ? "dancehall" : "classic reggae", dh ? "new dancehall" : "lovers rock", "Lyrical Bazeh", "DJ Bazeh"];
    const hs = `${tag(artist)} ${tag(song)} ${dh ? "#Dancehall #DancehallLyrics" : "#Reggae #ReggaeLyrics #ClassicReggae"} #LyricalBazeh #DJBazeh`;
    const blocks = [
      ["YouTube title (full video)", `${artist} – ${song} (Lyrics) ${dh ? "🔥" : "🎶"} | ${dh ? "Dancehall" : "Classic Reggae"} | Lyrical Bazeh`.slice(0, 100)],
      ["YouTube description (full video)", `${artist} – ${song} | Lyrics ${dh ? "🔥" : "🎶"}\n\n"${hook}"\n\n🎤 Artist: ${artist}\n🎵 Song: ${song}\n🎬 Lyrics Video: DJ Bazeh / Lyrical Bazeh\n\nLYRICS\n${lyrics}\n\n📻 Bazeh Radio, reggae on air all day: https://djbazeh.netlify.app\nSubscribe for more lyrics & mixes: https://www.youtube.com/@DjBazeh\n\nFollow DJ Bazeh:\nFacebook: https://www.facebook.com/@DjBazeh\nInstagram: https://www.instagram.com/djbazeh/\nTikTok: https://www.tiktok.com/@djbazeh\n\nCopyright Infringement not Intended. Music and Sounds used belong to their rightful owners. Lyrics video made for entertainment and sing-along purposes.\n\n${hs}`],
      ["YouTube tags", tags.join(", ")],
      ["Short title", `${artist} – ${song} (Lyrics) ${dh ? "🔥" : "🎶"} #Shorts`.slice(0, 100)],
      ["Short description", `"${hook}" ${dh ? "🔥" : "🎶"} ${artist} – ${song}, lyrics by Lyrical Bazeh.\nFull lyric video 👉 [paste the full video link]\n#Shorts ${hs}`],
      ["TikTok", `"${hook}" ${dh ? "🔥🇯🇲" : "🎶❤️"} ${artist} – ${song}\nSing it if you know it 👇\n#${low(artist)} #${low(song)} #${dh ? "dancehall" : "reggae"} #lyrics #fyp #djbazeh #lyricalbazeh`],
      ["Instagram Reel", `${hook} ${dh ? "🔥" : "🎶"}\n${artist} – ${song}. Lyrics by Lyrical Bazeh.\nFull lyric video on YouTube, link in bio.\n#${low(artist)} #${low(song)} #${dh ? "dancehall #dancehallmusic" : "reggae #reggaemusic #loversrock"} #reggaelyrics #lyricvideo #djbazeh #lyricalbazeh`],
      ["Facebook", `"${hook}" ${dh ? "🔥" : "🎶"} ${artist} – ${song}\nTag someone who needs to hear this 👇\nFull lyric video: [paste the full video link]\n${tag(artist)} ${tag(song)} #DJBazeh`],
      ["Pinned comment", `Which line hits you the most? Drop it below 👇🏾 And tell me which song you want next 🎶`],
    ];
    blocks.forEach(([title, text]) => {
      const b = el("button", { type: "button", textContent: "Copy" });
      b.addEventListener("click", () => { navigator.clipboard.writeText(text).then(() => { b.textContent = "Copied"; setTimeout(() => (b.textContent = "Copy"), 1500); }); });
      box.append(el("div", { className: "cap" }, [el("header", {}, [el("b", { textContent: title }), b]), el("pre", { textContent: text })]));
    });
  }
  $("#hook").addEventListener("change", paintCaps);

  // ---------------- wiring ----------------
  function saveText() { store.set("artist", $("#artist").value); store.set("song", $("#song").value); store.set("lrc", $("#lrc").value); store.set("style", $("#style").value); }
  function refresh(keepStatus) {
    const ready = S.buf && S.lines.length && S.imgs.length;
    $("#make").disabled = !ready || S.busy || !canExport;
    $("#make").textContent = S.format === "short" ? "Make this short" : "Make full video";
    if (!S.busy && !keepStatus) status(ready ? (canExport ? "Ready. Press play to preview, then make the video." : "Preview works, but this browser can't export video.") : `Still needed: ${[!S.buf && "the song", !S.lines.length && "the lyrics", !S.imgs.length && "pictures"].filter(Boolean).join(", ")}.`);
  }
  ["artist", "song"].forEach((id) => $("#" + id).addEventListener("input", () => { saveText(); paintCaps(); }));
  $("#style").addEventListener("change", () => { saveText(); paintCaps(); });
  $("#lrc").addEventListener("input", onLRC);
  $("#audio-file").addEventListener("change", (e) => e.target.files[0] && loadAudio(e.target.files[0]));
  $("#img-file").addEventListener("change", (e) => addImages([...e.target.files]));
  [["#audio-drop", (f) => loadAudio(f[0])], ["#img-drop", (f) => addImages(f.filter((x) => x.type.startsWith("image/")))]].forEach(([sel, fn]) => {
    const d = $(sel);
    d.addEventListener("dragover", (e) => { e.preventDefault(); d.classList.add("over"); });
    d.addEventListener("dragleave", () => d.classList.remove("over"));
    d.addEventListener("drop", (e) => { e.preventDefault(); d.classList.remove("over"); const f = [...e.dataTransfer.files]; if (f.length) fn(f); });
  });

  $("#artist").value = store.get("artist"); $("#song").value = store.get("song"); $("#lrc").value = store.get("lrc");
  if (store.get("style")) $("#style").value = store.get("style");
  onLRC(); sizePreview(); refresh(); frame();
})();

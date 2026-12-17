(function () {
  "use strict";
  const D = window.BAZEH;
  const $ = (s) => document.querySelector(s);
  const el = (tag, props = {}, kids = []) => {
    const n = Object.assign(document.createElement(tag), props);
    kids.forEach((k) => n.append(k));
    return n;
  };
  const svg = (d) => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.innerHTML = `<path d="${d}"/>`; return s; };
  const ICON_PLAY = "M8 5v14l11-7z", ICON_PAUSE = "M6 5h4v14H6zm8 0h4v14h-4z";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const MIX = Object.fromEntries(D.mixes.map((m) => [m.id, m]));
  const split = (t) => { const i = t.indexOf(" – "); return i < 0 ? [t, ""] : [t.slice(i + 3), t.slice(0, i)]; }; // [song, artist]
  const fmt = (s) => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`; };
  const clock = (sec) => { sec = ((sec % 86400) + 86400) % 86400; return `${String(Math.floor(sec / 3600)).padStart(2, "0")}:${String(Math.floor((sec % 3600) / 60)).padStart(2, "0")}`; };
  const dur = (s) => { const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return h ? `${h} h ${m} min` : `${m} min`; };
  const trackAt = (mix, t) => { let i = 0; mix.tracks.forEach((tr, k) => { if (tr[0] <= t + 0.25) i = k; }); return i; };

  // ================= RADIO CLOCK (Nairobi time) =================
  const EAT = 3 * 3600;
  const nowEAT = () => Date.now() / 1000 + EAT;                 // absolute seconds, shifted to Nairobi
  const dayOf = (abs) => ((abs % 86400) + 86400) % 86400;
  const showAt = (sod) => D.shows.find((s) => sod >= s.from * 3600 && sod < s.to * 3600) || D.shows[0];
  const onAir = (show) => show.mixes.map((id) => MIX[id]).filter((m) => m && m.audio);

  // what is playing on the radio at an absolute EAT second
  function radioAt(abs) {
    const sod = dayOf(abs), show = showAt(sod), list = onAir(show);
    const total = list.reduce((a, m) => a + m.length, 0);
    let pos = (sod - show.from * 3600) % total, i = 0;
    while (pos >= list[i].length) { pos -= list[i].length; i++; }
    const mix = list[i], ti = trackAt(mix, pos);
    return { show, mix, offset: pos, ti, endsIn: show.to * 3600 - sod };
  }

  // ================= AUDIO + PLAYER =================
  const audio = $("#audio");
  const S = { mode: null, mix: null, ti: -1 };
  let actx, analyser, freq;

  function ensureAnalyser() {
    if (actx || !window.AudioContext) return;
    try {
      actx = new AudioContext();
      const src = actx.createMediaElementSource(audio);
      analyser = actx.createAnalyser(); analyser.fftSize = 256; analyser.smoothingTimeConstant = 0.82;
      src.connect(analyser); analyser.connect(actx.destination);
      freq = new Uint8Array(analyser.frequencyBinCount);
    } catch (e) { actx = null; analyser = null; }
  }

  function load(mix, at) {
    if (S.mix !== mix || !audio.src) {
      audio.src = mix.audio + "#t=" + Math.floor(at);
      audio.addEventListener("loadedmetadata", () => { if (Math.abs(audio.currentTime - at) > 2) audio.currentTime = at; }, { once: true });
    } else {
      audio.currentTime = at;
    }
    S.mix = mix;
    ensureAnalyser(); if (actx && actx.state === "suspended") actx.resume();
    audio.play().catch(() => {});
    showDock();
  }

  function tuneIn() {
    const r = radioAt(nowEAT());
    S.mode = "radio";
    load(r.mix, r.offset);
    paintAll();
  }
  function playMix(id, at = 0) {
    const mix = MIX[id];
    if (!mix.audio) return openVideo(mix.yt, mix.title, at);
    S.mode = "mix";
    load(mix, at);
    paintAll();
  }
  function toggle() {
    if (!S.mode) return tuneIn();
    if (audio.paused) {
      if (S.mode === "radio") return tuneIn();     // rejoin the live point
      ensureAnalyser(); if (actx) actx.resume();
      audio.play().catch(() => {});
    } else audio.pause();
  }
  const stopMain = () => { if (!audio.paused) audio.pause(); };

  audio.addEventListener("play", () => { document.body.classList.add("is-playing"); paintAll(); });
  audio.addEventListener("pause", () => { document.body.classList.remove("is-playing"); paintAll(); });
  audio.addEventListener("ended", () => { if (S.mode === "radio") tuneIn(); else paintAll(); });
  audio.addEventListener("timeupdate", () => {
    if (!S.mix) return;
    const ti = trackAt(S.mix, audio.currentTime);
    if (ti !== S.ti) { S.ti = ti; paintAll(); } else paintProgress();
    if (S.mode === "radio" && radioAt(nowEAT()).mix !== S.mix) tuneIn(); // a new show started
  });

  // ================= DOCK =================
  const dock = $("#dock");
  function showDock() { dock.hidden = false; document.body.classList.add("docked"); }
  $("#dock-play").addEventListener("click", toggle);
  $("#dock-prev").addEventListener("click", () => { if (S.mode !== "mix") return; const t = audio.currentTime, cur = S.mix.tracks[S.ti][0]; audio.currentTime = t - cur > 4 ? cur : S.mix.tracks[Math.max(0, S.ti - 1)][0]; });
  $("#dock-next").addEventListener("click", () => { if (S.mode !== "mix") return; const n = S.mix.tracks[S.ti + 1]; if (n) audio.currentTime = n[0]; });
  $("#dock-vol").addEventListener("input", (e) => { audio.volume = +e.target.value; });
  const prog = $("#dock-progress");
  const seekFromEvent = (e) => { if (S.mode !== "mix") return; const r = prog.getBoundingClientRect(); audio.currentTime = ((e.clientX - r.left) / r.width) * S.mix.length; };
  prog.addEventListener("click", seekFromEvent);
  prog.addEventListener("keydown", (e) => { if (S.mode !== "mix") return; if (e.key === "ArrowRight") audio.currentTime += 10; if (e.key === "ArrowLeft") audio.currentTime -= 10; });

  function paintProgress() {
    if (!S.mix) return;
    const t = audio.currentTime || 0, p = Math.min(100, (t / S.mix.length) * 100);
    $("#dock-fill").style.width = p + "%";
    prog.setAttribute("aria-valuenow", Math.round(p));
    if (S.mode === "radio") {
      const r = radioAt(nowEAT());
      $("#dock-time").textContent = `${r.show.name} until ${clock(r.show.to * 3600)}`;
    } else $("#dock-time").textContent = `${fmt(t)} / ${fmt(S.mix.length)}`;
    waves.forEach((w) => w.draw());
  }

  function paintAll() {
    if (S.mix) {
      const [song, artist] = split(S.mix.tracks[Math.max(0, S.ti)][1]);
      dock.classList.toggle("radio", S.mode === "radio");
      $("#dock-mode").textContent = S.mode === "radio" ? "● Live on Bazeh Radio" : "Streaming mix";
      $("#dock-title").textContent = song;
      $("#dock-sub").textContent = `${artist} · ${S.mix.title}`;
      $("#dock-art").src = "assets/img/" + S.mix.sleeve;
      $("#dock-prev").disabled = $("#dock-next").disabled = S.mode === "radio";
      const playing = !audio.paused;
      $("#dock-icon").innerHTML = `<path d="${playing ? ICON_PAUSE : ICON_PLAY}"/>`;
      $("#dock-play").setAttribute("aria-label", playing ? "Pause" : "Play");
      if ("mediaSession" in navigator) {
        navigator.mediaSession.metadata = new MediaMetadata({ title: song, artist, album: S.mode === "radio" ? "Bazeh Radio" : S.mix.title, artwork: [{ src: "assets/img/" + S.mix.sleeve, sizes: "512x512" }] });
      }
    }
    // hero button
    const radioOn = S.mode === "radio" && !audio.paused;
    $("#tune").querySelector("span").textContent = radioOn ? "Pause the radio" : S.mode === "mix" && !audio.paused ? "Back to the radio" : "Tune in";
    $("#tune").querySelector("svg").innerHTML = `<path d="${radioOn ? ICON_PAUSE : ICON_PLAY}"/>`;
    // mix rows
    document.querySelectorAll(".mix").forEach((row) => {
      const on = S.mix && row.dataset.id === S.mix.id;
      row.classList.toggle("active", !!on);
      const playingHere = on && !audio.paused && S.mode === "mix";
      const pb = row.querySelector(".pbtn"); if (pb) pb.innerHTML = `<svg viewBox="0 0 24 24"><path d="${playingHere ? ICON_PAUSE : ICON_PLAY}"/></svg>`;
      row.querySelectorAll(".tracklist button").forEach((b, k) => b.classList.toggle("cur", !!on && k === S.ti));
    });
    paintProgress();
  }

  if ("mediaSession" in navigator) {
    navigator.mediaSession.setActionHandler("play", toggle);
    navigator.mediaSession.setActionHandler("pause", () => audio.pause());
    navigator.mediaSession.setActionHandler("nexttrack", () => $("#dock-next").click());
    navigator.mediaSession.setActionHandler("previoustrack", () => $("#dock-prev").click());
  }
  document.addEventListener("keydown", (e) => {
    if (e.code === "Space" && !/INPUT|TEXTAREA|SELECT|BUTTON/.test(document.activeElement.tagName) && S.mode) { e.preventDefault(); toggle(); }
  });

  // ================= STATION (hero) =================
  $("#tune").addEventListener("click", () => { if (S.mode === "radio" && !audio.paused) audio.pause(); else tuneIn(); });
  $("#request").href = "https://wa.me/" + D.whatsapp + "?text=" + encodeURIComponent("Hi DJ Bazeh, a request for Bazeh Radio: ");

  const dial = $("#dial");
  D.shows.forEach((s) => {
    const b = el("div", { className: "dial-show", role: "listitem" }, [el("strong", { textContent: s.name }), el("span", { textContent: `${clock(s.from * 3600)}–${clock(s.to * 3600)}` })]);
    b.style.flex = String(s.to - s.from); b.dataset.id = s.id; b.title = s.about;
    dial.append(b);
  });
  const needle = el("span", { className: "dial-needle" }); dial.append(needle);
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (tz !== "Africa/Nairobi") {
    const diff = -new Date().getTimezoneOffset() * 60 - EAT;
    const h = diff / 3600;
    $("#dial-note").textContent = `All times Nairobi (EAT). ${h === 0 ? "Same as your time." : `Your time is ${Math.abs(h)} h ${h > 0 ? "ahead" : "behind"}.`}`;
  }

  function paintStation() {
    const r = radioAt(nowEAT()), sod = dayOf(nowEAT());
    const [song, artist] = split(r.mix.tracks[r.ti][1]);
    $("#show-name").textContent = r.show.name;
    $("#show-about").textContent = r.show.about;
    $("#show-time").textContent = `· until ${clock(r.show.to * 3600)}`;
    $("#np-song").textContent = song;
    $("#np-artist").textContent = artist;
    $("#np-from").textContent = `from ${r.mix.title}`;
    const sl = $("#deck-sleeve"), src = "assets/img/" + r.mix.sleeve; if (!sl.src.endsWith(src)) sl.src = src;
    needle.style.left = `calc(${(sod / 86400) * 100}% - 1px)`;
    dial.querySelectorAll(".dial-show").forEach((d) => d.classList.toggle("now", d.dataset.id === r.show.id));
    paintUpNext();
  }

  function paintUpNext() {
    const ol = $("#upnext-list"); ol.innerHTML = "";
    let t = nowEAT(); const cur = radioAt(t).show.id;
    for (let k = 0; k < 6; k++) {
      const r = radioAt(t), next = r.mix.tracks[r.ti + 1];
      const step = Math.min(next ? next[0] - r.offset : r.mix.length - r.offset, r.endsIn);
      t += Math.max(1, step) + 0.5;
      const n = radioAt(t), [song, artist] = split(n.mix.tracks[n.ti][1]);
      const startAbs = t - (n.offset - n.mix.tracks[n.ti][0]);
      ol.append(el("li", {}, [el("time", { textContent: clock(dayOf(startAbs)) }), el("div", {}, [el("b", { textContent: song }), el("small", { textContent: n.show.id !== cur ? `${artist} · ${n.show.name}` : artist })])]));
    }
  }

  // spectrum ring around the turntable
  const viz = $("#viz"), vctx = viz.getContext("2d");
  function drawViz() {
    const W = viz.width, c = W / 2, inner = W * 0.35, N = 72;
    vctx.clearRect(0, 0, W, W);
    const live = analyser && !audio.paused;
    if (live) analyser.getByteFrequencyData(freq);
    for (let i = 0; i < N; i++) {
      const v = live ? freq[Math.floor((i < N / 2 ? i : N - i) * 1.3) + 2] / 255 : 0.06 + 0.04 * Math.sin(i * 0.9);
      const a = (i / N) * Math.PI * 2 - Math.PI / 2, len = 8 + v * W * 0.13;
      vctx.strokeStyle = i % 3 === 0 ? "#d7261e" : i % 3 === 1 ? "#f2b705" : "#1f8a3b";
      vctx.globalAlpha = live ? 0.55 + v * 0.45 : 0.35;
      vctx.lineWidth = 6; vctx.lineCap = "round";
      vctx.beginPath();
      vctx.moveTo(c + Math.cos(a) * inner, c + Math.sin(a) * inner);
      vctx.lineTo(c + Math.cos(a) * (inner + len), c + Math.sin(a) * (inner + len));
      vctx.stroke();
    }
    vctx.globalAlpha = 1;
    if (!reduced) requestAnimationFrame(drawViz);
  }
  drawViz();

  // ================= MIXES (streaming list) =================
  const waves = [];
  function Wave(mix, holder) {
    const cv = el("canvas"), tip = el("span", { className: "wave-time", textContent: dur(mix.length) });
    holder.append(cv, tip);
    let peaks = null, hover = -1;
    fetch(`assets/peaks/${mix.id}.json`).then((r) => r.json()).then((p) => { peaks = p; draw(); }).catch(() => {});
    function draw() {
      if (!peaks) return;
      const w = holder.clientWidth, h = holder.clientHeight, dpr = devicePixelRatio || 1;
      if (cv.width !== w * dpr) { cv.width = w * dpr; cv.height = h * dpr; }
      const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
      const bars = Math.floor(w / 4), played = S.mix === mix ? (audio.currentTime || 0) / mix.length : 0;
      for (let i = 0; i < bars; i++) {
        const v = peaks[Math.floor((i / bars) * peaks.length)] / 255, bh = Math.max(2, v * h * 0.95), x = i * 4, f = i / bars;
        g.fillStyle = f < played ? "#f2b705" : hover >= 0 && f < hover ? "rgba(242,183,5,.45)" : "rgba(246,238,223,.28)";
        g.fillRect(x, (h - bh) / 2, 2.5, bh);
      }
      // song boundaries
      g.fillStyle = "rgba(10,26,28,.9)";
      mix.tracks.forEach((t) => { if (t[0] > 0) g.fillRect((t[0] / mix.length) * w, 0, 1, h); });
    }
    const pos = (e) => { const r = holder.getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); };
    holder.addEventListener("pointermove", (e) => { hover = pos(e); tip.textContent = `${fmt(hover * mix.length)} · ${split(mix.tracks[trackAt(mix, hover * mix.length)][1])[0]}`; draw(); });
    holder.addEventListener("pointerleave", () => { hover = -1; tip.textContent = S.mix === mix ? fmt(audio.currentTime) : dur(mix.length); draw(); });
    holder.addEventListener("click", (e) => {
      const t = pos(e) * mix.length;
      if (S.mix === mix && S.mode === "mix") { audio.currentTime = t; if (audio.paused) toggle(); } else playMix(mix.id, t);
    });
    addEventListener("resize", draw);
    return { draw };
  }

  const mixlist = $("#mixlist");
  D.mixes.forEach((m) => {
    const art = el("button", { className: "mix-art", type: "button" }, [el("img", { src: "assets/img/" + m.sleeve, alt: "", loading: "lazy" }), el("span", { className: "pbtn" }, [svg(ICON_PLAY)])]);
    art.setAttribute("aria-label", m.audio ? `Play ${m.title}` : `Watch ${m.title} on YouTube`);
    art.addEventListener("click", () => {
      if (S.mix === m && S.mode === "mix") toggle(); else playMix(m.id, 0);
    });
    const tl = el("ol", { className: "tracklist", hidden: true });
    m.tracks.forEach((t) => {
      const b = el("button", { type: "button" }, [el("time", { textContent: fmt(t[0]) }), el("span", { textContent: t[1] })]);
      b.addEventListener("click", () => playMix(m.id, t[0]));
      tl.append(el("li", {}, [b]));
    });
    const tlBtn = el("button", { className: "linkbtn", type: "button", textContent: `Tracklist (${m.tracks.length})` });
    tlBtn.setAttribute("aria-expanded", "false");
    tlBtn.addEventListener("click", () => { tl.hidden = !tl.hidden; tlBtn.setAttribute("aria-expanded", String(!tl.hidden)); });
    const row = el("div", { className: "mix-row" }, [tlBtn, el("a", { href: `https://youtu.be/${m.yt}`, target: "_blank", rel: "noopener", textContent: "Watch on YouTube" })]);
    const body = el("div", { className: "mix-body" }, [
      el("div", { className: "mix-top" }, [el("h3", { className: "mix-title", textContent: m.title }), el("span", { className: "mix-genre", textContent: m.genre })]),
      el("p", { className: "mix-meta", textContent: `${m.blurb} ${m.tracks.length} songs, ${dur(m.length)}.` }),
    ]);
    if (m.audio) { const wv = el("div", { className: "wave" }); body.append(wv); waves.push(Wave(m, wv)); }
    else body.append(el("p", { className: "mix-meta", textContent: "Plays on YouTube." }));
    body.append(row);
    const li = el("li", { className: "mix" }, [art, body, tl]); li.dataset.id = m.id;
    mixlist.append(li);
  });
  const archive = $("#archive");
  D.archive.forEach((a) => archive.append(el("li", {}, [el("a", { href: a.url, target: "_blank", rel: "noopener", textContent: a.title })])));

  // ================= VIDEO SCREEN =================
  const screen = $("#screen"), sframe = $("#screen-frame");
  function openVideo(id, title, start = 0, src) {
    stopMain(); muteReels();
    sframe.innerHTML = "";
    sframe.append(el("iframe", { src: src || `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&start=${Math.floor(start)}`, title, allow: "autoplay; encrypted-media; picture-in-picture; fullscreen", allowFullscreen: true }));
    $("#screen-title").textContent = title;
    screen.showModal();
  }
  const closeScreen = () => { sframe.innerHTML = ""; if (screen.open) screen.close(); };
  $("#screen-close").addEventListener("click", closeScreen);
  screen.addEventListener("close", () => { sframe.innerHTML = ""; });
  screen.addEventListener("click", (e) => { if (e.target === screen) closeScreen(); });

  // ================= REELS =================
  const reelRow = $("#reel-row"), reels = [];
  D.reels.forEach((r) => {
    const v = el("video", { muted: true, loop: true, playsInline: true, preload: "none", poster: `media/posters/${r.file}.jpg` });
    v.src = `media/${r.file}.mp4`; v.setAttribute("muted", ""); v.setAttribute("playsinline", "");
    const tag = el("span", { className: "reel-sound", textContent: "Tap for sound" });
    const b = el("button", { className: "reel", type: "button" }, [v, el("span", { className: "reel-cap", textContent: r.title }), tag]);
    b.setAttribute("aria-label", `Play reel: ${r.title}`);
    b.addEventListener("click", () => {
      const on = v.muted;
      muteReels();
      if (on) { stopMain(); v.muted = false; v.currentTime = 0; v.play().catch(() => {}); b.classList.add("unmuted"); tag.textContent = "Sound on"; }
    });
    reels.push({ v, b, tag });
    reelRow.append(b);
  });
  function muteReels() { reels.forEach((r) => { r.v.muted = true; r.b.classList.remove("unmuted"); r.tag.textContent = "Tap for sound"; }); }
  if ("IntersectionObserver" in window && !reduced) {
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      const v = e.target.querySelector("video");
      if (e.isIntersecting && e.intersectionRatio > 0.6) v.play().catch(() => {}); else { v.pause(); if (!v.muted) muteReels(); }
    }), { threshold: [0, 0.6, 1] });
    reels.forEach((r) => io.observe(r.b));
  }
  audio.addEventListener("play", muteReels);

  // ================= LYRIC VIDEOS =================
  const list = $("#songlist"), chips = $("#chips"), search = $("#lyric-search");
  let tag = "All";
  ["All", ...new Set(D.lyrics.map((s) => s.tag))].forEach((t) => {
    const b = el("button", { type: "button", textContent: t }); b.setAttribute("aria-pressed", String(t === tag));
    b.addEventListener("click", () => { tag = t; chips.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); paintSongs(); });
    chips.append(b);
  });
  search.addEventListener("input", paintSongs);
  function paintSongs() {
    const q = search.value.trim().toLowerCase();
    list.innerHTML = "";
    const rows = D.lyrics.filter((s) => (tag === "All" || s.tag === tag) && (!q || (s.song + " " + s.artist).toLowerCase().includes(q)));
    rows.forEach((s) => {
      const b = el("button", { className: "song", type: "button" }, [
        el("img", { src: `https://i.ytimg.com/vi/${s.yt}/mqdefault.jpg`, alt: "", loading: "lazy", width: 320, height: 180 }),
        el("span", {}, [el("strong", { textContent: s.song }), el("span", { textContent: s.artist })]),
      ]);
      b.setAttribute("aria-label", `Play ${s.song} by ${s.artist}`);
      b.addEventListener("click", () => openVideo(s.yt, `${s.artist} – ${s.song} (Lyrics)`));
      list.append(el("li", {}, [b]));
    });
    $("#lyric-empty").hidden = rows.length > 0;
  }
  paintSongs();

  // ================= LIVE =================
  const L = D.live;
  $("#live-h").textContent = L.name;
  const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  $("#live-when").textContent = `Every ${days[L.day]}, ${clock(L.from * 3600)}–${clock(L.to * 3600)} Nairobi time`;
  function liveInfo() {
    const n = nowEAT(), sod = dayOf(n), dow = new Date((n - sod) * 1000).getUTCDay();
    const isLive = dow === L.day && sod >= L.from * 3600 && sod < L.to * 3600;
    let delta = ((L.day - dow + 7) % 7) * 86400 + L.from * 3600 - sod;
    if (delta <= 0 && !isLive) delta += 7 * 86400;
    return { isLive, delta, startUTC: Date.now() + delta * 1000 };
  }
  function paintLive() {
    const li = liveInfo(), sec = $("#live");
    sec.classList.toggle("is-live", li.isLive);
    $("#live-badge").textContent = li.isLive ? "● Live now" : "Off air";
    $("#live-state").textContent = li.isLive ? "DJ Bazeh is live right now" : "Next live session in";
    const btn = $("#live-btn");
    if (li.isLive) {
      $("#live-count").textContent = "Live now";
      btn.textContent = "Watch live";
      btn.onclick = (e) => { e.preventDefault(); openVideo(null, L.name, 0, `https://www.youtube.com/embed/live_stream?channel=${D.channelId}&autoplay=1`); };
    } else {
      const d = Math.floor(li.delta / 86400), h = Math.floor((li.delta % 86400) / 3600), m = Math.floor((li.delta % 3600) / 60);
      $("#live-count").textContent = `${d ? d + "d " : ""}${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m`;
      btn.textContent = "Set a reminder on YouTube"; btn.onclick = null;
    }
  }
  // weekly calendar reminder
  (function () {
    const li = liveInfo(), start = new Date(li.isLive ? li.startUTC + 7 * 86400000 : li.startUTC);
    start.setUTCSeconds(0, 0);
    const z = (d) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    const end = new Date(start.getTime() + (L.to - L.from) * 3600000);
    const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Bazeh Radio//EN", "BEGIN:VEVENT", `UID:bazeh-live@djbazeh.com`, `DTSTAMP:${z(new Date())}`, `DTSTART:${z(start)}`, `DTEND:${z(end)}`, "RRULE:FREQ=WEEKLY", `SUMMARY:${L.name} – DJ Bazeh live`, "DESCRIPTION:https://www.youtube.com/@DjBazeh/streams", "URL:https://djbazeh.com/#live", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    $("#live-cal").href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  })();

  // ================= CONTACT + FOOTER =================
  const wa = $("#wa"); wa.href = "https://wa.me/" + D.whatsapp + "?text=" + encodeURIComponent("Hi DJ Bazeh, I'd like to book you for an event.");
  wa.textContent = "+" + D.whatsapp.replace(/^(\d{3})(\d{3})(\d{3})(\d{3})$/, "$1 $2 $3 $4");
  const mail = $("#mail"); mail.href = "mailto:" + D.email; mail.textContent = D.email;
  const names = { youtube: "YouTube", tiktok: "TikTok", instagram: "Instagram", facebook: "Facebook", hearthis: "HearThis", x: "X" };
  const soc = $("#socials");
  Object.entries(D.socials).forEach(([k, url]) => soc.append(el("li", {}, [el("a", { href: url, target: "_blank", rel: "noopener", textContent: names[k] })])));
  $("#year").textContent = new Date().getFullYear();

  // ================= MENU (phones) =================
  const menuBtn = $("#menu-btn"), menu = $("#menu");
  menuBtn.addEventListener("click", () => { const o = menu.classList.toggle("open"); menuBtn.setAttribute("aria-expanded", String(o)); menuBtn.textContent = o ? "Close" : "Menu"; });
  menu.addEventListener("click", (e) => { if (e.target.tagName === "A" && menu.classList.contains("open")) menuBtn.click(); });

  // ================= OFFLINE =================
  if ("serviceWorker" in navigator) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register("/sw.js").then((r) => r.update()).catch(() => {});
    let reloaded = false;   // a new version of the site took over: show it straight away
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (had && !reloaded) { reloaded = true; location.reload(); } });
  }
  audio.addEventListener("error", () => { if (!navigator.onLine) { $("#dock-mode").textContent = "You're offline"; $("#dock-sub").textContent = "The radio and mixes need internet. Lyric tools still work."; } });

  // ================= TICK =================
  paintStation(); paintLive();
  setInterval(() => { paintStation(); paintLive(); }, 15000);
})();

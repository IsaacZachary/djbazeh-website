(function () {
  const D = window.BAZEH;
  const $ = (s) => document.querySelector(s);
  const el = (tag, props = {}, kids = []) => {
    const n = Object.assign(document.createElement(tag), props);
    kids.forEach((k) => n.append(k));
    return n;
  };

  // ---------- player ----------
  const player = $("#player"), frame = $("#player-frame"), ptitle = $("#player-title");
  function play(id, title) {
    frame.innerHTML = "";
    frame.append(el("iframe", {
      src: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`,
      title, allow: "autoplay; encrypted-media; picture-in-picture; fullscreen", allowFullscreen: true,
    }));
    ptitle.textContent = title;
    player.hidden = false;
    document.body.classList.add("playing");
  }
  $("#player-close").addEventListener("click", () => {
    frame.innerHTML = ""; player.hidden = true; document.body.classList.remove("playing");
  });

  // ---------- hero record ----------
  const latest = D.mixes[0];
  $("#latest-title").textContent = latest.title;
  document.querySelectorAll("[data-play]").forEach((b) =>
    b.addEventListener("click", () => { const m = D.mixes[+b.dataset.play]; play(m.yt, m.title); }));

  // ---------- crate of mixes ----------
  const sleeves = $("#sleeves");
  D.mixes.forEach((m) => {
    const b = el("button", { className: "sleeve", type: "button" }, [
      el("span", { className: "sleeve-art" }, [el("img", { src: "assets/img/" + m.sleeve, alt: "", loading: "lazy" })]),
      el("span", { className: "sleeve-vinyl", ariaHidden: "true" }),
      el("span", { className: "sleeve-text" }, [el("strong", { textContent: m.title }), el("small", { textContent: m.meta })]),
    ]);
    b.setAttribute("aria-label", `Play ${m.title}`);
    b.addEventListener("click", () => play(m.yt, m.title));
    sleeves.append(b);
  });
  const archive = $("#archive");
  D.archive.forEach((a) => archive.append(el("li", {}, [el("a", { href: a.url, target: "_blank", rel: "noopener", textContent: a.title })])));

  // ---------- lyric videos ----------
  const list = $("#songlist");
  D.lyrics.forEach((s, i) => {
    const b = el("button", { className: "song", type: "button" }, [
      el("img", { src: `https://i.ytimg.com/vi/${s.yt}/mqdefault.jpg`, alt: "", loading: "lazy", width: 320, height: 180 }),
      el("span", { className: "song-text" }, [el("strong", { textContent: s.song }), el("span", { textContent: s.artist })]),
    ]);
    b.querySelector("img").onerror = function () { this.replaceWith(el("span", { className: "song-disc" })); };
    b.setAttribute("aria-label", `Play ${s.song} by ${s.artist}`);
    b.addEventListener("click", () => play(s.yt, `${s.artist} – ${s.song} (Lyrics)`));
    list.append(el("li", {}, [b]));
  });

  // ---------- contact + footer ----------
  const wa = $("#wa"); wa.href = "https://wa.me/" + D.whatsapp + "?text=" + encodeURIComponent("Hi DJ Bazeh, I'd like to book you for an event.");
  wa.textContent = "+" + D.whatsapp.replace(/^(\d{3})(\d{3})(\d{3})(\d{3})$/, "$1 $2 $3 $4");
  const mail = $("#mail"); mail.href = "mailto:" + D.email; mail.textContent = D.email;
  const names = { youtube: "YouTube", tiktok: "TikTok", instagram: "Instagram", facebook: "Facebook", hearthis: "HearThis", x: "X" };
  const soc = $("#socials");
  Object.entries(D.socials).forEach(([k, url]) => soc.append(el("li", {}, [el("a", { href: url, target: "_blank", rel: "noopener", textContent: names[k] })])));
  $("#year").textContent = new Date().getFullYear();
})();

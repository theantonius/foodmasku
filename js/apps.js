// App registry. dock: true = sits in the dock. Icons are placeholder emoji until real icons.
const esc = (s = "") => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const src = p => (/^https?:\/\//.test(p || "") ? p : `content/${p}`);
const isNative = () => document.body.classList.contains("native");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// Accepts YYYY, YYYY-MM, or YYYY-MM-DD. d.precision remembers how much was given.
const toDate = s => {
  const m = (s || "").match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/);
  if (!m) return null;
  const d = new Date(+m[1], m[2] ? m[2] - 1 : 0, m[3] ? +m[3] : 1, 12);
  d.precision = m[3] ? 3 : m[2] ? 2 : 1;
  return d;
};
const fmtDate = d => !d ? "" : d.precision === 1 ? `${d.getFullYear()}`
  : d.precision === 2 ? `${MONTHS[d.getMonth()]} ${d.getFullYear()}`
  : `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
const extLink = (url, app) => {
  const href = isNative() && app ? app : url;
  const fallback = isNative() && app ? ` data-fallback="${esc(url)}"` : "";
  const target = isNative() ? "" : ` target="_blank" rel="noopener"`;
  return `href="${esc(href)}"${target}${fallback}`;
};
// If an app deep link doesn't open (app not installed), fall back to the web URL.
document.addEventListener("click", e => {
  const a = e.target.closest("a[data-fallback]");
  if (a) setTimeout(() => { if (!document.hidden) location.href = a.dataset.fallback; }, 900);
});

window.APPS = [
  // ---------- Home grid ----------
  {
    id: "photos", name: "Photos", icon: "🌼", color: "#fff",
    async render(body) {
      const photos = await MD.load("photos");
      if (!photos.length) { body.innerHTML = `<p class="empty">Add photos to content/photos.md</p>`; return; }
      const grid = () => {
        body.innerHTML = `<div class="photo-grid">${photos.map((p, i) =>
          `<button data-i="${i}" aria-label="${esc(p.title)}"><img loading="lazy" src="${esc(src(p.image))}" alt="${esc(p.alt || p.title)}"></button>`).join("")}</div>`;
        body.querySelectorAll(".photo-grid button").forEach(b => (b.onclick = () => view(+b.dataset.i)));
      };
      // Full-screen viewer: swipe or arrows to move, tap Back/All Photos to return
      const view = i => {
        const p = photos[i];
        body.innerHTML = `
          <div class="photo-view">
            <button class="pv-all">‹ All Photos</button>
            <img src="${esc(src(p.image))}" alt="${esc(p.alt || p.title)}">
            <div class="pv-bar">
              <button class="pv-prev" aria-label="Previous" ${i ? "" : "disabled"}>‹</button>
              <span>${esc(p.title)} · ${i + 1}/${photos.length}</span>
              <button class="pv-next" aria-label="Next" ${i < photos.length - 1 ? "" : "disabled"}>›</button>
            </div>
          </div>`;
        const go = d => { const j = i + d; if (j >= 0 && j < photos.length) view(j); };
        body.querySelector(".pv-all").onclick = grid;
        body.querySelector(".pv-prev").onclick = () => go(-1);
        body.querySelector(".pv-next").onclick = () => go(1);
        let x0 = null;
        const el = body.querySelector(".photo-view");
        el.addEventListener("pointerdown", e => (x0 = e.clientX));
        el.addEventListener("pointerup", e => { if (x0 !== null && Math.abs(e.clientX - x0) > 40) go(e.clientX < x0 ? 1 : -1); x0 = null; });
        body.onkeydown = e => { if (e.key === "ArrowRight") go(1); if (e.key === "ArrowLeft") go(-1); };
        body.tabIndex = -1; body.focus();
      };
      grid();
    },
  },
  {
    id: "videos", name: "Videos", icon: "▶️", color: "#ff3b30",
    async render(body) {
      const vids = await MD.load("videos");
      const player = v =>
        v.stream && !/REPLACE/.test(v.stream)
          ? `<iframe loading="lazy" src="https://iframe.videodelivery.net/${esc(v.stream)}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen title="${esc(v.title)}"></iframe>`
          : v.file
          ? `<video src="${esc(v.file)}" controls playsinline preload="metadata"></video>`
          : `<div class="ph"></div>`;
      body.innerHTML = vids.length ? vids.map(v => `
        <div class="video-card">
          ${player(v)}
          <div class="meta">${esc(v.title)}${v.date ? `<div class="sub">${fmtDate(toDate(v.date))}</div>` : ""}</div>
        </div>`).join("") : `<p class="empty">Add videos to content/videos.md</p>`;
    },
  },
  {
    id: "wallet", name: "Exhibits", icon: "🎟️", color: "#000",
    async render(body) {
      const shows = (await MD.load("shows")).map(s => ({ ...s, s: toDate(s.start), e: toDate(s.end) || toDate(s.start) }));
      const now = new Date();
      // A month- or year-only date counts as running to the end of that month/year.
      shows.forEach(s => { if (s.e && s.e.precision < 3) s.e = s.e.precision === 2 ? new Date(s.e.getFullYear(), s.e.getMonth() + 1, 0) : new Date(s.e.getFullYear(), 11, 31); });
      const upcoming = shows.filter(s => !s.e || s.e >= now).sort((a, b) => (a.s || 0) - (b.s || 0));
      const past = shows.filter(s => s.e && s.e < now).sort((a, b) => b.s - a.s);
      const LABEL = { solo: "SOLO SHOW", group: "GROUP SHOW", screens: "PUBLIC SCREENS", festival: "FESTIVAL", fair: "ART FAIR", talk: "TALK", performance: "PERFORMANCE", screening: "SCREENING" };
      const range = s => s.end ? `${fmtDate(s.s)} – ${fmtDate(toDate(s.end))}` : fmtDate(s.s);
      const pass = (s, old) => `
        <a class="pass type-${esc(s.type || "group")}${old ? " expired" : ""}" ${s.link ? extLink(s.link) : ""}>
          <div class="pass-top"><span>${LABEL[s.type] || "SHOW"}</span><span>${old ? "PAST" : "UPCOMING"}</span></div>
          <div class="pass-title">${esc(s.title)}</div>
          <div class="pass-row">
            <div><div class="pass-label">VENUE</div>${esc(s.venue || "")}</div>
          </div>
          <div class="pass-row">
            <div><div class="pass-label">CITY</div>${esc(s.city || "")}</div>
            <div><div class="pass-label">${s.end ? "DATES" : "DATE"}</div>${range(s)}</div>
          </div>
          ${s.work ? `<div class="pass-row"><div><div class="pass-label">WORK</div>${esc(s.work)}</div></div>` : ""}
          ${s.curator ? `<div class="pass-row"><div><div class="pass-label">CURATOR</div>${esc(s.curator)}</div></div>` : ""}
        </a>`;
      body.innerHTML = `<div class="wallet">
        ${upcoming.map(s => pass(s)).join("") || `<p class="empty">No upcoming shows</p>`}
        ${past.length ? `<h2 class="wallet-h">Past</h2>${past.map(s => pass(s, true)).join("")}` : ""}
      </div>`;
    },
  },
  {
    id: "news", name: "News", icon: "📰", color: "linear-gradient(#fd5c63,#e8202a)",
    async render(body) {
      const items = (await MD.load("press")).sort((a, b) => (toDate(b.date) || 0) - (toDate(a.date) || 0));
      const tag = { podcast: "🎧 Podcast", video: "▶ Video", interview: "Interview" };
      const story = n => `
        <a class="story" ${extLink(n.link)}>
          <div class="story-text">
            <div class="story-outlet">${esc(n.outlet || "")}</div>
            <div class="story-title">${esc(n.title)}</div>
            <div class="sub">${[fmtDate(toDate(n.date)), tag[n.type]].filter(Boolean).join(" · ")}</div>
          </div>
          ${n.image ? `<img loading="lazy" src="content/${esc(n.image)}" alt="">` : ""}
        </a>`;
      const top = items.filter(n => n.featured);
      body.innerHTML = items.length ? `<div class="news">
        ${top.length ? `<h2 class="news-h">Top Stories</h2>${top.map(story).join("")}<h2 class="news-h">All Coverage</h2>` : ""}
        ${items.map(story).join("")}</div>` : `<p class="empty">Add press to content/press.md</p>`;
    },
  },
  {
    id: "socials", name: "Socials", folder: [
      { name: "Instagram", icon: "📸", color: "linear-gradient(45deg,#f9ce34,#ee2a7b,#6228d7)", url: "https://www.instagram.com/foodmasku/", app: "instagram://user?username=foodmasku" },
      { name: "TikTok", icon: "🎵", color: "#000", url: "https://www.tiktok.com/@foodmasku" },
      { name: "X", icon: "✖️", color: "#000", url: "https://x.com/foodmasku" },
    ],
  },

  // ---------- Dock ----------
  {
    id: "messages", name: "Message", icon: "💬", color: "linear-gradient(#67ff81,#01b41f)", dock: true,
    async render(body) {
      const [t] = await MD.load("messages");
      const email = (t && t.email) || "";
      body.innerHTML = `
        <div class="thread" id="thread">
          ${(t ? t.body : []).map(m => `<div class="bubble them">${esc(m)}</div>`).join("")}
        </div>
        <form class="compose" id="compose">
          <input id="msg" type="text" placeholder="iMessage" aria-label="Message" autocomplete="off" required>
          <button type="submit" aria-label="Send">↑</button>
        </form>`;
      body.querySelector("#compose").onsubmit = e => {
        e.preventDefault();
        const input = body.querySelector("#msg"), text = input.value.trim();
        if (!text) return;
        body.querySelector("#thread").insertAdjacentHTML("beforeend", `<div class="bubble me">${esc(text)}</div>`);
        input.value = "";
        if (email && !/REPLACE/.test(email))
          location.href = `mailto:${email}?subject=${encodeURIComponent("Hi foodmasku")}&body=${encodeURIComponent(text)}`;
      };
    },
  },
  {
    id: "notes", name: "Bio", icon: "📝", color: "#ffcc00", dock: true,
    async render(body) {
      const notes = await MD.load("notes");
      body.innerHTML = notes.map(n => `<article class="note"><h2>${esc(n.title)}</h2>${n.body.map(p => `<p>${esc(p)}</p>`).join("")}</article>`).join("")
        || `<p class="empty">Add your bio to content/notes.md</p>`;
    },
  },
  {
    id: "safari", name: "Links", icon: "🧭", color: "#fff", dock: true,
    async render(body) {
      const [cfg] = await MD.load("safari");
      const url = (cfg && cfg.home) || "https://antoni.us";
      const host = url.replace(/^https?:\/\//, "").replace(/\/$/, "");
      body.innerHTML = `
        <div class="safari">
          <a class="safari-bar" href="${esc(url)}" target="_blank" rel="noopener" title="Open in a new tab">
            <span>🔒 ${esc(host)}</span><span class="safari-open" aria-hidden="true">↗</span>
          </a>
          <iframe class="safari-frame" src="${esc(url)}" title="${esc(host)}" loading="lazy"
            referrerpolicy="strict-origin-when-cross-origin"></iframe>
        </div>`;
    },
  },
];

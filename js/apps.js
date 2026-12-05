// App registry. dock: true = sits in the dock. Icons are placeholder emoji until real icons.
const esc = (s = "") => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Where media files (content/media/...) live once deployed. Images aren't committed to GitHub;
// they're uploaded to Cloudflare. Set MEDIA_BASE to that URL (ending in /), e.g. "https://media.foodmasku.com/".
// On localhost the local content/ folder is always used.
const MEDIA_BASE = "https://media.foodmasku.com/";
const LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);
const src = p => (/^https?:\/\//.test(p || "") ? p : `${!LOCAL && MEDIA_BASE ? MEDIA_BASE : "content/"}${p}`);
// Smaller copies of media.foodmasku.com images via Cloudflare Image Transformations.
// Turn on once Transformations is enabled for the foodmasku.com zone. If a resized copy fails, the original loads instead.
const IMAGE_RESIZE = false;
const thumb = (url, w) => {
  const m = IMAGE_RESIZE && (url || "").match(/^https:\/\/media\.foodmasku\.com\/(.+)$/);
  return m ? `https://media.foodmasku.com/cdn-cgi/image/width=${w},quality=80,format=auto/${m[1]}` : url;
};
const fallback = url => `onerror="if(this.src!=='${url}'){this.src='${url}'}"`;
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

// Projects: content/projects.md + shows.md + media/manifest.csv (written when media is copied to R2).
const slugify = t => String(t).toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const csvRows = text => {
  const rows = []; let row = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c; }
    else if (c === '"') q = true; else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(f); rows.push(row); row = []; f = ""; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  const [head, ...body] = rows.filter(r => r.some(x => x.trim()));
  return head ? body.map(r => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] || "").trim()]))) : [];
};
let projectsCache;
const loadProjects = () => projectsCache ||= (async () => {
  const [list, shows, manifest] = await Promise.all([
    MD.load("projects"), MD.load("shows"),
    fetch("media/manifest.csv", { cache: "no-cache" }).then(r => (r.ok ? r.text() : "")).then(csvRows).catch(() => []),
  ]);
  const base = MEDIA_BASE; // project media lives on R2 even when testing locally
  return list.map(p => {
    const show = shows.find(s => s.title === p.show);
    const items = p.album ? manifest.filter(m => m.project === p.album).map((m, n) => {
      const stem = `${base}projects/${m.project}/${m.slug}`;
      // File names are camera/export names, so label media by project instead.
      // ?v= changes when a cover or trim changes, so browsers drop their cached copy.
      // ver is bumped only after the media sync has finished, so the CDN never caches an old file under a new URL.
      const v = m.ver ? `?v=${encodeURIComponent(m.ver)}` : (m.poster_at || m.trim ? `?v=${encodeURIComponent(`${m.poster_at || ""}-${m.trim || ""}`)}` : "");
      // focus = where square crops center, as "x% y%" (set on the review page). Default favors the top,
      // where faces usually are in tall frames.
      return { type: m.type, title: `${p.title} ${n + 1}`, cover: m.cover === "yes", thumb: `${stem}-thumb.jpg${v}`, loop: m.loop === "yes", focus: m.focus || "50% 30%",
        src: m.type === "video" ? `${stem}.mp4${m.trim ? v : ""}` : `${stem}.jpg`, poster: m.type === "video" ? `${stem}-poster.jpg${v}` : "" };
    }) : [];
    return { ...p, id: slugify(p.title), showData: show, items };
  });
})();
// Lines shown under a project's title in its note: from shows.md, else the year.
const projectMeta = p => {
  const s = p.showData;
  if (!s) return p.year ? [p.year] : [];
  const range = s.end ? `${fmtDate(toDate(s.start))} – ${fmtDate(toDate(s.end))}` : fmtDate(toDate(s.start));
  return [[s.venue, s.city].filter(Boolean).join(", "), range, s.work && `Work: ${s.work}`, s.curator && `Curated by ${s.curator}`].filter(Boolean);
};

window.APPS = [
  // ---------- Home grid ----------
  {
    id: "photos", name: "Photos", icon: "🌼", color: "#fff",
    async render(body, arg) {
      const [photos, projects] = await Promise.all([MD.load("photos"), loadProjects()]);
      const projAlbums = projects.filter(p => p.items.length).map(p => ({ name: p.title, project: p, items: p.items }));
      if (!photos.length && !projAlbums.length) { body.innerHTML = `<p class="empty">Add photos to content/photos.md</p>`; return; }
      // Group into albums, in the order they first appear in photos.md
      const albums = [];
      photos.forEach(p => {
        const name = p.album || "All Photos";
        let al = albums.find(x => x.name === name);
        if (!al) albums.push((al = { name, items: [] }));
        al.items.push(p);
      });
      const img = (p, w, cls = "") => {
        if (p.type) { // project media: small thumbnail in grids, full copy in the viewer
          const u = w <= 400 ? p.thumb : (p.type === "video" ? p.poster : p.src);
          return `<img ${cls} loading="lazy" decoding="async" src="${esc(u)}" style="object-position:${esc(p.focus)}" alt="${esc(p.title)}">`;
        }
        const full = esc(src(p.image));
        return `<img ${cls} loading="lazy" decoding="async" src="${esc(thumb(src(p.image), w))}" ${fallback(full)} alt="${esc(p.alt || p.title)}">`;
      };
      // The project's note, drawn like a Notes screenshot but as real text.
      const noteHTML = (pr, full) => `
        <div class="pnote${full ? " pnote-full" : ""}">
          <div class="pnote-bar">Notes</div>
          <div class="pnote-title">${esc(pr.title)}</div>
          ${projectMeta(pr).map(l => `<div class="pnote-meta">${esc(l)}</div>`).join("")}
          ${pr.body.map(t => `<p>${esc(t)}</p>`).join("")}
          ${full && pr.showData && pr.showData.link ? `<p><a ${extLink(pr.showData.link)}>More about this show ↗</a></p>` : ""}
        </div>`;
      const tile = (p, w) => `${img(p, w)}${p.type === "video" ? `<span class="vbadge" aria-label="Video">▶</span>` : ""}`;
      const all = [...projAlbums, ...albums];
      const cards = (set, off) => set.map((al, i) => `
          <button class="album" data-a="${i + off}">
            ${img(al.items.find(p => p.cover) || al.items[0], 400)}
            <span class="album-name">${esc(al.name)}</span>
            <span class="sub">${al.items.length}</span>
          </button>`).join("");
      const list = () => {
        if (all.length === 1) return grid(all[0], false);
        // Two shows can share one album folder (Farm-to-Face): list it once, under the first; both still open it from Exhibits.
        const shown = projAlbums.map((al, i) => [al, i]).filter(([al], i, arr) => arr.findIndex(([b]) => b.project.album === al.project.album) === i);
        const SECTIONS = [["projects", "Projects"], ["exhibitions", "Exhibitions"], ["residencies", "Residencies"]];
        const sec = al => (al.project.section || "exhibitions").toLowerCase();
        body.innerHTML = SECTIONS.map(([key, label]) => {
          const set = shown.filter(([al]) => sec(al) === key);
          return set.length ? `<h2 class="photos-h">${label}</h2><div class="album-grid">${set.map(([al, i]) => cards([al], i)).join("")}</div>` : "";
        }).join("") + (albums.length ? `<h2 class="photos-h">Albums</h2><div class="album-grid">${cards(albums, projAlbums.length)}</div>` : "");
        body.querySelectorAll(".album").forEach(b => (b.onclick = () => grid(all[+b.dataset.a], true)));
        body.scrollTop = 0;
      };
      const grid = (al, back) => {
        body.innerHTML = `
          ${back ? `<button class="pv-all pv-light">‹ Albums</button>` : ""}
          <h2 class="photos-h">${esc(al.name)}</h2>
          <div class="photo-grid">${al.project ? `<button class="pnote-tile" data-i="-1" aria-label="About ${esc(al.name)}">${noteHTML(al.project)}</button>` : ""}${al.items.map((p, i) => `<button data-i="${i}" aria-label="${esc(p.title)}">${tile(p, 300)}</button>`).join("")}</div>`;
        if (back) body.querySelector(".pv-all").onclick = list;
        body.querySelectorAll(".photo-grid button").forEach(b => (b.onclick = () => view(al, +b.dataset.i, back)));
        body.scrollTop = 0;
      };
      // Full-screen viewer: swipe, arrow keys or ‹ › to move
      // i = -1 is a project's note; it comes before the first photo.
      const view = (al, i, back) => {
        const items = al.items, p = items[i], first = al.project ? -1 : 0;
        const stage = i < 0 ? `<div class="pv-note">${noteHTML(al.project, true)}</div>`
          : p.type === "video" ? (p.loop
            ? `<video class="pv-video" src="${esc(p.src)}" poster="${esc(p.poster)}" autoplay muted loop playsinline></video>`
            : `<video class="pv-video" src="${esc(p.src)}" poster="${esc(p.poster)}" controls playsinline preload="metadata"></video>`)
          : img(p, 1200);
        body.innerHTML = `
          <div class="photo-view">
            <button class="pv-all">‹ ${esc(al.name)}</button>
            ${stage}
            <div class="pv-bar">
              <button class="pv-prev" aria-label="Previous" ${i > first ? "" : "disabled"}>‹</button>
              <span>${i < 0 ? "About" : `${p.type ? "" : `${esc(p.title)} · `}${i + 1}/${items.length}`}</span>
              <button class="pv-next" aria-label="Next" ${i < items.length - 1 ? "" : "disabled"}>›</button>
            </div>
          </div>`;
        const go = d => { const j = i + d; if (j >= first && j < items.length) view(al, j, back); };
        body.querySelector(".pv-all").onclick = () => grid(al, back);
        body.querySelector(".pv-prev").onclick = () => go(-1);
        body.querySelector(".pv-next").onclick = () => go(1);
        let x0 = null;
        const el = body.querySelector(".photo-view");
        el.addEventListener("pointerdown", e => (x0 = e.target.closest("video, a") ? null : e.clientX));
        el.addEventListener("pointerup", e => { if (x0 !== null && Math.abs(e.clientX - x0) > 40) go(e.clientX < x0 ? 1 : -1); x0 = null; });
        body.onkeydown = e => { if (e.key === "ArrowRight") go(1); if (e.key === "ArrowLeft") go(-1); };
        body.tabIndex = -1; body.focus();
      };
      // #photos/<project-id> opens that project's album directly (used by Exhibits).
      const target = arg && all.find(al => al.project && al.project.id === arg);
      target ? grid(target, true) : list();
    },
  },
  {
    id: "videos", name: "Videos", icon: "▶️", color: "#ff3b30",
    async render(body) {
      const [own, projects] = await Promise.all([MD.load("videos"), loadProjects()]);
      // Project videos show here too, so nothing is entered twice.
      const vids = [...own, ...projects.flatMap(p => p.items.filter(i => i.type === "video")
        .map(i => ({ title: p.title, file: i.src, poster: i.poster, date: p.showData && p.showData.start })))];
      const player = v =>
        v.stream && !/REPLACE/.test(v.stream)
          ? `<iframe loading="lazy" src="https://iframe.videodelivery.net/${esc(v.stream)}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen title="${esc(v.title)}"></iframe>`
          : v.file
          ? `<video src="${esc(v.file)}"${v.poster ? ` poster="${esc(v.poster)}"` : ""} controls playsinline preload="${v.poster ? "none" : "metadata"}"></video>`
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
      const projects = await loadProjects();
      const album = s => { const p = projects.find(x => x.show === s.title && x.items.length); return p ? `href="#photos/${esc(p.id)}"` : ""; };
      const pass = (s, old) => `
        <a class="pass type-${esc(s.type || "group")}${old ? " expired" : ""}" ${album(s) || (s.link ? extLink(s.link) : "")}>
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
      // Outlet logo: logo: field in press.md, else the site's icon looked up from the article's domain.
      const logo = n => {
        if (n.logo) return src(n.logo);
        try { return `https://www.google.com/s2/favicons?domain=${new URL(n.link).hostname}&sz=64`; } catch { return ""; }
      };
      const story = n => `
        <a class="story" ${extLink(n.link)}>
          <div class="story-text">
            <div class="story-outlet">${logo(n) ? `<img class="story-logo" src="${esc(logo(n))}" alt="" loading="lazy" onerror="this.remove()">` : ""}<span>${esc(n.outlet || "")}</span></div>
            <div class="story-title">${esc(n.title)}</div>
            <div class="sub">${[fmtDate(toDate(n.date)), tag[n.type]].filter(Boolean).join(" · ")}</div>
          </div>
          ${n.image ? `<img class="story-thumb" loading="lazy" src="${esc(src(n.image))}" alt="" onerror="this.remove()">` : ""}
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

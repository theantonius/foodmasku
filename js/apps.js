// App registry. dock: true = sits in the dock. Icons are placeholder emoji until real icons.
const esc = (s = "") => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const isNative = () => document.body.classList.contains("native");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const toDate = s => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(s + "T12:00:00") : null);
const fmtDate = d => (d ? `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}` : "");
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
    id: "instagram", name: "Instagram", icon: "📷", color: "linear-gradient(45deg,#f9ce34,#ee2a7b,#6228d7)",
    async render(body) {
      const posts = await MD.load("instagram");
      body.innerHTML = `
        <div class="ig-head">
          <div class="ig-avatar"><div>🎭</div></div>
          <div><strong>foodmasku</strong><div class="sub">${posts.length} posts</div></div>
        </div>
        ${posts.length ? `<div class="ig-grid">${posts.map((p, i) =>
          `<button data-i="${i}" aria-label="${esc(p.alt || p.title)}" style="background-image:url('content/${esc(p.image)}')"></button>`).join("")}</div>`
          : `<p class="empty">Add posts to content/instagram.md</p>`}`;
      body.querySelectorAll(".ig-grid button").forEach(b => b.onclick = () => {
        const p = posts[b.dataset.i];
        body.innerHTML = `
          <div class="ig-post">
            <img src="content/${esc(p.image)}" alt="${esc(p.alt || p.title)}">
            <p class="cap"><strong>foodmasku</strong> ${esc(p.caption || p.title)}</p>
            <a ${extLink(p.url)}>View on Instagram</a>
          </div>`;
      });
    },
  },
  {
    id: "videos", name: "Videos", icon: "▶️", color: "#ff3b30",
    async render(body) {
      const vids = await MD.load("videos");
      body.innerHTML = vids.length ? vids.map(v => `
        <div class="video-card">
          ${v.stream && !/REPLACE/.test(v.stream)
            ? `<iframe loading="lazy" src="https://iframe.videodelivery.net/${esc(v.stream)}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen title="${esc(v.title)}"></iframe>`
            : `<div class="ph"></div>`}
          <div class="meta">${esc(v.title)}</div>
        </div>`).join("") : `<p class="empty">Add videos to content/videos.md</p>`;
    },
  },
  {
    id: "photos", name: "Photos", icon: "🌼", color: "#fff",
    async render(body) {
      const photos = await MD.load("photos");
      body.innerHTML = photos.length
        ? `<div class="photo-grid">${photos.map(p => `<img loading="lazy" src="content/${esc(p.image)}" alt="${esc(p.alt || p.title)}">`).join("")}</div>`
        : `<p class="empty">Add photos to content/photos.md</p>`;
    },
  },
  {
    id: "wallet", name: "Wallet", icon: "🎟️", color: "#000",
    async render(body) {
      const shows = (await MD.load("shows")).map(s => ({ ...s, s: toDate(s.start), e: toDate(s.end) || toDate(s.start) }));
      const now = new Date();
      const upcoming = shows.filter(s => !s.e || s.e >= now).sort((a, b) => (a.s || 0) - (b.s || 0));
      const past = shows.filter(s => s.e && s.e < now).sort((a, b) => b.s - a.s);
      const pass = (s, old) => `
        <a class="pass${old ? " expired" : ""}" ${s.link ? extLink(s.link) : ""}>
          <div class="pass-top"><span>foodmasku</span><span>${old ? "PAST" : "UPCOMING"}</span></div>
          <div class="pass-title">${esc(s.title)}</div>
          <div class="pass-row">
            <div><div class="pass-label">VENUE</div>${esc(s.venue || "")}</div>
            <div><div class="pass-label">CITY</div>${esc(s.city || "")}</div>
          </div>
          <div class="pass-row">
            <div><div class="pass-label">${s.end ? "DATES" : "DATE"}</div>${fmtDate(s.s)}${s.end ? ` – ${fmtDate(toDate(s.end))}` : ""}</div>
          </div>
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
      body.innerHTML = items.length ? `<div class="news">${items.map(n => `
        <a class="story" ${extLink(n.link)}>
          <div class="story-text">
            <div class="story-outlet">${esc(n.outlet || "")}</div>
            <div class="story-title">${esc(n.title)}</div>
            <div class="sub">${fmtDate(toDate(n.date))}</div>
          </div>
          ${n.image ? `<img loading="lazy" src="content/${esc(n.image)}" alt="">` : ""}
        </a>`).join("")}</div>` : `<p class="empty">Add press to content/press.md</p>`;
    },
  },
  {
    id: "settings", name: "Settings", icon: "⚙️", color: "#8e8e93",
    async render(body) {
      const versions = await MD.load("changelog");
      body.innerHTML = `<div class="list"><div class="row"><span>Software Update</span></div></div>` +
        versions.map(v => `<div class="update"><h3>${esc(v.title)}</h3>${v.date ? `<div class="sub">${esc(v.date)}</div>` : ""}<ul>${v.body.map(b => `<li>${esc(b)}</li>`).join("")}</ul></div>`).join("");
    },
  },

  // ---------- Dock ----------
  {
    id: "messages", name: "Messages", icon: "💬", color: "linear-gradient(#67ff81,#01b41f)", dock: true,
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
    id: "notes", name: "Notes", icon: "📝", color: "#ffcc00", dock: true,
    async render(body) {
      const notes = await MD.load("notes");
      body.innerHTML = notes.map(n => `<article class="note"><h2>${esc(n.title)}</h2>${n.body.map(p => `<p>${esc(p)}</p>`).join("")}</article>`).join("")
        || `<p class="empty">Add your bio to content/notes.md</p>`;
    },
  },
  {
    id: "safari", name: "Safari", icon: "🧭", color: "#fff", dock: true,
    async render(body) {
      const sites = await MD.load("safari");
      body.innerHTML = `
        <div class="safari">
          <div class="safari-bar">foodmasku.com</div>
          <h2 class="safari-h">Favorites</h2>
          <div class="fav-grid">${sites.map(s => `
            <a class="fav" ${extLink(s.url, s.app)}>
              <span class="fav-tile">${s.icon ? `<img src="assets/icons/${esc(s.icon)}" alt="">` : esc((s.title || "?")[0])}</span>
              <span class="fav-name">${esc(s.title)}</span>
            </a>`).join("")}</div>
        </div>`;
    },
  },
  {
    id: "camera", name: "Camera", icon: "📸", color: "#3a3a3c", dock: true,
    async render(body) {
      body.innerHTML = `
        <div class="camera-teaser">
          <div class="camera-lens">🎭</div>
          <h2>Try on a foodmasku</h2>
          <p>Coming in foodmasku OS 0.2</p>
        </div>`;
    },
  },
];
